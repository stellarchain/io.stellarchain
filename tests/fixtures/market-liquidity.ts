export const marketLiquidityPair = {
  base: "native",
  counter: "USDC:GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN",
};

export const marketLiquidityWirePath = "/markets/liquidity?" + new URLSearchParams({ ...marketLiquidityPair, hours: "24" });
export const marketLiquidityReadTime = Date.parse("2026-11-30T15:21:00Z");

// Measured row observed on Orion on 2026-11-30. The rest of the fixture
// reproduces the envelope and the missing-row wire shape for boundary tests.
const measured = {
  hour_start: "2026-11-30T15:00:00Z", hour_end: "2026-11-30T16:00:00Z",
  captured_at: "2026-11-30T15:20:14Z", captured_ledger: 65753181,
  status: "measured", reason: null, complete: true,
  best_bid: "0.1220943", best_bid_r: { n: "1220943", d: "10000000" },
  best_ask: "0.1222480", best_ask_r: { n: "15281", d: "125000" },
  midpoint: "0.1221712", midpoint_r: { n: "2443423", d: "20000000" },
  spread_abs: "0.0001537", spread_bps: 12.5807,
  bid_depth_2pct_quote: "116862.3012640", ask_depth_2pct_quote: "72463.5639367",
  total_depth_2pct_quote: "189325.8652007", bid_levels_in_2pct: 40, ask_levels_in_2pct: 23,
};
const unavailable = {
  status: "unavailable", reason: "observation_missing", complete: false,
  best_bid: null, best_ask: null, midpoint: null, spread_abs: null, spread_bps: null,
  bid_depth_2pct_quote: null, ask_depth_2pct_quote: null, total_depth_2pct_quote: null,
  bid_levels_in_2pct: 0, ask_levels_in_2pct: 0,
};

export function marketLiquidityWire() {
  const start = Date.parse("2026-11-29T16:00:00Z");
  const hours = Array.from({ length: 23 }, (_, index) => ({
    hour_start: new Date(start + index * 3600000).toISOString(),
    hour_end: new Date(start + (index + 1) * 3600000).toISOString(),
    ...unavailable,
  }));
  return {
    _embedded: { records: [...hours, measured] },
    _links: { self: { href: "https://pubnet.stellarchain.io" + marketLiquidityWirePath } },
    definition_version: "market-liquidity-24h-v1", network: "pubnet",
    base_asset: { asset_code: "XLM", asset_issuer: "", asset_type: "native", canonical_id: "native" },
    quote_asset: {
      asset_code: "USDC", asset_issuer: marketLiquidityPair.counter.split(":")[1],
      asset_type: "credit_alphanum4", canonical_id: marketLiquidityPair.counter,
    },
    pair: `${marketLiquidityPair.base}/${marketLiquidityPair.counter}`, quote_unit: "USDC",
    price_orientation: "quote_per_base", depth_unit: "quote_notional",
    capture_rule: "hourly_utc_orderbook_snapshot_top_200_levels", has_more: false,
    snapshot: { closed_at: measured.hour_end, id: "mktliq-65753181-1206dcd6ede7", through_ledger: "65753181" },
    coverage: { complete: false, measured_hours: 1, minimum_ledger: 65753181, missing_hours: 23, unusable_hours: 0, valid_through: 65753181, source: "hourly_orderbook_snapshots" },
  };
}

export function marketLiquidityWireWithCompletedCapture() {
  const page = marketLiquidityWire();
  const records = page._embedded.records;
  const prior = records[22];
  // Move the observed prices into an earlier hour as a synthetic UI fixture.
  records[22] = { ...measured, hour_start: prior.hour_start, hour_end: prior.hour_end,
    captured_at: "2026-11-30T14:20:14Z", captured_ledger: measured.captured_ledger - 1 };
  return { ...page, coverage: { ...page.coverage, measured_hours: 2, missing_hours: 22 } };
}
