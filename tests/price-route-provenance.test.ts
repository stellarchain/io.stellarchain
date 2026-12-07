// A USD price reached as asset/XLM × XLM/USDC is a derived figure. Every range
// of the asset price chart says so; a price from the asset's own USDC market
// stays unlabelled.
import assert from "node:assert/strict";
import { test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { DAY, priceSeries, type Aggregation } from "../src/lib/asset-price-history";
import { USDC, assetDirectorySeries, priceRouteNote, quoteInUsdc, usdcQuote, type PriceDay } from "../src/lib/explorer-discovery";
import { AssetPriceWidget } from "../src/widgets/stellar/asset-price";

const AQUA = "AQUA:GBNZILSTVQZ4R7IKQDGHYGY2QXL5QOFJYQMXPKWRRM5PAV7Y4M67AQUA";
const EURC = "EURC:GDHU6WRG4IEQXM5NZ4BMPKOXHW76MZM4Y2IEMFDVXBSDP6SJY4ITNPP2";
const xlmUsdc = { base_asset: "native", counter_asset: USDC, value: "0.2" };
const aquaXlm = { base_asset: AQUA, counter_asset: "native", value: "0.0015" };
const eurcUsdc = { base_asset: EURC, counter_asset: USDC, value: "1.08" };

test("a quote says whether it came from the asset's own USDC market or through XLM", () => {
  assert.deepEqual(usdcQuote(EURC, [eurcUsdc, xlmUsdc]), { value: 1.08, viaXlm: false });
  assert.deepEqual(usdcQuote("native", [xlmUsdc]), { value: 0.2, viaXlm: false });
  assert.deepEqual(usdcQuote(USDC, []), { value: 1, viaXlm: false });
  const bridged = usdcQuote(AQUA, [aquaXlm, xlmUsdc])!;
  assert.equal(bridged.viaXlm, true);
  assert.equal(+bridged.value.toFixed(10), 0.0003);
});

test("a direct market wins over the bridge, and half a bridge is no price", () => {
  // Both routes exist: the asset's own USDC market is the price, unlabelled.
  assert.deepEqual(usdcQuote(EURC, [eurcUsdc, { base_asset: EURC, counter_asset: "native", value: "5" }, xlmUsdc]), { value: 1.08, viaXlm: false });
  // Asset/XLM without XLM/USDC, and the reverse, cannot be bridged.
  assert.equal(usdcQuote(AQUA, [aquaXlm]), null);
  assert.equal(usdcQuote(AQUA, [xlmUsdc]), null);
  assert.equal(usdcQuote(AQUA, []), null);
  // The plain number readers already use is unchanged.
  assert.equal(quoteInUsdc(AQUA, [aquaXlm]), null);
  assert.equal(quoteInUsdc(EURC, [eurcUsdc]), 1.08);
});

const day = (date: string, breakdown: PriceDay["breakdown"], complete = true): PriceDay => ({ timestamp: date + "T00:00:00Z", complete, breakdown } as PriceDay);

test("daily points for the 7D and 30D ranges mark only the days priced through XLM", () => {
  const series = assetDirectorySeries(AQUA, [
    day("2026-11-01", [aquaXlm, xlmUsdc]),
    day("2026-11-02", [{ base_asset: AQUA, counter_asset: USDC, value: "0.00031" }, aquaXlm, xlmUsdc]),
    day("2026-11-03", [xlmUsdc]),
  ]);
  assert.deepEqual(series.map(point => [point.date, point.value === null ? null : +point.value.toFixed(6), point.viaXlm ?? false]), [
    ["2026-11-01", 0.0003, true],
    ["2026-11-02", 0.00031, false],
    // No quote that day: a gap carries no provenance.
    ["2026-11-03", null, false],
  ]);
  // The mark is absent, not false, on direct and missing points.
  assert.equal("viaXlm" in series[1], false);
  assert.equal("viaXlm" in series[2], false);
});

const T0 = Date.UTC(2024, 0, 1);
const agg = (t: number, avg: string): Aggregation => ({ timestamp: String(t), avg });

test("long ranges mark the buckets filled from the XLM route, not the direct ones", () => {
  const points = priceSeries(
    [agg(T0, "1.08"), agg(T0 + 2 * DAY, "1.1")],
    [agg(T0, "99"), agg(T0 + DAY, "10.9")],
    [agg(T0, "1"), agg(T0 + DAY, "0.1")],
    DAY,
    T0 + 2 * DAY + 1,
  );
  assert.deepEqual(points.map(point => point.viaXlm ?? false), [false, true, false]);
  assert.equal(points.routed, 1);
});

test("the chart's note names the route only when a shown price used it", () => {
  const direct = { value: 1.08 }, bridged = { value: 0.0003, viaXlm: true }, gap = { value: null };
  assert.equal(priceRouteNote([direct, direct]), "");
  assert.equal(priceRouteNote([]), "");
  assert.equal(priceRouteNote([gap, gap]), "");
  assert.equal(priceRouteNote([bridged, bridged]), "priced via XLM");
  // Gaps do not dilute "every price": they are not prices.
  assert.equal(priceRouteNote([bridged, gap, bridged]), "priced via XLM");
  assert.equal(priceRouteNote([direct, bridged, gap]), "quiet periods priced via XLM");
  // A stray mark on a gap is not a price either.
  assert.equal(priceRouteNote([direct, { value: null, viaXlm: true }]), "");
});

const widget = (points: { label: string; value: number | null; provisional?: boolean; viaXlm?: boolean }[]) =>
  renderToStaticMarkup(createElement(AssetPriceWidget, {
    code: "AQUA", period: "30d", ranges: [{ value: "7d", label: "7D" }, { value: "30d", label: "30D" }], onPeriod: () => {},
    points: points.map(point => ({ provisional: false, ...point })), weekly: false, routeNote: priceRouteNote(points),
    incomplete: false, loading: false, retry: () => {},
  }));

test("the price widget says 'via XLM' for a bridged series and stays silent for a direct one", () => {
  const bridged = widget([{ label: "2026-11-01", value: 0.0003, viaXlm: true }, { label: "2026-11-02", value: 0.00031, viaXlm: true }]);
  assert.match(bridged, /AQUA \/ USDC · daily VWAP · priced via XLM/);
  assert.match(bridged, /Last observed DEX price via XLM/);
  const mixed = widget([{ label: "2026-11-01", value: 0.0003, viaXlm: true }, { label: "2026-11-02", value: 0.00031 }]);
  assert.match(mixed, /daily VWAP · quiet periods priced via XLM/);
  // The latest price is direct, so the headline line carries no route.
  assert.doesNotMatch(mixed, /DEX price via XLM/);
  const direct = widget([{ label: "2026-11-01", value: 1.08 }, { label: "2026-11-02", value: 1.09 }]);
  assert.doesNotMatch(direct, /via XLM/);
});
