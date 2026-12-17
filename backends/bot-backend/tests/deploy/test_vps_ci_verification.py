"""A key holder needs CI evidence for the same repository, ref, run and SHA."""
import importlib.util
from pathlib import Path

import pytest

MODULE = Path(__file__).resolve().parents[4] / "deploy/vps/verify-ci.py"
spec = importlib.util.spec_from_file_location("verify_ci", MODULE)
verify_ci = importlib.util.module_from_spec(spec)
spec.loader.exec_module(verify_ci)


def test_ci_verification_requires_every_named_job_and_exact_main_commit():
    revision = "a" * 40
    run = {"head_sha": revision, "head_branch": "main", "event": "push", "run_attempt": 2,
           "head_repository": {"full_name": verify_ci.REPO}, "path": ".github/workflows/ci.yml"}
    jobs = [{"name": name, "status": "completed", "conclusion": "success"}
            for name in sorted(verify_ci.REQUIRED_JOBS)]
    verify_ci.check_run(run, jobs, revision, 2)
    with pytest.raises(ValueError, match="missing"):
        verify_ci.check_run(run, jobs[:-1], revision, 2)
    for forged in ({"head_sha": "b" * 40}, {"event": "pull_request"}, {"head_branch": "feature"},
                   {"run_attempt": 1}, {"path": ".github/workflows/other.yml"},
                   {"head_repository": {"full_name": "other/repo"}}):
        with pytest.raises(ValueError, match="does not match"):
            verify_ci.check_run({**run, **forged}, jobs, revision, 2)
