"""Broker checks need a second writer for production HTTP rate reservations."""
from contextlib import contextmanager
import sqlite3

import pytest

from app.core import broker_service as brokers
from shared_lib.core.security import broker_security


class LocalDB:
    def __init__(self, path):
        self.path = path

    @contextmanager
    def connect(self):
        conn = sqlite3.connect(self.path, timeout=0.1)
        conn.row_factory = sqlite3.Row
        try:
            with conn:
                yield conn
        finally:
            conn.close()


@pytest.fixture
def validation_db(monkeypatch, tmp_path):
    db = LocalDB(tmp_path / "validation.sqlite")
    with db.connect() as c:
        c.executescript("""
        CREATE TABLE broker_accounts(id TEXT,user_id TEXT,broker_id TEXT,environment TEXT,status TEXT,
            active_credential_version INT,capabilities TEXT,last_validated_at TEXT,last_error_message TEXT,
            validation_error TEXT,permission_status TEXT,updated_at TEXT);
        CREATE TABLE broker_credentials_v2(id INTEGER PRIMARY KEY,account_id TEXT,version INT,status TEXT,
            encrypted_blob TEXT,updated_at TEXT,permissions_json TEXT,last_validated_at TEXT,
            validation_error TEXT,superseded_at TEXT);
        CREATE TABLE reservations(id INTEGER PRIMARY KEY);
        INSERT INTO broker_accounts(id,user_id,broker_id,environment,status)
            VALUES('a','owner','binance','demo','validating');
        INSERT INTO broker_credentials_v2(account_id,version,status,encrypted_blob)
            VALUES('a',1,'validating','sample');
        """)
    monkeypatch.setattr(brokers, "get_db", lambda: db)
    monkeypatch.setattr(brokers, "_log_audit_event", lambda *args: None)
    monkeypatch.setattr(broker_security, "decrypt_credentials", lambda data: {"api_key": "test"})
    return db


@pytest.mark.parametrize("concurrent", ["none", "disconnect", "rotate", "another_user", "reject"])
def test_verify_releases_db_and_rechecks_snapshot(validation_db, monkeypatch, concurrent):
    def reserve():
        with validation_db.connect() as c:
            c.execute("BEGIN IMMEDIATE")
            c.execute("INSERT INTO reservations DEFAULT VALUES")

    def exchange(broker, creds, env):
        assert (broker, env) == ("binance", "demo")
        reserve()
        with validation_db.connect() as c:
            if concurrent == "disconnect":
                c.execute("UPDATE broker_accounts SET status='disconnected'")
            if concurrent == "rotate":
                c.execute("INSERT INTO broker_credentials_v2(account_id,version,status) VALUES('a',2,'validating')")
        return {"success": True, "capabilities": ["read"]}

    def permissions(*args):
        reserve()
        decision = "REJECTED_WITHDRAW_PERMISSION" if concurrent == "reject" else "ACCEPTED_UNVERIFIED"
        return {"decision": decision, "message": "test", "evidence": {}}

    monkeypatch.setattr(brokers, "_test_broker_connection", exchange)
    monkeypatch.setattr(brokers, "_evaluate_key_permissions", permissions)
    owner = "other" if concurrent == "another_user" else "owner"
    result = brokers.validate_and_activate_credential_v2(owner, "a", 1)
    assert result["success"] is (concurrent == "none")
    with validation_db.connect() as c:
        status = c.execute("SELECT status FROM broker_accounts").fetchone()[0]
        credential = c.execute("SELECT status FROM broker_credentials_v2 WHERE version=1").fetchone()[0]
        assert c.execute("SELECT COUNT(*) FROM reservations").fetchone()[0] == (0 if concurrent == "another_user" else 2)
    assert status == {"disconnect": "disconnected", "reject": "restricted", "none": "connected"}.get(concurrent, "validating")
    assert credential == {"none": "active", "reject": "invalid"}.get(concurrent, "validating")
