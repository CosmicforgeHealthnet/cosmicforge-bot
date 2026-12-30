"""Read-only reconciliation for connected accounts without an active strategy.

This is deliberately separate from bot/position ownership reconciliation and
never authorizes execution or adopts external positions or orders.
"""
import json
from decimal import Decimal

# Account-wide books are expensive (Binance reserves 40 weight per request).
# Positions and balances still refresh on every canonical cycle.
BOOK_REFRESH_MS = 90_000
BOOK_FRESH_MS = 120_000
READ_ONLY_SYNCED = "SYNCED_READ_ONLY"
BOOK_COUNTS = ("open_position_count", "ordinary_order_count", "conditional_order_count")


def _flat_books(evidence):
    return all(type(evidence.get(key)) is int and evidence[key] == 0 for key in BOOK_COUNTS)


def _local_unresolved(db, account_id):
    with db.connect() as c:
        if not c.execute("SELECT 1 FROM sqlite_master WHERE name='positions'").fetchone():
            raise ValueError("LOCAL_POSITION_LEDGER_UNAVAILABLE")
        if c.execute("SELECT 1 FROM positions WHERE broker_account_id=? AND status='OPEN' LIMIT 1",
                     (account_id,)).fetchone():
            return True
        if c.execute("SELECT 1 FROM sqlite_master WHERE name='pending_entries'").fetchone():
            return bool(c.execute(
                "SELECT 1 FROM pending_entries e JOIN bot_instances b ON b.id=e.bot_id "
                "WHERE b.broker_account_id=? AND (e.state='PENDING_OPEN' OR "
                "(e.state!='OPEN_FAILED' AND e.submit_state='SUBMIT_UNKNOWN')) LIMIT 1",
                (account_id,)).fetchone())
        return False


def _previous_book(db, account, credential_version, now):
    if credential_version is None:
        return None
    with db.connect() as c:
        row = c.execute("SELECT document FROM cati_production_state WHERE account_id=? AND user_id=?",
                        (account["id"], account["user_id"])).fetchone()
    if not row:
        return None
    doc = json.loads(row[0])
    prior = doc.get("account_reconciliation") or {}
    observed = prior.get("orders_observed_at")
    # Never reuse evidence after credential rotation, environment changes,
    # exposure, errors or an intervening running strategy.
    if (doc.get("status") == "SYNCED" and doc.get("environment") == account["environment"]
            and doc.get("broker") == account["broker_id"].upper()
            and doc.get("credential_version") == credential_version
            and prior.get("status") == READ_ONLY_SYNCED
            and type(observed) is int and 0 <= now - observed < BOOK_REFRESH_MS
            and _flat_books(prior)):
        return observed
    return None


def observe_unassigned(db, account, client, *, balance, positions, ordinary_orders,
                       idle, credential_version, now):
    """Compare broker truth with the absence of an active execution owner.

    "SYNCED_READ_ONLY" requires verified flat broker books, no open local
    positions and no unresolved execution lineage (the caller's idle check).
    Nonempty or unavailable books remain visible and never become owned.
    """
    result = {"mode": "READ_ONLY", "entry_permission": "BLOCKED",
              "strategy_configuration_required": True, "status": "READ_UNAVAILABLE"}
    try:
        equity = Decimal(str(balance["equity"]))
        if not equity.is_finite():
            raise ValueError("BROKER_BALANCE_INVALID")
        quantities = [Decimal(str(row["positionAmt"])) for row in positions]
        if any(not q.is_finite() for q in quantities):
            raise ValueError("BROKER_POSITION_INVALID")
        position_count = sum(q != 0 for q in quantities)
        result["open_position_count"] = position_count
        local_open = _local_unresolved(db, account["id"])
        # A fresh ordinary book from the execution cycle may be used directly.
        # An empty, verified full book may be reused briefly only while flat.
        cached = (_previous_book(db, account, credential_version, now)
                  if idle and not local_open and not position_count and
                     (ordinary_orders is None or ordinary_orders == []) else None)
        if cached is not None:
            ordinary, conditional, observed = 0, 0, cached
            result["orders_source"] = "RECENT_ACCOUNT_WIDE"
        else:
            book = client.open_orders() if ordinary_orders is None else ordinary_orders
            if not isinstance(book, list):
                raise ValueError("BROKER_OPEN_ORDERS_INVALID")
            # Bybit and BingX adapters already include native conditional orders
            # in their open_orders results. Binance has a separate account-wide book.
            broker = account["broker_id"].lower()
            if broker == "binance":
                algo = client.get_algo_orders(None, raise_on_error=True)
                if not isinstance(algo, list):
                    raise ValueError("BROKER_CONDITIONAL_ORDERS_INVALID")
            elif broker in {"bybit", "bingx"}:
                algo = []
            else:
                raise ValueError("BROKER_ORDER_COVERAGE_UNAVAILABLE")
            ordinary, conditional, observed = len(book), len(algo), now
            result["orders_source"] = "ACCOUNT_WIDE"
        result.update(ordinary_order_count=ordinary, conditional_order_count=conditional,
                      orders_observed_at=observed)
        if position_count or ordinary or conditional:
            result["status"] = "UNMANAGED_BROKER_EXPOSURE"
        elif not idle or local_open:
            result["status"] = "LOCAL_LINEAGE_REQUIRES_OWNER"
        else:
            result["status"] = READ_ONLY_SYNCED
    except Exception as exc:
        # Never publish signed URLs or exception payloads. The regular broker
        # cycle and protective maintenance still run when this extra read fails.
        result["read_error_type"] = type(exc).__name__
        if result.get("open_position_count"):
            result["status"] = "UNMANAGED_BROKER_EXPOSURE"
    return result


def read_only_ready(account, now):
    evidence = account.get("account_reconciliation") or {}
    observed = evidence.get("orders_observed_at")
    return (account.get("status") == "SYNCED" and evidence.get("status") == READ_ONLY_SYNCED
            and account.get("reconciliation_status") == "ACCOUNT_OWNER_MAPPING_REQUIRED"
            and evidence.get("entry_permission") == "BLOCKED"
            and _flat_books(evidence)
            and account.get("protection_uncertain") == []
            and type(observed) is int and 0 <= now - observed <= BOOK_FRESH_MS)
