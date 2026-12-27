"""Contract tests for the root collector and its redaction boundary."""
import importlib.util
import json
import os
from pathlib import Path
import runpy
import sqlite3
import stat
import subprocess
import time

import pytest

DEPLOY = Path(__file__).resolve().parents[4] / "deploy/vps"


def load(name):
    spec = importlib.util.spec_from_file_location(name, DEPLOY / (name + ".py"))
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


diag = load("production-diagnostics")
REVISION = "a" * 40


def test_runtime_projection_drops_free_form_values(monkeypatch):
    private = "PRIVATE_AUTH_HEADER_OR_ACCOUNT_IDENTIFIER"
    health = {"process_role": "trading", "runtime_revision": REVISION, "live_system_gate": False,
              "executor_token": private, "execution_mode": private,
              "runtime": {"state": "HEALTHY", "faults": [private], "lease": {"heartbeat_age_seconds": "4"}},
              "trading": {"execution_reasons": [private], "latest_decision": {"symbol": private, "age_seconds": 9}}}
    monkeypatch.setattr(diag, "docker", lambda *args: json.dumps(health))
    result = diag.runtime_health("id")
    assert result["revision"] == REVISION
    assert result["live_system_gate"] is False
    assert result["live_config_enabled"] is None
    assert result["execution_mode"] is None
    assert result["lease_heartbeat_age_seconds"] is None
    assert result["decision_age_seconds"] == 9
    assert private not in json.dumps(result)


def test_log_classification_does_not_export_text(monkeypatch):
    monkeypatch.setattr(diag.subprocess, "run", lambda *args, **kwargs: subprocess.CompletedProcess(
        args, 0, "ERROR: account=PRIVATE password=SECRET\nWARNING: RATE_LIMIT_BACKOFF\n",
        "CRITICAL: PROTECTION_STATE_UNKNOWN_OPERATOR_REVIEW signed-url=SECRET\n"))
    assert diag.log_counts("id") == {"sampled_lines": 3, "error_lines": 2, "warning_lines": 1,
                                     "protection_review_lines": 1, "rate_limit_lines": 1}


def test_snapshot_cannot_pass_without_effective_gate_and_matching_runtime_revision(monkeypatch):
    rows = [("a" * 64, service, {"running": True, "health": "healthy", "image_revision": REVISION})
            for service, count in diag.SERVICES.items() for _ in range(count)]
    monkeypatch.setattr(diag, "deployment", lambda _: {"revision": REVISION, "accepted_revision": True})
    monkeypatch.setattr(diag, "private_file", lambda *args: REVISION)
    monkeypatch.setattr(diag, "containers", lambda: rows)
    monkeypatch.setattr(diag, "metrics", lambda *_: None)
    monkeypatch.setattr(diag, "log_counts", lambda *_: {})
    monkeypatch.setattr(diag, "docker", lambda *args, **kwargs: "invalid JSON with a sensitive value")
    monkeypatch.setattr(diag, "runtime_health", lambda *_: dict.fromkeys((
        "lease_heartbeat_age_seconds", "runner_alive", "cati_task_alive", "cycles_completed", "market_data",
        "discovered_accounts", "account_reconciliation", "live_system_gate", "live_config_enabled",
        "role", "lease_owned"), None) | {"state": "HEALTHY", "revision": "b" * 40})
    result = diag.snapshot()
    assert result["checks"]["containers"] == "PASS"
    assert result["checks"]["live_entries_closed"] == "REVIEW"
    assert result["checks"]["runtime"] == "REVIEW"
    assert result["checks"]["postgresql"] == "UNAVAILABLE"
    assert result["checks"]["runtime_database"] == "UNAVAILABLE"
    assert "sensitive value" not in json.dumps(result)


def test_read_only_projection_distinguishes_complete_books_from_missing_evidence(tmp_path, monkeypatch, capsys):
    dbfile = tmp_path / "diagnostics.sqlite"
    now = int(time.time() * 1000)
    secret = "PRIVATE_ACCOUNT_KEY_1234"
    raw = {"broker": "BINANCE", "environment": "DEMO", "status": "SYNCED", "credential": "READY",
           "balance": {"equity": "321.12"}, "positions": [], "account_reconciliation": {
               "status": "SYNCED_READ_ONLY", "orders_observed_at": now,
               "ordinary_order_count": 0, "conditional_order_count": 0}, "key": secret}
    with sqlite3.connect(dbfile) as db:
        db.executescript("""
            CREATE TABLE broker_accounts(id TEXT,user_id TEXT,broker_id TEXT,environment TEXT,status TEXT);
            CREATE TABLE cati_production_state(account_id TEXT,user_id TEXT,observed_at INTEGER,document TEXT);
            CREATE TABLE positions(status TEXT);
            CREATE TABLE pending_entries(state TEXT,submit_state TEXT);
            CREATE TABLE cati_production_protection_uncertainty(account_id TEXT);
        """)
        db.executemany("INSERT INTO broker_accounts VALUES (?, 'person', ?, 'demo', 'connected')",
                       [(secret, "binance"), ("other", "oanda")])
        db.execute("INSERT INTO cati_production_state VALUES (?, 'person', ?, ?)", (secret, now, json.dumps(raw)))
    script = tmp_path / "probe.py"
    script.write_text(diag.RUNTIME_DB.replace("/var/lib/cosmicforge/cosmicforge.db", str(dbfile)))
    runpy.run_path(str(script))
    output = capsys.readouterr().out
    assert secret not in output
    assert "321.12" not in output
    data = json.loads(output)
    assert data["sqlite_quick_check"] is True
    assert data["sqlite_quick_check_state"] == "VERIFIED"
    assert data["broker_aggregates"]["BINANCE"]["conditional_books"] == 1
    assert data["broker_aggregates"]["BINANCE"]["conditional_orders"] == 0
    assert data["broker_aggregates"]["OANDA"] == {"connected": 1, "missing_or_stale": 1}


def test_release_pins_both_monitor_programs_and_preserves_supervisor_boundary():
    import hashlib

    release = (DEPLOY / "release.sh").read_text()
    supervisor = (DEPLOY / "bundle-supervisor.py").read_text()
    for name in ("install-production-diagnostics.py", "production-diagnostics.py"):
        assert hashlib.sha256((DEPLOY / name).read_bytes()).hexdigest() in release
        assert name not in supervisor
    assert release.index("\ninstall_production_monitoring\n") < release.index("\nrelease_diagnostic SAFE_PROFILE\n")
    assert '"diagnostics"' not in (DEPLOY / "request-release.sh").read_text()


def test_monitor_installer_restores_previous_program_when_systemd_fails(tmp_path, monkeypatch):
    installer = load("install-production-diagnostics")
    root, units = tmp_path / "monitor", tmp_path / "units"
    units.mkdir()
    source = tmp_path / "collector.py"
    source.write_text("pass\n")
    monkeypatch.setattr(installer, "ROOT", root)
    monkeypatch.setattr(installer, "UNITS", units)
    monkeypatch.setattr(installer.os, "geteuid", lambda: 0)
    monkeypatch.setattr(installer.os, "chown", lambda *args: None)
    monkeypatch.setattr(installer, "trusted", lambda *args: None)
    calls = []

    def systemctl(*args, check=True):
        calls.append(args)
        return subprocess.CompletedProcess(args, 0)
    monkeypatch.setattr(installer, "systemctl", systemctl)
    installer.install(source, REVISION)
    expected_timer = (units / f"{installer.NAME}.timer").read_bytes()
    assert (root / "producer.py").read_text() == "pass\n"
    source.write_text("assert True\n")

    def fail_reload(*args, check=True):
        if args == ("daemon-reload",) and check:
            raise subprocess.CalledProcessError(1, args)
        return systemctl(*args, check=check)

    monkeypatch.setattr(installer, "systemctl", fail_reload)
    with pytest.raises(subprocess.CalledProcessError):
        installer.install(source, "b" * 40)
    assert (root / "producer.py").read_text() == "pass\n"
    assert (units / f"{installer.NAME}.timer").read_bytes() == expected_timer
    assert ("start", f"{installer.NAME}.timer") in calls


def test_collector_writes_atomic_latest_and_retains_history(tmp_path):
    (tmp_path / "publication").mkdir()
    (tmp_path / "history").mkdir()
    first = {"schema": diag.SCHEMA, "observed_at_unix": int(time.time()), "checks": {}}
    diag.publish(first, output=tmp_path)
    second = first | {"checks": {"live_entries_closed": "PASS"}}
    diag.publish(second, output=tmp_path)
    latest = tmp_path / "publication/latest.json"
    assert json.loads(latest.read_text()) == second
    assert latest.stat().st_mode & 0o777 == 0o640
    history, = (tmp_path / "history").glob("*.jsonl")
    assert list(map(json.loads, history.read_text().splitlines())) == [first, second]


def test_release_observation_waits_for_the_supervisor_lock(tmp_path, monkeypatch):
    lock = tmp_path / "lock"
    lock.mkdir()
    monkeypatch.setattr(diag, "deployment_lock", lambda _: (1, 2) if lock.exists() else None)
    with pytest.raises(TimeoutError):
        diag.wait_for_release_unlock(state=tmp_path, timeout=0)
    monkeypatch.setattr(diag.time, "sleep", lambda seconds: lock.rmdir())
    diag.wait_for_release_unlock(state=tmp_path)


def test_locked_observation_requires_the_exact_accepted_supervised_release(monkeypatch):
    monkeypatch.setattr(diag, "deployment", lambda _: {"revision": REVISION, "accepted_revision": True})
    monkeypatch.setattr(diag, "private_file", lambda *args: REVISION)
    monkeypatch.setattr(diag, "containers", lambda: [])
    monkeypatch.setattr(diag, "sampler_state", lambda: None)
    monkeypatch.setattr(diag, "deployment_lock", lambda _: (1, 2))
    assert diag.snapshot()["checks"]["stable_observation_window"] == "REVIEW"
    actual = diag.snapshot(supervised_revision=REVISION)
    assert actual["source"] == "SUPERVISED_RELEASE"
    assert actual["checks"]["stable_observation_window"] == "PASS"
    assert diag.snapshot(supervised_revision="b" * 40)["checks"]["stable_observation_window"] == "REVIEW"
    locks = iter(((1, 2), (1, 3)))
    monkeypatch.setattr(diag, "deployment_lock", lambda _: next(locks))
    assert diag.snapshot(supervised_revision=REVISION)["checks"]["stable_observation_window"] == "REVIEW"


def test_sampler_status_uses_current_boot_completion_and_fixed_result(monkeypatch):
    monkeypatch.setattr(diag.time, "monotonic_ns", lambda: 25_000_000_000)
    replies = iter(("active\n", "Result=exit-code\nExecMainStatus=203\nExecMainExitTimestampMonotonic=15000000\n"))
    monkeypatch.setattr(diag, "command", lambda *args, **kwargs: next(replies))
    assert diag.sampler_state() == {"state": "EXECUTION_REFUSED", "timer_active": True, "last_result": "exit-code",
                                    "last_exit_status": 203, "last_completion_age_seconds": 10}


@pytest.mark.parametrize("message,state", [
    ("python3: can't open file '/private/producer.py': [Errno 2] No such file or directory", "SCRIPT_PATH_MISSING"),
    ("python3: can't open file '/private/producer.py': [Errno 13] Permission denied", "SCRIPT_PATH_UNREADABLE"),
    ("Production observation invocation rejected", "INVOCATION_REFUSED"),
    ("A different private error", "SERVICE_FAILED"),
])
def test_sampler_classifies_only_known_launch_failures_from_the_failed_invocation(monkeypatch, message, state):
    invocation = "b" * 32

    def command(*args, **kwargs):
        if args[0].endswith("journalctl"):
            assert args[-1] == "_SYSTEMD_INVOCATION_ID=" + invocation
            assert "--lines=12" in args
            return message
        if args[-1].endswith(".timer"):
            return "active\n"
        return f"Result=exit-code\nExecMainStatus=2\nInvocationID={invocation}\n"

    monkeypatch.setattr(diag, "command", command)
    result = diag.sampler_state()
    assert result["state"] == state
    assert message not in str(result)


@pytest.mark.parametrize("stage,status", [("wait_for_release_unlock", 30), ("snapshot", 31), ("publish", 32)])
def test_periodic_sampler_reports_the_failed_stage(monkeypatch, stage, status):
    monkeypatch.setattr(diag, "wait_for_release_unlock", lambda **kwargs: None)
    monkeypatch.setattr(diag, "snapshot", lambda **kwargs: {})
    monkeypatch.setattr(diag, "publish", lambda _, **kwargs: None)

    def fail(*args, **kwargs):
        raise OSError("private exception detail")

    monkeypatch.setattr(diag, stage, fail)
    assert diag.main(["--publish"]) == status


def test_systemd_sampler_uses_only_its_fixed_state_and_output_mounts(monkeypatch):
    report = {}
    state_mount = diag.MONITOR_RUNTIME / "state"

    def wait(*, state):
        assert state == state_mount

    def snapshot(*, state, supervised_revision):
        assert state == state_mount
        assert supervised_revision is None
        return report

    def publish(observation, *, output):
        assert observation is report
        assert output == diag.MONITOR_RUNTIME

    monkeypatch.setattr(diag, "wait_for_release_unlock", wait)
    monkeypatch.setattr(diag, "snapshot", snapshot)
    monkeypatch.setattr(diag, "publish", publish)
    assert diag.main(["--publish-systemd"]) == 0


def test_installer_preserves_group_traversal_under_the_release_umask(tmp_path, monkeypatch):
    installer = load("install-production-diagnostics")
    existing = tmp_path / "existing-publication"
    existing.mkdir(mode=0o700)
    new = tmp_path / "new-publication"
    monkeypatch.setattr(installer.os, "chown", lambda *_: None)
    monkeypatch.setattr(installer, "trusted", lambda *_: None)
    previous_umask = os.umask(0o077)
    try:
        installer.directory(existing, 0o2750, 10001)
        installer.directory(new, 0o2750, 10001)
    finally:
        os.umask(previous_umask)
    assert stat.S_IMODE(existing.stat().st_mode) == 0o2750
    assert stat.S_IMODE(new.stat().st_mode) == 0o2750
    assert b"Group=root\n" in installer.SERVICE
    assert b"LoadCredential=producer.py:" in installer.SERVICE
    assert b"ExecStart=/usr/bin/python3 -I %d/producer.py --publish-systemd\n" in installer.SERVICE
    assert b"BindReadOnlyPaths=/var/lib/cosmicforge-trading/deploy-state:/run/cftradex-production-diagnostics/state\n" in installer.SERVICE
    assert b"ReadWritePaths=/run/cftradex-production-diagnostics/publication /run/cftradex-production-diagnostics/history\n" in installer.SERVICE
