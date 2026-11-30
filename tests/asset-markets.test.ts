import { strict as assert } from "node:assert";
import { test } from "node:test";
import { poolDirectoryPath } from "../src/lib/pool-directory-read";
import { assetMarketsPath, parseAssetMarkets, validateAssetMarketPages, parseAssetMarketPools, formatMarketDecimal } from "../src/lib/asset-markets";
import { nextRecordPath, mergeRecordPages } from "../src/lib/infinite-records";
import { createOrionRelay } from "../src/lib/orion-relay";
import { NATIVE_USDC_POOL, NATIVE_USD_POOL } from "./fixtures/classic-pool";

const asset = "USDC:GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN";
const other = "USDC:GC7OR3GHBTAAWFNLBH52RPLSVKARSH24CAG2XON3H6YPGYLVAP64BUQ4";
const market = { id: asset + "/native", paging_token: "opaque:90071992547409931", base_asset: asset, counter_asset: "native", venue: "sdex", price: "9007199254740993.0000001", price_float: 9007199254740992, base_volume_24h: "1.0000000", counter_volume_24h: null, trades_24h: 10, source_ledger: 100 };
const page = (records: unknown[] = [market], changes = {}) => ({ _embedded: { records }, has_more: false, total_markets: records.length, coverage: { complete: true, from: "2026-11-13T12:00:00Z", through: "2026-11-14T12:00:00Z", window: "24h", source_bundle_id: "bundle-a", source_ledger: 100 }, ...changes });

test("asset market queries retain code and issuer and use native for XLM", () => {
  const url = new URL(assetMarketsPath(asset), "http://localhost");
  assert.equal(url.pathname, "/markets");
  assert.equal(url.searchParams.get("asset"), asset);
  assert.equal(url.searchParams.get("limit"), "50");
  assert.equal(new URL(assetMarketsPath("XLM"), "http://localhost").searchParams.get("asset"), "native");
  assert.throws(() => assetMarketsPath("USDC:invalid"));
  assert.throws(() => assetMarketsPath(asset, 0));
});
test("market pages match either side by full asset identity and retain exact strings", () => {
  const parsed = parseAssetMarkets(page(), asset);
  assert.equal(parsed._embedded.records[0].price, "9007199254740993.0000001");
  assert.equal(parsed._embedded.records[0].counter_volume_24h, null);
  assert.throws(() => parseAssetMarkets(page(), other), /asset|market/i);
  assert.equal(parseAssetMarkets(page(), "XLM")._embedded.records.length, 1);
  assert.throws(() => parseAssetMarkets(page([{ ...market, counter_asset: asset }]), asset));
});
test("the global market index accepts multiple full asset identities without weakening asset-scoped reads", () => {
  const raw = page([market, { ...market, id: other + "/native", base_asset: other }]);
  assert.equal(parseAssetMarkets(raw)._embedded.records.length, 2);
  assert.throws(() => parseAssetMarkets(raw, asset));
});
test("market observations retain exact OHLC and volume-weighted prices for pair pages", () => {
  const parsed = parseAssetMarkets(page([{ ...market, open_24h: "6.0000001", high_24h: "8.0000001", low_24h: "5.0000001", vwap_24h: "7.0000001" }]), asset);
  const row = parsed._embedded.records[0];
  assert.equal(row.open_24h, "6.0000001");
  assert.equal(row.high_24h, "8.0000001");
  assert.equal(row.low_24h, "5.0000001");
  assert.equal(row.vwap_24h, "7.0000001");
});
test("market pagination keeps opaque source cursors and distinct venues", () => {
  const parsed = parseAssetMarkets(page([market, { ...market, venue: "soroswap" }], { has_more: true, next_cursor: market.paging_token }), asset);
  assert.equal(mergeRecordPages([parsed._embedded.records]).length, 2);
  const next = new URL(nextRecordPath(assetMarketsPath(asset), parsed)!, "http://localhost");
  assert.equal(next.searchParams.get("cursor"), market.paging_token);
  assert.equal(next.searchParams.get("asset"), asset);
});
test("market pages reject mixed snapshots while coverage can remain unknown", () => {
  const first = parseAssetMarkets(page(), asset);
  const next = parseAssetMarkets(page([], { coverage: { ...page().coverage, through: "2026-11-14T13:00:00Z" } }), asset);
  assert.throws(() => validateAssetMarketPages(first, next), /snapshot|refresh/i);
  assert.equal(parseAssetMarkets(page([], { coverage: undefined }), asset).coverage, undefined);
});
test("market values reject malformed currencies and retain real zero observations", () => {
  assert.equal(parseAssetMarkets(page([{ ...market, base_volume_24h: "0", trades_24h: 0 }]), asset)._embedded.records[0].base_volume_24h, "0");
  assert.throws(() => parseAssetMarkets(page([{ ...market, price: "NaN" }]), asset));
  assert.throws(() => parseAssetMarkets(page([{ ...market, counter_asset: "XLM<script>" }]), asset));
  assert.throws(() => parseAssetMarkets(page([{ ...market, venue: "../untrusted" }]), asset));
  assert.equal(formatMarketDecimal("9007199254740993.0000001"), "9,007,199,254,740,993.0000001");
  assert.equal(formatMarketDecimal(null), "—");
});
test("pool market pages preserve reserves and reject a different asset's pools", () => {
  const pool = { id: NATIVE_USDC_POOL, fee_bp: 30, total_shares: "1.0000000", total_trustlines: "2", reserves: [{ asset, amount: "1.0000001" }, { asset: "native", amount: "7.0000000" }], last_modified_ledger: 100, last_modified_time: "2026-11-14T12:00:00Z" };
  const raw = { _embedded: { records: [pool] } };
  assert.equal(parseAssetMarketPools(raw, poolDirectoryPath(50, asset))._embedded.records[0].reserves[0].amount, "1.0000001");
  assert.throws(() => parseAssetMarketPools(raw, poolDirectoryPath(50, other)), /asset|pool/i);
  const old = {
    ...pool,
    id: NATIVE_USD_POOL,
    reserves: [{ ...pool.reserves[0], asset: asset.replace(/^USDC:/, "USD:") }, pool.reserves[1]],
    last_modified_time: null,
  };
  const global = parseAssetMarketPools({ _embedded: { records: [old, pool] } }, poolDirectoryPath(50));
  assert.equal(global._embedded.records.length, 2);
  assert.equal(global._embedded.records[0].last_modified_time, null);
  assert.throws(() => parseAssetMarketPools({ _embedded: { records: [{ ...pool, last_modified_time: "not-a-time" }] } }, poolDirectoryPath(50)));
});

test("Asset Pools does not display or lease a singular reserve with more than seven fractional digits", async () => {
  const pool = {
    id: NATIVE_USDC_POOL, fee_bp: 30, total_shares: "1.0000000", total_trustlines: "2",
    reserves: [{ asset, amount: "1.00000000" }, { asset: "native", amount: "7.0000000" }],
    last_modified_ledger: 100,
  };
  const atBoundary = { ...pool, reserves: [{ asset, amount: "922337203685.4775807" }, pool.reserves[1]] };
  const raw = { _embedded: { records: [pool] } }, corrected = { _embedded: { records: [atBoundary] } };
  const path = poolDirectoryPath(50, asset);
  let hits = 0;
  const relay = createOrionRelay(async () => Response.json(++hits === 1 ? raw : corrected), () => 1000);
  const read = async () => (await relay(new Request("http://localhost/api/horizon" + path), ["liquidity_pools"])).json();
  assert.deepEqual(await read(), raw);
  assert.deepEqual(await read(), corrected);
  assert.deepEqual(await read(), corrected);
  assert.equal(hits, 2);
  assert.throws(() => parseAssetMarketPools(raw, path), /invalid pool page/i);
  assert.equal(parseAssetMarketPools(corrected, path)._embedded.records[0].reserves[0].amount, "922337203685.4775807");
  const volume = "922337203685.47758080";
  assert.equal(parseAssetMarkets(page([{ ...market, base_volume_24h: volume }]), asset)._embedded.records[0].base_volume_24h, volume);
});

test("classic pool pages keep the native alias and reject Soroban reserves", () => {
  const contract = "CBGSBKYMYO6OMGHQXXNOBRGVUDFUDVC2XLC3SXON5R2SNXILR7XCKKY3";
  const pageFor = (reserve: string) => ({ _embedded: { records: [{
    id: NATIVE_USDC_POOL, fee_bp: 30, total_shares: "1", total_trustlines: "2",
    reserves: [{ asset, amount: "1.0000001" }, { asset: reserve, amount: "7.0000000" }],
    last_modified_ledger: 100,
  }] } });
  assert.deepEqual(parseAssetMarketPools(pageFor("XLM"), poolDirectoryPath(50, asset))._embedded.records[0].reserves[1], {
    asset: "native", amount: "7.0000000",
  });
  assert.throws(() => parseAssetMarketPools(pageFor(contract), poolDirectoryPath(50, asset)), /invalid pool page/i);
  assert.throws(() => parseAssetMarketPools(pageFor("native"), poolDirectoryPath(50, contract)), /invalid pool page/i);
});
