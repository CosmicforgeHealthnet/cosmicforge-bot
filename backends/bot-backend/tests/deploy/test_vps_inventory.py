"""The inventory must fail closed without printing any server or credential material."""
import importlib.util
import io
import json
from pathlib import Path
import subprocess
from urllib.error import HTTPError

import pytest


def module(file):
    path = Path(__file__).resolve().parents[4] / "deploy/vps" / file
    spec = importlib.util.spec_from_file_location(path.stem, path)
    result = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(result)
    return result


audit = module("audit-host.py")
publish = module("publish_portals.py")


def test_reader_jobs_stay_aligned():
    assert audit.REQUIRED_JOBS == module("verify-ci.py").REQUIRED_JOBS


def test_access_requires_one_restricted_grant_and_forced_command():
    output = 'User cfdeploy may run the following commands on vps:\n    (root) NOPASSWD: /usr/local/lib/cosmicforge-trading/vps/queue-release.sh ""\n'
    assert audit.restricted_sudo(output)
    assert not audit.restricted_sudo(output + "    (ALL) ALL\n")
    assert not audit.restricted_sudo(output.replace(' ""', ""))
    config = Path(audit.__file__).with_name("sshd.conf").read_text()
    effective = "\n".join(line.strip().split()[0].lower() + " " + line.strip().split()[1]
                          for line in config.splitlines() if not line.startswith("Match "))
    assert audit.restricted_sshd(effective)
    assert not audit.restricted_sshd(effective.replace("permittty no", "permittty yes"))


def test_inventory_does_not_disclose_command_output(monkeypatch, tmp_path):
    def unavailable(*args):
        raise subprocess.CalledProcessError(1, args, output="SENSITIVE", stderr="SENSITIVE")

    for name in ("STATE", "CONFIG", "BACKUPS", "ROOT"):
        monkeypatch.setattr(audit, name, tmp_path)
    monkeypatch.setattr(audit, "KEYS", tmp_path / "cfdeploy")
    monkeypatch.setattr(audit, "command", unavailable)
    (tmp_path / "current_tag").write_text("SENSITIVE")
    result = audit.audit("a" * 40, 100)
    assert result["revision_in_state"] == "REVIEW"
    assert result["actions_reader"] == "UNAVAILABLE"
    assert result["forced_command"] == "UNAVAILABLE"
    assert result["supervised_services"] == "REVIEW"
    assert "SENSITIVE" not in json.dumps(result)


def test_inventory_rejects_unsafe_bindings_and_missing_locks(monkeypatch):
    rows = [("cid", name, "healthy", {}) for name in audit.EXPECTED
            if name not in ("user-backend", "admin-backend")]
    rows.extend([("cid", name, "healthy", {"8000/tcp": [{"HostIp": "127.0.0.1", "HostPort": port}]})
                 for name, port in (("user-backend", "18000"), ("admin-backend", "18100"))])
    assert audit.bindings_ok(rows)
    rows[-1][-1]["8000/tcp"][0]["HostIp"] = "0.0.0.0"
    assert not audit.bindings_ok(rows)
    switches = "BROKER_MUTATIONS_DISABLED=true\nDEMO_ORDER_SUBMISSION_ENABLED=false\nLIVE_ORDER_SUBMISSION_ENABLED=false\n"
    monkeypatch.setattr(audit, "command", lambda *args: switches)
    assert audit.sealed(rows)
    assert not audit.sealed([])
    switches = "LIVE_ORDER_SUBMISSION_ENABLED=false\n"
    assert not audit.sealed(rows)


@pytest.mark.parametrize("role,source,api,valid", [
    ("user", "/assets/index-xyz.js", "api.cftradex.com", True),
    ("admin", "/assets/index-xyz.js", "admin-api.cftradex.com/admin-api", True),
    ("admin", "/assets/index-xyz.js", "api.cftradex.com", False),
    ("user", "/assets/index-xyz.js", "admin-api.cftradex.com/admin-api", False),
    ("user", "//other.invalid/index.js", "api.cftradex.com", False),
    ("user", "/assets/../index.js", "api.cftradex.com", False),
])
def test_portal_release_verifies_the_served_entry_module(monkeypatch, role, source, api, valid):
    def asset(url, *args):
        assert url.startswith("https://" + publish.PORTALS[role][1] + "/")
        if url.endswith("/"):
            return f'<script type="module" src="{source}"></script>'.encode()
        return f'"https://{api}"'.encode()
    monkeypatch.setattr(publish, "asset", asset)
    if valid:
        publish.check_portal(role)
    else:
        with pytest.raises(RuntimeError):
            publish.check_portal(role)


@pytest.mark.parametrize("status", [401, 403, 404])
def test_allowlisted_admin_requires_anonymous_session_denial_and_cors(monkeypatch, status):
    seen = []
    headers = {"Access-Control-Allow-Origin": "https://admin.cftradex.com",
               "Access-Control-Allow-Credentials": "true", "Access-Control-Allow-Methods": "GET",
               "Access-Control-Allow-Headers": "content-type,x-csrf-token"}

    def fetch(req, timeout):
        assert req.get_method() in {"GET", "OPTIONS"} and not req.has_header("Authorization")
        seen.append(req.selector)
        if req.selector.endswith("/csrf"):
            response = io.BytesIO(b'{"csrf_token":null}')
            response.url, response.status, response.headers = req.full_url, 200, headers
            return response
        raise HTTPError(req.full_url, status, "denied", headers, None)

    monkeypatch.setattr(publish, "urlopen", fetch)
    if status == 401:
        publish.check_session_boundary(admin=True)
        assert seen[-2:] == ["/api/v1/admin-auth/me", "/admin-api/api/admin/dashboard/stats"]
    else:
        with pytest.raises(RuntimeError):
            publish.check_session_boundary(admin=True)
