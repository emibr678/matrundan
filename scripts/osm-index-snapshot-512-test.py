#!/usr/bin/env python3
"""Offline fault injection; no network, real credentials or database writes."""
import datetime as dt
import hashlib
import io
import zipfile
import importlib.util
import json
from pathlib import Path
import tempfile
from types import SimpleNamespace
import unittest
from unittest.mock import patch, Mock
import urllib.error
import urllib.parse

root=Path(__file__).resolve().parents[1]
spec=importlib.util.spec_from_file_location("snapshot",root/"scripts/osm-index-snapshot-512.py")
assert spec and spec.loader
s=importlib.util.module_from_spec(spec)
spec.loader.exec_module(s)
m=s.maintenance
spec_dist=importlib.util.spec_from_file_location("distribution",root/"scripts/osm-index-distribution-529.py")
assert spec_dist and spec_dist.loader
d=importlib.util.module_from_spec(spec_dist)
spec_dist.loader.exec_module(d)
NOW=dt.datetime(2026,11,30,12,tzinfo=dt.timezone.utc)


def state(**overrides):
    data=dict(active=2,active_hash="a"*64,source_time="2026-11-29T21:21:19Z",
        activated_at="2026-11-30T11:43:38+00:00",expected_count=21957,places=21957,
        generations=2,retired_count=1,building_count=0,building_hash=None)
    data.update(overrides)
    data["building_id"]=3 if data["building_hash"] else None
    return data


class Contracts(unittest.TestCase):
    def test_due_and_retention(self):
        self.assertFalse(m.due_plan(state(),NOW)["due"])
        self.assertTrue(m.due_plan(state(),NOW+dt.timedelta(days=7))["due"])
        self.assertTrue(m.due_plan(state(building_hash="b"*64,generations=3,building_count=1),NOW)["due"])
        full=state(generations=3,retired_count=2)
        self.assertTrue(m.due_plan(full,NOW+dt.timedelta(days=7))["due"])
        self.assertEqual(m.due_plan(full,NOW+dt.timedelta(days=7))["retention"],"rotate")
        grace=state(generations=3,retired_count=2,source_time="2026-11-10T12:00:00Z")
        self.assertFalse(m.due_plan(grace,NOW)["due"])
        self.assertEqual(m.due_plan(grace,NOW)["retention"],"grace")
        with self.assertRaisesRegex(RuntimeError,"Unexpected generation state"):
            m.due_plan(state(generations=4,retired_count=3),NOW)
        self.assertEqual(m.due_plan(state(),NOW+dt.timedelta(days=22))["freshness"],"critical")
        with self.assertRaisesRegex(RuntimeError,"incomplete"):
            m.due_plan(state(places=10),NOW)

    def test_active_noop_and_building_guard(self):
        db=Mock()
        db.single.return_value=state()
        rows=[None]*21957
        manifest=dict(source_sha256="a"*64,source_timestamp="2026-11-29T21:21:19Z")
        m.apply_bundle(db,1,rows,manifest)
        db.query.assert_not_called()
        db.single.return_value=state(building_hash="b"*64,generations=3,building_count=1)
        with self.assertRaisesRegex(RuntimeError,"exact building"):
            m.apply_bundle(db,2,rows,dict(source_sha256="c"*64,source_timestamp="2026-11-30T11:00:00Z"))
        db.query.assert_not_called()

    def test_download_resume_requires_matching_validator(self):
        for changed in (False,True):
            with tempfile.TemporaryDirectory() as work:
                path=Path(work)/"source.pbf"
                observed=[]
                tag=('"v1"',6)
                next_tag=('"v2"',6) if changed else tag
                validators=iter([tag,next_tag,next_tag])
                def execute(args,**kw):
                    resume="--continue-at" in args
                    observed.append(resume)
                    if len(observed)==1:
                        path.write_bytes(b"abc")
                        return SimpleNamespace(returncode=28,stdout="200")
                    if resume:
                        with path.open("ab") as out:
                            out.write(b"def")
                    else:
                        self.assertFalse(path.exists())
                        path.write_bytes(b"xyzxyz")
                    return SimpleNamespace(returncode=0,stdout="206" if resume else "200")
                s.download(path,lambda:next(validators),execute,lambda _:None)
                self.assertEqual(observed,[False,not changed])
                self.assertEqual(path.read_bytes(),b"xyzxyz" if changed else b"abcdef")

    def test_download_exhaustion_and_permanent(self):
        with tempfile.TemporaryDirectory() as work:
            path=Path(work)/"source.pbf"
            for status,code,attempts in (("000",7,3),("403",22,1)):
                execute=Mock(return_value=SimpleNamespace(returncode=code,stdout=status))
                with self.assertRaises(RuntimeError):
                    s.download(path,lambda:None,execute,lambda _:None)
                self.assertEqual(execute.call_count,attempts)

    def test_artifact_selection_isolated_and_exact(self):
        repo="emibr678/matrundan"
        plan=m.due_plan(state(building_hash="b"*64,generations=3,building_count=1),NOW)
        manifest=dict(source_timestamp="2026-11-30T11:00:00Z",source_sha256="b"*64,parser=m.parser_fingerprint())
        valid=s.artifact_name(manifest)
        wrong=s.artifact_name(dict(manifest,source_sha256="c"*64))
        run=dict(id=42,head_repository={"full_name":repo},head_branch="main",event="schedule",status="completed")
        results=[dict(run,id=41,head_branch="other"),dict(run,id=40,head_repository={"full_name":"fork/repo"}),run]
        def artifacts(run_id):
            self.assertEqual(run_id,42)
            return [{"name":valid,"expired":True},{"name":wrong,"expired":False},{"name":valid,"expired":False}]
        self.assertEqual(s.select_artifact(plan,results,artifacts,repo,"main",99,NOW),(42,valid))
        self.assertIsNone(s.select_artifact(plan,results,lambda _:[{"name":wrong,"expired":False}],repo,"main",99,NOW))

    def test_missing_building_artifact_reports_explicit_recovery(self):
        plan=m.due_plan(state(building_hash="b"*64,generations=3,building_count=1),NOW)
        with tempfile.TemporaryDirectory() as work:
            summary=Path(work)/"summary"
            with patch.dict("os.environ",{"GITHUB_STEP_SUMMARY":str(summary)}):
                message=s.missing_building_artifact(plan)
            self.assertIn("generation 3 cannot resume",message)
            self.assertIn("Active generation 2 is unchanged",message)
            self.assertIn("expected_active=2, target=3",message)
            self.assertIn("DISCARD_OSM_STAGING_512",message)
            self.assertEqual(summary.read_text().strip(),message)

    def test_tampered_bundle_rejected_before_parse(self):
        with tempfile.TemporaryDirectory() as work:
            folder=Path(work)
            (folder/"places.csv").write_text("tampered",encoding="utf-8")
            (folder/"manifest.json").write_text(json.dumps(dict(parser=m.parser_fingerprint(),
                license="ODbL 1.0",source=s.URL,csv_sha256="a"*64)),encoding="utf-8")
            with self.assertRaisesRegex(RuntimeError,"checksum"):
                m.read_bundle(folder,NOW)

    def test_license_notice_is_bound_to_distribution_manifest(self):
        with tempfile.TemporaryDirectory() as work:
            folder=Path(work)
            notice=folder/"LICENSE.txt"
            manifest=dict(attribution=m.ATTRIBUTION,license="ODbL 1.0")
            with self.assertRaisesRegex(RuntimeError,"license notice"):
                m.verify_bundle_license(folder,manifest)
            notice.write_bytes(m.LEGACY_LICENSE.encode("utf-8"))
            m.verify_bundle_license(folder,manifest)
            with self.assertRaisesRegex(RuntimeError,"license notice"):
                m.verify_bundle_license(folder,manifest,require_distribution=True)
            content=m.DISTRIBUTION_LICENSE.encode("utf-8")
            notice.write_bytes(content)
            with self.assertRaisesRegex(RuntimeError,"license checksum"):
                m.verify_bundle_license(folder,manifest,require_distribution=True)
            manifest["license_sha256"]=hashlib.sha256(content).hexdigest()
            m.verify_bundle_license(folder,manifest,require_distribution=True)
            notice.write_bytes(content+b"tampered")
            with self.assertRaisesRegex(RuntimeError,"license notice"):
                m.verify_bundle_license(folder,manifest,require_distribution=True)
            notice.write_bytes(content)
            with self.assertRaisesRegex(RuntimeError,"attribution"):
                m.verify_bundle_license(folder,dict(manifest,attribution="Other"))

    def test_public_distribution_is_exact_and_immutable(self):
        rows=[{"osm_type":"node","osm_id":i,"name":f"Fixture {i}","amenity":"restaurant",
            "shop":"","cuisine_raw":"pasta","source_tags":{"cuisine":"pasta"},
            "geometry_json":{"type":"Point","coordinates":[18.0,59.3]}} for i in range(1,18001)]
        with tempfile.TemporaryDirectory() as work:
            folder=Path(work)
            # Fix the clock and parser output: no network or private database.
            with patch.object(m,"prepare",return_value=(rows,"a"*64,"2026-11-29T21:21:19Z")):
                manifest=m.write_bundle(folder/"fixture.pbf",folder)
            with patch.object(d.maintenance,"read_bundle",
                wraps=lambda folder,now=None,require_distribution=False:
                    m.read_bundle(folder,now or NOW,require_distribution=require_distribution)):
                archive=d.build_archive(folder)
                self.assertEqual(archive,d.build_archive(folder))
            digest=d.sha256(archive)
            repo="emibr678/osm-only-fixture"
            metadata_url,asset_url,tag=d.release_urls(repo,digest)
            release=dict(immutable=True,draft=False,prerelease=False,tag_name=tag,assets=[
                dict(name="osm-bundle.zip",browser_download_url=asset_url,
                    digest="sha256:"+digest,size=len(archive))])
            def fetch(url,limit,hosts):
                self.assertIn(urllib.parse.urlsplit(url).hostname,hosts)
                return json.dumps(release).encode() if url==metadata_url else archive
            observed,observed_manifest,url=d.verify_release(repo,digest,fetch,NOW)
            self.assertEqual(observed,rows)
            self.assertEqual(observed_manifest,manifest)
            self.assertEqual(url,asset_url)
            release["immutable"]=False
            with self.assertRaisesRegex(RuntimeError,"immutable"):
                d.verify_release(repo,digest,fetch,NOW)
            release["immutable"]=True
            release["assets"][0]["digest"]="sha256:"+"b"*64
            with self.assertRaisesRegex(RuntimeError,"metadata"):
                d.verify_release(repo,digest,fetch,NOW)
            with self.assertRaisesRegex(RuntimeError,"checksum"):
                d.read_archive(archive,"b"*64,NOW)
            with self.assertRaisesRegex(RuntimeError,"separate approved"):
                d.release_urls("emibr678/matrundan",digest)
            stream=io.BytesIO()
            with zipfile.ZipFile(stream,"w") as z:
                z.writestr("../private.txt","not allowed")
            bad=stream.getvalue()
            with self.assertRaisesRegex(RuntimeError,"three OSM-only"):
                d.read_archive(bad,d.sha256(bad),NOW)
            with self.assertRaisesRegex(RuntimeError,"download host"):
                d.check_url("https://example.invalid/",{"github.com"})

    def test_retry_after_and_forbidden(self):
        self.assertGreaterEqual(m.importer.retry_delay(0,"45"),45)
        with self.assertRaisesRegex(RuntimeError,"retry budget"):
            m.importer.retry_delay(0,"900")
        db=m.importer.Database("synthetic")
        error=urllib.error.HTTPError(db.url,403,"forbidden",{},None)
        with patch.object(m.importer.urllib.request,"urlopen",side_effect=error) as call:
            with self.assertRaisesRegex(RuntimeError,"HTTP 403"):
                db.query("SELECT 1")
            self.assertEqual(call.call_count,1)
        rate=urllib.error.HTTPError(db.url,429,"limit",{"Retry-After":"45"},None)
        with patch.object(m.importer.urllib.request,"urlopen",side_effect=rate) as call, \
             patch.object(m.importer.time,"sleep") as pause:
            with self.assertRaisesRegex(RuntimeError,"HTTP 429"):
                db.query("SELECT 1")
            self.assertEqual(call.call_count,5)
            self.assertEqual(pause.call_count,4)
            self.assertTrue(all(x.args[0]>=45 for x in pause.call_args_list))


if __name__=="__main__":
    unittest.main()
