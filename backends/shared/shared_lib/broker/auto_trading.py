"""User authorization is scoped to one account, environment and bot owner."""
from shared_lib.broker.environment import normalize_environment


def ensure(conn):
    conn.execute("CREATE TABLE IF NOT EXISTS broker_auto_trading(account_id TEXT PRIMARY KEY,user_id TEXT NOT NULL,bot_instance_id TEXT NOT NULL,environment TEXT NOT NULL,enabled INTEGER NOT NULL,authorized_at TEXT NOT NULL)")


def set_authorization(conn, *, account_id, user_id, bot_instance_id, enabled, now):
    ensure(conn)
    account = conn.execute("SELECT user_id,environment FROM broker_accounts WHERE id=?", (account_id,)).fetchone()
    bot = conn.execute("SELECT user_id,broker_account_id FROM bot_instances WHERE id=?", (bot_instance_id,)).fetchone()
    if account is None or bot is None or account["user_id"] != user_id or bot["user_id"] != user_id or bot["broker_account_id"] != account_id:
        raise ValueError("BROKER_ACCOUNT_ACCESS_DENIED")
    conn.execute("INSERT OR REPLACE INTO broker_auto_trading VALUES(?,?,?,?,?,?)",
        (account_id, user_id, bot_instance_id, normalize_environment(account["environment"]).value, int(enabled), now))


def authorization(conn, account, bots):
    if len(bots) != 1:
        return {"enabled": False, "state": "AUTO_TRADING_DISABLED", "reason":
                "ACCOUNT_EXECUTION_OWNER_AMBIGUOUS" if bots else "AUTO_TRADING_DISABLED"}
    if bots[0]["user_id"] != account["user_id"]:
        return {"enabled": False, "state": "AUTO_TRADING_DISABLED", "reason": "BROKER_ACCOUNT_OWNERSHIP_MISMATCH"}
    try:
        row = conn.execute("SELECT * FROM broker_auto_trading WHERE account_id=?", (account["id"],)).fetchone()
    except Exception as exc:  # sqlite3.OperationalError: the table does not exist yet (read every cycle; created once)
        if "no such table" not in str(exc):
            raise
        ensure(conn)
        row = None
    environment = normalize_environment(account["environment"]).value
    if row is not None:
        enabled = bool(row["enabled"] and (row["user_id"], row["bot_instance_id"], row["environment"]) ==
                       (account["user_id"], bots[0]["id"], environment))
        reason = "USER_AUTHORIZATION_REQUIRED" if environment == "live" else "AUTO_TRADING_DISABLED"
    else:
        # A confirmed deployment and its bot are stored in the same transaction.
        # This accepts existing acknowledged DEMO deployments as well as future
        # ones. An active status alone is not an authorization.
        bot = dict(bots[0])
        enabled = bool(environment == "demo" and bot.get("deploy_request_id") and bot.get("risk_acknowledged_at")
                       and conn.execute("SELECT 1 FROM sqlite_master WHERE name='deployment_consents'").fetchone()
                       and conn.execute("SELECT 1 FROM deployment_consents WHERE user_id=? AND bot_instance_id=? "
                                        "AND broker_account_id=? AND request_id=? AND acknowledged_at=?",
                                        (account["user_id"], bot["id"], account["id"], bot["deploy_request_id"],
                                         bot["risk_acknowledged_at"])).fetchone())
        reason = "USER_AUTHORIZATION_REQUIRED"
    return {"enabled": enabled, "state": "AUTO_TRADING_ENABLED" if enabled else "AUTO_TRADING_DISABLED",
            "reason": None if enabled else reason}


def account_entry_refusal(conn, user_id, account_id, environment, bot_instance_id):
    """Check that the bot with the execution policy still owns an eligible, authorized account."""
    account = conn.execute("SELECT id,user_id,environment,status FROM broker_accounts WHERE id=? AND user_id=?",
                           (account_id, user_id)).fetchone()
    if account is None:
        return "BROKER_ACCOUNT_OWNERSHIP_MISMATCH"
    if normalize_environment(account["environment"]) != normalize_environment(environment):
        return "BROKER_ENVIRONMENT_MISMATCH"
    if str(account["status"]).lower() not in {"connected", "active"}:
        return "BROKER_ACCOUNT_NOT_CONNECTED"
    bots = [dict(bot) for bot in conn.execute("SELECT * FROM bot_instances WHERE broker_account_id=? AND status='active'",
                                              (account_id,))]
    if len(bots) != 1 or bots[0]["id"] != bot_instance_id:
        return "ACCOUNT_EXECUTION_OWNER_AMBIGUOUS"
    return authorization(conn, account, bots)["reason"]
