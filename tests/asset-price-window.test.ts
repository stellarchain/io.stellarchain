import { test } from "node:test";
import assert from "node:assert/strict";
import { directoryRows, nativeMarketRow, priceDayLabel } from "../src/components/explorer/asset-market-model";
import { USDC, type PriceDay } from "../src/lib/explorer-discovery";

// Asset prices are daily references. The newest day is still in progress, so a
// price or a change taken from it compares part of a day with whole ones.

const ISSUER = "GBNZILSTVQZ4R7IKQDGHYGY2QXL5QOFJYQMXPKWRRM5PAV7Y4M67AQUA";
const AQUA = "AQUA:" + ISSUER, QUIET = "QUIET:" + ISSUER;
const record = (id: string) => {
  const [asset_code, asset_issuer] = id.split(":");
  return { asset_code, asset_issuer, asset_type: "credit_alphanum4" } as unknown as Parameters<typeof directoryRows>[0][number];
};
const OPEN = Date.UTC(2026, 11, 7); // 7 Dec 2026, the day in progress
const date = (ago: number) => new Date(OPEN - ago * 86400000).toISOString().slice(0, 10);
/** One day of prices, `ago` days before the open day. Day 0 is the open one unless told otherwise; "unstated" leaves the flag off. */
const day = (ago: number, prices: Record<string, string>, complete: boolean | "unstated" = ago !== 0): PriceDay => ({
  timestamp: date(ago) + "T00:00:00Z",
  breakdown: Object.entries(prices).map(([asset, value]) => ({ base_asset: asset, counter_asset: USDC, value })),
  ...(complete === "unstated" ? {} : { complete }),
});
/** Newest first, as the provider returns them: the open day, then `completed` closed days priced by `price(ago)`. */
const history = (completed: number, price: (ago: number) => Record<string, string>, open: Record<string, string> = {}) =>
  [day(0, open), ...Array.from({ length: completed }, (_, i) => day(i + 1, price(i + 1)))];
const close = (actual: number | null, expected: number) => assert.ok(actual !== null && Math.abs(actual - expected) < 1e-9, `${actual} ≠ ${expected}`);

test("price and 1D change come from the latest completed day, whatever the open day has traded so far", () => {
  const prices = (ago: number) => ({ [AQUA]: ago === 1 ? "0.0110" : "0.0100", native: "0.2000" });
  const [calm] = directoryRows([record(AQUA)], history(8, prices, { [AQUA]: "0.0100" }), 7);
  const [spiking] = directoryRows([record(AQUA)], history(8, prices, { [AQUA]: "0.0900" }), 7);
  for (const row of [calm, spiking]) {
    assert.equal(row.price, 0.011);
    close(row.daily, 10);
    close(row.change, 10);
    assert.deepEqual(row.priceDay, { date: "2026-12-06", provisional: false });
  }
});

test("the N-day change compares the completed day with the completed day N days before it", () => {
  // 0.0080 eight days before the open day, rising 0.0010 a day to 0.0150 on the last completed one.
  const days = history(8, (ago) => ({ [AQUA]: (0.016 - ago * 0.001).toFixed(4) }), { [AQUA]: "0.5000" });
  const [row] = directoryRows([record(AQUA)], days, 7);
  assert.equal(row.price, 0.015);
  close(row.change, (0.015 / 0.008 - 1) * 100);
  close(row.daily, (0.015 / 0.014 - 1) * 100);
});

test("the line beside a change runs between the same two completed days and leaves the open day out", () => {
  const days = history(10, (ago) => ({ [AQUA]: (0.02 - ago * 0.001).toFixed(4) }), { [AQUA]: "0.9000" });
  const [row] = directoryRows([record(AQUA)], days, 7);
  assert.deepEqual(row.series.map((point) => point.date), ["2026-11-29", "2026-11-30", "2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04", "2026-12-05", "2026-12-06"]);
  assert.ok(row.series.every((point) => !point.provisional));
  assert.equal(row.series.at(-1)!.value, row.price);
  close(row.change, (row.series.at(-1)!.value! / row.series[0].value! - 1) * 100);
});

test("every row is measured on the same day, and an asset with no trade that day has no price rather than an older one", () => {
  const days = history(8, (ago) => ({ [AQUA]: "0.0100", ...(ago === 1 ? {} : { [QUIET]: "2.0000" }) }), { [QUIET]: "3.0000" });
  const [aqua, quiet] = directoryRows([record(AQUA), record(QUIET)], days, 7);
  assert.deepEqual(aqua.priceDay, quiet.priceDay);
  assert.equal(aqua.price, 0.01);
  assert.deepEqual([quiet.price, quiet.daily, quiet.change], [null, null, null]);
  // Its earlier days are still drawn; the missing day is a gap.
  assert.equal(quiet.series.at(-1)!.value, null);
  assert.equal(quiet.series.at(-2)!.value, 2);
});

test("a 30-day change needs the completed day 30 days back, and is unavailable without it", () => {
  const prices = (ago: number) => ({ [AQUA]: ago === 31 ? "0.0050" : "0.0100" });
  // 31 completed days reach it: 6 Dec against 6 Nov.
  const [reached] = directoryRows([record(AQUA)], history(31, prices), 30);
  close(reached.change, 100);
  assert.deepEqual([reached.series.length, reached.series[0].date, reached.series.at(-1)!.date], [31, "2026-11-06", "2026-12-06"]);
  // 30 completed days do not: the change is unknown, never taken against a nearer day.
  const [short] = directoryRows([record(AQUA)], history(30, prices), 30);
  assert.equal(short.change, null);
  assert.equal(short.price, 0.01);
  close(short.daily, 0);
});

test("XLM is priced on the same completed day as the issued assets", () => {
  const days = history(8, (ago) => ({ native: ago === 8 ? "0.2000" : "0.2500", [AQUA]: "0.0100" }), { native: "0.4000" });
  const native = nativeMarketRow(days, 7), [aqua] = directoryRows([record(AQUA)], days, 7);
  assert.deepEqual(native.priceDay, aqua.priceDay);
  assert.equal(native.price, 0.25);
  close(native.change, 25);
  close(native.daily, 0);
  assert.equal(native.series.some((point) => point.provisional), false);
});

test("an open day is used only when no completed day was returned, and is marked provisional", () => {
  const [row] = directoryRows([record(AQUA)], [day(0, { [AQUA]: "0.0100" })], 7);
  assert.equal(row.price, 0.01);
  assert.deepEqual(row.priceDay, { date: "2026-12-07", provisional: true });
  assert.deepEqual([row.daily, row.change], [null, null]);
  assert.equal(priceDayLabel(row.priceDay), "7 Dec, provisional");
  assert.deepEqual(row.series.map((point) => point.provisional), [true]);
});

test("a day that does not say whether it is complete counts as a closed day", () => {
  const days = [day(0, { [AQUA]: "0.0300" }, "unstated"), day(1, { [AQUA]: "0.0200" }, "unstated")];
  const [row] = directoryRows([record(AQUA)], days, 7);
  assert.deepEqual(row.priceDay, { date: "2026-12-07", provisional: false });
  assert.equal(row.price, 0.03);
  close(row.daily, 50);
});

test("no returned day leaves the price, both changes and the price day unknown", () => {
  const [row] = directoryRows([record(AQUA)], [], 7);
  assert.deepEqual([row.price, row.daily, row.change, row.priceDay, row.series], [null, null, null, null, []]);
  assert.equal(nativeMarketRow([], 30).priceDay, null);
  assert.equal(priceDayLabel(null), null);
});

test("the price day is named as a calendar day", () => {
  assert.equal(priceDayLabel({ date: "2026-12-06", provisional: false }), "6 Dec");
  assert.equal(priceDayLabel({ date: "2027-01-01", provisional: false }), "1 Jan");
});
