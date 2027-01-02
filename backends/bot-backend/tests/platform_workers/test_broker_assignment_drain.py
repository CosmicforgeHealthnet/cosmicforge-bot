"""Graceful handover must not release an in-flight broker account step.

Use real database assignments and an event barrier rather than hoping that
a timed drain happens to land inside an account step. The fixture runs the
same cases on SQLite and PostgreSQL.
"""
from concurrent.futures import ThreadPoolExecutor
from threading import Event

import pytest

from app.platform_workers import account_fence
from app.platform_workers.assignments import AssignmentLost
from app.platform_workers.broker_assignment import ASSIGNED, OWNER, BrokerCycleAssignments


def _workers(db, ttl_ms=60_000):
    account = {"id": "acct", "user_id": "tenant", "broker_id": "binance", "environment": "DEMO"}
    outgoing = BrokerCycleAssignments(db, mode=ASSIGNED, worker_id="outgoing",
                                      ttl_ms=ttl_ms, margin_ms=ttl_ms // 5)
    successor = BrokerCycleAssignments(db, mode=OWNER, worker_id="successor",
                                       ttl_ms=ttl_ms, margin_ms=ttl_ms // 5)
    assert outgoing.begin_round([account]) == [account]
    old = outgoing.owned["acct"]
    successor.register()
    return account, outgoing, successor, old


def _state(db, worker_id):
    with db.transaction(write=False) as conn:
        return conn.scalar("SELECT state FROM platform_workers WHERE worker_id=?", (worker_id,))


@pytest.mark.parametrize("fails", [False, True])
def test_drain_defers_release_until_account_step_exits(platform_db, fails):
    account, outgoing, successor, old = _workers(platform_db)
    entered, finish = Event(), Event()

    def step(recovery_only):
        assert recovery_only
        entered.set()
        assert finish.wait(10), "test must release the in-flight step"
        # Even after drain is requested the admitted step retains its live
        # fence, so pending protection/read-back can complete.
        account_fence.require(account["id"])
        if fails:
            raise RuntimeError("controlled step failure")
        return {"execution": {"assignment_recovery": "COMPLETE"}}

    with ThreadPoolExecutor(max_workers=1) as pool:
        future = pool.submit(outgoing.run_account, account, step)
        try:
            assert entered.wait(10)
            assert outgoing.drain() == 0  # pending, not a blocking wait
            assert outgoing.draining
            assert _state(platform_db, outgoing.worker_id) == "DRAINING"
            assert outgoing.assignments.owner_of(account["id"])[:2] == (old.worker_id, old.fencing_token)
            assert successor.begin_round([account]) == []
            assert outgoing.begin_round([account]) == []
            assert outgoing.drain() == 0  # repeated requests cannot release early
            with pytest.raises(AssignmentLost):
                outgoing.run_account(account, lambda _: pytest.fail("new work admitted while draining"))
            assert "DRAIN" not in [row[3] for row in outgoing.assignments.history(account["id"])]
        finally:
            finish.set()
        if fails:
            with pytest.raises(RuntimeError, match="controlled step failure"):
                future.result(timeout=10)
        else:
            assert future.result(timeout=10)["execution"]["assignment_recovery"] == "COMPLETE"

    assert _state(platform_db, outgoing.worker_id) == "STOPPED"
    assert outgoing.assignments.owner_of(account["id"]) is None
    assert not outgoing.owned
    assert outgoing.drain() == 0
    assert [row[3] for row in outgoing.assignments.history(account["id"])].count("DRAIN") == 1
    assert successor.begin_round([account]) == [account]
    assert successor.owned[account["id"]].fencing_token == old.fencing_token + 1
    assert successor.run_account(account, lambda recovery_only: recovery_only) is True
    with pytest.raises(AssignmentLost):
        outgoing._fence(old).verify()


def test_expired_in_flight_drain_does_not_revoke_successor(platform_db):
    account, outgoing, successor, old = _workers(platform_db)
    entered, finish = Event(), Event()

    def step(recovery_only):
        entered.set()
        assert finish.wait(10)
        account_fence.require(account["id"])  # cannot revive a lost fence
        pytest.fail("stale worker was allowed to continue")

    with ThreadPoolExecutor(max_workers=1) as pool:
        future = pool.submit(outgoing.run_account, account, step)
        try:
            assert entered.wait(10)
            assert outgoing.drain() == 0
            assert successor.begin_round([account]) == []
            # Simulate the bounded lease expiring while the outgoing process
            # is stalled. No wall-clock sleeps and no renewal of the stale claim.
            with platform_db.transaction() as conn:
                conn.execute("UPDATE platform_account_assignments SET expires_at=? WHERE account_id=?",
                             (conn.now_ms() - 1, account["id"]))
            assert successor.begin_round([account]) == [account]
            new = successor.owned[account["id"]]
            assert new.fencing_token == old.fencing_token + 1
            assert new.needs_recovery
        finally:
            finish.set()
        with pytest.raises(AssignmentLost):
            future.result(timeout=10)

    assert _state(platform_db, outgoing.worker_id) == "STOPPED"
    assert successor.assignments.owner_of(account["id"])[:2] == (new.worker_id, new.fencing_token)
    assert successor.run_account(account, lambda recovery_only: recovery_only) is True


def test_production_durable_job_uses_same_drain_barrier(platform_db, monkeypatch):
    from contextlib import nullcontext
    from app.platform_workers.jobs import RetryLater

    account, outgoing, successor, old = _workers(platform_db)
    outgoing.run_account(account, lambda _: {"execution": {"assignment_recovery": "COMPLETE"}})
    runner = outgoing.job_runner(None)  # actual production runner injection, no venue I/O
    ctx = runner.context
    token = ctx.fence_for_account(account["id"])
    assert token == (old.account_id, old.worker_id, old.fencing_token)
    monkeypatch.setattr(ctx.services, "broker_gate", lambda _: None)
    monkeypatch.setattr(ctx.services, "broker_section", lambda _: nullcontext())
    monkeypatch.setattr(ctx, "still_leased", lambda _: None)
    entered, finish = Event(), Event()

    def venue_work():
        with ctx.at_venue(None, token):
            assert account_fence.current().token == token
            entered.set()
            assert finish.wait(10)
            account_fence.require(account["id"])

    with ThreadPoolExecutor(max_workers=1) as pool:
        future = pool.submit(venue_work)
        try:
            assert entered.wait(10)
            assert outgoing.drain() == 0
            assert runner.stopping
            assert successor.begin_round([account]) == []
            assert ctx.fence_for_account(account["id"]) is None
            with pytest.raises(RetryLater):
                with ctx.at_venue(None, token):
                    pytest.fail("new durable job admitted during drain")
        finally:
            finish.set()
        future.result(timeout=10)

    assert _state(platform_db, outgoing.worker_id) == "STOPPED"
    assert successor.begin_round([account]) == [account]
    assert successor.run_account(account, lambda recovery_only: recovery_only) is True
