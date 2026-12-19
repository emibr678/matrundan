#!/usr/bin/env python3
"""Offline fault injection; no network, real credentials or database writes."""
import datetime as dt
import hashlib
import importlib.util
import json
from pathlib import Path
import tempfile
from types import SimpleNamespace
import unittest
from unittest.mock import patch, Mock
import urllib.error

root=Path(__file__).resolve().parents[1]
spec=importlib.util.spec_from_file_location("snapshot",root/"scripts/osm-index-snapshot-512.py")
assert spec and spec.loader
s=importlib.util.module_from_spec(spec)
spec.loader.exec_module(s)
m=s.maintenance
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

    def test_bootstrap_artifact_can_resume_exact_production_source(self):
        manifest=dict(source_timestamp="2026-11-29T21:21:19Z",source_sha256="b"*64,
                      parser=m.parser_fingerprint())
        valid=s.artifact_name(manifest)
        repo="emibr678/matrundan"
        plan=dict(source_time="",active_hash="",building_hash="b"*64,active=0,building_id=1)
        results=[dict(id=42,head_branch="main",head_repository=dict(full_name=repo),
                      event="workflow_dispatch",status="completed")]
        artifacts=lambda _: [{"name":valid,"expired":False}]
        self.assertEqual(s.select_artifact(plan,results,artifacts,repo,"main",99,NOW),(42,valid))
        self.assertIsNone(s.select_artifact(dict(plan,building_hash="c"*64),
                          results,artifacts,repo,"main",99,NOW))
        self.assertIn("DISCARD_BOOTSTRAP_OSM_PROD_529",s.missing_building_artifact(plan,True))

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

    def test_license_notice_is_bound_to_snapshot_manifest(self):
        with tempfile.TemporaryDirectory() as work:
            folder=Path(work)
            notice=folder/"LICENSE.txt"
            manifest=dict(attribution=m.ATTRIBUTION,license="ODbL 1.0")
            with self.assertRaisesRegex(RuntimeError,"license notice"):
                m.verify_bundle_license(folder,manifest)
            notice.write_bytes(m.LEGACY_LICENSE.encode("utf-8"))
            m.verify_bundle_license(folder,manifest)
            content=m.CURRENT_LICENSE.encode("utf-8")
            notice.write_bytes(content)
            with self.assertRaisesRegex(RuntimeError,"license checksum"):
                m.verify_bundle_license(folder,manifest)
            manifest["license_sha256"]=hashlib.sha256(content).hexdigest()
            m.verify_bundle_license(folder,manifest)
            notice.write_bytes(content+b"tampered")
            with self.assertRaisesRegex(RuntimeError,"license notice"):
                m.verify_bundle_license(folder,manifest)
            notice.write_bytes(content)
            with self.assertRaisesRegex(RuntimeError,"attribution"):
                m.verify_bundle_license(folder,dict(manifest,attribution="Other"))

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
