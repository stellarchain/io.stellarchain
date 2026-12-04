import { test } from "node:test";
import assert from "node:assert/strict";
import * as history from "../src/lib/account-value-history";

const id = "GDL4GWKCDZDD5I624VDZOQNEIRBJG4PXUAKAJCJDGQQBBBWA7RI4DWP5";
const expected = { accountId: id, from: "2026-11-01", to: "2026-11-04" };
const fixture = () => ({
  account_id: id,
  network: "stellar-mainnet",
  definition_version: "classic-account-value-v1",
  range: {
    from: expected.from,
    to: expected.to,
    timezone: "UTC",
    granularity: "day",
  },
  quote_asset: "USDC:GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN",
  method: {
    holdings: "classic-account-balances",
    prices: "daily-dex-vwap",
    max_price_carry_days: 7,
  },
  snapshot: {
    ledger: 65291660,
    closed_at: "2026-11-03T22:16:00Z",
    computed_at: "2026-11-03T22:16:01Z",
  },
  coverage: {
    status: "complete",
    gaps: [] as { from: string; to: string; reason: string }[],
  },
  buckets: [
    "1.000000000000000001",
    "2.000000000000000002",
    "3.000000000000000003",
  ].map((value, i) => ({
    date: "2026-11-0" + (i + 1),
    state: i === 2 ? "open" : "complete",
    value: value as string | null,
    priced_value: value as string | null,
    balance_coverage: "complete",
    held_asset_count: 2,
    priced_asset_count: 2,
    carried_price_count: 0,
    oldest_price_date: ("2026-11-0" + (i + 1)) as string | null,
  })),
});
test("value-history requests include today with an exclusive end and bounded range", () => {
  assert.equal(typeof history.accountValueHistoryPath, "function");
  const url = new URL(
    history.accountValueHistoryPath(
      id,
      Date.parse("2026-11-03T12:00:00Z"),
      30,
    )!,
    "https://example.test",
  );
  assert.equal(url.pathname, "/accounts/" + id + "/value-history");
  assert.equal(url.searchParams.get("from"), "2026-10-05");
  assert.equal(url.searchParams.get("to"), "2026-11-04");
  assert.equal(url.searchParams.get("quote"), "USDC");
  assert.equal(history.accountValueHistoryPath(id, 0, 30), null);
  assert.equal(history.accountValueHistoryPath(id, Date.now(), 366), null);
});
test("exact decimals survive chart projection and value changes are not summed daily totals", () => {
  assert.equal(typeof history.parseAccountValueHistory, "function");
  const data = history.parseAccountValueHistory(fixture(), expected);
  assert.equal(data.points[0].value, "1.000000000000000001");
  assert.equal(data.points[0].coordinate, 1);
  const summary = history.accountValueSummary(data);
  assert.equal(summary.latestUnits, BigInt("3000000000000000003"));
  assert.equal(summary.changeUnits, BigInt("2000000000000000002"));
  assert.equal(summary.valuedDays, 3);
});
test("partial priced subsets remain gaps and cannot become a complete account total", () => {
  assert.equal(typeof history.parseAccountValueHistory, "function");
  const raw = fixture();
  raw.coverage.status = "partial";
  raw.buckets[1].state = "partial";
  raw.buckets[1].value = null;
  raw.buckets[1].priced_asset_count = 1;
  raw.coverage.gaps = [
    {
      from: "2026-11-02T00:00:00Z",
      to: "2026-11-03T00:00:00Z",
      reason: "price_unavailable",
    },
  ];
  const data = history.parseAccountValueHistory(raw, expected);
  assert.equal(data.points[1].coordinate, null);
  assert.equal(data.points[1].priced_value, "2.000000000000000002");
  assert.equal(history.accountValueSummary(data).valuedDays, 2);
  raw.buckets[0].state = "partial";
  raw.buckets[0].value = null;
  raw.buckets[0].priced_asset_count = 1;
  assert.equal(
    history.accountValueSummary(history.parseAccountValueHistory(raw, expected))
      .changeUnits,
    null,
  );
});
test("known zero is distinct from missing history", () => {
  assert.equal(typeof history.parseAccountValueHistory, "function");
  const raw = fixture();
  Object.assign(raw.buckets[0], {
    value: "0",
    priced_value: "0",
    held_asset_count: 0,
    priced_asset_count: 0,
    oldest_price_date: null,
  });
  const data = history.parseAccountValueHistory(raw, expected);
  assert.equal(data.points[0].coordinate, 0);
  assert.equal(history.accountValueSummary(data).valuedDays, 3);
  assert.equal(history.formatValueUnits(BigInt("0")), "0.00");
  assert.equal(history.formatValueUnits(BigInt("1")), "<0.01");
});
test("a mismatched identity, duplicate date or floating-point value is rejected", () => {
  assert.equal(typeof history.parseAccountValueHistory, "function");
  const a = fixture();
  a.account_id = "G" + "A".repeat(55);
  assert.throws(() => history.parseAccountValueHistory(a, expected));
  const b = fixture();
  b.buckets[1].date = b.buckets[0].date;
  assert.throws(() => history.parseAccountValueHistory(b, expected));
  const c = fixture();
  (c.buckets[0] as Record<string, unknown>).value = 1;
  assert.throws(() => history.parseAccountValueHistory(c, expected));
});
test("complete claims reconcile holdings, valuations and coverage", () => {
  assert.equal(typeof history.parseAccountValueHistory, "function");
  const a = fixture();
  a.buckets[0].priced_asset_count = 1;
  assert.throws(() => history.parseAccountValueHistory(a, expected));
  const b = fixture();
  b.buckets[0].priced_value = "8";
  assert.throws(() => history.parseAccountValueHistory(b, expected));
  const c = fixture();
  c.buckets[0].state = "partial";
  c.buckets[0].value = null;
  assert.throws(() => history.parseAccountValueHistory(c, expected));
});
test("open dates and carried quotes cannot invent a historical close or future price", () => {
  assert.equal(typeof history.parseAccountValueHistory, "function");
  const a = fixture();
  a.buckets[0].state = "open";
  assert.throws(() => history.parseAccountValueHistory(a, expected));
  const b = fixture();
  b.buckets[0].oldest_price_date = "2026-11-02";
  assert.throws(() => history.parseAccountValueHistory(b, expected));
  const c = fixture();
  c.buckets[0].carried_price_count = 1;
  c.buckets[0].oldest_price_date = "2026-10-23";
  assert.throws(() => history.parseAccountValueHistory(c, expected));
  c.buckets[0].oldest_price_date = "2026-10-31";
  assert.doesNotThrow(() => history.parseAccountValueHistory(c, expected));
});
test("value history accepts Orion canonical pubnet network and rejects wrong-network payloads", () => {
  const valid = { ...fixture(), network: "pubnet" };
  assert.equal(history.parseAccountValueHistory(valid, expected).points.length, 3);
  for (const wrong of ["testnet", "futurenet", "unknown"]) {
    assert.throws(() => history.parseAccountValueHistory({ ...fixture(), network: wrong }, expected), /could not be verified/);
  }
});
