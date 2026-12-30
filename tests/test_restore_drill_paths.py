"""Reproduce restore drill path hazards with disposable sentinel files only."""
from pathlib import Path
import importlib.util
import tempfile
import unittest
from unittest.mock import patch

SCRIPT=Path(__file__).resolve().parents[1]/"scripts/restore_drill.py"
spec=importlib.util.spec_from_file_location("restore_path_fixture",SCRIPT)
drill=importlib.util.module_from_spec(spec)
spec.loader.exec_module(drill)

FIXTURE={"ok":True,"outcome":"PASSED","checks":{},"rpo":{"rpo_ms":0},
         "rto":{"rto_ms":1},"postgres":{"status":"NOT_RUN"}}

class DrillPathTests(unittest.TestCase):
    def setUp(self):
        self.temp=tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root=Path(self.temp.name)
        self.work=self.root/"scratch"
        self.out=self.root/"result.json"
        self.source=self.root/"source.db"

    def test_nonempty_scratch_refused_without_deleting_any_file(self):
        self.work.mkdir()
        sentinel=self.work/"prior-evidence.txt"
        sentinel.write_bytes(b"synthetic sentinel")
        self.source.write_bytes(b"synthetic source")
        result=drill.main(["--workdir",str(self.work),"--out",str(self.out),"--source",str(self.source)])
        self.assertEqual(result,drill.EXIT_USAGE)
        self.assertEqual(sentinel.read_bytes(),b"synthetic sentinel")
        self.assertFalse(self.out.exists())

    def test_source_nested_in_scratch_preserved(self):
        self.work.mkdir()
        source=self.work/"input.db"
        source.write_bytes(b"synthetic source")
        result=drill.main(["--workdir",str(self.work),"--out",str(self.out),"--source",str(source)])
        self.assertEqual(result,drill.EXIT_USAGE)
        self.assertEqual(source.read_bytes(),b"synthetic source")

    def test_existing_evidence_or_source_output_refused_before_drill(self):
        self.source.write_bytes(b"original synthetic source")
        self.out.write_bytes(b"prior synthetic evidence")
        for target in (self.out,self.source):
            with self.subTest(target=target.name),patch.object(drill,"run",return_value=FIXTURE) as run:
                result=drill.main(["--workdir",str(self.work),"--out",str(target),"--source",str(self.source)])
                self.assertEqual(result,drill.EXIT_USAGE)
                run.assert_not_called()
        self.assertEqual(self.source.read_bytes(),b"original synthetic source")
        self.assertEqual(self.out.read_bytes(),b"prior synthetic evidence")

    def test_dangling_output_symlink_refused(self):
        self.out.symlink_to(self.root/"uncreated-target")
        with patch.object(drill,"run",return_value=FIXTURE) as run:
            result=drill.main(["--workdir",str(self.work),"--out",str(self.out)])
            self.assertEqual(result,drill.EXIT_USAGE)
            run.assert_not_called()
        self.assertFalse((self.root/"uncreated-target").exists())

    def test_scratch_symlink_and_preclaimed_directory_refused(self):
        target=self.root/"real-dir"
        target.mkdir()
        self.work.symlink_to(target, target_is_directory=True)
        self.source.write_bytes(b"synthetic source")
        result=drill.main(["--workdir",str(self.work),"--out",str(self.out),"--source",str(self.source)])
        self.assertEqual(result,drill.EXIT_USAGE)
        self.assertEqual(list(target.iterdir()),[])
        self.work.unlink()
        self.work.mkdir()
        drill.prepare_workdir(self.work)
        marker=self.work/".restore-drill-workspace"
        prior=marker.read_bytes()
        with self.assertRaises(drill.DrillPathRefused):
            drill.prepare_workdir(self.work)
        self.assertEqual(marker.read_bytes(),prior)

    def test_missing_source_does_not_create_workspace(self):
        result=drill.main(["--workdir",str(self.work),"--out",str(self.out),"--source",str(self.source)])
        self.assertEqual(result,drill.EXIT_USAGE)
        self.assertFalse(self.work.exists())
        self.assertFalse(self.out.exists())

    def test_source_hardlink_output_refused(self):
        import os
        self.source.write_bytes(b"synthetic source")
        os.link(self.source,self.out)
        with patch.object(drill,"run",return_value=FIXTURE) as run:
            result=drill.main(["--workdir",str(self.work),"--out",str(self.out),"--source",str(self.source)])
            self.assertEqual(result,drill.EXIT_USAGE)
            run.assert_not_called()
        self.assertEqual(self.source.read_bytes(),b"synthetic source")

    def test_secret_refusal_evidence_collision_does_not_mask_refusal(self):
        def refuse(*args,**kwargs):
            self.out.write_bytes(b"concurrent synthetic evidence")
            raise drill.DrillRefused('{"outcome":"REFUSED_SECRET_SCAN"}')
        with patch.object(drill,"run",side_effect=refuse):
            result=drill.main(["--workdir",str(self.work),"--out",str(self.out)])
        self.assertEqual(result,drill.EXIT_SECRET_REFUSED)
        self.assertEqual(self.out.read_bytes(),b"concurrent synthetic evidence")

    def test_existing_empty_scratch_is_not_recursively_deleted(self):
        self.work.mkdir()
        self.source.write_bytes(b"synthetic source")
        with patch.object(drill,"snapshot",side_effect=RuntimeError("stop after path validation")), \
             patch.object(drill.shutil,"rmtree",wraps=drill.shutil.rmtree) as remove:
            with self.assertRaisesRegex(RuntimeError,"stop after path validation"):
                drill.run(self.work,source=self.source)
            remove.assert_not_called()
        self.assertTrue(self.work.is_dir())
        self.assertEqual(self.source.read_bytes(),b"synthetic source")

    def test_output_created_during_run_is_not_overwritten(self):
        def finish(*args,**kwargs):
            self.out.write_bytes(b"concurrent synthetic evidence")
            return FIXTURE
        with patch.object(drill,"run",side_effect=finish):
            result=drill.main(["--workdir",str(self.work),"--out",str(self.out)])
        self.assertEqual(result,drill.EXIT_USAGE)
        self.assertEqual(self.out.read_bytes(),b"concurrent synthetic evidence")

    def test_fresh_output_in_scratch_is_written_only_after_run(self):
        out=self.work/"subdir"/"result.json"
        def finish(*args,**kwargs):
            self.assertFalse(self.work.exists())
            self.work.mkdir()
            return FIXTURE
        with patch.object(drill,"run",side_effect=finish):
            result=drill.main(["--workdir",str(self.work),"--out",str(out)])
        self.assertEqual(result,drill.EXIT_OK)
        self.assertTrue(out.is_file())

if __name__=="__main__":
    unittest.main()
