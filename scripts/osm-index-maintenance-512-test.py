#!/usr/bin/env python3
"""Disposable PostgreSQL integration contract. Never use real credentials."""
import datetime as dt
import importlib.util
import os
from pathlib import Path
import subprocess
import time
from unittest.mock import patch

root = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location("maintenance",root/"scripts/osm-index-maintenance-512.py")
assert spec and spec.loader
m = importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)
pspec=importlib.util.spec_from_file_location("production",root/"scripts/osm-index-production-529.py")
assert pspec and pspec.loader
prod=importlib.util.module_from_spec(pspec)
pspec.loader.exec_module(prod)
assert os.environ.get("PGHOST") == "localhost" and os.environ.get("PGDATABASE") == "osm_poc"

# A migration credential alone must never be accepted for OSM data writes.
env={"GITHUB_REPOSITORY":"emibr678/matrundan",
     "STAGING_SUPABASE_PROJECT_ID":m.PROJECT,
     "OSM_INDEX_CONFIRMATION":"REFRESH_OSM_STAGING_512",
     "STAGING_SUPABASE_ACCESS_TOKEN":"synthetic-migration-only"}
with patch.dict(os.environ,env,clear=True):
    try:
        m.staging_database("refresh")
        raise AssertionError("Migration token was accepted")
    except RuntimeError as exc:
        assert "Missing dedicated" in str(exc)
with patch.dict(os.environ,dict(env,OSM_STAGING_IMPORT_ACCESS_TOKEN="synthetic-osm"),clear=True):
    db=m.staging_database("refresh")
    assert db.token=="synthetic-osm"
    assert m.PROJECT in db.url
print("Dedicated OSM credential guard passed")
penv={"GITHUB_REPOSITORY":"emibr678/matrundan","GITHUB_REF":"refs/heads/main",
      "PROD_SUPABASE_PROJECT_ID":prod.PROJECT,"GITHUB_SHA":"a"*40,"EXPECTED_SHA":"a"*40,
      "OSM_INDEX_CONFIRMATION":"BOOTSTRAP_OSM_PROD_529",
      "OSM_PROD_IMPORT_ACCESS_TOKEN":"synthetic-production"}
with patch.dict(os.environ,penv,clear=True):
    db=prod.production_database("bootstrap")
    assert prod.PROJECT in db.url and m.PROJECT not in db.url
for wrong in ({"PROD_SUPABASE_PROJECT_ID":m.PROJECT},{"GITHUB_REF":"refs/heads/feature"},
              {"EXPECTED_SHA":"b"*40},{"OSM_INDEX_CONFIRMATION":"REFRESH_OSM_STAGING_512"},
              {"OSM_PROD_IMPORT_ACCESS_TOKEN":"","OSM_STAGING_IMPORT_ACCESS_TOKEN":"synthetic-staging"}):
    with patch.dict(os.environ,dict(penv,**wrong),clear=True):
        try:
            prod.production_database("bootstrap")
            raise AssertionError("Wrong production credentials or environment accepted")
        except RuntimeError:
            pass
print("Production project, branch, exact SHA, confirmation and dedicated credential guards passed")

def run(sql, error=None):
    p = subprocess.run(["psql","-X","-v","ON_ERROR_STOP=1","-At"], input=sql,
                       text=True,capture_output=True)
    if error is not None:
        assert p.returncode and error in p.stderr, p.stderr
    else:
        assert not p.returncode, p.stderr
    return p.stdout.strip()

def active():
    return run("SELECT generation_id FROM osm_staging.current_generation;")

def stamp(days):
    return (dt.datetime.now(dt.timezone.utc)-dt.timedelta(days=days)).strftime("%Y-%m-%dT%H:%M:%SZ")

# The initial index uses the same bounded transaction as later refreshes.
# Existing v1/v2 schemas, synthetic baseline with no fixed reference IDs.
rows=[{"osm_type":"node","osm_id":i,"name":f"Fixture {i}","amenity":"restaurant",
       "shop":"","cuisine_raw":"pasta","source_tags":{"cuisine":"pasta"},
       "geometry_json":{"type":"Point","coordinates":[18.0+i*0.000001,59.3]}}
      for i in range(1,18001)]
initial=dict(expected_count=len(rows),source_hash="a"*64,source_time=stamp(3))
try:
    m.build_sql("begin",0,**initial)
    raise AssertionError("Implicit bootstrap accepted")
except ValueError:
    pass
run(m.build_sql("begin",0,bootstrap=True,**initial),"Bootstrap requires closed")
run(prod.gate_sql(False))
assert run("SELECT closed FROM ("+prod.ACL_SQL+") q;")=="t"
run(prod.gate_sql(True,1,initial["source_hash"]),"Cannot enable")
run(m.build_sql("begin",0,bootstrap=True,**initial))
run(m.build_sql("begin",0,bootstrap=True,**initial))
run(m.build_sql("append",0,rows=rows[:175],bootstrap=True,**initial))
run(m.build_sql("append",0,rows=rows[:175],bootstrap=True,**initial))
assert active()==""
run(m.build_sql("finish",0,bootstrap=True,**initial),"Incomplete import")
run(m.build_sql("begin",0,bootstrap=True,**dict(initial,source_hash="f"*64)),
    "Bootstrap requires")
m.refresh(run,0,rows,initial["source_hash"],initial["source_time"],bootstrap=True)
assert active()=="1"
run(m.build_sql("finish",0,bootstrap=True,**initial)) # lost response after switch
run(m.build_sql("begin",0,bootstrap=True,**dict(initial,source_hash="f"*64)),
    "Bootstrap requires")
assert active()=="1"
# The privileged operator smoke succeeded; all application RPCs are still closed.
assert run("SELECT closed FROM ("+prod.ACL_SQL+") q;")=="t"
run("SET ROLE authenticated; SELECT public.osm_staging_search_v2('[]',5,'[]','[]',20,NULL);","permission denied")
run("SET ROLE authenticated; SELECT osm_search_api.search_v2('[]',5,'[]','[]',20,NULL);","permission denied")
run("SET ROLE authenticated; SELECT public.osm_staging_search_v1(59.3,18.0,5,ARRAY[]::text[],20,NULL);","permission denied")
run(prod.gate_sql(True,1,"f"*64),"Cannot enable")
run(prod.gate_sql(True,1,initial["source_hash"]))
assert run("SELECT enabled FROM ("+prod.ACL_SQL+") q;")=="t"
q="SELECT public.osm_staging_search_v2('[{\"id\":\"a\",\"mode\":\"point\",\"lat\":59.3,\"lng\":18.0}]',5,'[{\"conceptId\":\"pasta\",\"cuisineTokens\":[\"pasta\"],\"amenities\":[],\"shops\":[]}]','[]',20,NULL)->>'status';"
claim="SELECT set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',false);"
assert run(claim+"SET ROLE authenticated;"+q).splitlines()[-1]=="ok"
run("SET ROLE anon;"+q,"permission denied")
run("SET ROLE authenticated; SELECT public.osm_staging_search_v1(59.3,18.0,5,ARRAY[]::text[],20,NULL);","permission denied")
run(prod.gate_sql(False))
assert run("SELECT closed FROM ("+prod.ACL_SQL+") q;")=="t"
assert active()=="1"
run(prod.gate_sql(True,1,initial["source_hash"]))
print("First import, resume, non-replacement and explicit production ACL activation/disable passed")
# Check failure never changes the active generation; staged rows remain invisible.
bad=[dict(r, cuisine_raw="") for r in rows]
# The source is staged but never activated; an explicit discard cleans only the building snapshot.
try:
    m.refresh(run,1,bad,"b"*64,stamp(2))
    raise RuntimeError("Coverage guard unexpectedly accepted")
except AssertionError as e:
    assert "coverage loss" in str(e), e
assert active()=="1"
pending=int(run("SELECT id FROM osm_staging.generations WHERE status=\x27building\x27;"))
assert run("SELECT count(*) FROM osm_staging.generations;")=="2"
run(m.build_sql("discard",1,pending))
assert run("SELECT count(*) FROM osm_staging.generations;")=="1"
area='[{"id":"a","mode":"point","lat":59.3,"lng":18.0}]'
direct='[{"conceptId":"pasta","cuisineTokens":["pasta"],"amenities":[],"shops":[]}]'
query=f"public.osm_staging_search_v2('{area}',5,'{direct}','[]',20"
claim="SELECT set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',false);"
cursor=run(claim+f"SELECT ({query}))->'cursor';").splitlines()[-1]
scope=dict(expected_count=len(rows),source_hash="c"*64,source_time=stamp(2))
run(m.build_sql("begin",1,**scope))
run(m.build_sql("begin",1,**scope))
run(m.build_sql("append",1,rows=rows[:175],**scope))
run(m.build_sql("append",1,rows=rows[:175],**scope))
assert run("SELECT count(*) FROM osm_staging.places WHERE generation_id=(SELECT id FROM osm_staging.generations WHERE status='building');")=="175"
assert active()=="1"
run(m.build_sql("finish",1,**scope),"Incomplete import")
started=time.monotonic()
m.refresh(run,1,rows,scope["source_hash"],scope["source_time"])
print(f"Synthetic 18000-row resume: {time.monotonic()-started:.2f}s; "
      f"database bytes: {run('SELECT pg_database_size(current_database());')}")
second=int(active())
assert second!=1
run(m.build_sql("finish",1,**scope)) # lost response after successful commit
assert active()==str(second)
run(m.build_sql("append",1,rows=rows[:175],**scope),"Active generation changed")
assert run(claim+f"SELECT ({query},'{cursor}'))->>'generation';").splitlines()[-1]=="1"
run(m.build_sql("begin",second,expected_count=len(rows),source_hash=scope["source_hash"],source_time=scope["source_time"]),
    "duplicate or non-newer")
run(m.build_sql("rollback",second,1))
run(m.build_sql("rollback",second,1)) # lost response after rollback
assert active()=="1"
m.refresh(run,1,rows,"d"*64,stamp(1))
third=int(active())
run(m.build_sql("begin",third,expected_count=len(rows),source_hash="e"*64,source_time=stamp(0)),
    "Retention cap")
run(m.build_sql("prune",third,second),"Retention grace")
run("UPDATE osm_staging.generations SET validated_at=now()-interval '8 days' WHERE status IN ('active','retired');")
# Model two retired snapshots with explicit activation order. Only the oldest
# may be removed; keep the latest retired and the active pointer.
run(f"UPDATE osm_staging.generations SET validated_at=now()-interval '10 days' WHERE id={second};")
run("UPDATE osm_staging.generations SET validated_at=now()-interval '9 days' WHERE id=1;")
scope4=dict(expected_count=len(rows),source_hash="e"*64,source_time=stamp(0))
run(m.build_sql("prune",third,1),"Only the oldest")
run(m.build_sql("begin",third,rotate_retired=True,**dict(scope4,source_time=stamp(2))),
    "duplicate or non-newer")
run(m.build_sql("begin",third,rotate_retired=True,**dict(scope4,expected_count=40000)),
    "capacity guard")
run(f"UPDATE osm_staging.generations SET expected_count=18001 WHERE id=1;")
run(m.build_sql("begin",third,rotate_retired=True,**scope4),"complete validated backup")
run("UPDATE osm_staging.generations SET expected_count=18000 WHERE id=1;")
run(f"UPDATE osm_staging.generations SET validated_at=now() WHERE id={third};")
run(m.build_sql("begin",third,rotate_retired=True,**scope4),"Retention grace")
assert run("SELECT count(*) FROM osm_staging.generations;")=="3"
run(f"UPDATE osm_staging.generations SET validated_at=now()-interval '8 days' WHERE id={third};")
run(m.build_sql("begin",1,rotate_retired=True,**scope4),"Active generation changed")
assert run("SELECT count(*) FROM osm_staging.generations;")=="3"
run(m.build_sql("begin",third,rotate_retired=True,**scope4))
run(m.build_sql("begin",third,rotate_retired=True,**scope4)) # replay after commit
run(m.build_sql("begin",third,rotate_retired=True,**dict(scope4,source_hash="f"*64)),
    "Unfinished, duplicate or non-newer")
assert active()==str(third)
assert run("SELECT count(*) FROM osm_staging.generations;")=="3"
assert run(f"SELECT count(*) FROM osm_staging.places WHERE generation_id={second};")=="0"
assert run("SELECT count(*) FROM osm_staging.places WHERE generation_id=1;")=="18000"
assert run(f"SELECT count(*) FROM osm_staging.places WHERE generation_id={third};")=="18000"
# Interrupted rotated import leaves both useful generations intact.
run(m.build_sql("append",third,rows=rows[:175],**scope4))
run(m.build_sql("finish",third,**scope4),"Incomplete import")
assert active()==str(third)
assert run(claim+f"SELECT ({query},'{cursor}'))->>'generation';").splitlines()[-1]=="1"
m.refresh(run,third,rows,scope4["source_hash"],scope4["source_time"],rotate_retired=True)
fourth=int(active())
assert fourth!=third
assert run("SELECT count(*) FROM osm_staging.generations;")=="3"
assert run(f"SELECT status FROM osm_staging.generations WHERE id={third};")=="retired"
run(m.build_sql("rollback",fourth,third))
assert active()==str(third)
run(m.build_sql("rollback",third,fourth))
assert active()==str(fourth)
print("Automatic rotation: grace, invalid source/backup, replay, incomplete import, retained cursor and rollback passed")
print("Refresh, failed validation, retained cursor, rollback, retention cap and grace passed")
