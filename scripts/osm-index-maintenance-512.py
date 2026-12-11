#!/usr/bin/env python3
"""Bounded, operator-triggered OSM refresh, rollback and retention (#512).

Default: offline preparation only. No database connection except explicit --apply or read-only planning/preflight.
No public/canonical/group writes. Scheduled writes require explicit staging activation. A new snapshot is
derived from the supplied Geofabrik PBF using the existing OSM-only parser.
"""
from __future__ import annotations

import argparse
import base64
import csv
import datetime as dt
import hashlib
import importlib.util
import json
import os
from pathlib import Path
import re
import subprocess
import tempfile

ROOT = Path(__file__).resolve().parents[1]
PROJECT = "wpihfmwbubvdiaavtpia"
ATTRIBUTION = "© OpenStreetMap contributors https://www.openstreetmap.org/copyright"
LEGACY_LICENSE = (
    "© OpenStreetMap contributors. ODbL 1.0. https://www.openstreetmap.org/copyright\n"
    "Source extract: Geofabrik. Public OSM-derived food POIs only.\n"
)
DISTRIBUTION_LICENSE = LEGACY_LICENSE + "License: https://opendatacommons.org/licenses/odbl/1-0/\n"
SQL = ROOT / "scripts/osm-index-maintenance-512.sql"
IMPORTER = ROOT / "scripts/diagnostics/osm-staging-upload-516.py"
spec = importlib.util.spec_from_file_location("osm_importer_516", IMPORTER)
assert spec is not None and spec.loader is not None
importer = importlib.util.module_from_spec(spec)
spec.loader.exec_module(importer)


def build_sql(action, expected_active, target=None, rows=None, source_hash=None,
              source_time=None, expected_count=None, rotate_retired=False, bootstrap=False):
    if type(rotate_retired) is not bool or (rotate_retired and action!="begin"):
        raise ValueError("Rotation only allowed when reserving a new build")
    if action not in ("begin", "append", "finish", "rollback", "prune", "discard"):
        raise ValueError("Unknown action")
    if type(bootstrap) is not bool or (bootstrap and
        (action not in ("begin","append","finish") or rotate_retired)):
        raise ValueError("Invalid bootstrap operation")
    if type(expected_active) is not int or (expected_active != 0 if bootstrap else expected_active <= 0):
        raise ValueError("Invalid expected active generation")
    if action in ("begin", "append", "finish"):
        if target is not None or not re.fullmatch(r"[0-9a-f]{64}", source_hash or ""):
            raise ValueError("Invalid refresh arguments")
        if not re.fullmatch(r"20[0-9]{2}-[0-9]{2}-[0-9]{2}T[0-9:]{8}Z", source_time or ""):
            raise ValueError("Invalid source timestamp")
        dt.datetime.fromisoformat(source_time.replace("Z", "+00:00"))
        if type(expected_count) is not int or not 18000 <= expected_count <= 40000:
            raise ValueError("Unexpected source count")
        if action == "append" and not 1 <= len(rows or []) <= 175:
            raise ValueError("Unexpected batch size")
        if action != "append" and rows:
            raise ValueError("Only append accepts payload")
    elif type(target) is not int or target <= 0 or target == expected_active:
        raise ValueError("Invalid retained generation")
    def encode(value):
        return base64.b64encode(json.dumps(value, ensure_ascii=False,
            separators=(",", ":")).encode("utf-8")).decode("ascii")
    cfg = dict(action=action, expected_active=expected_active, target=target,
               source_hash=source_hash, source_time=source_time, expected_count=expected_count,
               rotate_retired=rotate_retired,bootstrap=bootstrap)
    return SQL.read_text(encoding="utf-8").replace("__CONFIG__", encode(cfg)).replace(
        "__PAYLOAD__", encode(rows or []))


def refresh(query, expected_active, rows, digest, timestamp, progress=False, rotate_retired=False,
            bootstrap=False):
    scope = dict(source_hash=digest, source_time=timestamp, expected_count=len(rows),
                 bootstrap=bootstrap)
    query(build_sql("begin", expected_active, rotate_retired=rotate_retired, **scope))
    for start in range(0, len(rows), 175):
        query(build_sql("append", expected_active, rows=rows[start:start+175], **scope))
        if progress and (start+175 >= len(rows) or (start+175) % 1750 == 0):
            print(f"Processed {min(start+175,len(rows))}/{len(rows)} source rows", flush=True)
    query(build_sql("finish", expected_active, **scope))


def prepare(pbf):
    if not pbf.is_file() or not 0 < pbf.stat().st_size <= 1_300_000_000:
        raise RuntimeError("Unexpected PBF size")
    sha = hashlib.sha256()
    with pbf.open("rb") as stream:
        for block in iter(lambda: stream.read(4*1024*1024), b""):
            sha.update(block)
    timestamp = subprocess.check_output(
        ["osmium", "fileinfo", "-g", "header.option.osmosis_replication_timestamp", str(pbf)],
        text=True, timeout=60,
    ).strip()
    with tempfile.TemporaryDirectory(prefix="osm-refresh-512-") as work:
        folder = Path(work)
        filtered, geo, csv = folder/"food.pbf", folder/"food.geojsonseq", folder/"places.csv"
        subprocess.run(["osmium", "tags-filter", "--remove-tags", str(pbf),
            "amenity=restaurant,fast_food,cafe,bar,pub,food_court,biergarten,ice_cream",
            "shop=bakery", "-o", str(filtered)], check=True, timeout=600)
        subprocess.run(["osmium", "export", str(filtered), "--attributes=type,id",
            "--geometry-types=point,linestring,polygon", "--output-format=geojsonseq",
            "-o", str(geo)], check=True, timeout=600)
        subprocess.run(["python3", str(ROOT/"scripts/diagnostics/osm-staging-prepare-516.py"),
            "--input", str(geo), "--out", str(csv), "--report", str(folder/"quality.json")],
            check=True, timeout=600)
        return importer.parse_csv(csv), sha.hexdigest(), timestamp


def parser_fingerprint():
    digest = hashlib.sha256()
    for path in (IMPORTER, ROOT/"scripts/diagnostics/osm-staging-prepare-516.py"):
        digest.update(path.read_bytes())
    return digest.hexdigest()


def write_bundle(pbf, folder):
    rows, digest, timestamp = prepare(pbf)
    build_sql("begin", 1, source_hash=digest, source_time=timestamp, expected_count=len(rows))
    folder.mkdir(parents=True, exist_ok=True)
    data = folder/"places.csv"
    with data.open("w", encoding="utf-8", newline="") as stream:
        writer = csv.writer(stream)
        for row in rows:
            writer.writerow([row[k] for k in ("osm_type","osm_id","name","amenity","shop","cuisine_raw")]
                + [json.dumps(row[k],ensure_ascii=False,separators=(",",":"))
                   for k in ("source_tags","geometry_json")])
    manifest = dict(source_sha256=digest, source_timestamp=timestamp,
        csv_sha256=hashlib.sha256(data.read_bytes()).hexdigest(), count=len(rows),
        parser=parser_fingerprint(), source="https://download.geofabrik.de/europe/sweden-latest.osm.pbf",
        license="ODbL 1.0", attribution=ATTRIBUTION,
        license_sha256=hashlib.sha256(DISTRIBUTION_LICENSE.encode("utf-8")).hexdigest())
    (folder/"manifest.json").write_text(json.dumps(manifest,indent=2),encoding="utf-8")
    (folder/"LICENSE.txt").write_bytes(DISTRIBUTION_LICENSE.encode("utf-8"))
    assert importer.parse_csv(data)==rows
    return manifest


def verify_bundle_license(folder, manifest, require_distribution=False):
    """Check the actual notice, not just a license label in the manifest."""
    notice = folder/"LICENSE.txt"
    if not notice.is_file() or not 0<notice.stat().st_size<=8192:
        raise RuntimeError("Missing or invalid OSM license notice")
    if manifest.get("attribution")!=ATTRIBUTION:
        raise RuntimeError("OSM attribution mismatch")
    content=notice.read_bytes()
    if content==DISTRIBUTION_LICENSE.encode("utf-8"):
        if manifest.get("license_sha256")!=hashlib.sha256(content).hexdigest():
            raise RuntimeError("OSM license checksum mismatch")
        return
    # Retain exact old staging artifacts for safe resume; never distribute them
    # as a new production bundle without the explicit license link and checksum.
    if (not require_distribution and content==LEGACY_LICENSE.encode("utf-8")
        and "license_sha256" not in manifest):
        return
    raise RuntimeError("OSM license notice mismatch")


def read_bundle(folder, now=None, require_distribution=False):
    data = folder/"places.csv"
    manifest_path = folder/"manifest.json"
    if not data.is_file() or not 0<data.stat().st_size<=20_000_000:
        raise RuntimeError("Unexpected prepared CSV size")
    if not manifest_path.is_file() or not 0<manifest_path.stat().st_size<=8192:
        raise RuntimeError("Unexpected manifest size")
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    if manifest.get("parser")!=parser_fingerprint() or manifest.get("license")!="ODbL 1.0":
        raise RuntimeError("Bundle parser or license mismatch")
    if manifest.get("source")!="https://download.geofabrik.de/europe/sweden-latest.osm.pbf":
        raise RuntimeError("Unexpected source")
    if manifest.get("csv_sha256")!=hashlib.sha256(data.read_bytes()).hexdigest():
        raise RuntimeError("Prepared CSV checksum mismatch")
    verify_bundle_license(folder,manifest,require_distribution=require_distribution)
    rows=importer.parse_csv(data)
    if manifest.get("count")!=len(rows):
        raise RuntimeError("Prepared CSV count mismatch")
    build_sql("begin",1,source_hash=manifest.get("source_sha256"),
        source_time=manifest.get("source_timestamp"),expected_count=len(rows))
    stamp=dt.datetime.fromisoformat(manifest["source_timestamp"].replace("Z","+00:00"))
    age=(now or dt.datetime.now(dt.timezone.utc))-stamp
    if age>dt.timedelta(days=14) or age<-dt.timedelta(hours=1):
        raise RuntimeError("Prepared snapshot freshness guard failed")
    return rows,manifest


def generation_state(db):
    return db.single("""
      SELECT c.generation_id AS active, g.source_sha256 AS active_hash,
        to_char(g.source_timestamp AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS"Z"') AS source_time,
        g.validated_at AS activated_at, g.expected_count AS expected_count,
        (SELECT count(*) FROM osm_staging.places WHERE generation_id=c.generation_id) AS places,
        (SELECT count(*) FROM osm_staging.generations) AS generations,
        (SELECT count(*) FROM osm_staging.generations WHERE status='retired') AS retired_count,
        (SELECT count(*) FROM osm_staging.generations WHERE status='building') AS building_count,
        (SELECT source_sha256 FROM osm_staging.generations WHERE status='building' LIMIT 1) AS building_hash,
        (SELECT id FROM osm_staging.generations WHERE status='building' LIMIT 1) AS building_id
      FROM osm_staging.current_generation c JOIN osm_staging.generations g ON g.id=c.generation_id
      WHERE c.singleton AND g.status='active';
    """)


def due_plan(state, now=None):
    now=now or dt.datetime.now(dt.timezone.utc)
    age=now-dt.datetime.fromisoformat(state["source_time"].replace("Z","+00:00"))
    since=now-dt.datetime.fromisoformat(state["activated_at"].replace("Z","+00:00"))
    if int(state["places"])<15000 or int(state["places"])!=int(state["expected_count"]):
        raise RuntimeError("Active OSM index incomplete")
    due=bool(state["building_hash"]) or since>=dt.timedelta(days=7) or age>=dt.timedelta(days=14)
    generations=int(state["generations"])
    retired=int(state["retired_count"])
    building=int(state["building_count"])
    if (generations>3 or building>1 or generations!=1+retired+building
        or bool(building)!=bool(state["building_hash"])):
        raise RuntimeError("Unexpected generation state; no automated rotation")
    rotation_due=due and generations==3 and not building
    if rotation_due and since<dt.timedelta(days=7):
        due=False
    retention="grace" if rotation_due and not due else "rotate" if rotation_due else "keep"
    return {"due":due,"active":state["active"],"active_hash":state["active_hash"],
        "source_time":state["source_time"],"building_hash":state["building_hash"] or "",
        "building_id":state.get("building_id"),
        "retention":retention,"age_days":age.days,"freshness":"critical" if age>=dt.timedelta(days=21)
        else "warning" if age>=dt.timedelta(days=14) else "ok"}


def apply_bundle(db, expected_active, rows, manifest):
    state=generation_state(db)
    if state["active_hash"]==manifest["source_sha256"]:
        if (state["source_time"]!=manifest["source_timestamp"] or int(state["places"])!=len(rows)
            or int(state["expected_count"])!=len(rows)):
            raise RuntimeError("Active source metadata mismatch")
        if state["building_hash"]:
            raise RuntimeError("Unfinished building generation requires review")
        print("Snapshot already active; no writes.",flush=True)
        return
    if int(state["active"])!=expected_active or manifest["source_timestamp"]<=state["source_time"]:
        raise RuntimeError("Active generation changed or snapshot is not newer")
    if state["building_hash"] and state["building_hash"]!=manifest["source_sha256"]:
        raise RuntimeError("Resume requires the exact building source hash")
    # Caller has verified the bundle (or parsed a complete local PBF) before
    # any writes. SQL rechecks freshness, count, pointer and retained backups.
    refresh(db.query,expected_active,rows,manifest["source_sha256"],manifest["source_timestamp"],
        progress=True,rotate_retired=True)
    final=generation_state(db)
    if (final["active_hash"]!=manifest["source_sha256"]
        or final["source_time"]!=manifest["source_timestamp"] or int(final["places"])!=len(rows)
        or int(final["expected_count"])!=len(rows)):
        raise RuntimeError("Final generation verification failed")


def staging_database(action):
    # Use the dedicated project-scoped OSM import token; never the migration PAT.
    # Each request contains exactly one DO statement or one read-only SELECT.
    expected = {
        "GITHUB_REPOSITORY": "emibr678/matrundan",
        "STAGING_SUPABASE_PROJECT_ID": PROJECT,
        "OSM_INDEX_CONFIRMATION": f"{action.upper()}_OSM_STAGING_512",
    }
    for key, value in expected.items():
        if os.environ.get(key) != value:
            raise RuntimeError(f"Safety guard failed: {key}")
    return importer.Database(os.environ.get("OSM_STAGING_IMPORT_ACCESS_TOKEN", ""))


def preflight(db, expected_active):
    row = db.single("""
      SELECT c.generation_id AS active,
        (SELECT count(*) FROM osm_staging.places WHERE generation_id=c.generation_id) AS places
      FROM osm_staging.current_generation c WHERE singleton;
    """)
    if int(row["active"]) != expected_active or int(row["places"]) < 15000:
        raise RuntimeError("Active index changed or incomplete; no writes")
    print("Read-only OSM staging SQL preflight passed", flush=True)


def report(db):
    print(json.dumps(db.single("""
      SELECT (SELECT generation_id FROM osm_staging.current_generation WHERE singleton) AS active,
        (SELECT jsonb_agg(jsonb_build_object('id',id,'status',status,
          'source_timestamp',source_timestamp,'expected_count',expected_count) ORDER BY id)
          FROM osm_staging.generations) AS generations,
        pg_total_relation_size('osm_staging.places') AS places_bytes,
        pg_database_size(current_database()) AS database_bytes;
    """), ensure_ascii=False))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("action", choices=("refresh", "rollback", "prune", "discard"))
    parser.add_argument("--expected-active", type=int)
    parser.add_argument("--target", type=int)
    parser.add_argument("--pbf", type=Path)
    parser.add_argument("--bundle", type=Path)
    parser.add_argument("--prepare-bundle", type=Path)
    parser.add_argument("--due-plan", action="store_true")
    parser.add_argument("--apply", action="store_true", help="Explicitly approved staging only")
    parser.add_argument("--preflight", action="store_true", help="Read-only staging SQL access check")
    args = parser.parse_args()
    if args.due_plan:
        if args.action!="refresh" or args.apply or args.pbf or args.bundle or args.prepare_bundle or args.target:
            parser.error("--due-plan only reads staging state")
        print(json.dumps(due_plan(generation_state(staging_database("refresh")))))
        return
    if args.prepare_bundle:
        if args.action!="refresh" or args.apply or not args.pbf or args.bundle or args.preflight or args.target:
            parser.error("--prepare-bundle only accepts a public PBF")
        print(json.dumps(write_bundle(args.pbf,args.prepare_bundle)))
        return
    if args.expected_active is None or args.expected_active<=0:
        parser.error("--expected-active is required for operations")
    if args.preflight:
        if args.apply or args.pbf or args.bundle:
            parser.error("--preflight is read-only and does not accept --apply or --pbf")
        preflight(staging_database(args.action), args.expected_active)
        return
    db = staging_database(args.action) if args.apply else None
    if db and not args.bundle:
        preflight(db, args.expected_active)
    if args.action == "refresh":
        if bool(args.pbf)==bool(args.bundle) or args.target is not None:
            parser.error("refresh requires exactly one of --pbf or --bundle and no --target")
        if args.bundle:
            rows,manifest=read_bundle(args.bundle)
            digest,timestamp=manifest["source_sha256"],manifest["source_timestamp"]
        else:
            rows,digest,timestamp=prepare(args.pbf)
            manifest={"source_sha256":digest,"source_timestamp":timestamp}
        build_sql("begin", args.expected_active, source_hash=digest,
                  source_time=timestamp, expected_count=len(rows))
        print(json.dumps({"source_sha256": digest, "source_timestamp": timestamp,
                          "rows": len(rows), "apply": args.apply}))
        if db:
            apply_bundle(db,args.expected_active,rows,manifest)
    else:
        if args.pbf or args.bundle:
            parser.error("rollback/prune/discard do not accept source data")
        sql = build_sql(args.action, args.expected_active, args.target)
        if db:
            db.query(sql)
    if db:
        report(db)
    else:
        print("Offline plan only; no database connection or write.")


if __name__ == "__main__":
    main()
