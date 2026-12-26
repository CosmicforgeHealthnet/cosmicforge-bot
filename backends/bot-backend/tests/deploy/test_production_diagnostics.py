"""Contract tests for the root collector and its redaction boundary."""
import importlib.util
import json
from pathlib import Path
import runpy
import sqlite3
import subprocess
import time
from types import SimpleNamespace

import pytest

DEPLOY = Path(__file__).resolve().parents[4] / "deploy/vps"


def load(name):
    spec = importlib.util.spec_from_file_location(name, DEPLOY / (name + ".py"))
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


diag = load("production-diagnostics")
supervisor = load("bundle-supervisor")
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
    monkeypatch.setattr(diag, "deployment", lambda: {"revision": REVISION, "accepted_revision": True})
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


def test_collector_runs_only_inside_root_owned_active_bundle(tmp_path, monkeypatch):
    target = tmp_path / "bundles" / ("b" * 64) / "vps"
    target.mkdir(parents=True)
    (tmp_path / "vps").mkdir()
    script = target / "production-diagnostics.py"
    script.touch()
    active = tmp_path / "active"
    active.symlink_to(target.parent.relative_to(tmp_path))
    actual_lstat = Path.lstat
    monkeypatch.setattr(Path, "lstat", lambda path: SimpleNamespace(st_uid=0) if path == active else actual_lstat(path))
    monkeypatch.setattr(supervisor, "ROOT", tmp_path)
    monkeypatch.setattr(supervisor.os, "geteuid", lambda: 0)
    monkeypatch.setattr(supervisor, "root_owned",
                        lambda path, **kwargs: pytest.fail("unexpected symlink") if path.is_symlink() else None)
    commands = []
    monkeypatch.setattr(supervisor.subprocess, "run", lambda args, **kw: commands.append(args) or
                        subprocess.CompletedProcess(args, 0))
    assert supervisor.diagnostics() == 0
    assert commands == [["/usr/bin/python3", "-I", str(script)]]
    active.unlink()
    active.symlink_to(target.parent)
    assert supervisor.diagnostics() == 2
    assert len(commands) == 1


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
    assert data["broker_aggregates"]["BINANCE"]["conditional_books"] == 1
    assert data["broker_aggregates"]["BINANCE"]["conditional_orders"] == 0
    assert data["broker_aggregates"]["OANDA"] == {"connected": 1, "missing_or_stale": 1}
