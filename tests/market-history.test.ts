import { test } from "node:test";
import assert from "node:assert/strict";
import { DAY } from "../src/lib/asset-price-history";
import { STELLAR_HISTORY_START } from "../src/lib/chain-history";
import { loadMarketHistory, marketHistoryWindow, marketHistoryRange } from "../src/lib/market-history";

const issuer = "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN";
const identity = { base: "USDC:" + issuer, counter: "native" };
const end = Date.UTC(2026, 10, 15), origin = Date.UTC(2021, 0, 19);
const bucket = (time: number) => ({ timestamp: String(time), open: "7.0000001", high: "8.0000001", low: "6.0000001", close: "7.5000001", avg: "7.1234567", base_volume: "9007199254740993.0000001", counter_volume: "7.0000001", trade_count: "1" });
const creation = (complete = true) => ({ coverage: { complete }, _embedded: { records: [{ type: "create_account", transaction_successful: true, account: issuer, created_at: new Date(origin + 1000).toISOString() }] } });

test("market periods include all, a year and inclusive custom dates without future days", () => {
  assert.equal(marketHistoryRange("all"), "all");
  assert.equal(marketHistoryRange("365"), "365");
  assert.equal(marketHistoryRange("wrong"), "30");
  assert.deepEqual(marketHistoryWindow("custom", end + 2000, { from: "2021-01-19", through: "2021-01-21" }), { from: origin, to: origin + 3 * DAY });
  assert.throws(() => marketHistoryWindow("custom", end, { from: "2026-11-15", through: "2026-11-15" }), /completed UTC/);
  assert.throws(() => marketHistoryWindow("custom", end, { from: "2026-02-30", through: "2026-03-01" }), /valid UTC/);
});

test("all market history covers the issuer lifetime in contiguous bounded reads without a total-page cap", async () => {
  const paths: string[] = []; let active = 0, peak = 0;
  const result = await loadMarketHistory(identity, "all", end, async path => {
    paths.push(path);
    if (path.startsWith("/accounts/")) return creation();
    active++; peak = Math.max(peak, active); await new Promise(resolve => setTimeout(resolve, 1)); active--;
    const u = new URL(path, "https://example.invalid"), from = Number(u.searchParams.get("start_time")), to = Number(u.searchParams.get("end_time"));
    assert.ok(to - from <= 200 * DAY);
    assert.equal(u.searchParams.get("base_asset_issuer"), issuer);
    return { coverage: { complete: true, venues: ["sdex", "amm"], missing_buckets_semantics: "no_trades" }, _embedded: { records: Array.from({ length: (to - from) / DAY }, (_, i) => bucket(from + i * DAY)) } };
  });
  assert.equal(result.from, origin);
  assert.equal(result.to, end);
  assert.equal(result.records.length, (end - origin) / DAY);
  assert.equal(result.records[0].base_volume, "9007199254740993.0000001");
  assert.equal(result.records.at(-1)?.timestamp, String(end - DAY));
  assert.ok(paths.filter(p => p.startsWith("/trade_aggregations")).length > 10);
  assert.equal(peak, 2);
  assert.equal(result.complete, true);
});

test("empty date windows do not stop an all-history scan; unverified origins do not become creation dates", async () => {
  let windows = 0;
  const result = await loadMarketHistory(identity, "all", end, async path => {
    if (path.startsWith("/accounts/")) return creation(false);
    windows++;
    return { _embedded: { records: [] } };
  });
  assert.equal(result.from, Date.parse(STELLAR_HISTORY_START + "T00:00:00Z"));
  assert.ok(windows > 12);
  assert.equal(result.records.length, 0);
  assert.equal(result.complete, undefined);
});

for (const [label, gap] of [
  ["truncation", { truncated: true }],
  ["missing ledgers", { missing_ranges: [{ from_ledger: 500, to_ledger: 600 }] }],
] as const) {
  test(`market All history does not narrow its issuer origin when the source reports ${label}`, async () => {
    const starts: number[] = [];
    const result = await loadMarketHistory(identity, "all", end, async path => {
      if (path.startsWith("/accounts/")) return { ...creation(), coverage: { complete: true, ...gap } };
      starts.push(Number(new URL(path, "https://example.invalid").searchParams.get("start_time")));
      return { _embedded: { records: [] } };
    });
    const fallback = Date.parse(STELLAR_HISTORY_START + "T00:00:00Z");
    assert.equal(result.originVerified, false);
    assert.equal(result.from, fallback);
    assert.equal(starts[0], fallback);
    assert.equal(result.to, end);
  });
}

test("year history crosses the 200-record boundary and keeps source gaps", async () => {
  let calls = 0;
  const result = await loadMarketHistory(identity, "365", end, async path => {
    if (path.startsWith("/accounts/")) return creation();
    calls++; const u = new URL(path, "https://example.invalid"), from = Number(u.searchParams.get("start_time"));
    return { coverage: { complete: false, venues: ["sdex"] }, _embedded: { records: [bucket(from)] } };
  });
  assert.equal(calls, 2); assert.equal(result.points.length, 365); assert.equal(result.records.length, 2);
  assert.equal(result.points[1].value, null); assert.equal(result.complete, false);
});

test("the week visits every 5-minute bucket in contiguous pages of at most 200", async () => {
  const minutes = 300000, now = Date.UTC(2026, 10, 15, 12, 7), to = Date.UTC(2026, 10, 15, 12, 5), from = to - 7 * DAY;
  const pages: [number, number][] = [];
  const result = await loadMarketHistory(identity, "7", now, async path => {
    if (path.startsWith("/accounts/")) return creation();
    const u = new URL(path, "https://example.invalid"), start = Number(u.searchParams.get("start_time")), end = Number(u.searchParams.get("end_time"));
    assert.equal(u.searchParams.get("resolution"), String(minutes));
    assert.ok(end - start <= 200 * minutes);
    pages.push([start, end]);
    return { coverage: { complete: true }, _embedded: { records: [bucket(start)] } };
  });
  const ordered = pages.sort((a, b) => a[0] - b[0]);
  assert.equal(ordered.length, Math.ceil(7 * DAY / (200 * minutes)));
  assert.equal(ordered[0][0], from);
  assert.equal(ordered.at(-1)![1], to);
  ordered.slice(1).forEach(([start], index) => assert.equal(start, ordered[index][1]));
  assert.equal(result.resolution, minutes);
  assert.equal(result.points.length, 7 * DAY / minutes);
  assert.equal(result.points[0].time, from);
  assert.equal(result.records.length, ordered.length);
});

test("windows Orion could not fill are counted, so the chart can read them again", async () => {
  const now = Date.UTC(2026, 10, 15, 12, 7);
  let page = 0;
  const result = await loadMarketHistory(identity, "7", now, async path => {
    if (path.startsWith("/accounts/")) return creation();
    const start = Number(new URL(path, "https://example.invalid").searchParams.get("start_time"));
    // The third window came back empty because Orion's upstream was briefly unavailable.
    return ++page === 3 ? { coverage: { complete: false, reason: "recent_upstream_unavailable" }, _embedded: { records: [] } } : { coverage: { complete: true }, _embedded: { records: [bucket(start)] } };
  });
  assert.equal(result.unfilled, 1);
  assert.equal(result.complete, false);
  // A partial page that still holds data is incomplete but not unfilled.
  const partial = await loadMarketHistory(identity, "30", end, async path => path.startsWith("/accounts/") ? creation() : { coverage: { complete: false }, _embedded: { records: [bucket(Number(new URL(path, "https://example.invalid").searchParams.get("start_time")))] } });
  assert.equal(partial.unfilled, 0);
  assert.equal(partial.complete, false);
});

test("a failed or inconsistent page never becomes a successful partial full-history result", async () => {
  await assert.rejects(loadMarketHistory(identity, "365", end, async path => {
    const from = Number(new URL(path, "https://example.invalid").searchParams.get("start_time"));
    return { _embedded: { records: [bucket(from - DAY)] } };
  }), /out-of-window/);
  await assert.rejects(loadMarketHistory(identity, "365", end, async () => { throw new Error("Unavailable page"); }), /Unavailable page/);
});

test("cancelled history traversal stops queued reads", async () => {
  const controller = new AbortController();let calls = 0;
  await assert.rejects(loadMarketHistory(identity, "all", end, async path => {
    calls++;
    if (path.startsWith("/accounts/")) return creation();
    controller.abort(); return { _embedded: { records: [] } };
  }, { signal: controller.signal }), /abort/i);
  assert.ok(calls <= 3);
});


test("custom and preset windows never plot candles before a known issuer creation", async () => {
  let aggregationReads = 0;
  const result = await loadMarketHistory(identity, "custom", end, async path => {
    if (path.startsWith("/accounts/")) return creation();
    aggregationReads++; throw new Error("Pre-issuer history must not be requested");
  }, { custom: { from: "2019-01-01", through: "2019-01-31" } });
  assert.equal(aggregationReads, 0);
  assert.equal(result.points.length, 31);
  assert.ok(result.points.every(point => point.value === null));
  assert.equal(result.records.length, 0);
});


test("issuer origin uses UTC rather than an offset timestamp's written date", async () => {
  const result = await loadMarketHistory(identity, "all", end, async path => {
    if (path.startsWith("/accounts/")) return { coverage: { complete: true }, _embedded: { records: [{ type: "create_account", transaction_successful: true, account: issuer, created_at: "2021-01-19T01:00:00+02:00" }] } };
    return { _embedded: { records: [] } };
  });
  assert.equal(result.from, Date.UTC(2021, 0, 18));
});


test("issuer origin must be observed by the exact cutoff even within one millisecond", async () => {
  const through = Date.UTC(2026, 10, 20);
  const history = (created_at: string) => loadMarketHistory(identity, "all", through, async path => {
    if (path.startsWith("/accounts/")) return { coverage: { complete: true }, _embedded: { records: [{ type: "create_account", transaction_successful: true, account: issuer, created_at }] } };
    return { _embedded: { records: [] } };
  });
  const future = await history("2026-11-20T00:00:00.0001Z");
  assert.equal(future.originVerified, false);
  assert.equal(future.from, Date.parse(STELLAR_HISTORY_START + "T00:00:00Z"));
  const atCutoff = await history("2026-11-20T02:00:00.0000+02:00");
  assert.equal(atCutoff.originVerified, true);
  assert.equal(atCutoff.from, through);
});

test("a failed create-account attempt does not establish an issuer origin", async () => {
  const result = await loadMarketHistory(identity, "all", end, async path => {
    if (path.startsWith("/accounts/")) return { coverage: { complete: true }, _embedded: { records: [{ type: "create_account", transaction_successful: false, account: issuer, created_at: new Date(origin).toISOString() }] } };
    return { _embedded: { records: [] } };
  });
  assert.equal(result.originVerified, false);
  assert.equal(result.from, Date.parse(STELLAR_HISTORY_START + "T00:00:00Z"));
});
