import test from "node:test";
import assert from "node:assert/strict";
import { brokerIssue, brokerInitials } from "../lib/brokerCheck.ts";

test("Broker errors never echo raw credential or account data", () => {
    for (const reason of ["timeout", "Invalid API-key", "unauthenticated", "error", "database is locked", "-1022"]) {
        const advice = brokerIssue(new Error(reason + " https://example.test?signature=never-show"), "demo");
        assert.doesNotMatch(advice, /never-show|https:/);
    }
    assert.match(brokerIssue("Binance HTTP -2015", "demo"), /DEMO/);
    assert.match(brokerIssue("database is locked", "demo"), /busy/);
    assert.match(brokerIssue("request timed out", "demo"), /before retrying/);
    assert.match(brokerIssue("REJECTED_WITHDRAW_PERMISSION", "demo"), /withdrawals disabled/);
});
test("All catalog entries have a local badge", () => {
    const ids=["binance","bybit","bingx","kraken","coinbase","alpaca","ibkr","oanda","mt4","mt5"];
    assert.equal(new Set(ids.map(brokerInitials)).size, ids.length);
});
