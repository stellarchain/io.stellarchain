import type { Collection, Pool } from "./explorer-discovery";
import { assetCode, assetKey, USDC } from "./explorer-discovery";
import { StrKey } from "@stellar/stellar-sdk/base";
import { z, ZodError } from "zod";
import { ORION_ORIGIN } from "./orion-origin.mjs";
import { decodeEntityId, isCanonicalClassicAssetId } from "./stellar-model";

export interface AssetMarket {
  id: string;
  source_id: string;
  base_asset: string;
  counter_asset: string;
  venue: string;
  price: string | null;
  base_volume_24h: string | null;
  counter_volume_24h: string | null;
  trades_24h: number | null;
  price_change_24h_pct: number | null;
  source_ledger: number | null;
  observed_at: string | null;
  open_24h: string | null;
  high_24h: string | null;
  low_24h: string | null;
  vwap_24h: string | null;
  volume_xlm_24h: number | null;
  volume_xlm_observed: boolean;
  tvl_xlm: string | number | null;
}
export interface AssetMarketPage extends Collection<AssetMarket> {
  has_more: boolean;
  total_markets?: number;
  coverage?: { complete?: boolean; from?: string; through?: string; window?: string; source?: string; source_bundle_id?: string; source_ledger?: number };
}
const normalizedAsset = z.string().max(100).transform(assetKey);
const key = normalizedAsset.refine(value => isCanonicalClassicAssetId(value) || StrKey.isValidContract(value));
const classicKey = normalizedAsset.refine(isCanonicalClassicAssetId);
const decimal = z.string().max(100).regex(/^\d+(?:\.\d+)?$/);
const count = z.number().int().nonnegative().safe();
const time = z.string().max(64).refine(value => Number.isFinite(Date.parse(value)));
const links = z.object({ next: z.object({ href: z.string().max(4096) }).optional() }).optional();
const marketRecord = z.object({
  id: z.string().min(1).max(512), paging_token: z.string().max(512).optional(),
  base_asset: key, counter_asset: key, venue: z.string().regex(/^[a-z0-9_-]{1,64}$/),
  price: decimal.nullish(), base_volume_24h: decimal.nullish(), counter_volume_24h: decimal.nullish(),
  trades_24h: count.nullish(), price_change_24h_pct: z.number().finite().nullish(),
  source_ledger: count.nullish(), observed_at: time.nullish(),
  open_24h: decimal.nullish(), high_24h: decimal.nullish(), low_24h: decimal.nullish(), vwap_24h: decimal.nullish(),
  volume_xlm_24h: z.number().finite().nonnegative().nullish(), volume_xlm_observed: z.boolean().optional(),
  tvl_xlm: z.union([decimal, z.number().finite().nonnegative()]).nullish(),
});
const marketPage = z.object({
  _embedded: z.object({ records: z.array(marketRecord) }), _links: links,
  has_more: z.boolean(), next_cursor: z.string().max(512).nullish(), total_markets: count.optional(),
  coverage: z.object({ complete: z.boolean().optional(), from: time.optional(), through: time.optional(),
    window: z.string().max(32).optional(), source: z.string().max(100).optional(),
    source_bundle_id: z.string().max(160).optional(), source_ledger: count.optional() }).optional(),
});

export function assetMarketsPath(asset: string, limit = 50): string {
  const canonical = key.parse(asset);
  if (!Number.isInteger(limit) || limit < 1 || limit > 200) throw Error("Invalid market page size");
  return "/markets?" + new URLSearchParams({ asset: canonical, limit: String(limit), sort: "trades_24h", order: "desc" });
}
export function globalMarketsPath(limit = 50): string {
  if (!Number.isInteger(limit) || limit < 1 || limit > 200) throw Error("Invalid market page size");
  return "/markets?" + new URLSearchParams({ limit: String(limit), sort: "volume_24h", order: "desc" });
}

export function parseAssetMarkets(raw: unknown, asset?: string, path = asset ? assetMarketsPath(asset) : globalMarketsPath()): AssetMarketPage {
  try {
    const canonical = asset === undefined ? null : key.parse(asset), page = marketPage.parse(raw);
    const rows: AssetMarket[] = page._embedded.records.map(row => {
      if ((canonical !== null && ![row.base_asset, row.counter_asset].includes(canonical)) || row.base_asset === row.counter_asset) throw Error("Asset mismatch");
      return { id: JSON.stringify([row.venue, row.id]), source_id: row.id,
        base_asset: row.base_asset, counter_asset: row.counter_asset, venue: row.venue,
        price: row.price ?? null, base_volume_24h: row.base_volume_24h ?? null,
        counter_volume_24h: row.counter_volume_24h ?? null, trades_24h: row.trades_24h ?? null,
        price_change_24h_pct: row.price_change_24h_pct ?? null,
        source_ledger: row.source_ledger ?? null, observed_at: row.observed_at ?? null,
        open_24h: row.open_24h ?? null, high_24h: row.high_24h ?? null, low_24h: row.low_24h ?? null, vwap_24h: row.vwap_24h ?? null,
        volume_xlm_24h: row.volume_xlm_24h ?? null, volume_xlm_observed: row.volume_xlm_observed === true, tvl_xlm: row.tvl_xlm ?? null };
    });
    let cursor = page.next_cursor;
    if (!cursor && page._links?.next?.href) cursor = new URL(page._links.next.href, ORION_ORIGIN).searchParams.get("cursor");
    cursor ||= page._embedded.records.at(-1)?.paging_token ?? page._embedded.records.at(-1)?.id;
    const next = new URL(path, ORION_ORIGIN);
    if (page.has_more && (!rows.length || !cursor || cursor === next.searchParams.get("cursor"))) throw Error("Market cursor did not advance");
    if (cursor) next.searchParams.set("cursor", cursor);
    return { _embedded: { records: rows }, has_more: page.has_more, total_markets: page.total_markets,
      coverage: page.coverage, ...(page.has_more ? { _links: { next: { href: next.pathname + next.search } } } : {}) };
  } catch {
    throw Error("Orion returned an invalid market page or a market for a different asset. Refresh to try again.");
  }
}

const MARKET_COVERAGE_FIELDS = ["complete", "from", "through", "window", "source", "source_bundle_id", "source_ledger"] as const;

function marketSnapshotFields(page: AssetMarketPage) {
  return [page.total_markets, ...MARKET_COVERAGE_FIELDS.map(field => page.coverage?.[field])];
}

export function validateAssetMarketPages(first: AssetMarketPage, next: AssetMarketPage): void {
  const expected = marketSnapshotFields(first);
  if (marketSnapshotFields(next).some((value, index) => value !== expected[index])) throw Error("The market snapshot changed. Refresh markets before loading more.");
}

export function marketSnapshotKey(page: AssetMarketPage): string | undefined {
  if (!page.coverage?.source_bundle_id) return undefined;
  return JSON.stringify([...marketSnapshotFields(page), page._links?.next?.href]);
}

const poolPage = z.object({ _embedded: z.object({ records: z.array(z.object({
  id: z.string().regex(/^[a-f0-9]{64}$/), paging_token: z.string().max(160).optional(),
  fee_bp: count, total_shares: decimal, total_trustlines: z.string().regex(/^\d+$/),
  reserves: z.array(z.object({ asset: classicKey, amount: decimal })).length(2),
  last_modified_ledger: count, last_modified_time: time.nullish(),
})) }), _links: links, has_more: z.boolean().optional() });

export type AssetPoolMarket = Omit<Pool, "last_modified_time"> & { last_modified_time: string | null };
export function parseAssetMarketPools(raw: unknown, asset?: string): Collection<AssetPoolMarket> {
  try {
    const canonical = asset === undefined ? null : classicKey.parse(asset), page = poolPage.parse(raw);
    if (page._embedded.records.some(pool => (canonical !== null && !pool.reserves.some(reserve => reserve.asset === canonical))
      || pool.reserves[0].asset === pool.reserves[1].asset)) throw Error("Asset mismatch");
    return { ...page, _embedded: { records: page._embedded.records.map(pool => ({ ...pool, last_modified_time: pool.last_modified_time ?? null })) } };
  } catch { throw Error("Orion returned an invalid pool page or a pool for a different asset."); }
}

export function formatMarketDecimal(value: string | null): string {
  if (value === null || !/^\d+(?:\.\d+)?$/.test(value)) return "—";
  const [whole, fraction] = value.split(".");
  return BigInt(whole).toLocaleString("en-GB") + (fraction !== undefined ? "." + fraction : "");
}

export interface MarketIdentity { base: string; counter: string }
export type MarketRouteParams = { base: string; counter: string };
const SAME_ASSETS_MESSAGE = "A market needs two different assets.";

export function marketIdentity(base: string, counter: string): MarketIdentity {
  const identity = { base: key.parse(base), counter: key.parse(counter) };
  if (identity.base === identity.counter) throw Error(SAME_ASSETS_MESSAGE);
  return identity;
}

export function isClassicMarket({ base, counter }: MarketIdentity): boolean {
  return isCanonicalClassicAssetId(base) && isCanonicalClassicAssetId(counter);
}

/** Resolve the encoded pair shared by market pages and their share image. */
export function marketFromRoute({ base = "", counter = "" }: Partial<MarketRouteParams>, view: "market" | "trades" = "market"): MarketIdentity | null {
  try {
    const identity = marketIdentity(decodeEntityId(base) ?? "", decodeEntityId(counter) ?? "");
    return view === "trades" && !isClassicMarket(identity) ? null : identity;
  } catch (error) {
    if (error instanceof ZodError || (error instanceof Error && error.message === SAME_ASSETS_MESSAGE)) return null;
    throw error;
  }
}

export function marketLabel(identity: MarketIdentity): string {
  return `${assetCode(identity.base)} / ${assetCode(identity.counter)}`;
}

export function marketHref(row: Pick<AssetMarket, "base_asset" | "counter_asset"> & { venue?: string }): string {
  const identity = marketIdentity(row.base_asset, row.counter_asset);
  return "/markets/" + [identity.base === "native" ? "XLM" : identity.base, identity.counter === "native" ? "XLM" : identity.counter].map(encodeURIComponent).join("/");
}

/** Decimal comparisons and sums never round through a JavaScript number. */
function decimalParts(value: string, scale: number): bigint {
  const [whole, fraction = ""] = value.split(".");
  return BigInt(whole + fraction.padEnd(scale, "0"));
}
export function compareMarketDecimals(left: string, right: string): number {
  const scale = Math.max(left.split(".")[1]?.length ?? 0, right.split(".")[1]?.length ?? 0);
  const a = decimalParts(left, scale), b = decimalParts(right, scale);
  return a === b ? 0 : a < b ? -1 : 1;
}
export function sumMarketDecimals(values: (string | null)[]): string | null {
  if (!values.length || values.some(value => value === null)) return null;
  const known = values as string[], scale = Math.max(...known.map(value => value.split(".")[1]?.length ?? 0));
  const digits = known.reduce((sum, value) => sum + decimalParts(value, scale), BigInt(0)).toString().padStart(scale + 1, "0");
  return scale ? digits.slice(0, -scale) + "." + digits.slice(-scale) : digits;
}
export function selectedMarketVolume(row: AssetMarket, asset: string): string | null {
  return assetKey(asset) === row.base_asset ? row.base_volume_24h : assetKey(asset) === row.counter_asset ? row.counter_volume_24h : null;
}
export type MarketSort = "trades" | "volume" | "change" | "pair" | "liquidity";
export type MarketOrder = "asc" | "desc";
export const MARKET_SORT_KEYS: readonly MarketSort[] = ["trades", "volume", "change", "pair", "liquidity"];
export function marketReferenceVolume(row: AssetMarket): number | null {
  if (row.base_asset === "native" && row.base_volume_24h !== null) return Number(row.base_volume_24h);
  if (row.counter_asset === "native" && row.counter_volume_24h !== null) return Number(row.counter_volume_24h);
  return row.volume_xlm_observed ? row.volume_xlm_24h : null;
}
/** Reported pair TVL in XLM as a visual number. Unreported liquidity stays null, never zero. */
export function marketLiquidity(row: Pick<AssetMarket, "tvl_xlm">): number | null {
  if (row.tvl_xlm === null) return null;
  const value = Number(row.tvl_xlm);
  return Number.isFinite(value) && value >= 0 ? value : null;
}
/**
 * Sorts loaded markets. Metrics default to highest first and pair names to A–Z;
 * a missing measure always ranks last, in either direction.
 */
export function sortAssetMarkets(rows: AssetMarket[], asset: string | undefined, sort: MarketSort, order?: MarketOrder): AssetMarket[] {
  const sign = (order ?? (sort === "pair" ? "asc" : "desc")) === "asc" ? 1 : -1;
  const measure = (row: AssetMarket) => sort === "volume" ? asset ? selectedMarketVolume(row, asset) : marketReferenceVolume(row)
    : sort === "change" ? row.price_change_24h_pct : sort === "liquidity" ? marketLiquidity(row) : row.trades_24h;
  return [...rows].sort((a, b) => {
    if (sort === "pair") return sign * (a.base_asset + "/" + a.counter_asset).localeCompare(b.base_asset + "/" + b.counter_asset);
    const left = measure(a), right = measure(b);
    if (left === null) return right === null ? 0 : 1;
    if (right === null) return -1;
    return sign * (sort === "volume" && asset ? compareMarketDecimals(String(left), String(right)) : Number(left) - Number(right));
  });
}

export type MarketAssetGroup = "xlm" | "usdc" | "other";
export type MarketAssetFilter = "all" | MarketAssetGroup;

/** USDC is identified by Circle's issuer. */
export function marketAssetGroup(asset: string): MarketAssetGroup {
  if (asset === "native") return "xlm";
  if (asset === USDC) return "usdc";
  return "other";
}

/** Pair filters match either side. Other pairs contain neither XLM nor USDC. */
export function marketMatchesAssetFilter(row: Pick<AssetMarket, "base_asset" | "counter_asset">, filter: MarketAssetFilter): boolean {
  if (filter === "all") return true;
  const base = marketAssetGroup(row.base_asset), counter = marketAssetGroup(row.counter_asset);
  return filter === "other" ? base === filter && counter === filter : base === filter || counter === filter;
}

export type MarketMoverKind = "gainers" | "losers" | "active";
/**
 * Leaders among the loaded markets. A pair without the measure is left out
 * rather than ranked as zero; ties fall back to XLM volume, then identity.
 */
export function marketMovers(rows: readonly AssetMarket[], kind: MarketMoverKind, limit = 4): AssetMarket[] {
  const value = (row: AssetMarket) => kind === "active" ? row.trades_24h : row.price_change_24h_pct;
  return rows
    .filter(row => {
      const measure = value(row);
      return measure !== null && Number.isFinite(measure) && (kind === "losers" ? measure < 0 : measure > 0);
    })
    .sort((a, b) => (kind === "losers" ? value(a)! - value(b)! : value(b)! - value(a)!)
      || (marketReferenceVolume(b) ?? -1) - (marketReferenceVolume(a) ?? -1)
      || a.id.localeCompare(b.id))
    .slice(0, limit);
}

/**
 * Where the last price sits in the 24h low–high range, for a visual bar. The
 * exact decimal strings stay with the caller; inconsistent ranges are unknown.
 */
export function marketRange(row: Pick<AssetMarket, "price" | "low_24h" | "high_24h">): { low: string; high: string; price: string; position: number } | null {
  const { price, low_24h: low, high_24h: high } = row;
  if (price === null || low === null || high === null || compareMarketDecimals(low, high) > 0) return null;
  const span = Number(high) - Number(low);
  const position = span > 0 ? Math.min(1, Math.max(0, (Number(price) - Number(low)) / span)) : 0.5;
  return { low, high, price, position };
}

const TREND_DAY = 86400000;
/** The last seven completed UTC days: the window of a 7D trend line. */
export function marketTrendWindow(now: number): { from: number; to: number } {
  const to = Math.floor(now / TREND_DAY) * TREND_DAY;
  return { from: to - 7 * TREND_DAY, to };
}
/** Percentage change between the first and last observed days, or null. */
export function marketTrendChange(points: readonly (number | null)[]): number | null {
  const known = points.filter((value): value is number => value !== null && Number.isFinite(value) && value > 0);
  return known.length < 2 ? null : ((known.at(-1)! - known[0]) / known[0]) * 100;
}
