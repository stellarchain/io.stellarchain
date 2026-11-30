import { test } from "node:test";
import assert from "node:assert/strict";
import { sumUnsignedDecimals } from "../src/lib/unsigned-decimal";
import { sortAssetMarkets, parseAssetMarkets, globalMarketsPath, marketReferenceVolume, marketLiquidity, marketMatchesAssetFilter, marketMovers, marketRange, marketTrendWindow, marketTrendChange, type AssetMarket } from "../src/lib/asset-markets";
import { marketIdentity, marketFromRoute, marketHref } from "../src/lib/market-identity";
import { USDC } from "../src/lib/explorer-discovery";
import { marketObservationPath, parseMarketObservation, marketOrderBookPath, parseMarketOrderBook, marketTradesPath, parseMarketTrades, marketRatioPrice, marketHistoryPath, marketHistoryResolution, marketHistoryWindowPath, parseMarketHistory, marketDepth, marketDisplayDecimal, marketDisplayChange, marketChartValue, marketChartRange, marketTickLabels, marketQuoteUsd, marketUsdDisplay, marketBookSide, marketBookAmount, marketTradeTicks } from "../src/lib/market-detail";
import { DAY } from "../src/lib/asset-price-history";
import { marketMetadata } from "../src/lib/market-metadata";
import { estimateMarketFill, marketFillAmount } from "../src/lib/market-detail";
const issuer = "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN";
const otherIssuer = "GC7OR3GHBTAAWFNLBH52RPLSVKARSH24CAG2XON3H6YPGYLVAP64BUQ4";
const base = "USDC:" + issuer, identity = marketIdentity(base, "XLM");
const row = { id: base + "/native", base_asset: base, counter_asset: "native", venue: "sdex", price: "7.0000001", base_volume_24h: "9007199254740993.0000001", counter_volume_24h: null, trades_24h: 4 };
const page = (records: unknown[] = [row]) => ({ _embedded: { records }, has_more: false, coverage: { complete: true, window: "24h" } });
test("market URLs retain orientation and full issuer identity", () => {
  const path = "/markets/" + encodeURIComponent(base) + "/XLM";
  assert.equal(marketHref(row.base_asset, row.counter_asset), path);
  assert.equal(marketHref(row.base_asset, row.counter_asset, "trades"), path + "/trades");
  assert.notEqual(marketHref(row.base_asset, row.counter_asset), marketHref("USDC:" + otherIssuer, row.counter_asset));
  assert.notEqual(marketHref(row.base_asset, row.counter_asset), marketHref(row.counter_asset, row.base_asset));
  assert.throws(() => marketIdentity("USDC", "XLM"));
  assert.throws(() => marketIdentity("native", "XLM"));
  assert.throws(() => marketIdentity("USDC:invalid", "native"));
});
for (const suffix of [":", "::extra"]) {
  test(`market route and classic requests reject an exact asset ending in ${suffix}`, () => {
    const malformed = base + suffix;
    assert.equal(marketFromRoute({ base: encodeURIComponent(malformed), counter: "XLM" }), null);
    const pair = { base: malformed, counter: "native" };
    assert.throws(() => marketObservationPath(pair));
    assert.throws(() => marketOrderBookPath(pair), /Unsupported asset/);
    assert.throws(() => marketTradesPath(pair), /Unsupported asset/);
  });
}
test("market observations admit contract assets and keep classic endpoints scoped to classic assets", () => {
  for (const id of [base, encodeURIComponent(base)]) {
    for (const native of ["XLM", "native", "%58LM"]) {
      assert.deepEqual(marketFromRoute({ base: id, counter: native })?.identity, identity);
    }
  }
  const contract = "CBGSBKYMYO6OMGHQXXNOBRGVUDFUDVC2XLC3SXON5R2SNXILR7XCKKY3";
  const pair = { base: contract, counter: "native" };
  assert.deepEqual(marketFromRoute({ base: contract, counter: "XLM" })?.identity, pair);
  assert.throws(() => marketHref(contract, "XLM", "trades"), /requires classic assets/);
  assert.equal(new URL(marketObservationPath(pair), "https://local.invalid").searchParams.get("base_asset"), contract);
  assert.throws(() => marketOrderBookPath(pair), /Unsupported asset/);
  assert.throws(() => marketTradesPath(pair), /Unsupported asset/);
});
test("market metadata describes a contract pair without advertising classic trade history", () => {
  const contract = "CBGSBKYMYO6OMGHQXXNOBRGVUDFUDVC2XLC3SXON5R2SNXILR7XCKKY3";
  const pair = { base: contract, counter: "XLM" };
  assert.equal(marketMetadata(pair, "market").title, contract + " / XLM market — StellarChain");
  assert.deepEqual(marketMetadata(pair, "trades"), { title: "Market not found — StellarChain" });
});
test("market metadata accepts decoded Next parameters without decoding a second time", () => {
  assert.equal(marketMetadata({ base, counter: "XLM" }, "market").title, "USDC / XLM market — StellarChain");
  for (const view of ["market", "trades"] as const) {
    assert.deepEqual(marketMetadata({ base: encodeURIComponent(base), counter: "XLM" }, view), { title: "Market not found — StellarChain" });
  }
});
test("pair lookups request and validate both assets without scanning unrelated markets", () => {
  const url = new URL(marketObservationPath(identity), "https://local.invalid");
  assert.equal(url.searchParams.get("base_asset"), base);
  assert.equal(url.searchParams.get("counter_asset"), "native");
  assert.equal(parseMarketObservation(page(), identity)._embedded.records.length, 1);
  assert.throws(() => parseMarketObservation(page([{ ...row, counter_asset: "USDC:" + otherIssuer }]), identity), /different market/);
  assert.equal(parseMarketObservation(page([{ ...row, venue: "soroswap" }]), identity)._embedded.records.length, 1);
});
test("market sorting and loaded summaries preserve large decimal differences and unknowns", () => {
  const rows = parseAssetMarkets(page([row, { ...row, id: "higher", base_volume_24h: "9007199254740993.0000002" }, { ...row, id: "unknown", base_volume_24h: null }]), base)._embedded.records;
  assert.equal(sortAssetMarkets(rows, base, "volume")[0].source_id, "higher");
  assert.equal(sortAssetMarkets(rows, base, "volume").at(-1)?.source_id, "unknown");
  assert.equal(rows[0].source_id, row.id);
  assert.equal(sumUnsignedDecimals(["9007199254740993.0000001", "0.0000002"]), "9007199254740993.0000003");
  assert.equal(sumUnsignedDecimals(["0", "0.0000000"]), "0.0000000");
  assert.equal(sumUnsignedDecimals(["1", null]), null);
  assert.equal(sumUnsignedDecimals([]), null);
});
test("order books preserve exact ratios and reject another issuer or zero denominators", () => {
  const url = new URL(marketOrderBookPath(identity), "https://local.invalid");
  assert.equal(url.pathname, "/order_book");
  assert.equal(url.searchParams.get("selling_asset_issuer"), issuer);
  assert.equal(url.searchParams.get("buying_asset_type"), "native");
  const book = { base: { asset_type: "credit_alphanum4", asset_code: "USDC", asset_issuer: issuer }, counter: { asset_type: "native" }, bids: [{ price: "7.0000001", amount: "9007199254740993.0000001", price_r: { n: 70000001, d: 10000000 } }], asks: [] };
  assert.equal(parseMarketOrderBook(book, identity, 12).bids[0].price_r.n, "70000001");
  assert.equal(parseMarketOrderBook(book, identity, 12).bids[0].amount, "9007199254740993.0000001");
  assert.throws(() => parseMarketOrderBook({ ...book, base: { ...book.base, asset_issuer: otherIssuer } }, identity, 12));
  assert.throws(() => parseMarketOrderBook({ ...book, bids: [{ ...book.bids[0], price_r: { n: 1, d: 0 } }] }, identity, 12));
});
test("order book decimals must agree with their exact ratios at the reported precision", () => {
  const bid = { price: "0.3333333", amount: "9007199254740993.0000001", price_r: { n: 1, d: 3 } };
  const ask = { price: "0.5833333", amount: "1.0000000", price_r: { n: 7, d: 12 } };
  const roundedUp = { ...ask, price: "0.6666667", price_r: { n: 2, d: 3 } };
  const exact = {
    base: { asset_type: "credit_alphanum4", asset_code: "USDC", asset_issuer: issuer },
    counter: { asset_type: "native" },
    bids: [bid],
    asks: [ask, roundedUp],
  };
  const parsed = parseMarketOrderBook(exact, identity, 12);
  assert.deepEqual(parsed.bids[0], { ...bid, price_r: { n: "1", d: "3" } });
  assert.deepEqual(parsed.asks[1], { ...roundedUp, price_r: { n: "2", d: "3" } });
  const short = { ...bid, price: "7.10", price_r: { n: 71, d: 10 } };
  assert.equal(parseMarketOrderBook({ ...exact, bids: [short] }, identity, 12).bids[0].price, short.price);
  const half = { ...bid, price: "0.0000001", price_r: { n: 1, d: 20_000_000 } };
  const belowHalf = { ...bid, price: "0.0000000", price_r: { n: 1, d: 20_000_001 } };
  assert.equal(parseMarketOrderBook({ ...exact, bids: [half, belowHalf] }, identity, 12).bids.length, 2);
  for (const bad of [
    { ...exact, bids: [{ ...half, price: "0.0000000" }] },
    { ...exact, bids: [{ ...short, price: "7", price_r: { n: 749, d: 100 } }] },
    { ...exact, bids: [{ ...bid, price: "99.0000000" }] },
    { ...exact, asks: [{ ...ask, price: "0.5833334" }] },
    { ...exact, bids: [{ ...bid, price: "0.33333333333333334" }] },
  ]) assert.throws(() => parseMarketOrderBook(bad, identity, 12), /inconsistent order book prices/);
});
test("order books admit sparse sides and reject either side beyond the requested limit", () => {
  const levels = ["7", "8", "9"].map(price => ({ price, amount: "1.0000000", price_r: { n: price, d: "1" } }));
  const book = {
    base: { asset_type: "credit_alphanum4", asset_code: "USDC", asset_issuer: issuer },
    counter: { asset_type: "native" },
    bids: levels.slice(0, 1),
    asks: levels.slice(1),
  };
  assert.equal(parseMarketOrderBook(book, identity, 2).asks.length, 2);
  assert.equal(parseMarketOrderBook({ ...book, asks: [] }, identity, 2).asks.length, 0);
  assert.throws(() => parseMarketOrderBook({ ...book, bids: levels }, identity, 2), /more order book levels than requested/);
  assert.throws(() => parseMarketOrderBook({ ...book, asks: levels }, identity, 2), /more order book levels than requested/);
});

test("indicative SDEX fills consume the correct units and keep decimal evidence exact", () => {
  const row = (price: string, amount: string, n: string, d = "1") => ({ price, amount, price_r: { n, d } });
  const raw = {
    base: { asset_type: "credit_alphanum4", asset_code: "USDC", asset_issuer: issuer },
    counter: { asset_type: "native" },
    bids: [row("1", "1.5000000", "1"), row("0.5", "1.0000000", "1", "2")],
    asks: [row("1.25", "2.0000000", "5", "4"), row("1.5", "4.0000000", "3", "2")],
  };
  const book = parseMarketOrderBook(raw, identity, 2);
  assert.deepEqual(estimateMarketFill(book, "buy", marketFillAmount("3")!, 2), {
    status: "estimate", filled: BigInt(30000000), quote: BigInt(40000000), remaining: BigInt(0), levels: 2, capped: false,
    average: { n: "40000000", d: "30000000" }, impactBps: "666.67",
  });
  assert.deepEqual(estimateMarketFill(book, "sell", marketFillAmount("5")!, 2), {
    status: "estimate", filled: BigInt(35000000), quote: BigInt(25000000), remaining: BigInt(15000000), levels: 2, capped: true,
    average: { n: "25000000", d: "35000000" }, impactBps: "2857.14",
  });
  const sparse = estimateMarketFill(book, "sell", marketFillAmount("5")!, 10);
  assert.ok(sparse.status === "estimate");
  assert.equal(sparse.capped, false);
  assert.equal(estimateMarketFill({ ...book, asks: [] }, "buy", BigInt(1), 2).status, "empty");
  assert.equal(estimateMarketFill({ ...book, bids: [...book.bids].reverse() }, "sell", BigInt(1), 2).status, "inconsistent");
  assert.equal(estimateMarketFill({ ...book, bids: [row("2", "1", "2")] }, "buy", BigInt(1), 2).status, "inconsistent");
  assert.equal(estimateMarketFill(book, "sell", BigInt(1), 2).status, "estimate");
  assert.equal(estimateMarketFill({ ...book, bids: [book.bids[1]] }, "sell", BigInt(1), 2).status, "dust");
  const atom = estimateMarketFill({ ...book, asks: [row("2", "1", "2")] }, "buy", BigInt(1), 2);
  assert.ok(atom.status === "estimate");
  assert.equal(atom.quote, BigInt(2));
  const exact = marketFillAmount("922337203685.4775807");
  assert.equal(exact, BigInt("9223372036854775807"));
  const large = estimateMarketFill({ ...book, asks: [row("1", "922337203685.4775807", "1")] }, "buy", exact!, 2);
  assert.ok(large.status === "estimate");
  assert.equal(large.quote, exact);
  for (const invalid of ["", "0", "-1", "1e3", "0.00000001", "922337203685.4775808"]) assert.equal(marketFillAmount(invalid), null);
});
const operation = "281277472639975425";
const recordedTrade = {
  id: `${operation}-3`, paging_token: `${operation}-3`, base_asset_type: "credit_alphanum4", base_asset_code: "USDC", base_asset_issuer: issuer,
  counter_asset_type: "native", base_amount: "9007199254740993.0000001", counter_amount: "7.0000001",
  price: { n: "9007199254740993", d: "7" }, base_is_seller: true, ledger_close_time: "2026-11-14T12:00:00Z", trade_type: "orderbook",
  _links: { operation: { href: `https://pubnet.stellarchain.io/operations/${operation}` } },
};
const oneTrade = (record: unknown) => parseMarketTrades({ _embedded: { records: [record] } }, identity)._embedded.records[0];

test("trade evidence keeps exact quantities, opaque cursors and local operation links", () => {
  const record = recordedTrade;
  const raw = { _embedded: { records: [record] } };
  const parsed = parseMarketTrades(raw, identity)._embedded.records[0];
  assert.equal(parsed.base_amount, record.base_amount);
  assert.equal(parsed.operation_id, "281277472639975425");
  assert.equal(parsed.price.n, record.price.n);
  assert.equal(marketRatioPrice(parsed.price), "1286742750677284.7142857");
  assert.equal(new URL(marketTradesPath(identity), "https://local.invalid").searchParams.get("trade_type"), "orderbook");
  assert.throws(() => parseMarketTrades({ _embedded: { records: [{ ...record, counter_asset_type: "credit_alphanum4", counter_asset_code: "USDC", counter_asset_issuer: otherIssuer }] } }, identity));
  assert.throws(() => parseMarketTrades({ _embedded: { records: [{ ...record, price: { n: "1", d: "0" } }] } }, identity));
});
test("market trade lineage rejects a supporting link naming another exact operation", () => {
  const row = { ...recordedTrade, _links: { operation: { href: "https://pubnet.stellarchain.io/operations/281277472639975424" } } };
  assert.throws(() => oneTrade(row), /trade/i);
});

test("market trade lineage rejects a link outside the Orion source", () => {
  const row = { ...recordedTrade, _links: { operation: { href: `https://example.invalid/operations/${operation}` } } };
  assert.throws(() => oneTrade(row), /trade/i);
});

test("market trade identity rejects a cursor from another trade", () => {
  assert.throws(() => oneTrade({ ...recordedTrade, paging_token: `${operation}-4` }), /trade/i);
});

test("trade timestamps require a real, zone-qualified calendar instant", () => {
  for (const ledger_close_time of ["2026-02-30T00:00:00Z", "2026-11-14T12:00:00"]) {
    assert.throws(() => oneTrade({ ...recordedTrade, ledger_close_time }), /trade/i);
  }
});

test("equivalent cursor spellings and relative operation links preserve the exact trade record", () => {
  const variant = { ...recordedTrade, id: `${operation}-03`, ledger_close_time: "2026-11-14T14:00:00.000100+02:00",
    _links: { operation: { href: `/operations/${operation}` } } };
  assert.deepEqual(oneTrade(variant), { ...variant, operation_id: operation, pool_id: undefined });
});

test("market trades require consistent typed native and issued asset fields", () => {
  assert.throws(() => oneTrade({ ...recordedTrade, counter_asset_code: "USDC", counter_asset_issuer: issuer }), /trade/i);
  const longer = { base: `LONGCODE:${issuer}`, counter: "native" };
  assert.throws(() => parseMarketTrades({ _embedded: { records: [{ ...recordedTrade, base_asset_code: "LONGCODE" }] } }, longer), /trade/i);
  const historic = { ...recordedTrade, base_asset_type: "credit_alphanum12", counter_asset_code: "", counter_asset_issuer: "" };
  assert.deepEqual(oneTrade(historic), { ...historic, operation_id: operation, pool_id: undefined });
});

test("market trade venue identity requires one known pool side and retains an unknown pool", () => {
  const first = "a".repeat(64), second = "b".repeat(64);
  assert.throws(() => oneTrade({ ...recordedTrade, counter_liquidity_pool_id: first }), /trade/i);
  const reported = { ...recordedTrade, trade_type: "liquidity_pool" };
  assert.throws(() => oneTrade({ ...reported, base_liquidity_pool_id: first, counter_liquidity_pool_id: second }), /trade/i);
  assert.throws(() => oneTrade({ ...reported, base_liquidity_pool_id: first, counter_liquidity_pool_id: first }), /trade/i);
  assert.equal(oneTrade({ ...reported, base_liquidity_pool_id: first }).pool_id, first);
  assert.equal(oneTrade({ ...reported, counter_liquidity_pool_id: second }).pool_id, second);
  assert.equal(oneTrade(reported).trade_type, "liquidity_pool");
  assert.equal(oneTrade(reported).pool_id, undefined);
});

const byLeg = (position: string) => ({ ...recordedTrade, id: `${operation}-${position}`, paging_token: `${operation}-${position}` });
const tradePage = (records: unknown[], next?: string) => ({ _embedded: { records }, ...(next ? { _links: { next: { href: next } } } : {}) });

test("market trade windows enforce the requested venue and limit", () => {
  const path = marketTradesPath(identity, { order: "asc", type: "liquidity_pool", limit: 1 });
  assert.throws(() => parseMarketTrades(tradePage([recordedTrade]), identity, path), /trade/i);
  const poolTrade = { ...recordedTrade, trade_type: "liquidity_pool" };
  assert.throws(() => parseMarketTrades(tradePage([poolTrade, { ...byLeg("4"), trade_type: "liquidity_pool" }]), identity, path), /trade/i);
  assert.equal(parseMarketTrades(tradePage([poolTrade]), identity, path)._embedded.records[0].pool_id, undefined);
});

for (const [order, first, tail, next] of [["desc", "10", "2", "1"], ["asc", "2", "10", "11"]] as const) {
  test(`market trade ${order} pages require strict cursor order within and across windows`, () => {
    const path = marketTradesPath(identity, { type: "all", order, limit: 2 });
    const cutoff = `${path}&cursor=${operation}-${tail}`;
    assert.deepEqual(parseMarketTrades(tradePage([byLeg(first), byLeg(tail)]), identity, path)._embedded.records.map(row => row.paging_token), [`${operation}-${first}`, `${operation}-${tail}`]);
    assert.throws(() => parseMarketTrades(tradePage([byLeg(tail), byLeg(first)]), identity, path), /trade/i);
    assert.throws(() => parseMarketTrades(tradePage([byLeg(first), byLeg(first.padStart(3, "0"))]), identity, path), /trade/i);
    assert.throws(() => parseMarketTrades(tradePage([byLeg(first), byLeg(next)]), identity, cutoff), /trade/i);
    assert.throws(() => parseMarketTrades(tradePage([byLeg(tail), byLeg(next)]), identity, cutoff), /trade/i);
    assert.equal(parseMarketTrades(tradePage([byLeg(next)]), identity, cutoff)._embedded.records[0].paging_token, `${operation}-${next}`);
  });
}

test("market trade continuations use their exact source tail and explicit terminal marker", () => {
  const path = marketTradesPath(identity, { type: "all", order: "desc", limit: 2 });
  const tail = `/trades?cursor=${operation}-2`;
  const records = [byLeg("10"), byLeg("2")];
  for (const next of [tail.replace("-2", "-10"), `https://example.invalid${tail}`, `${tail}&order=asc`, `${tail}&cursor=${operation}-2`]) {
    assert.throws(() => parseMarketTrades(tradePage(records, next), identity, path), /trade/i);
  }
  assert.equal(parseMarketTrades(tradePage(records, tail), identity, path)._links?.next?.href, tail);
  const terminated = parseMarketTrades({ ...tradePage(records, tail), has_more: false }, identity, path);
  assert.equal(terminated.has_more, false);
});

test("history uses completed UTC days and leaves missing observations as gaps", () => {
  const end = Date.UTC(2026, 10, 15), path = marketHistoryPath(identity, "30", end + 12345);
  const url = new URL(path, "https://local.invalid");
  assert.equal(url.searchParams.get("end_time"), String(end));
  const record = { timestamp: String(end - DAY), avg: "7.0000001", open: "6.0000001", high: "8.0000001", low: "5.0000001", close: "7.0000001", base_volume: "1.0000001", counter_volume: "7.0000001", trade_count: "1" };
  const raw = { _embedded: { records: [record] }, coverage: { complete: false, venues: ["sdex", "amm"], missing_buckets_semantics: "no_trades" } };
  const history = parseMarketHistory(raw, path);
  assert.equal(history.points.length, 30);
  assert.equal(history.resolution, DAY);
  assert.equal(history.points.at(-1)?.time, end - DAY);
  assert.equal(history.points[0].value, null);
  assert.equal(history.points.at(-1)?.value, 7.0000001);
  assert.equal(history.records[0].base_volume, "1.0000001");
  assert.equal(history.complete, false);
  const gapped = parseMarketHistory({ ...raw, _embedded: { records: [{ ...record, timestamp: String(end - DAY * 3) }, record] } }, path);
  // A day without trades stays a gap for the chart to break on.
  assert.deepEqual(gapped.points.slice(-3).map(point => point.value), [7.0000001, null, 7.0000001]);
  const contiguous = parseMarketHistory({ ...raw, _embedded: { records: [{ ...record, timestamp: String(end - DAY * 2) }, record] } }, path);
  assert.deepEqual(contiguous.points.slice(-2).map(point => point.value), [7.0000001, 7.0000001]);
  assert.throws(() => parseMarketHistory({ ...raw, _embedded: { records: [record, record] } }, path));
  assert.throws(() => parseMarketHistory({ ...raw, _embedded: { records: [{ ...record, timestamp: String(end) }] } }, path));
});
test("a latest market window verifies its page size, exact price and reported pair", () => {
  const end = Date.UTC(2026, 10, 15), from = end - 7 * DAY;
  const request = new URL(marketHistoryWindowPath(identity, from, end), "https://pubnet.stellarchain.io");
  request.searchParams.set("limit", "1");
  request.searchParams.set("order", "desc");
  const path = request.pathname + request.search;
  const record = { timestamp: String(end - DAY), avg: "7.0000001", open: "7", high: "8", low: "6", close: "7", base_volume: "1", counter_volume: "7", trade_count: "1" };
  const page = (records: unknown[], self = request.href) => ({ _embedded: { records }, _links: { self: { href: self } } });
  const foreign = new URL(request);
  foreign.searchParams.set("base_asset_issuer", otherIssuer);
  assert.throws(() => parseMarketHistory(page([record], foreign.href), path), /different market pair/);
  assert.throws(() => parseMarketHistory(page([record, { ...record, timestamp: String(end - 2 * DAY) }]), path), /invalid price observations/i);
  assert.throws(() => parseMarketHistory(page([{ ...record, timestamp: "0" }]), path), /out-of-window/);
  assert.throws(() => parseMarketHistory(page([{ ...record, avg: "0x20" }]), path), /invalid price observations/i);
  assert.equal(parseMarketHistory(page([record]), path).records[0].avg, "7.0000001");
});

test("a market history self link must agree with the source and any reported window fields", () => {
  const end = Date.UTC(2026, 10, 15), from = end - 7 * DAY;
  const path = marketHistoryWindowPath(identity, from, end, DAY, { limit: 1, order: "desc" });
  const request = new URL(path, "https://pubnet.stellarchain.io");
  const record = { timestamp: String(end - DAY), avg: "7.0000001", open: "7", high: "8", low: "6", close: "7", base_volume: "1", counter_volume: "7", trade_count: "1" };
  const payload = { _embedded: { records: [record] }, coverage: { complete: true } };
  const next = new URL(request);
  next.searchParams.set("end_time", record.timestamp);
  const page = (href: string) => ({ ...payload, _links: { self: { href }, next: { href: next.href } } });
  const pairOnly = new URL(request);

  for (const [key, value] of Object.entries({ resolution: "3600000", start_time: String(from + DAY), end_time: String(end + DAY), order: "asc", limit: "2" })) {
    const incompatible = new URL(request);
    incompatible.searchParams.set(key, value);
    assert.throws(() => parseMarketHistory(page(incompatible.href), path), /different trade aggregation window/, key);
    pairOnly.searchParams.delete(key);
  }
  const ambiguous = new URL(request);
  ambiguous.searchParams.append("resolution", String(DAY));
  assert.throws(() => parseMarketHistory(page(ambiguous.href), path), /different trade aggregation window/);
  assert.throws(() => parseMarketHistory(page(new URL(path, "https://example.org").href), path), /different market source/);
  for (const compatible of [payload, page(request.href), page(request.search), page(pairOnly.href)]) {
    const history = parseMarketHistory(compatible, path);
    assert.deepEqual(history.records, [record]);
    assert.equal(history.complete, true);
  }
});

test("global volume uses common XLM units only when the source supports them", () => {
  assert.equal(new URL(globalMarketsPath(), "https://local.invalid").searchParams.has("asset"), false);
  const rows = parseAssetMarkets(page([{ ...row, counter_asset: "USDC:" + otherIssuer, volume_xlm_24h: 20, volume_xlm_observed: false }, { ...row, id: "known", volume_xlm_24h: 10, volume_xlm_observed: true }]))._embedded.records;
  assert.equal(marketReferenceVolume(rows[0]), null);
  assert.equal(marketReferenceVolume(rows[1]), 10);
  assert.equal(sortAssetMarkets(rows, undefined, "volume")[0].source_id, "known");
});
test("depth measures quote notional around the midpoint and marks a truncated band", () => {
  const level = (n: number, amount: string) => ({ price: String(n / 10), amount, price_r: { n: String(n), d: "10" } });
  const book = { base: { asset_type: "credit_alphanum4" as const, asset_code: "USDC", asset_issuer: issuer }, counter: { asset_type: "native" as const },
    bids: [level(99, "100"), level(98, "200"), level(97, "1000")], asks: [level(101, "5"), level(102, "5"), level(103, "1000")] };
  const depth = marketDepth(book, 3)!;
  assert.equal(depth.midpoint, 10);
  assert.equal(depth.bid, 300);
  assert.equal(depth.ask, 101.5);
  assert.equal(depth.bidComplete, true);
  const truncated = marketDepth({ ...book, bids: book.bids.slice(0, 2), asks: book.asks.slice(0, 2) }, 2)!;
  assert.equal(truncated.bidComplete, false);
  assert.equal(truncated.askComplete, false);
  assert.equal(marketDepth({ ...book, bids: [] }), null);
  assert.equal(marketDepth({ ...book, bids: [level(110, "1")] }), null);
});

test("tiny nonzero rational market prices never display as zero", () => {
  assert.equal(marketRatioPrice({ n: "1", d: "1000000000" }), "0.000000001000000");
});


test("compact market values retain nonzero magnitude and keep ordinary decimals intact", () => {
  assert.equal(marketDisplayDecimal("0.000000000123456789"), "1.234567e−10");
  assert.equal(marketDisplayDecimal("9007199254740993.0000001"), "9.007199e+15");
  assert.equal(marketDisplayDecimal("7.1234567"), "7.1234567");
  assert.equal(marketDisplayDecimal("0"), "0");
  assert.equal(marketDisplayDecimal(null), "—");
});


test("market chart labels preserve tiny nonzero magnitudes", () => {
  assert.equal(marketChartValue(0.0000000008), "8e−10");
  assert.equal(marketChartValue(0.0000000012), "1.2e−9");
  assert.equal(marketChartValue(7.1234567), "7.1234567");
});


test("compact market amounts allow for group separators in narrow columns", () => {
  assert.equal(marketDisplayDecimal("123456789.0000001", 12), "123,456,789");
  assert.equal(marketDisplayDecimal("10000000.0000001", 12), "10,000,000");
  assert.equal(marketDisplayDecimal("7.0000001", 12), "7.0000001");
  assert.equal(marketDisplayDecimal("1000.0000000", 12), "1,000");
  assert.equal(marketDisplayDecimal("1311.7761234", 12), "1,311.776123");
  assert.equal(marketDisplayDecimal("2577.4300899", 12), "2,577.43009");
  assert.equal(marketDisplayDecimal("0.00000000001", 12), "1e−11");
});


test("small nonzero market changes retain direction and magnitude", () => {
  assert.equal(marketDisplayChange(0.0001), "+0.00010%");
  assert.equal(marketDisplayChange(-0.0001), "-0.00010%");
  assert.equal(marketDisplayChange(0.00000000001), "+1.0e-11%");
  assert.equal(marketDisplayChange(1.23), "+1.23%");
  assert.equal(marketDisplayChange(0), "0.00%");
  assert.equal(marketDisplayChange(null), "—");
});

test("full execution history includes pool trades, retention scope and explicit oldest-first access", () => {
  const pool = "a".repeat(64);
  const path = new URL(marketTradesPath(identity, { type: "all", order: "asc", limit: 50 }), "https://example.invalid");
  assert.equal(path.searchParams.has("trade_type"), false);
  assert.equal(path.searchParams.get("order"), "asc");
  assert.equal(path.searchParams.get("limit"), "50");
  const record = { id: "281277472639975425-0", paging_token: "281277472639975425-0", base_asset_type: "credit_alphanum4", base_asset_code: "USDC", base_asset_issuer: issuer, counter_asset_type: "native", base_amount: "0.0000001", counter_amount: "7.0000001", price: { n: "70000001", d: "1" }, base_is_seller: true, ledger_close_time: "2026-11-14T12:00:00Z", trade_type: "liquidity_pool", counter_liquidity_pool_id: pool, _links: { operation: { href: "https://pubnet.stellarchain.io/operations/281277472639975425" } } };
  const parsed = parseMarketTrades({ _embedded: { records: [record] }, coverage: { complete: false, reason: "horizon_recent_retention_window", retained_from: "2025-11-17T00:00:00Z" } }, identity);
  assert.equal(parsed._embedded.records[0].pool_id, pool);
  assert.equal(parsed._embedded.records[0].base_amount, "0.0000001");
  assert.equal(parsed.coverage?.complete, false);
  assert.throws(() => marketTradesPath(identity, { limit: 201 }));
});


test("the week reads completed 5-minute buckets on a UTC grid; longer ranges stay daily", () => {
  const minutes = 300000, end = Date.UTC(2026, 10, 15, 12, 5);
  assert.equal(marketHistoryResolution("7"), minutes);
  for (const range of ["30", "90", "365", "all", "custom"] as const) assert.equal(marketHistoryResolution(range), DAY);
  // 7 minutes past the last boundary still ends at the last completed bucket; one request holds 200 buckets.
  const url = new URL(marketHistoryPath(identity, "7", end + 7 * 60000), "https://local.invalid");
  assert.equal(url.searchParams.get("resolution"), String(minutes));
  assert.equal(url.searchParams.get("start_time"), String(end + minutes - 7 * DAY));
  assert.equal(Number(url.searchParams.get("end_time")) - Number(url.searchParams.get("start_time")), 200 * minutes);
  const path = marketHistoryWindowPath(identity, end - 3 * minutes, end, minutes);
  const record = (time: number) => ({ timestamp: String(time), avg: "7.0000001", open: "6.0000001", high: "8.0000001", low: "5.0000001", close: "7.0000001", base_volume: "1.0000001", counter_volume: "7.0000001", trade_count: "2" });
  const history = parseMarketHistory({ _embedded: { records: [record(end - 3 * minutes), record(end - minutes)] }, coverage: { complete: true } }, path);
  assert.equal(history.resolution, minutes);
  assert.deepEqual(history.points.map(point => [point.time, point.value]), [[end - 3 * minutes, 7.0000001], [end - 2 * minutes, null], [end - minutes, 7.0000001]]);
  // Off-grid buckets, oversized pages and resolutions Orion does not serve are rejected.
  assert.throws(() => parseMarketHistory({ _embedded: { records: [record(end - minutes + 60000)] } }, path), /out-of-window/);
  assert.throws(() => parseMarketHistory({ _embedded: { records: [] } }, marketHistoryWindowPath(identity, end - 201 * minutes, end, minutes)), /unbounded/);
  assert.throws(() => marketHistoryWindowPath(identity, end - 120000, end, 120000), /Invalid UTC history window/);
  assert.throws(() => marketHistoryWindowPath(identity, end - minutes + 60000, end, minutes), /Invalid UTC history window/);
});

test("chart price labels keep seven decimals and switch to exponents at the extremes", () => {
  assert.equal(marketChartValue(7.7877434), "7.7877434");
  assert.equal(marketChartValue(1e15), "1e+15");
  assert.equal(marketChartValue(0.000000001), "1e−9");
});

const moverRow = (id: string, values: Partial<AssetMarket>): AssetMarket => ({
  id, source_id: id, base_asset: "native", counter_asset: USDC, venue: "sdex",
  price: "1", base_volume_24h: null, counter_volume_24h: null, trades_24h: null,
  price_change_24h_pct: null, source_ledger: null, observed_at: null,
  open_24h: null, high_24h: null, low_24h: null, vwap_24h: null,
  volume_xlm_24h: null, volume_xlm_observed: false, tvl_xlm: null, ...values,
});

test("market sorting follows the chosen direction and keeps unknown measures last", () => {
  const rows = [
    moverRow("low", { trades_24h: 2, tvl_xlm: "5.0000001" }),
    moverRow("unknown", { trades_24h: null, tvl_xlm: null }),
    moverRow("high", { trades_24h: 9, tvl_xlm: 90 }),
  ];
  assert.deepEqual(sortAssetMarkets(rows, undefined, "trades").map(row => row.id), ["high", "low", "unknown"]);
  assert.deepEqual(sortAssetMarkets(rows, undefined, "trades", "asc").map(row => row.id), ["low", "high", "unknown"]);
  assert.deepEqual(sortAssetMarkets(rows, undefined, "liquidity").map(row => row.id), ["high", "low", "unknown"]);
  assert.deepEqual(sortAssetMarkets(rows, undefined, "liquidity", "asc").map(row => row.id), ["low", "high", "unknown"]);
  assert.equal(marketLiquidity({ tvl_xlm: null }), null);
  assert.equal(marketLiquidity({ tvl_xlm: "0" }), 0);
});

test("pair filters use full asset identity, so a look-alike USDC is not USDC", () => {
  const lookalike = "USDC:GBFJ5TMQINXXKN2CO3NFT2ESI4RZONHHBQ65CFWSWYUWUDSIPU6HWET2";
  const xlmUsdc = { base_asset: "native", counter_asset: USDC };
  const fake = { base_asset: lookalike, counter_asset: "EURC:GDHU6WRG4IEQXM5NZ4BMPKOXHW76MZM4Y2IEMFDVXBSDP6SJY4ITNPP2" };
  assert.equal(marketMatchesAssetFilter(xlmUsdc, "xlm"), true);
  assert.equal(marketMatchesAssetFilter(xlmUsdc, "usdc"), true);
  assert.equal(marketMatchesAssetFilter(xlmUsdc, "other"), false);
  assert.equal(marketMatchesAssetFilter(fake, "usdc"), false);
  assert.equal(marketMatchesAssetFilter(fake, "other"), true);
  assert.equal(marketMatchesAssetFilter(fake, "all"), true);
});

test("movers leave out missing measures instead of ranking them as zero", () => {
  const rows = [
    moverRow("flat", { price_change_24h_pct: 0, trades_24h: 0 }),
    moverRow("up-small", { price_change_24h_pct: 1.5, trades_24h: 3 }),
    moverRow("unknown", { price_change_24h_pct: null, trades_24h: null }),
    moverRow("up-big", { price_change_24h_pct: 12, trades_24h: 1 }),
    moverRow("down", { price_change_24h_pct: -8, trades_24h: 40 }),
  ];
  assert.deepEqual(marketMovers(rows, "gainers").map(row => row.id), ["up-big", "up-small"]);
  assert.deepEqual(marketMovers(rows, "losers").map(row => row.id), ["down"]);
  assert.deepEqual(marketMovers(rows, "active").map(row => row.id), ["down", "up-small", "up-big"]);
  assert.deepEqual(marketMovers(rows, "active", 1).map(row => row.id), ["down"]);
  assert.deepEqual(marketMovers([], "gainers"), []);
});

test("the 24h range places the last price and rejects inconsistent ranges", () => {
  assert.deepEqual(marketRange({ price: "7.5", low_24h: "5", high_24h: "10" }), { low: "5", high: "10", price: "7.5", position: 0.5 });
  assert.equal(marketRange({ price: "12", low_24h: "5", high_24h: "10" })?.position, 1);
  assert.equal(marketRange({ price: "3", low_24h: "3", high_24h: "3" })?.position, 0.5);
  assert.equal(marketRange({ price: "7", low_24h: "10", high_24h: "5" }), null);
  assert.equal(marketRange({ price: null, low_24h: "5", high_24h: "10" }), null);
});

test("7D trends cover the last seven completed UTC days and compare observed days", () => {
  const day = 86400000, now = Date.parse("2026-11-25T18:30:00Z");
  const window = marketTrendWindow(now);
  assert.equal(window.to, Date.parse("2026-11-25T00:00:00Z"));
  assert.equal(window.to - window.from, 7 * day);
  assert.equal(marketTrendChange([null, 2, null, 3]), 50);
  assert.equal(marketTrendChange([4, null, null, 2]), -50);
  assert.equal(marketTrendChange([null, 5, null]), null);
  assert.equal(marketTrendChange([]), null);
});

test("the chart range clips only outlier wicks and keeps ordinary ones", () => {
  const day = (open: number, close: number, low: number, high: number) => ({ open, close, low, high });
  const ordinary = [day(7.4, 7.5, 7.3, 7.6), day(7.5, 7.6, 7.45, 7.7), day(7.6, 7.55, 7.5, 7.65), day(7.55, 7.7, 7.5, 7.8)];
  assert.deepEqual(marketChartRange(ordinary), { min: 7.3, max: 7.8, clipped: false });
  // One trade far below the market must not stretch the scale to it.
  const outlier = marketChartRange([...ordinary, day(7.6, 7.65, 2, 7.7)])!;
  assert.equal(outlier.clipped, true);
  // Clipped at its body low (7.6) minus three median daily ranges (3 × 0.3).
  assert.ok(Math.abs(outlier.min - 6.7) < 1e-9, `min ${outlier.min}`);
  assert.equal(outlier.max, 7.8);
  // A lone day keeps its whole range; flat days need no clipping.
  assert.deepEqual(marketChartRange([day(5, 6, 1, 9)]), { min: 1, max: 9, clipped: false });
  assert.deepEqual(marketChartRange([day(2, 2, 2, 2), day(2, 2, 2, 2)]), { min: 2, max: 2, clipped: false });
  assert.equal(marketChartRange([]), null);
  assert.equal(marketChartRange([day(Number.NaN, 1, 1, 1), day(1, 1, 2, 1)]), null);
});

test("axis labels share the fewest decimals that show every tick", () => {
  assert.deepEqual(marketTickLabels([6, 6.5, 7]), ["6.0", "6.5", "7.0"]);
  assert.deepEqual(marketTickLabels([7.25, 7.5, 7.75]), ["7.25", "7.50", "7.75"]);
  assert.deepEqual(marketTickLabels([1000, 2000]), ["1,000", "2,000"]);
  assert.deepEqual(marketTickLabels([0.000045, 0.00005]), ["0.000045", "0.000050"]);
  assert.deepEqual(marketTickLabels([0.1 + 0.2, 0.4]), ["0.3", "0.4"]);
  assert.deepEqual(marketTickLabels([2e12]), ["2e+12"]);
  assert.deepEqual(marketTickLabels([Number.NaN, 1]), ["", "1"]);
  assert.deepEqual(marketTickLabels([]), []);
});

test("USD references only convert XLM-quoted prices with a valid quote", () => {
  assert.equal(marketQuoteUsd("7.5", "native", 0.2), 1.5);
  assert.equal(marketQuoteUsd("7.5", base, 0.2), null);
  assert.equal(marketQuoteUsd(null, "native", 0.2), null);
  for (const quote of [undefined, null, 0, -1, Number.NaN]) assert.equal(marketQuoteUsd("7.5", "native", quote), null);
  assert.equal(marketUsdDisplay(0.99461), "$0.9946");
  assert.equal(marketUsdDisplay(1234.567), "$1,234.57");
  assert.equal(marketUsdDisplay(1.00004), "$1.000");
  assert.equal(marketUsdDisplay(55.384), "$55.38");
  assert.equal(marketUsdDisplay(0.0000061234), "$0.00000612");
});

test("book rows convert both sides to base and quote units and accumulate base depth", () => {
  const level = (price: string, n: number, d: number, amount: string) => ({ price, price_r: { n: String(n), d: String(d) }, amount });
  const asks = marketBookSide([level("2.0000000", 2, 1, "10.0000000"), level("4.0000000", 4, 1, "5.0000000")], "asks", 10);
  assert.deepEqual(asks.map(({ price, base, quote, cumulative }) => [price, base, quote, cumulative]), [[2, 10, 20, 10], [4, 5, 20, 15]]);
  // Bid amounts are quote units, so base is amount / price.
  const bids = marketBookSide([level("2.0000000", 2, 1, "10.0000000"), level("1.0000000", 1, 1, "3.0000000"), level("0.5000000", 1, 2, "1.0000000")], "bids", 2);
  assert.deepEqual(bids.map(({ base, quote, cumulative }) => [base, quote, cumulative]), [[5, 10, 5], [3, 3, 8]]);
  assert.equal(bids[0].level.amount, "10.0000000");
  assert.deepEqual(marketBookSide([], "asks", 10), []);
});

test("book amounts round consistently for display", () => {
  assert.equal(marketBookAmount(123456789.0000001), "123.46M");
  assert.equal(marketBookAmount(4012.866822), "4,012.87");
  assert.equal(marketBookAmount(12.0000001), "12.00");
  assert.equal(marketBookAmount(0.0006691), "0.0006691");
  assert.equal(marketBookAmount(0), "0");
  assert.equal(marketBookAmount(Number.NaN), "—");
  assert.equal(marketBookAmount(-1), "—");
});

test("trade ticks compare exact price ratios against the next older trade", () => {
  const trade = (n: string, d: string) => ({ price: { n, d } });
  assert.deepEqual(marketTradeTicks([trade("3", "1"), trade("2", "1"), trade("4", "2"), trade("5", "2")]), ["up", "flat", "down", "flat"]);
  // Ratios too large for floating point still compare exactly.
  assert.deepEqual(marketTradeTicks([trade("90071992547409931", "10"), trade("90071992547409930", "10")]), ["up", "flat"]);
  assert.deepEqual(marketTradeTicks([]), []);
});
