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


def test_access_requires_exact_restricted_grants_and_forced_command():
    output = ('User cfdeploy may run the following commands on vps:\n'
              '    (root) NOPASSWD: /usr/local/lib/cosmicforge-trading/vps/queue-release.sh ""\n'
              '    (root) NOPASSWD: /usr/bin/python3 -I '
              '/usr/local/lib/cosmicforge-trading/vps/bundle-supervisor.py diagnostics\n')
    assert audit.restricted_sudo(output)
    assert not audit.restricted_sudo(output + "    (ALL) ALL\n")
    assert not audit.restricted_sudo(output.replace(' ""', ""))
    assert not audit.restricted_sudo(output.replace(" diagnostics", " *"))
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


@pytest.mark.parametrize("status, fault", [(401, None), (403, None), (404, None),
                                             (401, "missing_origin"), (401, "missing_credentials")])
def test_admin_requires_anonymous_session_denial_and_cors(monkeypatch, status, fault):
    seen = []
    headers = {"Access-Control-Allow-Origin": "https://admin.cftradex.com",
               "Access-Control-Allow-Credentials": "true", "Access-Control-Allow-Methods": "GET, POST",
               "Access-Control-Allow-Headers": "content-type,x-csrf-token"}

    def fetch(req, timeout):
        method = req.get_method()
        assert req.host == "admin-api.cftradex.com"
        assert req.get_header("Origin") == "https://admin.cftradex.com"
        assert not req.has_header("Authorization") and not req.has_header("Cookie")
        seen.append((method, req.selector))
        if req.selector.endswith("/csrf"):
            assert method in {"GET", "OPTIONS"}
            response = io.BytesIO(b'{"csrf_token":null}')
            response.url, response.status, response.headers = req.full_url, 200, headers
            return response
        if req.selector == "/api/v1/admin-auth/login":
            if method == "OPTIONS":
                assert req.get_header("Access-control-request-method") == "POST"
                response = io.BytesIO()
                response.url, response.status, response.headers = req.full_url, 200, headers
                return response
            assert method == "POST" and req.data == b""
            raise HTTPError(req.full_url, 422, "validation rejected", headers, None)
        assert method == "GET"
        assert req.selector in {"/api/v1/admin-auth/me", "/admin-api/api/admin/dashboard/stats"}
        denial_headers = dict(headers)
        if fault == "missing_origin":
            denial_headers.pop("Access-Control-Allow-Origin")
        elif fault == "missing_credentials":
            denial_headers.pop("Access-Control-Allow-Credentials")
        raise HTTPError(req.full_url, status, "denied", denial_headers, None)

    monkeypatch.setattr(publish, "urlopen", fetch)
    if status == 401 and fault is None:
        publish.check_session_boundary(admin=True)
        assert seen == [
            ("GET", "/api/v1/admin-auth/csrf"),
            ("OPTIONS", "/api/v1/admin-auth/csrf"),
            ("OPTIONS", "/api/v1/admin-auth/login"),
            ("POST", "/api/v1/admin-auth/login"),
            ("GET", "/api/v1/admin-auth/me"),
            ("GET", "/admin-api/api/admin/dashboard/stats"),
        ]
    else:
        with pytest.raises(RuntimeError):
            publish.check_session_boundary(admin=True)

