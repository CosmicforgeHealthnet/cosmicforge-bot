import type { AnalyticsTrade } from "../api/client";

const columns = [
  "timestamp",
  "symbol",
  "side",
  "action",
  "qty",
  "price",
  "quote_currency",
  "value",
  "fee",
  "realized_pnl",
  "net_pnl",
] as const;

// Spreadsheet applications may interpret a leading formula even in quoted cells.
function cell(value: string | number | null | undefined) {
  if (value == null) return "";
  if (typeof value === "number")
    return Number.isFinite(value) ? String(value) : "";
  const safe = /^[\s]*[=+@-]|^[\t\r\n]/.test(value) ? "'" + value : value;
  return '"' + safe.replace(/"/g, '""') + '"';
}

export function fillCsv(rows: readonly Partial<AnalyticsTrade>[]) {
  return [
    columns.join(","),
    ...rows.map((row) => columns.map((key) => cell(row[key])).join(",")),
  ].join("\r\n");
}
