import { test } from "node:test";
import assert from "node:assert/strict";
import {
  aggregationPath,
  assetParams,
  DAY,
  loadPairHistory,
  loadPriceHistory,
  priceRange,
  priceSeries,
  readAggregations,
  WEEK,
  type Aggregation,
} from "../src/lib/asset-price-history";
import { USDC } from "../src/lib/explorer-discovery";

const EURC = "EURC:GDHU6WRG4IEQXM5NZ4BMPKOXHW76MZM4Y2IEMFDVXBSDP6SJY4ITNPP2";
const T0 = Date.UTC(2024, 0, 1);
const TWeek = Math.floor(T0 / WEEK) * WEEK;
const agg = (t: number, avg: string): Aggregation => ({ timestamp: String(t), avg });

test("asset params cover native, alphanum4 and alphanum12", () => {
  assert.deepEqual(assetParams("base", "native"), { base_asset_type: "native" });
  assert.deepEqual(assetParams("counter", "XLM"), { counter_asset_type: "native" });
  assert.equal(assetParams("base", EURC).base_asset_type, "credit_alphanum4");
  assert.equal(assetParams("base", EURC.replace("EURC:", "LONGERCODE:")).base_asset_type, "credit_alphanum12");
  assert.throws(() => assetParams("base", "BROKEN"));
});
test("classic aggregation parameters reject malformed exact asset identities", () => {
  for (const invalid of [EURC + ":", EURC + "::extra", EURC.slice(0, -1) + "A", EURC.replace("EURC:", "EU_C:")]) {
    assert.throws(() => assetParams("base", invalid), /Unsupported asset/);
  }
});
test("all-range classic history validates both assets before any issuer-origin read", async () => {
  const paths: string[] = [];
  await assert.rejects(loadPairHistory("native", EURC + "::extra", "all", T0, async path => {
    paths.push(path);
    return { _embedded: { records: [] } };
  }), /Issuer-backed history is unavailable/);
  assert.deepEqual(paths, []);
});
test("range defaults to 30 days and accepts all", () => {
  assert.equal(priceRange("all"), "all");
  assert.equal(priceRange("365"), "365");
  assert.equal(priceRange("12"), "30");
  assert.equal(priceRange(null), "30");
});
test("aggregation path aligns start to the resolution and reads ascending", () => {
  const url = new URL(aggregationPath(EURC, USDC, DAY, T0 + 5000), "https://x.invalid");
  assert.equal(url.pathname, "/trade_aggregations");
  assert.equal(url.searchParams.get("start_time"), String(T0));
  assert.equal(url.searchParams.get("order"), "asc");
  assert.equal(url.searchParams.get("limit"), "200");
  assert.equal(url.searchParams.get("counter_asset_code"), "USDC");
  assert.equal(new URL(aggregationPath(EURC, USDC, WEEK, 0), "https://x.invalid").searchParams.get("start_time"), "0");
});
test("reading follows full pages to the end and stops on a short page", async () => {
  const calls: string[] = [];
  const pages = [
    Array.from({ length: 200 }, (_, i) => agg(T0 + i * DAY, "1")),
    [agg(T0 + 200 * DAY, "1")],
  ];
  const rows = await readAggregations(async (p) => {
    calls.push(p);
    return { _embedded: { records: pages[calls.length - 1] ?? [] } };
  }, EURC, USDC, DAY, T0);
  assert.equal(rows.length, 201);
  assert.equal(calls.length, 2);
  assert.equal(new URL(calls[1], "https://x.invalid").searchParams.get("start_time"), String(T0 + 200 * DAY));
});

test("open trade aggregation pages reject a conflicting pair or window witness", async () => {
  const rows = [agg(T0, "7.0000001")];
  const read = (alter: (self: URL) => void) => async (path: string) => {
    const self = new URL(path, "https://pubnet.stellarchain.io");
    alter(self);
    return { _embedded: { records: rows }, _links: { self: { href: self.href } }, coverage: { complete: true } };
  };
  await assert.rejects(readAggregations(read(self => self.searchParams.set("counter_asset_code", "WRNG")), EURC, USDC, DAY, T0), /different market pair/);
  await assert.rejects(readAggregations(read(self => self.searchParams.set("resolution", "3600000")), EURC, USDC, DAY, T0), /different trade aggregation window/);
  await assert.rejects(readAggregations(read(self => { self.hostname = "example.org"; }), EURC, USDC, DAY, T0), /different market source/);
  const compatible = await readAggregations(read(self => self.searchParams.delete("resolution")), EURC, USDC, DAY, T0);
  assert.equal(compatible.complete, true);
  assert.deepEqual([...compatible], rows);
});

test("open trade aggregation observations keep raw decimals and do not coerce hex fields", async () => {
  for (const row of [agg(T0, "0x20"), { timestamp: `0x${T0.toString(16)}`, avg: "7.0000001" }]) {
    await assert.rejects(readAggregations(async () => ({ _embedded: { records: [row] } }), EURC, USDC, DAY, T0), /invalid price observations/i);
  }
  const rows = [
    { timestamp: T0, avg: "7.0000001", base_volume: "9007199254740993.0000001" },
    { timestamp: String(T0 + DAY), avg: null },
    { timestamp: String(T0 + 2 * DAY) },
  ];
  const result = await readAggregations(async () => ({ _embedded: { records: rows } }), EURC, USDC, DAY, T0);
  assert.deepEqual([...result], rows);
  assert.deepEqual(priceSeries(result, null, null, DAY, T0 + 2 * DAY).map(point => point.value), [7.0000001, null, null]);
});
test("an explicit request budget cannot silently truncate price history", async () => {
  let n = 0;
  await assert.rejects(readAggregations(async () => {
    n++;
    return { _embedded: { records: Array.from({ length: 200 }, (_, i) => agg(T0 + (n * 200 + i) * DAY, "1")) } };
  }, EURC, USDC, DAY, T0, 3), /history.*incomplete|incomplete.*history/i);
  assert.equal(n, 3);
});
test("price history has no twelve-page total cap and retains partial source coverage", async () => {
  let n = 0;
  const start = Date.UTC(2016, 0, 1);
  const rows = await readAggregations(async () => {
    const index = n++;
    return { coverage: { complete: false }, _embedded: { records: Array.from({ length: index < 13 ? 200 : 1 }, (_, i) => agg(start + (index * 200 + i) * DAY, "1")) } };
  }, EURC, USDC, DAY, start);
  assert.equal(n, 14); assert.equal(rows.length, 2601); assert.equal(rows.complete, false);
});
test("series starts at the first trade, fills quiet buckets with gaps and runs to now", () => {
  const now = T0 + 3 * DAY + 1000;
  const points = priceSeries([agg(T0, "1.08"), agg(T0 + 2 * DAY, "1.1")], null, null, DAY, now);
  assert.deepEqual(points.map((p) => [p.date, p.value]), [
    ["2024-01-01", 1.08],
    ["2024-01-02", null],
    ["2024-01-03", 1.1],
    ["2024-01-04", null],
  ]);
  assert.equal(points.at(-1)!.provisional, true);
  assert.equal(points[0].provisional, false);
});
test("without a USDC market, prices route through XLM per bucket", () => {
  const points = priceSeries([], [agg(T0, "10"), agg(T0 + DAY, "12")], [agg(T0, "0.1")], DAY, T0 + DAY + 1);
  assert.deepEqual(points.map((p) => p.value), [1, null]);
  assert.equal(points.routed, 1);
});
test("quiet USDC buckets are filled from the XLM route; direct prices win when both exist", () => {
  const points = priceSeries(
    [agg(T0, "1.08"), agg(T0 + 2 * DAY, "1.1")],
    [agg(T0, "99"), agg(T0 + DAY, "10.9")],
    [agg(T0, "1"), agg(T0 + DAY, "0.1")],
    DAY,
    T0 + 2 * DAY + 1,
  );
  assert.deepEqual(points.map((p) => p.value && +p.value.toFixed(4)), [1.08, 1.09, 1.1]);
  assert.equal(points.routed, 1);
});
test("invalid or zero averages are gaps, and no trades means no series", () => {
  assert.deepEqual(priceSeries([agg(T0, "0"), agg(T0 + DAY, "x")], null, null, DAY, T0 + DAY).map((p) => p.value), [null, null]);
  assert.deepEqual([...priceSeries([], [], [], DAY, T0)], []);
});
test("loading all history uses weekly buckets from the beginning; USDC itself has no series", async () => {
  const seen: string[] = [];
  const result = await loadPriceHistory(EURC, "all", TWeek + WEEK, async (p) => {
    if (p.startsWith("/trade_aggregations")) seen.push(p);
    return { _embedded: { records: [agg(TWeek, "1.08")] } };
  });
  assert.equal(result.resolution, WEEK);
  assert.equal(result.routed, false, "every bucket had a direct USDC price");
  assert.equal(new URL(seen[0], "https://x.invalid").searchParams.get("start_time"), "0");
  assert.equal(result.points[0].value, 1.08);
  assert.deepEqual((await loadPriceHistory(USDC, "all", T0, async () => ({ _embedded: { records: [] } }))).points, []);
});
test("loading falls back to the XLM route when the USDC pair has no trades", async () => {
  const result = await loadPriceHistory(EURC, "7", T0 + DAY, async (p) => {
    const url = new URL(p, "https://x.invalid");
    const counterUsdc = url.searchParams.get("counter_asset_code") === "USDC";
    const baseNative = url.searchParams.get("base_asset_type") === "native";
    if (counterUsdc && !baseNative) return { _embedded: { records: [] } };
    return { _embedded: { records: [agg(T0, baseNative ? "0.1" : "10")] } };
  });
  assert.equal(result.routed, true);
  assert.equal(result.points[0].value, 1);
});
test("pair history reads the pair directly, weekly from the start for all", async () => {
  const seen: string[] = [];
  const r = await loadPairHistory("native", EURC, "all", TWeek + WEEK, async (p) => {
    if (p.startsWith("/trade_aggregations")) seen.push(p);
    return { _embedded: { records: [agg(TWeek, "0.11")] } };
  });
  const url = new URL(seen[0], "https://x.invalid");
  assert.equal(url.searchParams.get("base_asset_type"), "native");
  assert.equal(url.searchParams.get("counter_asset_code"), "EURC");
  assert.equal(url.searchParams.get("start_time"), "0");
  assert.equal(r.resolution, WEEK);
  assert.equal(r.points[0].value, 0.11);
  assert.equal(seen.length, 1);
});


test("all pair reference prices are bounded by matching issuer creation records", async () => {
  const issuer = EURC.split(":")[1], paths: string[] = [];
  await loadPairHistory("native", EURC, "all", T0 + WEEK, async path => {
    if (path.startsWith("/accounts/")) return { coverage: { complete: true }, _embedded: { records: [{ type: "create_account", transaction_successful: true, account: issuer, created_at: new Date(T0).toISOString() }] } } as unknown as Awaited<ReturnType<import("../src/lib/asset-price-history").Reader>>;
    paths.push(path);
    return { _embedded: { records: [agg(Math.floor(T0 / WEEK) * WEEK, "0.11")] } };
  });
  assert.equal(new URL(paths[0], "https://example.invalid").searchParams.get("start_time"), String(Math.floor(T0 / WEEK) * WEEK));
});
