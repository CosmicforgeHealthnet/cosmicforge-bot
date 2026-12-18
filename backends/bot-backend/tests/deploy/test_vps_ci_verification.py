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
    with pytest.raises(ValueError, match="not active"):
        verify_ci.check_run(run, jobs, revision, 2)
    jobs.insert(0, {"name": "Deploy tested main revision to VPS", "status": "in_progress",
                    "conclusion": None, "run_attempt": 2})
    verify_ci.check_run(run, jobs, revision, 2)
    with pytest.raises(ValueError, match="missing"):
        verify_ci.check_run(run, jobs[:-1], revision, 2)
    for forged in ({"head_sha": "b" * 40}, {"event": "pull_request"}, {"head_branch": "feature"},
                   {"run_attempt": 1}, {"path": ".github/workflows/other.yml"},
                   {"head_repository": {"full_name": "other/repo"}}):
        with pytest.raises(ValueError, match="does not match"):
            verify_ci.check_run({**run, **forged}, jobs, revision, 2)


@pytest.mark.parametrize("failure", ["wrong_sha", "wrong_repository", "automatic_alias", "superseded",
                                     "failed_admin_build", "unprotected", None])
def test_portal_release_is_pinned_and_staged_before_promotion(monkeypatch, failure):
    spec = importlib.util.spec_from_file_location("publish_portals", MODULE.with_name("publish_portals.py"))
    portals = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(portals)
    sha = "a" * 40
    staged, promoted, ready = {}, [], []
    branches = iter([sha, "b" * 40 if failure == "superseded" else sha])
    monkeypatch.setenv("GH_TOKEN", "test")
    monkeypatch.setattr(portals, "check_gateway", lambda: None)
    monkeypatch.setattr(portals, "request", lambda *_: {"commit": {"sha": next(branches)},
                                                        "protected": failure != "unprotected"})

    def api(path, body=None):
        for name, (project, domain) in portals.PORTALS.items():
            if path == f"/v9/projects/{project}":
                return {"id": project, "accountId": portals.TEAM, "autoAssignCustomDomains": failure == "automatic_alias",
                        "link": {"type": "github", "productionBranch": "main",
                                 "repoId": 99 if failure == "wrong_repository" else portals.REPO_ID},
                        "name": f"cosmicforge-bot-{name}", "rootDirectory": f"frontends/{name}-frontend"}
            if path.startswith("/v13/deployments?") and body["project"] == project:
                assert body["gitSource"]["sha"] == sha
                staged[project] = body["gitSource"]
                return {"id": name}
            if path.startswith(f"/v13/deployments/{name}?"):
                assert len(staged) == 2
                ready.append(name)
                return {"projectId": project, "target": "production", "autoAssignCustomDomains": False,
                        "gitSource": {**staged[project], "sha": "c" * 40 if failure == "wrong_sha" else sha},
                        "readyState": "ERROR" if failure == "failed_admin_build" and name == "admin" else "READY"}
            if path == f"/v10/projects/{project}/promote/{name}":
                assert len(ready) == 2
                promoted.append(name)
                return {}
            if path == f"/v13/deployments/{domain}":
                assert name in promoted
                return {"id": name, "readyState": "READY"}
        pytest.fail(path)

    monkeypatch.setattr(portals, "vercel", api)
    if failure:
        with pytest.raises(RuntimeError):
            portals.publish(sha)
        assert not promoted
    else:
        portals.publish(sha)
        assert promoted == ["user", "admin"]
