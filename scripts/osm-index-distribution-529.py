#!/usr/bin/env python3
"""Build and verify a strictly OSM-only immutable public distribution bundle.

No credentials, repository creation, release upload or database writes. The
production importer must verify the public release again before using it.
"""
import argparse
import hashlib
import importlib.util
import io
import json
from pathlib import Path
import re
import tempfile
import urllib.parse
import urllib.request
import zipfile

ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location("osm_maintenance",ROOT/"scripts/osm-index-maintenance-512.py")
assert spec and spec.loader
maintenance = importlib.util.module_from_spec(spec)
spec.loader.exec_module(maintenance)
FILES = {"places.csv":20_000_000,"manifest.json":8192,"LICENSE.txt":8192}
MAX_ARCHIVE = 20_100_000
DIGEST = re.compile(r"[0-9a-f]{64}")
REPO = re.compile(r"emibr678/[a-zA-Z0-9][a-zA-Z0-9._-]{0,99}")


def sha256(data):
    return hashlib.sha256(data).hexdigest()


def build_archive(folder):
    maintenance.read_bundle(folder,require_distribution=True)
    stream=io.BytesIO()
    with zipfile.ZipFile(stream,"w",compression=zipfile.ZIP_DEFLATED) as archive:
        for name in sorted(FILES):
            info=zipfile.ZipInfo(name,date_time=(1980,1,1,0,0,0))
            info.compress_type=zipfile.ZIP_DEFLATED
            info.external_attr=0o100644<<16
            archive.writestr(info,(folder/name).read_bytes())
    data=stream.getvalue()
    if not 0<len(data)<=MAX_ARCHIVE:
        raise RuntimeError("Unexpected OSM archive size")
    return data


def read_archive(data, expected_digest, now=None):
    if not DIGEST.fullmatch(expected_digest or "") or not 0<len(data)<=MAX_ARCHIVE:
        raise RuntimeError("Invalid distribution checksum or archive size")
    if sha256(data)!=expected_digest:
        raise RuntimeError("Public OSM archive checksum mismatch")
    with zipfile.ZipFile(io.BytesIO(data)) as archive:
        entries=archive.infolist()
        if len(entries)!=len(FILES) or {e.filename for e in entries}!=set(FILES):
            raise RuntimeError("Distribution must contain exactly the three OSM-only files")
        with tempfile.TemporaryDirectory(prefix="osm-public-529-") as work:
            folder=Path(work)
            for entry in entries:
                if (entry.is_dir() or entry.flag_bits & 1
                    or entry.compress_type not in (zipfile.ZIP_STORED,zipfile.ZIP_DEFLATED)
                    or not 0<entry.file_size<=FILES[entry.filename]):
                    raise RuntimeError("Unsafe or oversized OSM distribution entry")
                # Never extract arbitrary paths or links from the archive.
                (folder/entry.filename).write_bytes(archive.read(entry))
            return maintenance.read_bundle(folder,now,require_distribution=True)


def release_urls(repo, digest):
    if not REPO.fullmatch(repo or "") or repo.lower()=="emibr678/matrundan":
        raise RuntimeError("A separate approved OSM-only distribution repository is required")
    if not DIGEST.fullmatch(digest or ""):
        raise RuntimeError("Invalid distribution SHA-256")
    tag="osm-"+digest
    return (f"https://api.github.com/repos/{repo}/releases/tags/{tag}",
            f"https://github.com/{repo}/releases/download/{tag}/osm-bundle.zip",tag)


def check_url(url, hosts):
    parsed=urllib.parse.urlsplit(url)
    if (parsed.scheme!="https" or parsed.hostname not in hosts or parsed.username
        or parsed.password or parsed.port not in (None,443)):
        raise RuntimeError("Unexpected distribution download host")


class PublicRedirect(urllib.request.HTTPRedirectHandler):
    def __init__(self, hosts):
        self.hosts=hosts

    def redirect_request(self, req, fp, code, msg, headers, newurl):
        check_url(newurl,self.hosts)
        return super().redirect_request(req,fp,code,msg,headers,newurl)


def fetch_public(url, limit, hosts):
    check_url(url,hosts)
    opener=urllib.request.build_opener(PublicRedirect(hosts))
    request=urllib.request.Request(url,headers={"User-Agent":"Matrundan-OSM-distribution",
        "Accept":"application/vnd.github+json" if hosts=={"api.github.com"} else "application/octet-stream"})
    with opener.open(request,timeout=30) as response:
        check_url(response.geturl(),hosts)
        data=response.read(limit+1)
    if not 0<len(data)<=limit:
        raise RuntimeError("Public distribution response size outside bounds")
    return data


def verify_release(repo, digest, get_bytes=fetch_public, now=None):
    metadata_url, asset_url, tag=release_urls(repo,digest)
    release=json.loads(get_bytes(metadata_url,1_000_000,{"api.github.com"}))
    if (not isinstance(release,dict) or release.get("immutable") is not True
        or release.get("draft") is not False or release.get("prerelease") is not False
        or release.get("tag_name")!=tag):
        raise RuntimeError("OSM release must be public, final and immutable")
    assets=release.get("assets")
    if not isinstance(assets,list) or len(assets)!=1:
        raise RuntimeError("OSM release must contain one distribution asset")
    asset=assets[0]
    if (not isinstance(asset,dict) or asset.get("name")!="osm-bundle.zip"
        or asset.get("browser_download_url")!=asset_url
        or asset.get("digest")!="sha256:"+digest
        or type(asset.get("size")) is not int or not 0<asset["size"]<=MAX_ARCHIVE):
        raise RuntimeError("OSM release asset metadata mismatch")
    data=get_bytes(asset_url,MAX_ARCHIVE,{"github.com","release-assets.githubusercontent.com",
        "objects.githubusercontent.com"})
    if len(data)!=asset["size"]:
        raise RuntimeError("Public OSM archive size mismatch")
    rows,manifest=read_archive(data,digest,now)
    return rows,manifest,asset_url


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    sub=parser.add_subparsers(dest="action",required=True)
    pack=sub.add_parser("pack")
    pack.add_argument("--folder",type=Path,required=True)
    pack.add_argument("--output",type=Path,required=True)
    verify=sub.add_parser("verify")
    verify.add_argument("--repo",required=True)
    verify.add_argument("--sha256",required=True)
    args=parser.parse_args()
    if args.action=="pack":
        if args.output.exists() or args.output.name!="osm-bundle.zip":
            parser.error("Output must be a new osm-bundle.zip")
        data=build_archive(args.folder)
        args.output.write_bytes(data)
        print(json.dumps({"archive_sha256":sha256(data),"bytes":len(data)}))
    else:
        _,manifest,url=verify_release(args.repo,args.sha256)
        print(json.dumps({"archive_sha256":args.sha256,"url":url,"manifest":manifest}))


if __name__=="__main__":
    main()
