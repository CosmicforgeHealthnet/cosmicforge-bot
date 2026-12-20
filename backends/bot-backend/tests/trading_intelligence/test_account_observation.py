"""Read-only reconciliation must not synthesize strategy ownership."""
import json
import sqlite3
import unittest
from unittest.mock import Mock

from app.trading_intelligence.integration import account_observation as obs


class Database:
    def __init__(self):
        self.conn = sqlite3.connect(":memory:")
        self.conn.executescript("""
            CREATE TABLE positions(broker_account_id TEXT, status TEXT);
            CREATE TABLE cati_production_state(account_id TEXT, user_id TEXT, document TEXT);
        """)

    def connect(self):
        return self.conn


class ObservationTests(unittest.TestCase):
    def setUp(self):
        self.db = Database()
        self.account = {"id": "acct", "user_id": "alice", "broker_id": "binance",
                        "environment": "DEMO"}
        self.client = Mock()
        self.client.open_orders.return_value = []
        self.client.get_algo_orders.return_value = []

    def observe(self, **kw):
        args = dict(balance={"equity": "1000"}, positions=[{"positionAmt": "0"}],
                    ordinary_orders=None, idle=True, credential_version=3, now=100_000)
        return obs.observe_unassigned(self.db, self.account, self.client, **{**args, **kw})

    def persist(self, evidence):
        self.db.conn.execute("INSERT INTO cati_production_state VALUES(?,?,?)",
                             ("acct", "alice", json.dumps({"status": "SYNCED", "broker": "BINANCE",
                              "environment": "DEMO", "credential_version": 3,
                              "account_reconciliation": evidence})))

    def test_no_bot_flat_account_is_reconciled_read_only(self):
        state = self.observe()
        self.assertEqual(state["status"], obs.READ_ONLY_SYNCED)
        self.assertEqual(state["entry_permission"], "BLOCKED")
        self.client.open_orders.assert_called_once_with()
        self.client.get_algo_orders.assert_called_once_with(None, raise_on_error=True)
        self.client.place_order.assert_not_called()

    def test_conditional_order_and_external_position_are_unmanaged(self):
        self.client.get_algo_orders.return_value = [{"algoId": 2}]
        self.assertEqual(self.observe()["status"], "UNMANAGED_BROKER_EXPOSURE")
        self.client.get_algo_orders.return_value = []
        self.assertEqual(self.observe(positions=[{"positionAmt": "0.5"}], idle=False)["status"],
                         "UNMANAGED_BROKER_EXPOSURE")
        self.client.place_order.assert_not_called()

    def test_unavailable_conditional_book_does_not_certify_flat(self):
        self.client.get_algo_orders.side_effect = TimeoutError("private endpoint details")
        evidence = self.observe()
        self.assertEqual(evidence["status"], "READ_UNAVAILABLE")
        self.assertNotIn("private endpoint", str(evidence))

    def test_unresolved_lineage_or_open_local_positions_remain_blocked(self):
        self.assertEqual(self.observe(idle=False)["status"], "LOCAL_LINEAGE_REQUIRES_OWNER")
        self.db.conn.execute("INSERT INTO positions VALUES('acct', 'OPEN')")
        self.assertEqual(self.observe()["status"], "LOCAL_LINEAGE_REQUIRES_OWNER")

    def test_legacy_pending_entry_prevents_read_only_certification(self):
        self.db.conn.executescript("""
            CREATE TABLE bot_instances(id TEXT, broker_account_id TEXT);
            CREATE TABLE pending_entries(bot_id TEXT, state TEXT, submit_state TEXT);
            INSERT INTO bot_instances VALUES('bot', 'acct');
            INSERT INTO pending_entries VALUES('bot', 'PENDING_OPEN', 'SUBMIT_UNKNOWN');
        """)
        self.assertEqual(self.observe()["status"], "LOCAL_LINEAGE_REQUIRES_OWNER")

    def test_book_is_reused_only_while_fresh_and_same_credentials(self):
        self.persist(self.observe())
        self.assertEqual(self.observe(now=120_000)["orders_source"], "RECENT_ACCOUNT_WIDE")
        self.client.get_algo_orders.assert_called_once()
        self.assertEqual(self.observe(now=120_000, credential_version=4)["orders_source"], "ACCOUNT_WIDE")
        self.assertEqual(self.observe(now=200_000)["orders_source"], "ACCOUNT_WIDE")
        self.assertEqual(self.client.get_algo_orders.call_count, 3)

    def test_owner_requirements_and_stale_book_not_healthy(self):
        evidence = self.observe()
        state = {"status": "SYNCED", "reconciliation_status": "ACCOUNT_OWNER_MAPPING_REQUIRED",
                 "protection_uncertain": [], "account_reconciliation": evidence}
        self.assertTrue(obs.read_only_ready(state, 110_000))
        self.assertFalse(obs.read_only_ready(state, 300_000))
        self.assertFalse(obs.read_only_ready({**state, "status": "STALE"}, 110_000))
        self.assertFalse(obs.read_only_ready({**state, "protection_uncertain": ["unknown"]}, 110_000))

    def test_other_adapters_use_their_combined_order_book(self):
        for venue in ("bybit", "bingx"):
            self.account["broker_id"] = venue
            self.assertEqual(self.observe()["status"], obs.READ_ONLY_SYNCED)
        self.client.get_algo_orders.assert_not_called()


if __name__ == "__main__":
    unittest.main()
