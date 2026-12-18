import { test } from "node:test";
import assert from "node:assert/strict";
import { fillCsv } from "../lib/fillExport.ts";

test("Fill exports preserve numerical losses, blanks and zero without device or account identifiers", () => {
  const csv = fillCsv([
    {
      symbol: 'A,"B"',
      broker_account_id: "private",
      fee: 0,
      realized_pnl: -1.25,
      qty: null,
    },
  ]);
  assert.ok(csv.includes('"A,""B"""'));
  assert.ok(csv.endsWith(",0,-1.25,"));
  assert.ok(!csv.includes("private"));
});
test("Formula-like text is escaped for spreadsheets", () => {
  for (const symbol of ["=1+1", " +1", "-1", "@SUM(A1)", "\t=9", "\r@A"]) {
    assert.ok(fillCsv([{ symbol }]).includes("\"'" + symbol + '"'));
  }
});
