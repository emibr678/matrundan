#!/usr/bin/env python3
"""Public OSM source acquisition and trusted Actions artifact selection (#512).
Never receives staging credentials. Never writes to a database.
"""
import argparse
import datetime as dt
import importlib.util
import json
import os
from pathlib import Path
import random
import re
import subprocess
import time
import urllib.error
import urllib.parse
import urllib.request

URL="https://download.geofabrik.de/europe/sweden-latest.osm.pbf"
MAX_BYTES=1_300_000_000
ROOT=Path(__file__).resolve().parents[1]
spec=importlib.util.spec_from_file_location("maintenance",ROOT/"scripts/osm-index-maintenance-512.py")
assert spec and spec.loader
maintenance=importlib.util.module_from_spec(spec)
spec.loader.exec_module(maintenance)


def validator():
    """Only a strong ETag and known length authorize a Range resume."""
    try:
        req=urllib.request.Request(URL,method="HEAD")
        with urllib.request.urlopen(req,timeout=30) as response:
            tag=response.headers.get("ETag","")
            size=int(response.headers.get("Content-Length","0"))
            if re.fullmatch(r'"[^"\r\n]+"',tag) and 0<size<=MAX_BYTES:
                return tag,size
    except (OSError,ValueError,urllib.error.URLError):
        pass
    return None


def download(path, get_validator=validator, execute=subprocess.run, sleep=time.sleep):
    path.parent.mkdir(parents=True,exist_ok=True)
    path.unlink(missing_ok=True)
    previous=None
    for attempt in range(3):
        current=get_validator()
        resume=bool(current and current==previous and path.exists()
                    and 0<path.stat().st_size<current[1])
        if not resume:
            path.unlink(missing_ok=True)
        args=["curl","--fail","--location","--silent","--show-error",
              "--proto","=https","--proto-redir","=https","--retry","0",
              "--connect-timeout","30","--max-time","700","--max-filesize",str(MAX_BYTES),
              "--write-out","%{http_code}","--output",str(path)]
        if current:
            args.extend(["--header","If-Match: "+current[0]])
        if resume:
            args.extend(["--continue-at","-"])
        result=execute(args+[URL],capture_output=True,text=True,check=False)
        status=result.stdout.strip()
        complete=(result.returncode==0 and path.is_file() and 0<path.stat().st_size<=MAX_BYTES
                  and (not current or path.stat().st_size==current[1])
                  and (not resume or status=="206"))
        if complete and (not current or get_validator()==current):
            return
        if status.isdigit() and int(status) in range(400,500) and status not in ("408","412","416","429"):
            raise RuntimeError("Permanent Geofabrik HTTP failure "+status)
        if status in ("412","416") or result.returncode==33 or (complete and current):
            path.unlink(missing_ok=True)
            current=None
        previous=current
        print(f"Geofabrik attempt {attempt+1}/3 failed (curl {result.returncode}, HTTP {status}); "
              "only matching strong validator permits resume",flush=True)
        if attempt<2:
            sleep((15 if attempt==0 else 45)+random.uniform(0,5))
    raise RuntimeError("Geofabrik download attempts exhausted; active index unchanged")


def api(path):
    token=os.environ["GH_TOKEN"]
    req=urllib.request.Request("https://api.github.com"+path,headers={
        "Authorization":"Bearer "+token,"Accept":"application/vnd.github+json",
        "X-GitHub-Api-Version":"2022-11-28"})
    with urllib.request.urlopen(req,timeout=30) as response:
        return json.load(response)


def artifact_name(manifest):
    timestamp=manifest["source_timestamp"].replace("-","").replace(":","")
    return "osm-public-snapshot-512-"+timestamp+"-"+manifest["source_sha256"]+"-"+manifest["parser"]


def select_artifact(plan, runs, list_artifacts, repo, branch, current_run, now=None):
    """Only this repo/workflow/ref's prior artifacts; parser and source hash pinned."""
    now=now or dt.datetime.now(dt.timezone.utc)
    pattern=re.compile(r"osm-public-snapshot-512-(20[0-9]{6}T[0-9]{6}Z)-([0-9a-f]{64})-([0-9a-f]{64})")
    candidates=[]
    parser=maintenance.parser_fingerprint()
    for run in runs:
        if (str(run.get("id"))==str(current_run) or run.get("head_branch")!=branch
            or (run.get("head_repository") or {}).get("full_name")!=repo
            or run.get("event") not in ("schedule","workflow_dispatch")
            or run.get("status")!="completed"):
            continue
        for item in list_artifacts(run["id"]):
            match=pattern.fullmatch(item.get("name",""))
            if not match or item.get("expired") or match[3]!=parser:
                continue
            try:
                stamp=dt.datetime.strptime(match[1],"%Y%m%dT%H%M%SZ").replace(tzinfo=dt.timezone.utc)
            except ValueError:
                continue
            if not -dt.timedelta(hours=1)<=now-stamp<=dt.timedelta(days=14):
                continue
            if stamp.strftime("%Y-%m-%dT%H:%M:%SZ")<=plan["source_time"] or match[2]==plan["active_hash"]:
                continue
            if plan["building_hash"] and match[2]!=plan["building_hash"]:
                continue
            candidates.append((stamp,int(run["id"]),item["name"]))
    return max(candidates)[1:] if candidates else None


def find(plan, production=False):
    if not plan["source_time"] and not plan["building_hash"]:
        return None
    repo=os.environ["GITHUB_REPOSITORY"]
    branch=os.environ["GITHUB_REF_NAME"]
    if repo!="emibr678/matrundan":
        raise RuntimeError("Unexpected repository")
    if production and branch!="main":
        raise RuntimeError("Production artifacts must originate on main")
    workflow="osm-index-production-maintenance-529.yml" if production else "osm-index-staging-maintenance-512.yml"
    runs=api(f"/repos/{repo}/actions/workflows/{workflow}/runs?"
             +urllib.parse.urlencode({"branch":branch,"per_page":20}))["workflow_runs"]
    return select_artifact(plan,runs,lambda run:api(f"/repos/{repo}/actions/runs/{run}/artifacts?per_page=100")["artifacts"],
        repo,branch,os.environ["GITHUB_RUN_ID"])


def output(key,value):
    with open(os.environ["GITHUB_OUTPUT"],"a",encoding="utf-8") as file:
        file.write(f"{key}={value}\n")


def missing_building_artifact(plan, production=False):
    action="discard-bootstrap" if production and not plan["active"] else "discard"
    confirmation=action.upper().replace("-","_")+"_OSM_PROD_529" if production else "DISCARD_OSM_STAGING_512"
    extra=f", expected_hash={plan['building_hash']}" if action=="discard-bootstrap" else ""
    message=(f"OSM generation {plan.get('building_id')} cannot resume: no retained, fresh artifact "
             f"matches its source hash {plan['building_hash']}. Active generation {plan['active']} "
             "is unchanged. After operator review and explicit approval, dispatch this workflow "
             f"with action={action}, expected_sha=reviewed workflow commit, "
             f"expected_active={plan['active']}, target={plan.get('building_id')}, "
             f"confirmation={confirmation}{extra}; then retry the import. No automatic discard.")
    summary=os.environ.get("GITHUB_STEP_SUMMARY")
    if summary:
        with open(summary,"a",encoding="utf-8") as file:
            print(message,file=file)
    return message


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("operation",choices=("find","prepare","validate"))
    parser.add_argument("--folder",type=Path)
    parser.add_argument("--pbf",type=Path)
    parser.add_argument("--production",action="store_true")
    args=parser.parse_args()
    plan=json.loads(os.environ["OSM_PLAN"])
    if args.operation=="find":
        selected=find(plan,args.production)
        if selected:
            output("run",selected[0])
            output("name",selected[1])
        elif plan["building_hash"]:
            raise RuntimeError(missing_building_artifact(plan,args.production))
        else:
            output("run","")
            output("name","")
    elif args.operation=="prepare":
        download(args.pbf)
        maintenance.write_bundle(args.pbf,args.folder)
    else:
        _,manifest=maintenance.read_bundle(args.folder)
        if plan["building_hash"] and manifest["source_sha256"]!=plan["building_hash"]:
            raise RuntimeError("Building generation requires exact source")
        if plan["source_time"] and manifest["source_timestamp"]<=plan["source_time"]:
            if (manifest["source_timestamp"]!=plan["source_time"]
                or manifest["source_sha256"]!=plan["active_hash"]):
                raise RuntimeError("Source is not newer")
        output("name",artifact_name(manifest))
        print(json.dumps(manifest),flush=True)


if __name__=="__main__":
    main()
