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


def build_sql(action, expected_active, target=None, rows=None, source_hash=None, source_time=None):
    if action not in ("refresh", "rollback", "prune"):
        raise ValueError("Unknown action")
    if type(expected_active) is not int or expected_active <= 0:
        raise ValueError("Invalid expected active generation")
    if action == "refresh":
        if target is not None or not rows or not re.fullmatch(r"[0-9a-f]{64}", source_hash or ""):
            raise ValueError("Invalid refresh arguments")
        if not re.fullmatch(r"20[0-9]{2}-[0-9]{2}-[0-9]{2}T[0-9:]{8}Z", source_time or ""):
            raise ValueError("Invalid source timestamp")
        dt.datetime.fromisoformat(source_time.replace("Z", "+00:00"))
    elif type(target) is not int or target <= 0 or target == expected_active:
        raise ValueError("Invalid retained generation")
    hash_sql = f"'{source_hash}'" if action == "refresh" else "NULL"
    time_sql = f"'{source_time}'::timestamptz" if action == "refresh" else "NULL"
    count = len(rows) if action == "refresh" else "NULL"
    parts = [
        "BEGIN; SET LOCAL search_path=pg_catalog; SET LOCAL lock_timeout='15s'; "
        "SET LOCAL statement_timeout='10min';",
        "CREATE TEMP TABLE osm_maintenance_config(action text, expected_active bigint, "
        "target bigint, source_hash text, source_time timestamptz, expected_count integer) "
        "ON COMMIT DROP;",
        f"INSERT INTO pg_temp.osm_maintenance_config VALUES ('{action}',{expected_active},"
        f"{target if target is not None else 'NULL'},{hash_sql},{time_sql},{count});",
        "CREATE TEMP TABLE osm_maintenance_payload(encoded text) ON COMMIT DROP;",
    ]
    if action == "refresh":
        parts.append("COPY pg_temp.osm_maintenance_payload FROM STDIN;")
        for start in range(0, len(rows), 175):
            data = json.dumps(rows[start:start+175], ensure_ascii=False, separators=(",", ":"))
            parts.append(base64.b64encode(data.encode("utf-8")).decode("ascii"))
        parts.append(r"\.")
    parts.extend([SQL.read_text(encoding="utf-8"), "COMMIT;"])
    return "\n".join(parts) + "\n"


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


def execute_staging(sql, action):
    # The direct staging connection must be configured separately and verified.
    # No connection string, host override, service file or production credential
    # is accepted. TLS verifies the exact staging hostname.
    expected = {
        "GITHUB_REPOSITORY": "emibr678/matrundan",
        "STAGING_SUPABASE_PROJECT_ID": PROJECT,
        "OSM_INDEX_CONFIRMATION": f"{action.upper()}_OSM_STAGING_512",
    }
    for key, value in expected.items():
        if os.environ.get(key) != value:
            raise RuntimeError(f"Safety guard failed: {key}")
    if not os.environ.get("PGPASSWORD") or not os.environ.get("PGSSLROOTCERT"):
        raise RuntimeError("Dedicated staging connection/TLS root not configured")
    env = {k: os.environ[k] for k in ("PATH", "PGPASSWORD", "PGSSLROOTCERT") if k in os.environ}
    env["PGCONNECT_TIMEOUT"] = "10"
    conn = f"host=db.{PROJECT}.supabase.co port=5432 dbname=postgres user=postgres sslmode=verify-full"
    subprocess.run(["psql", "-X", "-w", "-v", "ON_ERROR_STOP=1", "-d", conn],
        input=sql, text=True, env=env, check=True, timeout=900)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("action", choices=("refresh", "rollback", "prune"))
    parser.add_argument("--expected-active", type=int, required=True)
    parser.add_argument("--target", type=int)
    parser.add_argument("--pbf", type=Path)
    parser.add_argument("--apply", action="store_true", help="Explicitly approved staging only")
    args = parser.parse_args()
    if args.action == "refresh":
        if not args.pbf or args.target is not None:
            parser.error("refresh requires --pbf and no --target")
        rows, digest, timestamp = prepare(args.pbf)
        sql = build_sql(args.action, args.expected_active, rows=rows,
                        source_hash=digest, source_time=timestamp)
        print(json.dumps({"source_sha256": digest, "source_timestamp": timestamp,
                          "rows": len(rows), "sql_bytes": len(sql.encode("utf-8")),
                          "apply": args.apply}))
    else:
        if args.pbf:
            parser.error("rollback/prune do not accept a PBF")
        sql = build_sql(args.action, args.expected_active, args.target)
    if args.apply:
        execute_staging(sql, args.action)
    else:
        print("Offline plan only; no database connection or write.")


if __name__ == "__main__":
    main()
