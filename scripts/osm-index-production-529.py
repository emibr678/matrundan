#!/usr/bin/env python3
"""Production-only OSM operator (#529). No app, group or canonical data access.

The existing migrations install the staging search RPCs. Production starts
with an empty index; explicitly close all search ACLs before first import.
The privileged import smoke still works as the SQL owner. Enable only v2,
after the active generation and separate release approval have been verified.
"""
from __future__ import annotations

import argparse
import importlib.util
import json
import os
from pathlib import Path
import re

ROOT = Path(__file__).resolve().parents[1]
PROJECT = "wsikirbxqejjwtgxcvjl"
spec = importlib.util.spec_from_file_location("maintenance", ROOT/"scripts/osm-index-maintenance-512.py")
assert spec and spec.loader
m = importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)

V1 = "public.osm_staging_search_v1(double precision,double precision,double precision,text[],integer,jsonb)"
V2 = "public.osm_staging_search_v2(jsonb,double precision,jsonb,jsonb,integer,jsonb)"
INTERNAL = "osm_search_api.search_v2(jsonb,double precision,jsonb,jsonb,integer,jsonb)"
FUNCTIONS = (V1, V2, INTERNAL)
ROLE_LIST = "PUBLIC, anon, authenticated, service_role"
ACL_SQL = f"""
    WITH roles(role_name) AS (VALUES ('anon'),('authenticated'),('service_role')),
    funcs(signature) AS (VALUES ('{V1}'),('{V2}'),('{INTERNAL}')),
    privileges AS (
      SELECT role_name, signature,
        has_function_privilege(role_name,signature,'EXECUTE') AS allowed
      FROM roles CROSS JOIN funcs
    )
    SELECT
      NOT EXISTS(SELECT 1 FROM privileges WHERE allowed)
        AND NOT EXISTS(SELECT 1 FROM roles
          WHERE has_schema_privilege(role_name,'osm_search_api','USAGE')) AS closed,
      NOT EXISTS(SELECT 1 FROM privileges
        WHERE allowed IS DISTINCT FROM
          (role_name='authenticated' AND signature IN ('{V2}','{INTERNAL}')))
        AND has_schema_privilege('authenticated','osm_search_api','USAGE')
        AND NOT EXISTS(SELECT 1 FROM roles WHERE role_name<>'authenticated'
          AND has_schema_privilege(role_name,'osm_search_api','USAGE')) AS enabled
"""


class ProductionDatabase(m.importer.Database):
    def __init__(self, token):
        if not token:
            raise RuntimeError("Missing dedicated production OSM Management API token")
        self.url = f"https://api.supabase.com/v1/projects/{PROJECT}/database/query"
        self.token = token
        self.calls = 0


def production_database(action):
    expected = {
        "GITHUB_REPOSITORY": "emibr678/matrundan",
        "GITHUB_REF": "refs/heads/main",
        "PROD_SUPABASE_PROJECT_ID": PROJECT,
        "OSM_INDEX_CONFIRMATION": f"{action.upper().replace('-','_')}_OSM_PROD_529",
    }
    for key, value in expected.items():
        if os.environ.get(key) != value:
            raise RuntimeError(f"Production safety guard failed: {key}")
    sha = os.environ.get("GITHUB_SHA","")
    if not re.fullmatch(r"[0-9a-f]{40}",sha) or os.environ.get("EXPECTED_SHA") != sha:
        raise RuntimeError("Production SHA guard failed")
    return ProductionDatabase(os.environ.get("OSM_PROD_IMPORT_ACCESS_TOKEN",""))


def acl_state(db):
    row = db.single(ACL_SQL)
    return "closed" if row["closed"] is True else "enabled" if row["enabled"] is True else "unexpected"


def positive(value):
    return type(value) is int and value > 0


def digest(value):
    return isinstance(value,str) and re.fullmatch(r"[0-9a-f]{64}",value) is not None


def gate_sql(enable, expected_active=None, expected_hash=None):
    if type(enable) is not bool:
        raise ValueError("Invalid gate state")
    if enable and (not positive(expected_active) or not digest(expected_hash)):
        raise ValueError("Enable requires exact active generation and source hash")
    if not enable and (expected_active is not None or expected_hash is not None):
        raise ValueError("Emergency disable does not require generation arguments")
    guard = ""
    if enable:
        guard = f"""
          IF NOT EXISTS (
            SELECT 1 FROM osm_staging.current_generation c
            JOIN osm_staging.generations g ON g.id=c.generation_id
            WHERE c.singleton AND g.id={expected_active}
              AND g.status='active' AND g.source_sha256='{expected_hash}'
              AND g.validated_at IS NOT NULL AND g.expected_count>=15000
              AND g.source_timestamp BETWEEN now()-interval '14 days' AND now()+interval '1 hour'
              AND g.expected_count=(SELECT count(*) FROM osm_staging.places WHERE generation_id=g.id)
          ) OR EXISTS (SELECT 1 FROM osm_staging.generations WHERE status='building') THEN
            RAISE EXCEPTION 'Cannot enable unverified, changed or stale active generation';
          END IF;
        """
    revoke = "\n".join(f"REVOKE ALL ON FUNCTION {f} FROM {ROLE_LIST};" for f in FUNCTIONS)
    grant = (f"GRANT USAGE ON SCHEMA osm_search_api TO authenticated;\n"
             f"GRANT EXECUTE ON FUNCTION {V2}, {INTERNAL} TO authenticated;") if enable else ""
    target = "enabled" if enable else "closed"
    return f"""
    DO $gate$
    DECLARE actual record;
    BEGIN
      PERFORM set_config('search_path','pg_catalog',true);
      PERFORM set_config('lock_timeout','15s',true);
      PERFORM pg_advisory_xact_lock(516,1);
      {guard}
      {revoke}
      REVOKE ALL ON SCHEMA osm_search_api FROM {ROLE_LIST};
      {grant}
      SELECT * INTO STRICT actual FROM ({ACL_SQL}) q;
      IF actual.{target} IS DISTINCT FROM true THEN
        RAISE EXCEPTION 'Unexpected OSM RPC privileges';
      END IF;
      PERFORM pg_notify('pgrst','reload schema');
    END;
    $gate$;
    """


def index_state(db):
    return db.single("""
      SELECT coalesce((SELECT generation_id FROM osm_staging.current_generation WHERE singleton),0) AS active,
        (SELECT count(*) FROM osm_staging.generations) AS generations,
        (SELECT count(*) FROM osm_staging.generations WHERE status='building') AS building_count,
        (SELECT id FROM osm_staging.generations WHERE status='building' LIMIT 1) AS building_id,
        (SELECT source_sha256 FROM osm_staging.generations WHERE status='building' LIMIT 1) AS building_hash
    """)


def plan(db):
    gate = acl_state(db)
    if gate == "unexpected":
        raise RuntimeError("Close the production RPC gate before index operations")
    state = index_state(db)
    if int(state["active"]) > 0:
        return dict(m.due_plan(m.generation_state(db)),gate=gate)
    if gate != "closed" or int(state["generations"]) != int(state["building_count"]) or int(state["building_count"]) > 1:
        raise RuntimeError("Bootstrap requires a closed gate and empty or exact building state")
    return dict(active=0,active_hash="",source_time="",building_hash=state["building_hash"] or "",
                building_id=state["building_id"],due=True,freshness="bootstrap",gate=gate)


def bootstrap(db, rows, manifest):
    if acl_state(db) != "closed":
        raise RuntimeError("Close the production RPC gate before bootstrap")
    state=index_state(db)
    if int(state["active"]) > 0:
        observed=m.generation_state(db)
        if (observed["active_hash"] == manifest["source_sha256"]
            and observed["source_time"] == manifest["source_timestamp"]
            and int(observed["places"]) == len(rows) == int(observed["expected_count"])
            and not observed["building_hash"]):
            print("Exact bootstrap already active; no writes.",flush=True)
            return
        raise RuntimeError("Bootstrap cannot replace an existing active generation")
    if int(state["generations"]) != int(state["building_count"]) or int(state["building_count"]) > 1:
        raise RuntimeError("Invalid bootstrap generation state")
    if state["building_hash"] and state["building_hash"] != manifest["source_sha256"]:
        raise RuntimeError("Bootstrap resume requires exact building source hash")
    m.refresh(db.query,0,rows,manifest["source_sha256"],manifest["source_timestamp"],
              progress=True,bootstrap=True)
    observed=m.generation_state(db)
    if (observed["active_hash"] != manifest["source_sha256"]
        or observed["source_time"] != manifest["source_timestamp"]
        or int(observed["places"]) != len(rows) or int(observed["expected_count"]) != len(rows)
        or acl_state(db) != "closed"):
        raise RuntimeError("Bootstrap verification failed")


def discard_bootstrap_sql(target, expected_hash):
    if not positive(target) or not digest(expected_hash):
        raise ValueError("Discard requires exact unfinished bootstrap ID and source hash")
    return f"""
    DO $discard$
    BEGIN
      PERFORM set_config('search_path','pg_catalog',true);
      PERFORM pg_advisory_xact_lock(516,1);
      IF EXISTS(SELECT 1 FROM osm_staging.current_generation)
        OR (SELECT count(*) FROM osm_staging.generations)<>1
        OR NOT EXISTS(SELECT 1 FROM osm_staging.generations
          WHERE id={target} AND status='building' AND source_sha256='{expected_hash}') THEN
        RAISE EXCEPTION 'Bootstrap discard target changed; no deletion';
      END IF;
      DELETE FROM osm_staging.generations WHERE id={target} AND status='building';
    END;
    $discard$;
    """


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("action", choices=("plan","bootstrap","refresh","enable","disable",
        "rollback","prune","discard","discard-bootstrap"))
    parser.add_argument("--expected-active",type=int)
    parser.add_argument("--expected-hash")
    parser.add_argument("--target",type=int)
    parser.add_argument("--bundle",type=Path)
    parser.add_argument("--apply",action="store_true")
    args=parser.parse_args()
    action=args.action
    if action=="plan":
        if args.apply or args.bundle or args.target is not None or args.expected_hash is not None:
            parser.error("Plan is read-only")
        print(json.dumps(plan(production_database(action))))
        return
    if not args.apply:
        parser.error("Production write requires explicit --apply and operation confirmation")
    if action in ("bootstrap","refresh"):
        if (not args.bundle or args.target is not None or args.expected_hash is not None
            or (args.expected_active != 0 if action=="bootstrap" else not positive(args.expected_active))):
            parser.error("Invalid import arguments")
        rows,manifest=m.read_bundle(args.bundle)
        db=production_database(action)
        if action=="bootstrap":
            bootstrap(db,rows,manifest)
        else:
            if acl_state(db)=="unexpected":
                raise RuntimeError("Unexpected RPC privileges")
            m.apply_bundle(db,args.expected_active,rows,manifest)
    elif action in ("enable","disable"):
        if args.bundle or args.target is not None:
            parser.error("Invalid gate arguments")
        sql=gate_sql(action=="enable",args.expected_active,args.expected_hash)
        db=production_database(action)
        db.query(sql)
        print("OSM production ACL:",acl_state(db),flush=True)
        return
    else:
        if args.bundle:
            parser.error("Operator action cannot accept source data")
        if action=="discard-bootstrap":
            if args.expected_active != 0:
                parser.error("Bootstrap discard requires expected-active=0")
            sql=discard_bootstrap_sql(args.target,args.expected_hash)
        else:
            if args.expected_hash is not None:
                parser.error("Unexpected source hash")
            sql=m.build_sql(action,args.expected_active,args.target)
        db=production_database(action)
        if action=="discard-bootstrap" and acl_state(db)!="closed":
            raise RuntimeError("Close RPC gate before discarding bootstrap")
        if acl_state(db)=="unexpected":
            raise RuntimeError("Unexpected RPC privileges")
        db.query(sql)
    m.report(db)


if __name__=="__main__":
    main()
