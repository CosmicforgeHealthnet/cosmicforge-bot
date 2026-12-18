"""Run the deployed Bash function, including its Python probe on an actual SQLite file."""
import os
from pathlib import Path
import shutil
import sqlite3
import subprocess
import sys

import pytest

LIB = Path(__file__).resolve().parents[4] / "deploy/staging/lib.sh"
pytestmark = pytest.mark.skipif(os.name == "nt" or not shutil.which("bash"), reason="Linux VPS")
TABLES = ("broker_accounts", "broker_credentials", "broker_audit_log")


@pytest.fixture
def check(tmp_path):
    path = tmp_path / "runtime.db"
    with sqlite3.connect(path) as db:
        for table in TABLES:
            db.execute(f"CREATE TABLE {table} (id INTEGER PRIMARY KEY)")
    lib = tmp_path / "lib.sh"
    lib.write_text(LIB.read_text().replace("/var/lib/cosmicforge/cosmicforge.db", str(path)))
    # Isolate all exchange keys and test flags from the outer pytest process.
    env = dict(PATH=os.environ["PATH"], PYTHON=sys.executable, DEPLOY_VPS="1",
               VPS_ACCEPTANCE="true", VPS_DEMO_ENABLED="false", PROCESS_ROLE="trading",
               EXECUTION_MODE="paper", DATABASE_URL="sqlite:///" + str(path),
               PLATFORM_DATABASE_URL="postgresql://cosmicforge:sample@postgres:5432/cosmicforge",
               LIVE_ORDER_SUBMISSION_ENABLED="false", DEMO_ORDER_SUBMISSION_ENABLED="false",
               DEPLOY_STATE_DIR=str(tmp_path), DEPLOY_BACKUP_DIR=str(tmp_path / "backups"))
    script = """
        set -euo pipefail
        source ./lib.sh
        compose_at() {
          [[ "$1 $2 $3" == "old exec -T" ]] || return 2
          case "$4" in
            bot-trading) [[ "$5 $6 $7" == "python -I -" ]] || return 2
                         "$PYTHON" -I - ;;
            postgres) [[ "$5" == psql && "$*" == *"BEGIN READ ONLY"* &&
                         "$*" == *"ON_ERROR_STOP=1"* && "$*" == *"ROLLBACK"* ]] || return 2
                      echo "${PG_RESULT-t}"
                      return "${PG_STATUS-0}" ;;
            *) return 2 ;;
          esac
        }
        require_venue_review old new
    """

    def run(**changes):
        result = subprocess.run(["bash", "-c", script], cwd=tmp_path, env={**env, **changes},
                                capture_output=True, timeout=15, text=True)
        assert "sample@" not in result.stdout + result.stderr
        return result.returncode == 0

    return run


def test_empty_handover_needs_no_token_or_renewal(check, tmp_path):
    proof = tmp_path / "venue-review"
    assert check() and not proof.exists()
    stale = "old superseded NO_EXPOSURE 1000000000\n"
    proof.write_text(stale)
    assert check() and proof.read_text() == stale


@pytest.mark.parametrize("table", TABLES)
def test_account_or_history_added_after_build_requires_review(check, tmp_path, table):
    assert check()
    with sqlite3.connect(tmp_path / "runtime.db") as db:
        db.execute(f"INSERT INTO {table} DEFAULT VALUES")
    assert not check()


def test_missing_runtime_database_stays_missing(check, tmp_path):
    path = tmp_path / "runtime.db"
    path.unlink()
    assert not check() and not path.exists()


@pytest.mark.parametrize("change", [
    {"PG_RESULT": "f"}, {"PG_RESULT": ""}, {"PG_RESULT": "t\nf"}, {"PG_STATUS": "1"},
    {"VPS_ACCEPTANCE": "false"}, {"VPS_DEMO_ENABLED": "true"}, {"EXECUTION_MODE": "live"},
    {"LIVE_ORDER_SUBMISSION_ENABLED": "true"}, {"DEMO_ORDER_SUBMISSION_ENABLED": ""},
    {"PROCESS_ROLE": "api"}, {"BINANCE_API_KEY": "example"}, {"BYBIT_API_SECRET": "example"},
    {"BINGX_API_KEY": "example"}, {"DATABASE_URL": "sqlite:///other.db"},
    {"PLATFORM_DATABASE_URL": "postgresql://other/cosmicforge"},
])
def test_not_proven_empty_or_wrong_profile(check, change):
    assert not check(**change)
