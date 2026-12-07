import { STROOPS_PER_UNIT, isUnsignedStellarAmount } from "./stellar-amount";
import { dayOffset, validDay } from "./utc-day";
import type { ArchiveCoverageFlags } from "./archive-coverage";

export const USDC =
  "USDC:GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN";
export const NOTABLE_ASSETS = [
  [
    "USDC",
    "USD Coin",
    "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN",
  ],
  [
    "AQUA",
    "Aquarius",
    "GBNZILSTVQZ4R7IKQDGHYGY2QXL5QOFJYQMXPKWRRM5PAV7Y4M67AQUA",
  ],
  [
    "SHX",
    "Stronghold",
    "GDSTRSHXHGJ7ZIVRBXEYE5Q74XUVCUSEKEBR7UCHEUUEK72N7I7KJ6JH",
  ],
  [
    "yXLM",
    "YieldBlox XLM",
    "GARDNV3Q7YGT4AKSDF25LT32YSCCW4EV22Y2TV3I2PU2MMXJTEDL5T55",
  ],
  [
    "EURC",
    "Euro Coin",
    "GDHU6WRG4IEQXM5NZ4BMPKOXHW76MZM4Y2IEMFDVXBSDP6SJY4ITNPP2",
  ],
  [
    "MOBI",
    "Mobius",
    "GA6HCMBLTZS5VYYBCATRBRZ3BZJMAFUDKYYF6AH6MVCMGWMRDNSWJPIH",
  ],
  [
    "yUSDC",
    "Yield USDC",
    "GDGTVWSM4MGS4T7Z6W4RPWOCHE2I6RDFCIFZGS3DOA63LWQTRNZNTTFF",
  ],
  [
    "BTC",
    "Bitcoin anchor",
    "GC33QUM35DONISNWLDPALVMIKGPT3MNDU3NJVNKR7K4NG3RWTKKBUQZA",
  ],
  [
    "ETH",
    "Ether anchor",
    "GDJLBEEVGEPB42TCSEF4VYHSLQZJGZ6EUMXNOANI4G2XMTJCDBHF6P4Z",
  ],
  [
    "XXA",
    "Ixinium",
    "GC4HS4CQCZULIOTGLLPGRAAMSBDLFRR6Y7HCUQG66LNQDISXKIXXADIM",
  ],
  [
    "PYUSD",
    "PayPal USD",
    "GDQE7IXJ4HUHV6RQHIUPRJSEZE4DRS5WY577O2FY6YQ5LVWZ7JZTU2V5",
  ],
] as const;
export const NOTABLE_POOLS = [
  "a468d41d8e9b8f3c7209651608b74b7db7ac9952dcae0cdf24871d1d9c7b0088",
  "ac3c3766ff4277e6074a843a46cba97a91ff1a9039a0dd0a90c7c98213745c97",
  "e2a9f5911d196616998717a24bdaae599b957f46948785d3140e58116459dea0",
  "59fa1dc57433dcfbd2db7319d26cb3da1f28f2d8095a3ec36ad4ef9cadb0013e",
];
export interface Collection<T> {
  _embedded: { records: T[]; [key: string]: unknown };
  _links?: { next?: { href: string } };
}
export interface MarketPair {
  base_asset: string;
  counter_asset: string;
  value: string;
}
/**
 * The daily prices every market view reads: the day in progress and 31 completed ones, enough
 * for a 30-day change between two completed days. One path, so the views share one read.
 */
export const DAILY_PRICES_PATH = "/statistics/markets/vwap?limit=32&order=desc";
export interface PriceDay {
  timestamp: string;
  breakdown: MarketPair[];
  complete?: boolean;
}
export interface ChainAsset {
  coverage?: { complete?: boolean; source?: string };
  as_of_time?: string;
  paging_token?: string;
  asset_code: string;
  asset_issuer: string;
  asset_type: string;
  accounts: {
    authorized: number;
    unauthorized: number;
    authorized_to_maintain_liabilities: number;
  };
  balances: {
    authorized: string;
    unauthorized: string;
    authorized_to_maintain_liabilities: string;
  };
  claimable_balances_amount: string;
  contracts_amount: string;
  liquidity_pools_amount: string;
  num_liquidity_pools: number;
  num_contracts: number;
  name?: string;
  home_domain?: string;
  image?: string;
  contract_id?: string;
  as_of_ledger?: number;
  toml_verified?: boolean;
  flags?: {
    auth_required: boolean;
    auth_revocable: boolean;
    auth_immutable: boolean;
    auth_clawback_enabled: boolean;
  };
}
export interface Pool {
  id: string;
  fee_bp: number;
  total_trustlines: string;
  total_shares: string;
  reserves: { asset: string; amount: string }[];
  last_modified_ledger: number;
  last_modified_time: string;
}
export interface Claimable {
  paging_token: string;
  id: string;
  asset: string;
  amount: string;
  sponsor: string;
  claimants: { destination: string; predicate: unknown }[];
  last_modified_ledger: number;
  last_modified_time: string;
}
export interface ContractEntry {
  id: string;
  contract_id: string;
  executable_type: string;
  source_account: string;
  invocations_24h: number;
  unique_callers_24h: number;
  failed_invocations_24h: number;
  last_modified_ledger: number;
  created_at?: string;
  first_seen_at?: string;
  activity_coverage?: ArchiveCoverageFlags;
  activity?: { fail_rate_24h: number };
  wasm_hash: string;
}
export interface Metric {
  id: string;
  category: string;
  metric: string;
  key: string;
  unit: string;
  dimensions: string[];
}
export const CATEGORIES: Record<string, string> = {
  accounts: "Accounts",
  assets: "Assets & stablecoins",
  payments: "Payments",
  contracts: "Soroban",
  markets: "DEX & liquidity",
  fees: "Fees",
  ledgers: "Network",
};
export const assetKey = (id: string) =>
  id === "XLM" || id === "native" ? "native" : id;
export const assetCode = (id: string) =>
  assetKey(id) === "native" ? "XLM" : id.split(":")[0];
/**
 * An issuer as the short text printed beside a code; the whole value belongs in
 * the element's title. Sliced as `shorten(issuer, 4)` slices it.
 */
export const shortIssuer = (issuer: string) => (issuer.length > 11 ? `${issuer.slice(0, 4)}…${issuer.slice(-4)}` : issuer);
/**
 * An asset named so that two issuers of one code read differently:
 * `USDC (GA5Z…KZVN)`. XLM has no issuer and stays `XLM`.
 */
export function assetWithIssuer(id: string): string {
  const [code, issuer] = assetKey(id) === "native" ? ["XLM"] : id.split(":");
  return issuer ? `${code} (${shortIssuer(issuer)})` : code;
}
export const chainAssetKey = (a: Pick<ChainAsset, "asset_code" | "asset_issuer">) =>
  `${a.asset_code}:${a.asset_issuer}`;
/**
 * An asset's USDC reference price and how it was reached: from the asset's own
 * USDC market, or bridged as asset/XLM × XLM/USDC when that market did not
 * trade. A bridged price is a derivation, so whoever shows it says "via XLM".
 */
export function usdcQuote(asset: string, pairs: MarketPair[]): { value: number; viaXlm: boolean } | null {
  if (asset === USDC) return { value: 1, viaXlm: false };
  const rate = (from: string, to: string) => {
    const direct = pairs.find(
      (p) =>
        p.base_asset === from && p.counter_asset === to && Number(p.value) > 0,
    );
    if (direct) return Number(direct.value);
    const inverse = pairs.find(
      (p) =>
        p.base_asset === to && p.counter_asset === from && Number(p.value) > 0,
    );
    return inverse ? 1 / Number(inverse.value) : null;
  };
  const direct = rate(asset, USDC);
  if (direct !== null) return { value: direct, viaXlm: false };
  const native = rate(asset, "native"),
    xlm = rate("native", USDC);
  return native !== null && xlm !== null
    ? { value: Number((native * xlm).toPrecision(15)), viaXlm: true }
    : null;
}
export const quoteInUsdc = (asset: string, pairs: MarketPair[]): number | null => usdcQuote(asset, pairs)?.value ?? null;
export const priceChange = (latest: number | null, previous: number | null) =>
  latest !== null && previous !== null && previous > 0
    ? (latest / previous - 1) * 100
    : null;
export function sumAssetUnits(values: string[]): string {
  const total = values.reduce((sum, value) => {
    const [whole, part = ""] = value.split(".");
    return (
      sum +
      BigInt(whole || "0") * STROOPS_PER_UNIT +
      BigInt(part.padEnd(7, "0").slice(0, 7))
    );
  }, BigInt(0));
  const digits = total.toString().padStart(8, "0");
  return `${digits.slice(0, -7)}.${digits.slice(-7)}`;
}
/** Total accounts across the three disjoint Horizon trustline flag states. */
export function assetTrustlineCount(accounts: unknown): number | null {
  if (!accounts || typeof accounts !== "object" || Array.isArray(accounts)) return null;
  const states = accounts as Record<string, unknown>;
  const counts = [states.authorized, states.unauthorized, states.authorized_to_maintain_liabilities];
  if (!counts.every((count): count is number => typeof count === "number" && Number.isSafeInteger(count) && count >= 0)) return null;
  const total = counts.reduce((sum, count) => sum + count, 0);
  return Number.isSafeInteger(total) ? total : null;
}

export function metricPoints(
  records: Record<string, unknown>[],
): { timestamp: string; series: string; value: number }[] {
  return records.flatMap((row) => {
    const timestamp = String(row.timestamp);
    if (Array.isArray(row.breakdown))
      return row.breakdown.map((value: Record<string, unknown>) => ({
        timestamp,
        series: Object.entries(value)
          .filter(([k]) => k !== "value")
          .map(([, v]) => String(v))
          .join(" → "),
        value: Number(value.value),
      }));
    return row.value != null && Number.isFinite(Number(row.value))
      ? [{ timestamp, series: "Value", value: Number(row.value) }]
      : [];
  });
}
export function marketSeries(asset: string, days: PriceDay[]) {
  return [...days].reverse().flatMap((day) => {
    const value = quoteInUsdc(asset, day.breakdown);
    return value === null ? [] : [{ day: day.timestamp.slice(5, 10), value }];
  });
}
/**
 * The provenance note for a USDC price series, empty when every price came
 * from the asset's own USDC market.
 */
export function priceRouteNote(points: readonly { value: number | null; viaXlm?: boolean }[]): string {
  const observed = points.filter((point) => point.value !== null);
  const bridged = observed.filter((point) => point.viaXlm).length;
  if (!bridged) return "";
  return bridged === observed.length ? "priced via XLM" : "quiet periods priced via XLM";
}
export const formatPrice = (v: number | null) =>
  v === null
    ? "—"
    : new Intl.NumberFormat("en-US", { maximumSignificantDigits: 5 }).format(v);
const metricTitles: Record<string, string> = {
  vwap: "DEX reference price",
  p50: "Median fee",
  p90: "P90 fee",
  p95: "P95 fee",
  p99: "P99 fee",
  direct: "Direct payments",
  path: "Path payments",
  events: "Contract events",
  monthly_active: "Monthly active accounts",
  weekly_active: "Weekly active accounts",
  success_rate: "Contract success rate",
};
export function metricTitle(metric: Metric): string {
  if (metric.key === "active") return `Active ${metric.category}`;
  return Object.hasOwn(metricTitles, metric.key) ? metricTitles[metric.key]
    : metric.metric.replaceAll("-", " ").replace(/^./, (c) => c.toUpperCase());
}
export function marketChange(asset: string, days: PriceDay[], period: number) {
  const latest = days[0];
  if (!latest) return null;
  const target = new Date(Date.parse(latest.timestamp) - period * 86400000)
    .toISOString()
    .slice(0, 10);
  const previous = days.find((day) => day.timestamp.slice(0, 10) === target);
  return previous
    ? priceChange(
        quoteInUsdc(asset, latest.breakdown),
        quoteInUsdc(asset, previous.breakdown),
      )
    : null;
}

export interface DirectoryPricePoint {
  date: string;
  value: number | null;
  provisional: boolean;
  /** Present when the price was bridged through XLM because the asset's USDC market did not trade. */
  viaXlm?: true;
}
export function assetDirectorySeries(asset: string, days: PriceDay[]): DirectoryPricePoint[] {
  const byDay = new Map<string, PriceDay | null>();
  for (const day of days) {
    if (typeof day?.timestamp !== "string") continue;
    const date = day.timestamp.slice(0, 10);
    if (validDay(date)) byDay.set(date, byDay.has(date) ? null : day);
  }
  const dates = [...byDay.keys()].sort(), last = dates.at(-1);
  if (!last) return [];
  const first = dates[0] < dayOffset(last, -30) ? dayOffset(last, -30) : dates[0];
  const points: DirectoryPricePoint[] = [];
  for (let date = first; date <= last; date = dayOffset(date, 1)) {
    const day = byDay.get(date);
    const quote = day && Array.isArray(day.breakdown) ? usdcQuote(assetKey(asset), day.breakdown) : null;
    const value = quote && Number.isFinite(quote.value) && quote.value > 0 ? quote.value : null;
    points.push({ date, value, provisional: day?.complete === false, ...(value !== null && quote?.viaXlm ? { viaXlm: true as const } : {}) });
  }
  return points;
}
export function directoryObservedSupply(asset: {
  balances?: Partial<ChainAsset["balances"]> | null;
  claimable_balances_amount?: unknown;
  contracts_amount?: unknown;
  liquidity_pools_amount?: unknown;
}): string | null {
  const parts = [asset.balances?.authorized, asset.balances?.unauthorized, asset.balances?.authorized_to_maintain_liabilities, asset.claimable_balances_amount, asset.contracts_amount, asset.liquidity_pools_amount];
  return parts.every(isUnsignedStellarAmount) ? sumAssetUnits(parts) : null;
}
