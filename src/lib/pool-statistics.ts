import { z } from "zod";
import { IS_MAINNET, ORION_ORIGIN } from "./orion-origin.mjs";
import { recordedChainTime, sameRecordedChainTime } from "./recorded-chain-time";
import { formatStellarAmount, isUnsignedStellarAmount, parseUnsignedStellarAmount } from "./stellar-amount";
import { isCanonicalClassicAssetId, isPoolId } from "./stellar-model";
import { marketDecimal, marketInteger } from "./trade-evidence";
import { dayOffset, parseUtcDay, UTC_DAY_MS } from "./utc-day";

const DAYS = 30;
const RESOLUTION = "1d";
const SOURCE = "measured_pool_trades_and_operations";
const ZERO = BigInt(0);

type PoolStatisticsWindow = { from: string; to: string };
type PoolStatisticsRequest = PoolStatisticsWindow & { id: string };

export function poolStatisticsWindow(at: number): PoolStatisticsWindow {
  const today = new Date(at).toISOString().slice(0, 10);
  return { from: dayOffset(today, -DAYS), to: dayOffset(today, -1) };
}

function windowDays({ from, to }: PoolStatisticsWindow): number {
  const first = parseUtcDay(from), last = parseUtcDay(to);
  if (first === null || last === null || last < first) return 0;
  return (last - first) / UTC_DAY_MS + 1;
}

export function poolStatisticsPath(request: PoolStatisticsRequest): string {
  const days = windowDays(request);
  if (!isPoolId(request.id) || days < 1 || days > DAYS) throw new Error("Invalid pool statistics window.");
  const { id, from, to } = request;
  return `/liquidity_pools/${id}/statistics?` + new URLSearchParams({ resolution: RESOLUTION, from, to, limit: String(DAYS), order: "asc" });
}

export function poolStatisticsRequest(url: URL): PoolStatisticsRequest | null {
  const id = url.pathname.match(/^\/liquidity_pools\/([^/]+)\/statistics$/)?.[1];
  if (!isPoolId(id) || url.origin !== ORION_ORIGIN || url.username || url.password || url.hash) return null;
  const params = url.searchParams;
  const from = params.get("from"), to = params.get("to");
  if (from === null || to === null || params.size !== 5 || params.get("resolution") !== RESOLUTION ||
      params.get("limit") !== String(DAYS) || params.get("order") !== "asc") return null;
  const days = windowDays({ from, to });
  return days >= 1 && days <= DAYS ? { id, from, to } : null;
}

const assetAmountSchema = z.object({
  asset: z.string().refine(isCanonicalClassicAssetId),
  amount: z.string().max(100).refine(isUnsignedStellarAmount),
});
const amountsSchema = z.array(assetAmountSchema).max(2)
  .refine(amounts => new Set(amounts.map(value => value.asset)).size === amounts.length);
const rowSchema = z.object({
  date: z.string(),
  timestamp: recordedChainTime,
  paging_token: z.string().optional(),
  complete: z.boolean(),
  provisional: z.boolean(),
  swaps: marketInteger.nullable(),
  trade_count: marketInteger.nullish(),
  fees: amountsSchema.nullable(),
  fees_earned: amountsSchema.nullish(),
  volume: amountsSchema.nullable(),
  reserves: amountsSchema.nullish(),
  fees_usd: marketDecimal.nullable(),
  liquidity_usd: marketDecimal.nullable(),
});
const link = z.object({ href: z.string().max(4096) });
const pageSchema = z.object({
  network: z.literal("public"),
  liquidity_pool_id: z.string(),
  pool_id: z.string(),
  resolution: z.literal(RESOLUTION),
  granularity: z.literal(RESOLUTION),
  order: z.literal("asc"),
  from: z.string(),
  to: z.string(),
  as_of: recordedChainTime,
  has_more: z.literal(false),
  coverage: z.object({ complete: z.boolean(), reason: z.string().max(200).nullish(), source: z.literal(SOURCE) }),
  price_reference: z.object({ source: z.string().min(1).max(100), quote: z.string(), pricing_window: z.string() }).nullish(),
  _links: z.object({ self: link, liquidity_pool: link }).optional(),
  _embedded: z.object({ records: z.array(rowSchema).max(DAYS) }),
});

type AssetAmount = z.infer<typeof assetAmountSchema>;
type PoolStatisticsRow = z.infer<typeof rowSchema>;
type PoolStatisticsPage = z.infer<typeof pageSchema>;

function matchLinks(links: NonNullable<PoolStatisticsPage["_links"]>, request: PoolStatisticsRequest): boolean {
  try {
    const self = new URL(links.self.href);
    const granularity = self.searchParams.getAll("granularity");
    if (granularity.length > 1 || (granularity.length === 1 && granularity[0] !== RESOLUTION)) return false;
    self.searchParams.delete("granularity");
    const scope = poolStatisticsRequest(self);
    return scope?.id === request.id && scope.from === request.from && scope.to === request.to &&
      links.liquidity_pool.href === `${ORION_ORIGIN}/liquidity_pools/${request.id}`;
  } catch {
    return false;
  }
}

function feesAgree(fees: AssetAmount[] | null, alias: AssetAmount[]): boolean {
  return fees !== null && fees.length === alias.length && fees.every(({ asset, amount }) =>
    parseUnsignedStellarAmount(amount) === parseUnsignedStellarAmount(alias.find(value => value.asset === asset)?.amount));
}

export function parsePoolStatistics(raw: unknown, request: PoolStatisticsRequest): PoolStatisticsPage {
  const result = pageSchema.safeParse(raw);
  const invalid = () => new Error("The source did not return verified statistics for this pool and period.");
  if (!result.success) throw invalid();
  const data = result.data;
  const days = windowDays(request);
  if (!isPoolId(request.id) || days < 1 || days > DAYS ||
      data.liquidity_pool_id !== request.id || data.pool_id !== request.id || data.from !== request.from || data.to !== request.to ||
      Date.parse(data.as_of) < Date.parse(dayOffset(request.to, 1)) ||
      (data._links && !matchLinks(data._links, request))) throw invalid();

  let previous = "";
  for (const row of data._embedded.records) {
    if (row.date < request.from || row.date > request.to || row.date <= previous || parseUtcDay(row.date) === null ||
        !sameRecordedChainTime(row.timestamp, `${row.date}T00:00:00Z`) ||
        (row.paging_token !== undefined && row.paging_token !== row.date) ||
        (row.swaps !== null && row.trade_count != null && BigInt(row.swaps) !== BigInt(row.trade_count)) ||
        (row.fees_earned != null && !feesAgree(row.fees, row.fees_earned))) throw invalid();
    previous = row.date;
  }
  return data;
}

function totals(rows: PoolStatisticsRow[], field: "fees" | "volume", assets: readonly string[]): AssetAmount[] | null {
  if (assets.length !== 2 || assets[0] === assets[1]) return null;
  const result: AssetAmount[] = [];
  for (const asset of assets) {
    let total = ZERO;
    for (const row of rows) {
      const amount = parseUnsignedStellarAmount(row[field]?.find(value => value.asset === asset)?.amount);
      if (amount === null) return null;
      total += amount;
    }
    result.push({ asset, amount: formatStellarAmount(total) });
  }
  return result;
}

function annualizedYieldPercent(rows: PoolStatisticsRow[], reference: PoolStatisticsPage["price_reference"]): string | null {
  if (reference?.quote !== "USD" || reference.source === "none" ||
      (reference.pricing_window !== "daily" && reference.pricing_window !== "historical_daily_only")) return null;
  const fees = rows.map(row => row.fees_usd).filter(value => value !== null);
  const liquidity = rows.map(row => row.liquidity_usd).filter(value => value !== null);
  if (fees.length !== rows.length || liquidity.length !== rows.length) return null;
  const places = Math.max(...[...fees, ...liquidity].map(value => (value.split(".")[1] ?? "").length));
  const units = (value: string) => {
    const [whole, fraction = ""] = value.split(".");
    return BigInt(whole + fraction.padEnd(places, "0"));
  };
  const liquidityUnits = liquidity.map(units);
  if (liquidityUnits.some(value => value === ZERO)) return null;
  const sumLiquidity = liquidityUnits.reduce((sum, value) => sum + value, ZERO);
  const sumFees = fees.reduce((sum, value) => sum + units(value), ZERO);
  // Fees / mean daily liquidity × 365 / days; the two day counts cancel.
  const hundred = BigInt(100);
  const scaled = (sumFees * BigInt(365) * hundred * hundred + sumLiquidity / BigInt(2)) / sumLiquidity;
  if (scaled === ZERO && sumFees > ZERO) return "<0.01";
  return `${scaled / hundred}.${String(scaled % hundred).padStart(2, "0")}`;
}

export function summarizePoolStatistics(page: PoolStatisticsPage, assets: readonly string[]) {
  const days = windowDays(page);
  const rows = page._embedded.records.filter(row => row.complete && !row.provisional &&
    [row.fees, row.volume, row.reserves].every(amounts => amounts == null || amounts.every(value => assets.includes(value.asset))));
  const unindexed = page.coverage.reason === "unindexed_pool_history";
  const reconciled = page.coverage.complete && !unindexed && rows.length === days;
  const swapCounts = rows.map(row => row.swaps).filter(value => value !== null);
  const swaps = reconciled && swapCounts.length === rows.length
    ? swapCounts.reduce((sum, value) => sum + BigInt(value), ZERO).toString()
    : null;
  const fees = reconciled ? totals(rows, "fees", assets) : null;
  const volume = reconciled ? totals(rows, "volume", assets) : null;
  const yieldPercent = IS_MAINNET && fees ? annualizedYieldPercent(rows, page.price_reference) : null;
  return {
    from: page.from,
    to: page.to,
    days,
    confirmedDays: rows.length,
    reconciled,
    unindexed,
    fees,
    volume,
    swaps,
    annualizedYieldPercent: yieldPercent,
    pricingSource: yieldPercent === null ? null : page.price_reference?.source ?? null,
  };
}

export type PoolStatisticsSummary = ReturnType<typeof summarizePoolStatistics>;
