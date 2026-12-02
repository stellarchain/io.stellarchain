import { strict as assert } from "node:assert";
import { test } from "node:test";
import {
  FIAT_CURRENCIES,
  cexCandleRequest,
  cexSpot,
  parseCexLatest,
  parseCexCandles,
  historicalReference,
  decimalUnits,
  referenceValue,
  quoteInXlm,
  quoteInUsd,
  candlePath,
  quoteIsStale,
  loadCexCandleHistory,
  cexSampleCandles,
  cexPriceLabel,
} from "../src/lib/cex-prices";
import { USDC } from "../src/lib/explorer-discovery";
import { usdcHistoryValue } from "../src/lib/usd-value-history";
import {
  formatTransactionFiatValue,
  formatTransactionUsdValue,
  isTransactionDexRequest,
  parseTransactionCandleHistory,
  parseTransactionDexHistory,
  transactionDexReference,
  transactionDexPath,
  transactionCandlePath,
} from "../src/lib/transaction-value";
import { valueAccountBalances } from "../src/lib/account-balances";
import { poolDirectoryRows } from "../src/lib/pool-directory";
import { poolReserveValues } from "../src/lib/pool-detail";
import { NATIVE_USDC_POOL } from "./fixtures/classic-pool";

const asset = { stellar_asset: "native", symbol: "XLM" };
const sync = { stale: false };
const quote = {
  usd: { price: 0.15, last_updated_at: "2026-11-12T12:01:00Z" },
  btc: { price: 0.000002, last_updated_at: "2026-11-12T12:01:00Z" },
};
const bar = {
  timestamp: "2026-11-12T12:00:00Z",
  unix_ts: 1794484800,
  time_close: "2026-11-12T12:14:59Z",
  interval: "15m",
  quote: "USD" as const,
  open: 0.14,
  high: 0.16,
  low: 0.13,
  close: 0.15,
  volume: 10,
};
function page(records = [bar]) {
  return {
    asset,
    sync,
    quote,
    _embedded: { records },
    coverage: {
      from: "2014-08-05T05:45:00Z",
      through: bar.time_close,
      complete: true,
      interval: "15m",
      quote: "USD",
    },
  };
}

test("CEX adapters verify native identity, quote, OHLC integrity and sorted unique times", () => {
  assert.equal(parseCexLatest({ asset, sync, quote }).quote.usd.price, 0.15);
  assert.throws(() =>
    parseCexLatest({ asset: { ...asset, symbol: "BTC" }, sync, quote }),
  );
  assert.throws(() =>
    parseCexLatest({
      asset,
      sync,
      quote: { ...quote, usd: { ...quote.usd, price: NaN } },
    }),
  );
  assert.equal(parseCexCandles(page(), "15m", "USD").records[0].open, 0.14);
  assert.throws(() => parseCexCandles(page(), "15m", "BTC"));
  assert.throws(() =>
    parseCexCandles(page([{ ...bar, high: 0.12 }]), "15m", "USD"),
  );
  assert.throws(() => parseCexCandles(page([bar, bar]), "15m", "USD"));
});
test("transaction history uses containing candle OPEN, never a future close or a carried price", () => {
  const candles = parseCexCandles(page(), "15m", "USD").records;
  assert.equal(
    historicalReference(candles, "2026-11-12T12:07:00Z")?.price,
    0.14,
  );
  assert.equal(historicalReference(candles, "2026-11-12T11:59:59Z"), null);
  assert.equal(historicalReference(candles, "2026-11-12T12:15:00Z"), null);
});
test("valuations preserve exact amount digits including scientific prices and tiny fees", () => {
  assert.equal(decimalUnits("2e-7"), BigInt("200000000000"));
  assert.equal(
    referenceValue("9007199254740993.0000001", "0.15"),
    BigInt("1351079888211148950000015000000000"),
  );
  assert.equal(referenceValue("0.00001", "0.15"), BigInt("1500000000000"));
  assert.equal(referenceValue("garbage", "0.15"), null);
});
test("issued asset USD values bridge issuer-specific XLM rates without assuming USDC parity", () => {
  const token = "ABC:G" + "A".repeat(55);
  const pairs = [
    { base_asset: "native", counter_asset: USDC, value: "0.10" },
    { base_asset: token, counter_asset: USDC, value: "2" },
  ];
  assert.equal(quoteInXlm(USDC, pairs), 10);
  assert.equal(quoteInUsd(USDC, pairs, 0.15), 1.5);
  assert.equal(quoteInUsd(token, pairs, 0.15), 3);
  assert.equal(quoteInUsd("ABC:G" + "B".repeat(55), pairs, 0.15), null);
  assert.equal(quoteInUsd("native", [], null), null);
});
test("quote freshness follows the selected currency independently", () => {
  const now = Date.parse("2026-11-12T12:02:00Z");
  const latest = parseCexLatest({
    asset, sync, quote: {
      ...quote,
      btc: { ...quote.btc, last_updated_at: "2026-11-12T11:00:00Z" },
    },
  });
  assert.equal(quoteIsStale(latest, now, "USD"), false);
  assert.equal(quoteIsStale(latest, now, "BTC"), true);
  latest.quote.usd.last_updated_at = "2026-11-12T11:00:00Z";
  latest.quote.btc.last_updated_at = "2026-11-12T12:01:00Z";
  assert.equal(quoteIsStale(latest, now, "USD"), true);
  assert.equal(quoteIsStale(latest, now, "BTC"), false);
  latest.quote.btc.last_updated_at = "2026-11-12T12:04:00Z";
  assert.equal(quoteIsStale(latest, now, "BTC"), true);
});

test("Orion fiat spot quotes retain their own observation times and leave missing evidence unavailable", () => {
  assert.deepEqual(FIAT_CURRENCIES, ["USD", "EUR", "GBP"]);
  const now = Date.parse("2026-11-12T12:02:00Z");
  const latest = parseCexLatest({ asset, sync, quote: {
    ...quote,
    eur: { price: 0.12, last_updated_at: "2026-11-12T12:01:30Z" },
    gbp: { price: 0.1, last_updated_at: "2026-11-12T11:00:00Z" },
  } });
  assert.deepEqual(cexSpot(latest, "EUR"), { price: 0.12, last_updated_at: "2026-11-12T12:01:30Z" });
  assert.equal(quoteIsStale(latest, now, "EUR"), false);
  assert.equal(quoteIsStale(latest, now, "GBP"), true);
  const legacy = parseCexLatest({ asset, sync, quote });
  assert.equal(cexSpot(legacy, "USD")?.price, 0.15);
  assert.equal(cexSpot(legacy, "EUR"), undefined);
  assert.equal(quoteIsStale(legacy, now, "EUR"), true);
  assert.equal(cexSpot(parseCexLatest({ asset, sync, quote: {
    ...quote, eur: { price: -1, last_updated_at: quote.usd.last_updated_at },
  } }), "EUR"), undefined);
});

test("transaction fiat candle requests verify the selected currency and the actual UTC day", () => {
  const createdAt = "2026-11-12T12:07:00Z";
  const origin = "https://pubnet.stellarchain.io";
  const usd = transactionCandlePath(createdAt)!;
  const eur = transactionCandlePath(createdAt, "EUR")!;
  const gbp = transactionCandlePath(createdAt, "GBP")!;
  assert.equal(eur, usd.replace("quote=USD", "quote=EUR"));
  assert.equal(gbp, usd.replace("quote=USD", "quote=GBP"));
  assert.deepEqual(cexCandleRequest(new URL(eur, origin)), { interval: "15m", quote: "EUR" });
  assert.deepEqual(cexCandleRequest(new URL(gbp, origin)), { interval: "15m", quote: "GBP" });
  assert.equal(cexCandleRequest(new URL(eur + "&cursor=123", origin)), null);
  assert.equal(cexCandleRequest(new URL(eur.replace("quote=EUR", "quote=JPY"), origin)), null);

  const iso = (at: number) => new Date(at).toISOString();
  const dayDelta = 86400000;
  const at = Date.parse(bar.timestamp);
  const foreign = { ...bar, quote: "EUR", timestamp: iso(at + dayDelta),
    time_close: iso(Date.parse(bar.time_close) + dayDelta), unix_ts: (at + dayDelta) / 1000 };
  const data = { ...page(), _embedded: { records: [{ ...bar, quote: "EUR" }] },
    coverage: { ...page().coverage, quote: "EUR" } };
  assert.equal(historicalReference(parseTransactionCandleHistory(data, createdAt, "EUR").records, createdAt)?.price, 0.14);
  assert.throws(() => parseTransactionCandleHistory(data, createdAt, "GBP"), /candle/i);
  assert.throws(() => parseTransactionCandleHistory({
    ...data, _embedded: { records: [foreign] },
    coverage: { ...data.coverage, from: foreign.timestamp, through: foreign.time_close },
  }, createdAt, "EUR"), /outside the requested history window/);
});
test("candle windows have bounded requests and explicit quote/interval", () => {
  const path = candlePath(
    "1d",
    "BTC",
    "all",
    Date.parse("2026-11-12T12:00:00Z"),
  );
  assert.match(path, /limit=5000/);
  assert.match(path, /quote=BTC/);
  assert.match(path, /range=all/);
});

test("candle history follows every verified page beyond the 5000-row request size", async () => {
  const start = Date.parse("2014-08-05T00:00:00Z") / 1000;
  const rows = Array.from({ length: 5001 }, (_, i) => ({ ...bar, interval: "1d", unix_ts: start + i * 86400,
    timestamp: new Date((start + i * 86400) * 1000).toISOString(), time_close: new Date((start + (i + 1) * 86400 - 1) * 1000).toISOString() }));
  const path = candlePath("1d", "USD", "all", Date.now());
  const next = new URL(path, "https://pubnet.stellarchain.io");
  next.searchParams.set("cursor", String(rows[1].unix_ts));
  const reads: string[] = [];
  const response = (records: typeof rows) => ({ ...page(), _embedded: { records }, coverage: { ...page().coverage, from: rows[0].timestamp, through: rows.at(-1)!.time_close, interval: "1d" } });
  const history = await loadCexCandleHistory(path, "1d", "USD", async p => {
    reads.push(p);
    return reads.length === 1 ? { ...response(rows.slice(1)), _links: { next: { href: next.toString() } } } : response(rows.slice(0, 1));
  });
  assert.equal(reads.length, 2);
  assert.equal(history.records.length, 5001);
  assert.equal(history.records[0].unix_ts, start);
  assert.equal(history.records.at(-1)!.unix_ts, rows.at(-1)!.unix_ts);
});

test("candle history rejects unsafe, mismatched or nonadvancing continuation and tail failures", async () => {
  const path = candlePath("15m", "USD", "all", Date.now());
  for (const href of [
    "https://example.com/prices/cex/candles?cursor=1",
    "/transactions?cursor=1",
    path,
    path + "&cursor=1",
    path.replace("quote=USD", "quote=BTC") + "&cursor=" + bar.unix_ts,
  ]) await assert.rejects(() => loadCexCandleHistory(path, "15m", "USD", async () => ({ ...page(), _links: { next: { href } } })), /continuation|consistent/i);
  let calls = 0;
  await assert.rejects(() => loadCexCandleHistory(path, "15m", "USD", async () => {
    if (calls++) throw Error("tail unavailable");
    return { ...page(), _links: { next: { href: path + "&cursor=" + bar.unix_ts } } };
  }), /tail unavailable/);
});

test("candle history cannot claim a reported full index when continuation is missing", async () => {
  await assert.rejects(() => loadCexCandleHistory(candlePath("15m", "USD", "all", Date.now()), "15m", "USD", async () => ({
    ...page(), coverage: { ...page().coverage, total_records: 2 },
  })), /incomplete|continuation/i);
});

test("candle history rejects bars outside source coverage or the requested UTC dates", async () => {
  const at = Date.parse("2026-11-13T00:00:00Z");
  const candle = { ...bar, interval: "1d", timestamp: new Date(at).toISOString(), unix_ts: at / 1000,
    time_close: new Date(at + 86400000 - 1000).toISOString() };
  const path = "/prices/cex/candles?interval=1d&quote=USD&from=2026-11-14&to=2026-11-14&order=asc&limit=5000";
  for (const from of ["2026-11-14T00:00:00Z", "2026-11-01T00:00:00Z"]) {
    await assert.rejects(() => loadCexCandleHistory(path, "1d", "USD", async () => ({ ...page(),
      _embedded: { records: [candle] }, coverage: { from, through: "2026-11-14T23:59:59Z", complete: true, interval: "1d", quote: "USD" },
    })), /inconsistent|outside|window/i);
  }
});

test("an observed open candle may end after the source's current observation time", async () => {
  const at = Date.parse("2026-11-15T00:00:00Z");
  const data = { ...page(), _embedded: { records: [{ ...bar, interval: "1d", timestamp: new Date(at).toISOString(), unix_ts: at / 1000,
    time_close: "2026-11-15T23:59:59Z" }] }, coverage: { from: "2026-11-15T00:00:00Z", through: "2026-11-15T12:00:00Z", complete: false, interval: "1d", quote: "USD" } };
  const result = await loadCexCandleHistory("/prices/cex/candles?interval=1d&quote=USD&from=2026-11-15&to=2026-11-15&order=asc&limit=5000", "1d", "USD", async () => data);
  assert.equal(result.records.length, 1);
  assert.equal(result.coverage.complete, false);
});

test("canceling a candle reader never starts its queued continuation", async () => {
  const path = candlePath("15m", "USD", "all", Date.now());
  const controller = new AbortController();
  let reads = 0;
  await assert.rejects(() => loadCexCandleHistory(path, "15m", "USD", async () => {
    reads++;
    controller.abort();
    return { ...page(), _links: { next: { href: path + "&cursor=" + bar.unix_ts } } };
  }, { signal: controller.signal }), { name: "AbortError" });
  assert.equal(reads, 1);
});
test("historical USD conversions use dated rates and retain gaps, zero balances and exact quantities", () => {
  const day = "2026-11-12";
  const dex = [
    {
      timestamp: day + "T00:00:00Z",
      breakdown: [{ base_asset: USDC, counter_asset: "native", value: "10" }],
    },
  ];
  const candles = [
    {
      ...bar,
      timestamp: day + "T00:00:00Z",
      interval: "1d" as const,
      close: 0.15,
    },
  ];
  assert.equal(
    usdcHistoryValue("2", day, dex, candles),
    "3.000000000000000000",
  );
  assert.equal(usdcHistoryValue("2", "2026-11-11", dex, candles), null);
  assert.equal(usdcHistoryValue("2", day, [], candles), null);
  assert.equal(usdcHistoryValue("2", day, [...dex, ...dex], candles), null);
  assert.equal(usdcHistoryValue("0", day, [], []), "0");
  assert.equal(usdcHistoryValue(null, day, dex, candles), null);
});
test("historical USD conversions join an offset CEX candle to its UTC day", () => {
  const previousDay = "2026-11-11", day = "2026-11-12";
  const dex = [previousDay, day].map(date => ({
    timestamp: date + "T00:00:00Z",
    breakdown: [{ base_asset: USDC, counter_asset: "native", value: "10" }],
  }));
  const raw = page([{
    ...bar,
    timestamp: previousDay + "T19:00:00-05:00",
    unix_ts: Date.parse(day + "T00:00:00Z") / 1000,
    time_close: day + "T18:59:59-05:00",
    interval: "1d",
  }]);
  const candles = parseCexCandles({
    ...raw,
    coverage: { ...raw.coverage, from: day + "T00:00:00Z", through: day + "T23:59:59Z", interval: "1d" },
  }, "1d", "USD").records;
  assert.deepEqual(
    [previousDay, day].map(date => usdcHistoryValue("2", date, dex, candles)),
    [null, "3.000000000000000000"],
  );
});
test("account USD balances use CEX for native and never invent parity or missing prices", () => {
  const balances = [{ asset_type: "native", balance: "10.0000001" }];
  assert.equal(
    valueAccountBalances(balances, [], 0.15).totalUnits,
    BigInt("1500000015000000000"),
  );
  assert.equal(valueAccountBalances(balances, [], null).pricedCount, 0);
});
const dexAt = Date.parse("2026-11-12T12:07:00Z");
const dexPath = transactionDexPath(USDC, dexAt)!;
const dexBucket = (timestamp: string | number, avg = "10") => ({
  timestamp, avg, open: avg, high: avg, low: avg, close: avg,
  base_volume: "1", counter_volume: avg, trade_count: "1",
});
const dexPage = (records: unknown[]) => ({ _embedded: { records } });

test("transaction DEX reference uses only a completed fresh bucket and preserves issuer in reads", () => {
  const data = dexPage([dexBucket(String(dexAt - 7 * 60_000), "8"), dexBucket(dexAt - 22 * 60_000)]);
  const history = parseTransactionDexHistory(data, dexPath, dexAt + 60_000);
  assert.deepEqual(transactionDexReference(history, dexAt), { price: 10, timestamp: dexAt - 22 * 60_000 });
  assert.equal(transactionDexReference(history, dexAt + 3_600_000), null);
  assert.equal(transactionDexPath("USDC", dexAt), null);
  assert.match(dexPath, /base_asset_issuer=GA5Z/);
  assert.equal(transactionCandlePath("bad"), null);
  assert.equal(
    transactionCandlePath("2026-11-12T12:07:00Z"),
    transactionCandlePath("2026-11-12T13:22:00Z"),
  );
});

test("transaction DEX uses the second completed bucket across UTC midnight", () => {
  const midnight = Date.parse("2026-11-12T00:00:00Z"), at = midnight + 7 * 60_000, resolution = 900_000;
  const fallback = dexBucket(midnight - 2 * resolution);
  const path = transactionDexPath(USDC, at)!;
  const request = new URL(path, "https://pubnet.stellarchain.io");
  const from = Number(request.searchParams.get("start_time")), to = Number(request.searchParams.get("end_time"));
  const returned = [fallback].filter(row => Number(row.timestamp) >= from && Number(row.timestamp) < to);
  const history = parseTransactionDexHistory(dexPage(returned), path, at);

  assert.deepEqual(transactionDexReference(history, at), { price: 10, timestamp: fallback.timestamp });
  assert.equal(transactionDexReference(history, midnight + resolution), null);
  assert.equal(transactionDexPath(USDC, to - 1), path);
  assert.equal(to, Date.parse("2026-11-13T00:00:00Z"));
  assert.equal((to - from) / resolution, 98);
});

test("transaction DEX relay admission keeps both exact daily request shapes", () => {
  const current = new URL(dexPath, "https://pubnet.stellarchain.io");
  const midnight = Date.parse("2026-11-12T00:00:00Z");
  current.searchParams.set("start_time", String(midnight - 2 * 900_000));
  const legacy = new URL(current);
  legacy.searchParams.set("start_time", String(midnight - 900_000));
  const widened = new URL(current);
  widened.searchParams.set("start_time", String(midnight - 3 * 900_000));
  const unaligned = new URL(current);
  unaligned.searchParams.set("end_time", String(midnight + 86_400_000 + 1));

  assert.equal(isTransactionDexRequest(current), true);
  assert.equal(isTransactionDexRequest(legacy), true);
  assert.equal(isTransactionDexRequest(widened), false);
  assert.equal(isTransactionDexRequest(unaligned), false);
});

test("transaction DEX admission rejects contradictory pair, window and bucket evidence", () => {
  const source = new URL(dexPath, "https://pubnet.stellarchain.io");
  const timestamp = dexAt - 22 * 60_000;
  const row = dexBucket(timestamp);
  const decode = (raw: unknown) => parseTransactionDexHistory(raw, dexPath, dexAt);
  assert.equal(decode({ ...dexPage([row]), _links: { self: { href: source.href } } }).size, 1);
  for (const [field, value] of [["base_asset_code", "EURC"], ["resolution", "3600000"]]) {
    const foreign = new URL(source);
    foreign.searchParams.set(field, value);
    assert.throws(() => decode({ ...dexPage([row]), _links: { self: { href: foreign.href } } }), /different market|different trade aggregation/);
  }
  for (const rows of [
    [null],
    [{ ...row, avg: "0x10" }],
    [{ ...row, timestamp: timestamp + 1000 }],
    [{ ...row, timestamp: dexAt + 86400000 - 7 * 60_000 }],
    [row, { ...row, avg: "30" }],
    [{ ...row, avg: "30" }, row],
  ]) assert.throws(() => decode(dexPage(rows)), /invalid price observations|duplicate or out-of-window/);
});

test("transaction DEX admission checks reported coverage against the exact UTC bucket", () => {
  const row = dexBucket(dexAt - 22 * 60_000);
  const exact = { resolution_ms: 900_000, offset_ms: 0, bucket_alignment: "utc" };
  const decode = (coverage: object) => parseTransactionDexHistory({ ...dexPage([row]), coverage }, dexPath, dexAt);
  assert.equal(decode(exact).size, 1);
  assert.equal(decode({ complete: true }).size, 1);
  for (const mismatch of [{ resolution_ms: 3_600_000 }, { offset_ms: 60_000 }, { bucket_alignment: "local" }]) {
    assert.throws(() => decode({ ...exact, ...mismatch }), /different trade aggregation window/);
  }
});

test("transaction DEX cached snapshots cannot promote a provisional bucket", () => {
  const close = Date.parse("2026-11-12T12:15:00Z"), at = close + 60_000;
  const previous = close - 30 * 60_000, latest = close - 15 * 60_000;
  const data = dexPage([dexBucket(previous), dexBucket(latest, "30")]);
  const decode = (body: unknown, capturedAt: number) =>
    transactionDexReference(parseTransactionDexHistory(body, dexPath, capturedAt), at);
  assert.deepEqual(decode(data, close - 1), { price: 10, timestamp: previous });
  assert.deepEqual(decode({ ...data, coverage: { complete: true, partial_latest_bucket: true } }, at),
    { price: 10, timestamp: previous });
  assert.deepEqual(decode({ ...data, coverage: { complete: true, partial_latest_bucket: false } }, close),
    { price: 30, timestamp: latest });
  assert.deepEqual(decode(data, close), { price: 30, timestamp: latest });
  assert.throws(() => decode({ ...data, coverage: { partial_latest_bucket: "false" } }, at),
    /invalid trade aggregation completion/);
});

test("transaction DEX references reject malformed issued identities before building a request", () => {
  const at = Date.parse("2026-11-12T12:07:00Z");
  for (const asset of [USDC + ":", USDC + "::extra", USDC.slice(0, -1) + "A", USDC.replace("USDC:", "US_C:")]) {
    assert.equal(transactionDexPath(asset, at), null, asset);
  }
});
test("stale/future provider quotes are labeled rather than appearing current", () => {
  const latest = parseCexLatest({ asset, sync, quote });
  assert.equal(quoteIsStale(latest, Date.parse("2026-11-12T12:02:00Z")), false);
  assert.equal(quoteIsStale(latest, Date.parse("2026-11-12T12:20:00Z")), true);
  assert.equal(quoteIsStale(latest, Date.parse("2026-11-12T11:00:00Z")), true);
});

test("tiny charged-fee estimates retain meaningful digits rather than all displaying below a cent", () => {
  assert.equal(
    formatTransactionUsdValue(referenceValue("0.00001", "0.1483334")),
    "$0.000001483",
  );
  assert.equal(
    formatTransactionUsdValue(referenceValue("20", "0.15")),
    "$3.00",
  );
  assert.equal(
    formatTransactionUsdValue(referenceValue("0.0000001", "0.0000001")),
    "<$0.000000000001",
  );
  assert.equal(formatTransactionUsdValue(null), "Unavailable");
});

test("fiat labels preserve exact large and tiny transaction reference values", () => {
  const exact = referenceValue("9007199254740993.125", "1");
  assert.equal(formatTransactionFiatValue(exact, "EUR"), "€9,007,199,254,740,993.13");
  assert.equal(formatTransactionFiatValue(referenceValue("0.00001", "0.1483334"), "GBP"), "£0.000001483");
  assert.equal(formatTransactionFiatValue(referenceValue("0.0000001", "0.0000001"), "EUR"), "<€0.000000000001");
  assert.equal(formatTransactionFiatValue(BigInt(0), "GBP"), "£0.00");
  assert.equal(formatTransactionFiatValue(null, "EUR"), "Unavailable");
  assert.equal(formatTransactionFiatValue(exact, "USD"), formatTransactionUsdValue(exact));
});
test("pool USD totals and reserve shares use CEX and issuer-specific DEX rather than USDC parity", () => {
  const pool = { id: NATIVE_USDC_POOL, fee_bp: 30, total_trustlines: "5", total_shares: "10.0000000", reserves: [{ asset: "native", amount: "100.0000000" }, { asset: USDC, amount: "20.0000000" }], last_modified_ledger: 123, last_modified_time: "2026-11-12T12:00:00Z" };
  const dex = { timestamp: "2026-11-12T00:00:00Z", breakdown: [{ base_asset: "native", counter_asset: USDC, value: "0.1" }] };
  assert.equal(poolDirectoryRows([pool], dex, 0.2)[0].liquidity, 60);
  assert.deepEqual(poolReserveValues(pool, dex, 0.2).values, [20, 40]);
  assert.equal(poolDirectoryRows([pool], dex, null)[0].liquidity, null);
});

// Orion's 5-minute series: flat price samples, one to five minutes apart, each stamped with a 5-minute window.
const sample = (unix: number, price: number) => ({ timestamp: new Date(unix * 1000).toISOString().replace(".000Z", "Z"), unix_ts: unix, time_close: new Date((unix + 299) * 1000).toISOString().replace(".000Z", "Z"), interval: "5m" as const, quote: "USD" as const, open: price, high: price, low: price, close: price, volume: 127246842.57 });

test("5-minute samples group into aligned UTC candles: first opens, last closes, extremes bound", () => {
  const start = 1795644000; // 2026-11-25T22:00:00Z
  const candles = cexSampleCandles([sample(start + 360, 0.1279), sample(start, 0.128), sample(start + 120, 0.1291), sample(start + 240, 0.1275), sample(start + 660, 0.13)]);
  assert.deepEqual(candles.map(({ unix_ts, timestamp, time_close, open, high, low, close, volume }) => ({ unix_ts, timestamp, time_close, open, high, low, close, volume })), [
    { unix_ts: start, timestamp: "2026-11-25T22:00:00Z", time_close: "2026-11-25T22:04:59Z", open: 0.128, high: 0.1291, low: 0.1275, close: 0.1275, volume: null },
    { unix_ts: start + 300, timestamp: "2026-11-25T22:05:00Z", time_close: "2026-11-25T22:09:59Z", open: 0.1279, high: 0.1279, low: 0.1279, close: 0.1279, volume: null },
    { unix_ts: start + 600, timestamp: "2026-11-25T22:10:00Z", time_close: "2026-11-25T22:14:59Z", open: 0.13, high: 0.13, low: 0.13, close: 0.13, volume: null },
  ]);
  assert.deepEqual(cexSampleCandles([]), []);
  // The grouping never alters its input samples.
  const input = [sample(start, 0.128), sample(start + 120, 0.1291)];
  cexSampleCandles(input);
  assert.equal(input[0].high, 0.128);
});

test("a 5-minute history read verifies the samples, then returns grouped candles marked as sampled", async () => {
  const start = 1795644000, prices = [0.128, 0.1281, 0.1282, 0.1283, 0.1284], samples = [0, 120, 240, 360, 480].map((offset, index) => sample(start + offset, prices[index]));
  const path = "/prices/cex/candles?interval=5m&quote=USD&order=desc&limit=5000&from=2026-11-25&to=2026-11-25";
  const history = await loadCexCandleHistory(path, "5m", "USD", async () => ({ asset, sync, quote, _embedded: { records: samples }, coverage: { from: samples[0].timestamp, through: samples.at(-1)!.time_close, complete: true, interval: "5m", quote: "USD", total_records: 5 } }));
  assert.equal(history.sampled, true);
  assert.deepEqual(history.records.map(candle => [candle.unix_ts, candle.open, candle.high, candle.low, candle.close]), [[start, 0.128, 0.1282, 0.128, 0.1282], [start + 300, 0.1283, 0.1284, 0.1283, 0.1284]]);
  const hourly = await loadCexCandleHistory("/prices/cex/candles?interval=15m&quote=USD&order=desc&limit=5000&range=all", "15m", "USD", async () => page());
  assert.equal(hourly.sampled, false);
  assert.equal(hourly.records[0].volume, 10);
});

test("CEX price labels keep five USD decimals and at least eight BTC decimals", () => {
  assert.equal(cexPriceLabel(0.1275025, "USD"), "0.12750");
  assert.equal(cexPriceLabel(0.000002081444, "BTC"), "0.000002081444");
  assert.equal(cexPriceLabel(0.000002, "BTC"), "0.00000200");
});
