"""A key holder needs CI evidence for the same repository, ref, run and SHA."""
import importlib.util
import os
import shlex
import subprocess
from pathlib import Path

import pytest

MODULE = Path(__file__).resolve().parents[4] / "deploy/vps/verify-ci.py"
spec = importlib.util.spec_from_file_location("verify_ci", MODULE)
verify_ci = importlib.util.module_from_spec(spec)
spec.loader.exec_module(verify_ci)


def test_ci_verification_requires_every_named_job_and_exact_main_commit():
    revision = "a" * 40
    run = {"id": 123, "status": "in_progress", "repository": {"full_name": verify_ci.REPO},
           "head_sha": revision, "head_branch": "main", "event": "push", "run_attempt": 2,
           "head_repository": {"full_name": verify_ci.REPO}, "path": ".github/workflows/ci.yml"}
    jobs = [{"run_id": 123, "head_sha": revision, "name": name, "status": "completed", "conclusion": "success"}
            for name in sorted(verify_ci.REQUIRED_JOBS)]
    with pytest.raises(ValueError, match="not active"):
        verify_ci.check_run(run, jobs, revision, 2, 123)
    jobs.insert(0, {"run_id": 123, "head_sha": revision, "name": "Deploy tested main revision to VPS",
                    "status": "in_progress",
                    "conclusion": None, "run_attempt": 2})
    verify_ci.check_run(run, jobs, revision, 2, 123)
    with pytest.raises(ValueError, match="missing"):
        verify_ci.check_run(run, jobs[:-1], revision, 2, 123)
    for invalid in ({"run_id": 456}, {"head_sha": "b" * 40}):
        with pytest.raises(ValueError, match="does not match"):
            verify_ci.check_run(run, [{**jobs[0], **invalid}, *jobs[1:]], revision, 2, 123)
    for forged in ({"id": 456}, {"status": "completed"}, {"repository": {"full_name": "other/repo"}},
                   {"head_sha": "b" * 40}, {"event": "pull_request"}, {"head_branch": "feature"},
                   {"run_attempt": 1}, {"path": ".github/workflows/other.yml"},
                   {"head_repository": {"full_name": "other/repo"}}):
        with pytest.raises(ValueError, match="does not match"):
            verify_ci.check_run({**run, **forged}, jobs, revision, 2, 123)


@pytest.mark.parametrize("failure", ["wrong_sha", "wrong_repository", "automatic_alias", "superseded",
                                     "failed_admin_build", "failed_website_build", "wrong_branch",
                                     "wrong_deployment_id", "alias_moved", "unsafe_deployment_policy", None])
def test_portal_release_is_pinned_and_staged_before_promotion(monkeypatch, failure):
    spec = importlib.util.spec_from_file_location("publish_portals", MODULE.with_name("publish_portals.py"))
    portals = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(portals)
    sha = "a" * 40
    staged, promoted, ready = {}, [], []
    branches = iter([sha, "b" * 40 if failure == "superseded" else sha, sha, sha, sha])
    monkeypatch.setenv("GH_TOKEN", "test")
    verified = []
    monkeypatch.setattr(portals, "check_portal", verified.append)
    monkeypatch.setattr(portals, "check_gateway", lambda: None)
    monkeypatch.setattr(portals, "check_website_gateway", lambda: None)
    monkeypatch.setattr(portals, "website_project", lambda: "prj_website")
    monkeypatch.setattr(portals, "website_domains", lambda project: None)
    monkeypatch.setattr(portals, "check_website_alias", lambda: verified.append("website"))
    targets = {**portals.PORTALS, "website": ("prj_website", portals.APEX)}
    monkeypatch.setattr(portals, "request", lambda *_: {"commit": {"sha": next(branches)},
                                                        "name": "other" if failure == "wrong_branch" else "main",
                                                        "protected": False})

    def api(path, body=None):
        if path.startswith("/v7/deployments?"):
            return {"deployments": []}
        for name, (project, domain) in targets.items():
            if path == f"/v9/projects/{project}":
                return {"id": project, "accountId": portals.TEAM, "autoAssignCustomDomains": failure == "automatic_alias",
                        "link": {"type": "github", "productionBranch": "main",
                                 "repoId": 99 if failure == "wrong_repository" else portals.REPO_ID},
                        "name": f"cosmicforge-bot-{name}", "rootDirectory": f"frontends/{name}-frontend",
                        "sourceFilesOutsideRootDirectory": True, "commandForIgnoringBuildStep": "exit 0"}
            if path.startswith("/v13/deployments?") and body["project"] == project:
                assert body["gitSource"]["sha"] == sha
                staged[project] = body["gitSource"]
                return {"id": name}
            if path == f"/v13/deployments/previous-{name}?withGitRepoInfo=true":
                return {"id": f"previous-{name}", "projectId": project, "target": "production",
                        "readyState": "READY", "gitSource": {"type": "github", "repoId": portals.REPO_ID,
                                                               "sha": "d" * 40}}
            if path.startswith(f"/v13/deployments/{name}?"):
                assert len(staged) == 3
                ready.append(name)
                result = {"id": "foreign" if failure == "wrong_deployment_id" else name,
                          "projectId": project, "target": "production",
                          "gitSource": {**staged[project], "sha": "c" * 40 if failure == "wrong_sha" else sha},
                          "readyState": "ERROR" if failure == f"failed_{name}_build" else "READY"}
                # READY may omit this project-level field; an explicit unsafe value must fail.
                if failure == "unsafe_deployment_policy":
                    result["autoAssignCustomDomains"] = True
                return result
            if path == f"/v10/projects/{project}/promote/{name}":
                assert len(ready) == 3
                promoted.append(name)
                return {}
            if path == f"/v13/deployments/{domain}" or (name == "website" and path == f"/v13/deployments/www.{domain}"):
                current = name if name in promoted else f"previous-{name}"
                if failure == "alias_moved" and ready and name == "website":
                    current = "unexpected-website"
                return {"id": current, "projectId": project, "readyState": "READY"}
        pytest.fail(path)

    monkeypatch.setattr(portals, "vercel", api)
    if failure:
        with pytest.raises(RuntimeError):
            portals.publish(sha)
        assert not promoted
    else:
        portals.publish(sha)
        assert promoted == ["user", "admin", "website"]
        assert verified == ["website", "user", "admin"]


@pytest.mark.parametrize("command", ["verify-access", "", "true", "sh", "verify-access extra",
                                     "verify-access; true", "deploy invalid 1 1"])
def test_forced_ssh_handshake_rejects_shell_and_unknown_commands(command):
    result = subprocess.run(["bash", str(MODULE.with_name("request-release.sh"))],
                            env={"SSH_ORIGINAL_COMMAND": command}, capture_output=True, text=True)
    if command == "verify-access":
        assert (result.returncode, result.stdout.strip()) == (0, "cfdeploy-restricted-v1")
    else:
        assert (result.returncode, result.stdout) == (2, "")


@pytest.mark.parametrize(("code", "exit_status", "expected"), [
    ("VENUE_REVIEW_REVISION_MISMATCH", 1, "VENUE_REVIEW_REVISION_MISMATCH"),
    ("VENUE_REVIEW_EXPIRED", 10, "VENUE_REVIEW_EXPIRED"),
    ("PRIVATE_HOST_PAYLOAD", 1, "UNKNOWN_HOST_FAILURE"),
    ("", 1, "UNKNOWN_HOST_FAILURE"),
    ("FINAL_HEALTH", 0, ""),
])
def test_release_queue_reports_only_allowlisted_failure_codes(tmp_path, code, exit_status, expected):
    systemd = tmp_path / "mock-systemd"
    systemd.write_text("""#!/bin/bash
set -eu
for arg in "$@"; do
  case "$arg" in --setenv=CFTRADEX_RELEASE_DIAGNOSTIC_FILE=*) report="${arg#*=*=}";; esac
done
[[ "$(stat -c %a "$(dirname "$report")")" == 700 ]]
[[ "$(stat -c %a "$report")" == 600 ]]
printf '%s\n' "$MOCK_DIAGNOSTIC" > "$report"
exit "$MOCK_STATUS"
""")
    systemd.chmod(0o700)
    queue = MODULE.with_name("queue-release.sh").read_text()
    queue = queue.replace("/usr/bin/systemd-run", shlex.quote(str(systemd)))
    queue = queue.replace("/run/cftradex-release.XXXXXXXX", shlex.quote(str(tmp_path / "attempt.XXXXXXXX")))
    result = subprocess.run(["bash", "-c", queue], input="a" * 40 + " 123 2\n",
                            env={**os.environ, "MOCK_DIAGNOSTIC": code, "MOCK_STATUS": str(exit_status)},
                            capture_output=True, text=True, timeout=20)
    assert result.returncode == exit_status
    assert result.stdout == (f"CFTRADEX_RELEASE_DIAGNOSTIC={expected}\n" if expected else "")
    assert not list(tmp_path.glob("attempt.*"))


@pytest.mark.parametrize("fault", [None, "missing_origin", "missing_header", "wrong_origin_allowed",
                                   "admin_public", "session_public", "wrong_payload", "redirect", "missing_credentials",
                                   "admin_dashboard_public", "admin_login_public", "admin_login_cookie",
                                   "admin_wrong_origin_allowed", "admin_wrong_realm_allowed",
                                   "production_snapshot_public"])
def test_gateway_must_match_credentialed_browser_and_denial_contracts(monkeypatch, fault):
    import io
    from urllib.error import HTTPError

    spec = importlib.util.spec_from_file_location("publish_portals", MODULE.with_name("publish_portals.py"))
    portals = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(portals)

    def serve(req, timeout):
        origin = req.get_header("Origin")
        path, method = req.selector, req.get_method()
        cors = {"Access-Control-Allow-Origin": origin, "Access-Control-Allow-Credentials": "true"}

        def denied(status, headers=None):
            raise HTTPError(req.full_url, status, "denied", headers or {}, None)

        if req.host == "admin-api.cftradex.com":
            if origin != "https://admin.cftradex.com":
                assert path == "/api/v1/admin-auth/csrf"
                if fault != "admin_wrong_origin_allowed":
                    denied(403)
            elif path == "/api/v1/auth/csrf":
                if fault != "admin_wrong_realm_allowed":
                    denied(404)
            elif path == "/api/v1/admin-auth/login":
                if method == "POST":
                    assert req.data == b"" and not req.has_header("Authorization") and not req.has_header("Cookie")
                    if fault != "admin_login_public":
                        denied(422, {**cors, **({"Set-Cookie": "bad"} if fault == "admin_login_cookie" else {})})
                else:
                    assert method == "OPTIONS" and req.get_header("Access-control-request-method") == "POST"
            elif path == "/api/v1/admin-auth/me":
                if fault != "admin_public":
                    denied(401, cors)
            elif path == "/admin-api/api/admin/dashboard/stats":
                if fault != "admin_dashboard_public":
                    denied(401, cors)
            elif path == "/admin-api/api/admin/ops/production-snapshot":
                if fault != "production_snapshot_public":
                    denied(401, cors)
            else:
                assert path == "/api/v1/admin-auth/csrf"
        else:
            assert req.host == "api.cftradex.com"
            if path == "/api/v1/admin-auth/csrf":
                denied(404)
            elif origin == "https://admin.cftradex.com":
                if fault != "wrong_origin_allowed":
                    denied(403)
            elif path == "/api/v1/auth/me":
                if fault != "session_public":
                    denied(401, cors)
            else:
                assert path == "/api/v1/auth/csrf"
        response = io.BytesIO(b"{}" if fault == "wrong_payload" else b'{"csrf_token":null}')
        response.status = 204 if req.get_method() == "OPTIONS" else 200
        response.url = req.full_url + ("/" if fault == "redirect" else "")
        response.headers = {
            "Access-Control-Allow-Origin": None if fault == "missing_origin" else origin,
            "Access-Control-Allow-Credentials": None if fault == "missing_credentials" else "true",
            "Access-Control-Allow-Methods": "GET, POST",
            "Access-Control-Allow-Headers": "Content-Type" if fault == "missing_header" else "Content-Type, X-CSRF-Token",
        }
        return response

    monkeypatch.setattr(portals, "urlopen", serve)
    if fault:
        with pytest.raises(RuntimeError):
            portals.check_gateway()
    else:
        portals.check_gateway()


def test_deployment_and_access_probe_are_separate_and_main_only():
    import yaml

    workflows = MODULE.parents[2] / ".github/workflows"
    ci = yaml.load((workflows / "ci.yml").read_text(), Loader=yaml.BaseLoader)
    jobs = ci["jobs"]
    deploy = jobs["deploy-vps"]
    # All eight independent CI jobs remain mandatory; the new automated
    # host-bundle inspection/signing jobs are additional dependencies.
    required = {key for key, job in jobs.items() if job["name"] in verify_ci.REQUIRED_JOBS}
    assert len(required) == 8
    assert {jobs[key]["name"] for key in required} == verify_ci.REQUIRED_JOBS
    assert set(deploy["needs"]) == required | {"inspect-host-bundle", "authorize-host-bundle"}
    for key in required:
        assert f"needs.{key}.result == 'success'" in deploy["if"]
    inspect = jobs["inspect-host-bundle"]
    signer = jobs["authorize-host-bundle"]
    assert set(signer["needs"]) == required | {"inspect-host-bundle"}
    assert signer["if"] == "needs.inspect-host-bundle.outputs.approval_required == 'true'"
    assert signer["environment"] == "vps-host-bundle-signing"
    assert inspect["permissions"] == {"contents": "read"}
    assert signer["permissions"] == {"contents": "write"}
    assert "github.ref == 'refs/heads/main'" in inspect["if"]
    assert f"github.repository == '{verify_ci.REPO}'" in inspect["if"]
    assert "needs.inspect-host-bundle.result == 'success'" in deploy["if"]
    assert "needs.authorize-host-bundle.result == 'success'" in deploy["if"]
    assert "(needs.authorize-host-bundle.result == 'skipped' && needs.inspect-host-bundle.outputs.approval_required == 'false')" in deploy["if"]
    assert "CFTRADEX_HOST_BUNDLE_SIGNING_KEY" not in str(deploy)
    assert "vars.VPS_AUTO_DEPLOY == 'true'" in deploy["if"]
    assert "github.event_name == 'push'" in deploy["if"]
    assert "github.event_name == 'workflow_dispatch'" in deploy["if"]
    assert deploy["concurrency"] == {"group": "vps-production", "cancel-in-progress": "false"}
    assert 'deploy $GITHUB_SHA $GITHUB_RUN_ID $GITHUB_RUN_ATTEMPT' in deploy["steps"][0]["run"]
    # Publication is deliberately its own dependent job, not a deployment step.
    publish = jobs["publish-vercel"]
    assert publish["needs"] == "deploy-vps"
    # A skipped optional ancestor must not suppress a successful supervised deployment.
    # Match the entire condition: no alternate path can publish a failed, skipped or
    # cancelled deployment, publish from a PR, or ignore the explicit opt-in.
    assert publish["if"] == (
        "always() && !cancelled() && "
        f"github.repository == '{verify_ci.REPO}' && github.ref == 'refs/heads/main' && "
        "(github.event_name == 'push' || github.event_name == 'workflow_dispatch') && "
        "needs.deploy-vps.result == 'success' && vars.CFTRADEX_PUBLISH_PORTALS == 'true'"
    )
    assert len(deploy["steps"]) == 1
    assert publish["environment"] == "vps-production"
    assert publish["concurrency"] == deploy["concurrency"]
    probe = yaml.load((workflows / "verify-vps-access.yml").read_text(), Loader=yaml.BaseLoader)
    assert set(probe["on"]) == {"workflow_dispatch"}
    assert probe["permissions"] == {}
    verify = probe["jobs"]["verify"]
    assert len(verify["steps"]) == 1
    assert "verify-access" in verify["steps"][0]["run"]
    assert "deploy $" not in verify["steps"][0]["run"]
    for job in (verify, deploy):
        assert job["environment"] == "vps-production"
        assert "github.ref == 'refs/heads/main'" in job["if"]
        assert f"github.repository == '{verify_ci.REPO}'" in job["if"]
        assert "ref_protected" not in job["if"]
        command = job["steps"][0]["run"]
        assert "StrictHostKeyChecking=yes" in command
        assert 'cfdeploy@$VPS_HOST' in command
        assert '"$VPS_HOST" == 77.216.185.254' in command


@pytest.mark.parametrize("fault", [None, "denied", "unverified", "wrong_domain", "wrong_repo", "automatic"])
def test_website_bootstrap_and_domain_guards(monkeypatch, fault):
    from urllib.error import HTTPError

    spec = importlib.util.spec_from_file_location("publish_portals", MODULE.with_name("publish_portals.py"))
    website = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(website)
    config = {"name": website.WEBSITE, "id": "prj_site", "accountId": website.TEAM,
              "rootDirectory": "frontends/website-frontend",
              "link": {"repoId": 0 if fault == "wrong_repo" else website.REPO_ID,
                       "type": "github", "productionBranch": "main"}}
    created = []

    def api(path, body=None, method=None):
        if path.endswith(website.WEBSITE) or "/domains/" in path:
            raise HTTPError(path, 403 if fault == "denied" else 404, "", {}, None)
        if path == "/v11/projects":
            assert body["gitRepository"]["repo"] == website.REPOSITORY
            assert body["commandForIgnoringBuildStep"] == "exit 0"
            created.append(body["name"])
            return config
        if path == "/v9/projects/prj_site":
            if method == "PATCH":
                config.update(body)
            return {**config, "autoAssignCustomDomains": fault == "automatic"}
        assert path == "/v10/projects/prj_site/domains"
        if body["name"].startswith("www."):
            assert body["redirect"] == website.APEX and body["redirectStatusCode"] == 308
        created.append(body["name"])
        return {**body, "projectId": "foreign" if fault == "wrong_domain" else "prj_site",
                "verified": fault != "unverified"}

    monkeypatch.setattr(website, "vercel", api)
    if fault:
        with pytest.raises(HTTPError if fault == "denied" else RuntimeError):
            website.website_domains(website.website_project())
        if fault == "denied":
            assert not created
    else:
        website.website_domains(website.website_project())
        assert created == [website.WEBSITE, website.APEX, "www." + website.APEX]


@pytest.mark.parametrize("state", ["serving", "incorrect_sha", "missing", "preview", "changed_alias"])
def test_portal_retry_verifies_existing_exact_production_deployments(monkeypatch, state):
    spec = importlib.util.spec_from_file_location("publish_portals", MODULE.with_name("publish_portals.py"))
    portals = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(portals)
    sha, site = "a" * 40, "prj_site"
    projects = {**portals.PORTALS, "website": (site, portals.APEX)}
    targets = {domain: "dpl_" + portal for portal, (_, domain) in projects.items()}
    baseline = targets | {"www." + portals.APEX: targets[portals.APEX]}
    projects_by_deployment = {targets[domain]: project for project, domain in projects.values()}
    if state == "missing":
        baseline[portals.APEX] = None
    snapshots = iter((baseline, baseline | ({portals.APEX: "moved"} if state == "changed_alias" else {})))
    calls = []

    def api(path, body=None):
        if path.startswith("/v7/deployments?"):
            return {"deployments": []}
        if body is not None:
            assert path == "/v13/deployments?forceNew=1"
            raise RuntimeError("Fresh staging required")
        deployment = path.removeprefix("/v13/deployments/").removesuffix("?withGitRepoInfo=true")
        website = deployment == "dpl_website"
        return {"id": deployment, "projectId": projects_by_deployment[deployment], "readyState": "READY",
                "target": "preview" if website and state == "preview" else "production",
                "gitSource": {"type": "github", "repoId": portals.REPO_ID,
                              "sha": "b" * 40 if website and state == "incorrect_sha" else sha}}

    monkeypatch.setattr(portals, "vercel", api)
    monkeypatch.setattr(portals, "require_tip", lambda expected: calls.append(("main", expected)))
    monkeypatch.setattr(portals, "check_gateway", lambda: None)
    monkeypatch.setattr(portals, "check_website_gateway", lambda: None)
    monkeypatch.setattr(portals, "require_staging", lambda *_: None)
    monkeypatch.setattr(portals, "website_project", lambda: site)
    monkeypatch.setattr(portals, "production_alias_targets", lambda _: next(snapshots))
    monkeypatch.setattr(portals, "check_serving_portals", lambda: calls.append("serving"))
    if state == "serving":
        portals.publish(sha)
        assert calls == [("main", sha), "serving", ("main", sha)]
    elif state == "changed_alias":
        with pytest.raises(RuntimeError, match="Production aliases changed"):
            portals.publish(sha)
    else:
        with pytest.raises(RuntimeError, match="Fresh staging required"):
            portals.publish(sha)
        assert "serving" not in calls


@pytest.mark.parametrize("website_quota_refused", [False, True])
def test_retry_builds_only_missing_website_before_promoting_verified_portals(monkeypatch, website_quota_refused):
    from urllib.error import HTTPError
    from urllib.parse import parse_qs, urlsplit

    spec = importlib.util.spec_from_file_location("publish_portals", MODULE.with_name("publish_portals.py"))
    portals = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(portals)
    sha, site = "a" * 40, "prj_site"
    projects = {**portals.PORTALS, "website": (site, portals.APEX)}
    alias_targets = {domain: None for _, domain in projects.values()}
    alias_targets["www." + portals.APEX] = None
    releases = {"dpl_" + portal: (project, domain) for portal, (project, domain) in projects.items()}
    builds, promotions, verified = [], [], set()

    def api(path, body=None):
        if path.startswith("/v7/deployments?"):
            query = parse_qs(urlsplit(path).query)
            project = query["projectId"][0]
            assert query["sha"] == [sha] and query["target"] == ["production"] and query["state"] == ["READY"]
            return {"deployments": [{"uid": deployment} for deployment, (owner, _) in releases.items()
                                    if owner == project and owner != site]}
        if path == "/v13/deployments?forceNew=1":
            builds.append(body["project"])
            assert body["project"] == site
            if website_quota_refused:
                raise HTTPError(path, 402, "refused", {}, None)
            return {"id": "dpl_website"}
        if path.startswith("/v13/deployments/dpl_"):
            deployment = urlsplit(path).path.rsplit("/", 1)[-1]
            project, _ = releases[deployment]
            verified.add(deployment)
            return {"id": deployment, "projectId": project, "target": "production", "readyState": "READY",
                    "gitSource": {"type": "github", "repoId": portals.REPO_ID, "sha": sha}}
        if "/promote/" in path:
            assert verified == set(releases) and builds == [site]
            deployment = path.rsplit("/", 1)[-1]
            promotions.append(deployment)
            alias_targets[releases[deployment][1]] = deployment
            return {}
        return {"id": alias_targets[path.rsplit("/", 1)[-1]], "readyState": "READY"}

    monkeypatch.setattr(portals, "vercel", api)
    for check in ("require_tip", "check_gateway", "check_website_gateway", "require_staging", "website_domains",
                  "check_serving_portals"):
        monkeypatch.setattr(portals, check, lambda *_: None)
    monkeypatch.setattr(portals, "website_project", lambda: site)
    monkeypatch.setattr(portals, "production_alias_targets", lambda _: dict(alias_targets))
    if website_quota_refused:
        with pytest.raises(RuntimeError, match="website build \\(HTTP 402\\)"):
            portals.publish(sha)
        assert builds == [site] and not promotions
    else:
        portals.publish(sha)
        assert builds == [site] and len(promotions) == 3


@pytest.mark.parametrize("fault", [None, "credentialed", "private", "wildcard", "no_plans"])
def test_public_gateway_release_probe(monkeypatch, fault):
    import io
    from urllib.error import HTTPError

    spec = importlib.util.spec_from_file_location("publish_portals", MODULE.with_name("publish_portals.py"))
    website = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(website)

    def serve(req, timeout):
        origin = req.get_header("Origin")
        if origin == "https://www.cftradex.com" or (req.selector.endswith("/csrf") and fault != "private"):
            raise HTTPError(req.full_url, 403, "", {}, None)
        assert req.get_method() in ("GET", "OPTIONS")
        result = io.BytesIO(b"{}" if fault == "no_plans" else b'{"plans":[]}')
        result.status = 200
        result.url = req.full_url
        result.headers = {"Access-Control-Allow-Origin": origin, "Access-Control-Allow-Methods": "POST",
                          "Access-Control-Allow-Headers": "*" if fault == "wildcard" else "Content-Type"}
        if fault == "credentialed":
            result.headers["Access-Control-Allow-Credentials"] = "true"
        return result

    monkeypatch.setattr(website, "urlopen", serve)
    if fault:
        with pytest.raises(RuntimeError):
            website.check_website_gateway()
    else:
        website.check_website_gateway()


@pytest.mark.parametrize(("live", "sealed", "attested", "expected"), [
    (True, False, True, 0), (True, False, False, 5),    # BOTH closes entries on rollback.
    (False, False, True, 0), (False, False, False, 5),  # CAPABLE keeps usable recovery images.
    (False, True, True, 0), (False, True, False, 0),    # SEALED may reuse a previously accepted unsigned image.
])
def test_vps_rollback_keeps_the_expected_order_gates_and_recovers(tmp_path, live, sealed, attested, expected):
    staging = MODULE.parent.parent / "staging"
    rollback = tmp_path / "rollback.sh"
    rollback.write_bytes((staging / "rollback.sh").read_bytes())
    (tmp_path / "lib.sh").write_text("""
STATE=$PWD
DOCKER=true
RUN_ID=test
STAMP=test
API_SERVICES=(bot-api user-backend admin-backend)
LAST_VERDICT=READY
acquire_lock() { :; }
release_lock() { :; }
valid_tag() { return 0; }
vps_accepted() { return 0; }
record_result() { :; }
write_state() { :; }
schema_compatible() { return 0; }
require_live_recovery_images() { echo "verify=$1"; [ "$ATTESTED" = yes ]; }
archive_logs() { :; }
compose_at() { echo "api:$VPS_LIVE_ENABLED:$VPS_DEMO_ENABLED:$VPS_ACCEPTANCE"; }
roll_trading() { echo "trading:$VPS_LIVE_ENABLED:$VPS_DEMO_ENABLED:$VPS_ACCEPTANCE"; }
strict_health_check() { echo "health:$VPS_LIVE_ENABLED:$VPS_DEMO_ENABLED:$VPS_ACCEPTANCE"; }
""")
    result = subprocess.run(
        ["bash", str(rollback), "previous"], cwd=tmp_path, timeout=10,
        env={**os.environ, "ROLLBACK_FROM_TAG": "failed", "DEPLOY_VPS": "1",
             "VPS_LIVE_ENABLED": str(live).lower(), "VPS_DEMO_ENABLED": str(not sealed).lower(),
             "VPS_ACCEPTANCE": str(sealed).lower(), "VPS_ATTESTED_BUILD": str(not live).lower(),
             "ATTESTED": "yes" if attested else "no"},
        capture_output=True, text=True,
    )
    assert "verify=previous" in result.stdout
    assert result.returncode == expected
    for phase in ("api", "trading", "health"):
        if expected == 0:
            assert f"{phase}:false:{str(not sealed).lower()}:{str(sealed).lower()}" in result.stdout
        else:
            assert f"{phase}:" not in result.stdout

