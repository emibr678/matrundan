#!/usr/bin/env python3
"""Bounded, operator-triggered OSM refresh, rollback and retention (#512).

Default: offline preparation only. No database connection without --apply.
No public/canonical/group writes. No scheduled live writes. A new snapshot is
derived from the supplied Geofabrik PBF using the existing OSM-only parser.
"""
from __future__ import annotations

import argparse
import base64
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
SQL = ROOT / "scripts/osm-index-maintenance-512.sql"
IMPORTER = ROOT / "scripts/diagnostics/osm-staging-upload-516.py"
spec = importlib.util.spec_from_file_location("osm_importer_516", IMPORTER)
assert spec is not None and spec.loader is not None
importer = importlib.util.module_from_spec(spec)
spec.loader.exec_module(importer)


def build_sql(action, expected_active, target=None, rows=None, source_hash=None,
              source_time=None, expected_count=None):
    if action not in ("begin", "append", "finish", "rollback", "prune", "discard"):
        raise ValueError("Unknown action")
    if type(expected_active) is not int or expected_active <= 0:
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
               source_hash=source_hash, source_time=source_time, expected_count=expected_count)
    return SQL.read_text(encoding="utf-8").replace("__CONFIG__", encode(cfg)).replace(
        "__PAYLOAD__", encode(rows or []))


def refresh(query, expected_active, rows, digest, timestamp, progress=False):
    scope = dict(source_hash=digest, source_time=timestamp, expected_count=len(rows))
    query(build_sql("begin", expected_active, **scope))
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
    parser.add_argument("--expected-active", type=int, required=True)
    parser.add_argument("--target", type=int)
    parser.add_argument("--pbf", type=Path)
    parser.add_argument("--apply", action="store_true", help="Explicitly approved staging only")
    parser.add_argument("--preflight", action="store_true", help="Read-only staging SQL access check")
    args = parser.parse_args()
    if args.preflight:
        if args.apply or args.pbf:
            parser.error("--preflight is read-only and does not accept --apply or --pbf")
        preflight(staging_database(args.action), args.expected_active)
        return
    db = staging_database(args.action) if args.apply else None
    if db:
        preflight(db, args.expected_active)
    if args.action == "refresh":
        if not args.pbf or args.target is not None:
            parser.error("refresh requires --pbf and no --target")
        rows, digest, timestamp = prepare(args.pbf)
        build_sql("begin", args.expected_active, source_hash=digest,
                  source_time=timestamp, expected_count=len(rows))
        print(json.dumps({"source_sha256": digest, "source_timestamp": timestamp,
                          "rows": len(rows), "apply": args.apply}))
        if db:
            refresh(db.query, args.expected_active, rows, digest, timestamp, progress=True)
    else:
        if args.pbf:
            parser.error("rollback/prune do not accept a PBF")
        sql = build_sql(args.action, args.expected_active, args.target)
        if db:
            db.query(sql)
    if db:
        report(db)
    else:
        print("Offline plan only; no database connection or write.")


if __name__ == "__main__":
    main()
