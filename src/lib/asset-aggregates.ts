import { z } from "zod";
import { analyticsAnchor } from "./analytics-model";
import { reportsCompleteArchiveCoverage } from "./archive-coverage";
import { dayOffset, parseUtcDay, validDay, UTC_DAY_MS } from "./utc-day";
import { ORION_ORIGIN } from "./orion-origin.mjs";
import { recordedChainTimeAfter, sameRecordedChainTime } from "./recorded-chain-time";
import { parseUnsignedStellarAmount, UNSIGNED_STELLAR_AMOUNT } from "./stellar-amount";
import { assetKey } from "./explorer-discovery";
import { isCanonicalClassicAssetId, parseIssuedAssetId } from "./stellar-model";

const integer = z.string().max(48).regex(/^\d+$/);
const amount = z.string().max(48).regex(UNSIGNED_STELLAR_AMOUNT);
const instant = z.iso.datetime();
const coverage = z.object({
  complete: z.boolean(),
  source: z.string().max(128),
  reason: z.string().max(128).optional(),
  truncated: z.boolean().optional(),
  missing_ranges: z.array(z.unknown()).nullish(),
});
const identity = {
  network: z.literal("public"),
  asset: z.string(),
  snapshot: z.object({ id: z.string().min(1).max(128), through_ledger: integer, closed_at: instant }),
};
const exactBalance = {
  amount,
  amount_atomic: integer,
};
const distribution = z.object({
  ...identity,
  as_of_ledger: integer,
  coverage: coverage.extend({
    through_ledger: integer,
  }),
  positive_holders: z.object({ ...exactBalance, accounts: integer, contracts: integer }),
  buckets: z.array(z.object({
    ...exactBalance,
    min_atomic: integer,
    max_atomic: integer.nullable(),
    holders: integer,
    label: z.string().min(1).max(36),
  })).max(64),
  top: z.array(z.object({
    ...exactBalance,
    top_n: integer,
    measured_holders: integer,
    complete: z.boolean(),
    pct_of_positive_balances: z.string().regex(/^\d{1,3}(\.\d{1,7})?$/).nullable(),
  })).max(16),
});

export const ASSET_TRANSFER_DAYS = 30;

const transferDay = z.object({
  start: instant,
  complete: z.boolean(),
  provisional: z.boolean(),
  transfers: integer.nullable(),
  amount: amount.nullable(),
  senders: integer.nullable(),
  recipients: integer.nullable(),
  reason: z.string().max(128).nullable().optional(),
  by_kind: z.unknown().optional(),
});
const history = z.object({
  ...identity,
  interval: z.literal("day"),
  from: instant,
  to: instant,
  coverage: coverage.extend({
    retained_from_ledger: integer.optional(),
    retained_through_ledger: integer.optional(),
  }),
  _links: z.object({ self: z.object({ href: z.string().min(1) }).optional() }).optional(),
  _embedded: z.object({ records: z.array(transferDay).max(ASSET_TRANSFER_DAYS) }),
});

type HistoryWindow = { from: string; end: string };
export type AssetHolderDistribution = z.infer<typeof distribution> & {
  complete: boolean;
  largestHolderPercentage: string | null;
};
type TransferDay = Omit<z.infer<typeof transferDay>, "complete" | "provisional" | "by_kind"> & {
  state: "covered" | "provisional" | "uncovered";
  kindCounts?: Record<string, string>;
};
export type AssetTransferHistory = ReturnType<typeof parseAssetTransferHistory>;

function assetSegment(id: string) {
  return assetKey(id).split(":").map(encodeURIComponent).join("-");
}

export function holderDistributionPath(id: string) {
  return assetKey(id) === "native" ? null : `/assets/${assetSegment(id)}/holders/distribution`;
}

export function holderDistributionRequestAsset(url: URL) {
  const segment = url.pathname.match(/^\/assets\/([^/]+)\/holders\/distribution$/)?.[1];
  if (!segment || url.search) return null;
  const asset = segment.replace("-", ":");
  return parseIssuedAssetId(asset) ? asset : null;
}

export function assetTransferHistoryWindow(now: number): HistoryWindow | null {
  const end = analyticsAnchor(now);
  return end ? { from: dayOffset(end, -ASSET_TRANSFER_DAYS), end } : null;
}

export function assetTransferHistoryPath(id: string, window: HistoryWindow) {
  // Orion's date-only `to` is inclusive and the response's UTC `to` is exclusive.
  return `/assets/${assetSegment(id)}/statistics/transfers?interval=day&from=${window.from}&to=${dayOffset(window.end, -1)}`;
}

function transferDayCount(window: HistoryWindow) {
  const from = parseUtcDay(window.from), end = parseUtcDay(window.end);
  if (from === null || end === null) return 0;
  const days = (end - from) / UTC_DAY_MS;
  return days >= 1 && days <= ASSET_TRANSFER_DAYS ? days : 0;
}

/** Recover the bounded daily window from a canonical Orion request or self link. */
export function assetTransferHistoryRequest(url: URL) {
  if (url.origin !== ORION_ORIGIN || url.username || url.password || url.hash) return null;
  const segment = url.pathname.match(/^\/assets\/([^/]+)\/statistics\/transfers$/)?.[1];
  if (!segment) return null;
  const id = segment.replace("-", ":");
  const params = url.searchParams, from = params.get("from"), to = params.get("to");
  if (!isCanonicalClassicAssetId(id) || params.size !== 3 || params.get("interval") !== "day" ||
      !validDay(from) || !validDay(to)) return null;

  const window = { from, end: dayOffset(to, 1) };
  return transferDayCount(window) ? { id, window } : null;
}

function holderPercentageReconciles(reported: string, balance: bigint, denominator: bigint): boolean {
  const [whole, fraction = ""] = reported.split(".");
  const percentage = BigInt(whole + fraction);
  if (denominator === BigInt(0)) return percentage === BigInt(0);
  const scaled = balance * BigInt(100) * (BigInt(10) ** BigInt(fraction.length));
  // Keep the source's precision and allow truncation or rounding at that precision.
  return percentage === scaled / denominator
    || percentage === (scaled + denominator / BigInt(2)) / denominator;
}

export function parseAssetHolderDistribution(raw: unknown, id: string): AssetHolderDistribution {
  const parsed = distribution.safeParse(raw);
  const error = () => Error("The holder distribution snapshot could not be verified.");
  if (!parsed.success) throw error();
  const data = parsed.data;
  if (data.asset !== assetKey(id) || data.as_of_ledger !== data.snapshot.through_ledger ||
      data.coverage.through_ledger !== data.as_of_ledger) throw error();

  // Preserve the observed atomic balances and reject an internally inconsistent snapshot.
  const complete = reportsCompleteArchiveCoverage(data.coverage);
  const denominator = BigInt(data.positive_holders.amount_atomic);
  const balances = [data.positive_holders, ...data.buckets, ...data.top];
  if (balances.some(row => parseUnsignedStellarAmount(row.amount) !== BigInt(row.amount_atomic))) throw error();
  const zero = BigInt(0);
  const one = BigInt(1);
  let previousMax: bigint | null | undefined;
  let positiveCount = zero, positiveUnits = zero;
  let highest: { min: bigint; max: bigint | null; count: bigint; units: bigint } | undefined;
  for (const bucket of data.buckets) {
    const min = BigInt(bucket.min_atomic);
    const max = bucket.max_atomic === null ? null : BigInt(bucket.max_atomic);
    const count = BigInt(bucket.holders);
    const units = BigInt(bucket.amount_atomic);
    if (previousMax === null || (previousMax !== undefined && previousMax >= min) ||
        (max !== null && (min > max || units > max * count)) ||
        units < min * count || (count === zero && units !== zero)) throw error();
    // A complete snapshot partitions zero entries from positive holders.
    if (complete && min === zero && max !== zero && count > zero) throw error();
    previousMax = max;
    if (min > zero) {
      positiveCount += count;
      positiveUnits += units;
      if (count > zero) highest = { min, max, count, units };
    }
  }
  if (complete && (positiveUnits !== denominator ||
    positiveCount !== BigInt(data.positive_holders.accounts) + BigInt(data.positive_holders.contracts))) throw error();

  let largest: { balance: bigint; percentage: string | null } | undefined;
  for (const row of data.top) {
    const rank = BigInt(row.top_n);
    const measured = BigInt(row.measured_holders);
    const balance = BigInt(row.amount_atomic);
    const percentage = row.pct_of_positive_balances;
    if (measured > rank || balance > denominator ||
      (percentage !== null && !holderPercentageReconciles(percentage, balance, denominator))) throw error();
    if (!complete || !row.complete) continue;

    // Every measured and remaining positive holder needs at least one atomic unit.
    if (measured > positiveCount || balance < measured || balance + positiveCount - measured > denominator) throw error();
    if (rank !== one || measured !== one) continue;

    // The largest balance belongs to the highest occupied bucket. It is at
    // least the ceiling average and leaves the other balances their minimum.
    if (!highest || balance < (highest.units + highest.count - one) / highest.count ||
      balance > highest.units - (highest.count - one) * highest.min ||
      (highest.max !== null && balance > highest.max) || (largest && balance !== largest.balance)) throw error();
    largest ??= { balance, percentage };
  }
  return { ...data, complete, largestHolderPercentage: largest?.percentage ?? null };
}

const transferKinds = z.record(z.string().regex(/^[a-z][a-z0-9_]{0,63}$/), z.object({ transfers: integer }));

function verifiedKindCounts(value: unknown, total: string | null): Record<string, string> | undefined {
  if (total === null) return undefined;
  const parsed = transferKinds.safeParse(value);
  if (!parsed.success) return undefined;
  const counts = Object.entries(parsed.data);
  if (counts.reduce((sum, [, row]) => sum + BigInt(row.transfers), BigInt(0)) !== BigInt(total)) return undefined;
  return Object.fromEntries(counts.map(([kind, row]) => [kind, row.transfers]));
}

export function parseAssetTransferHistory(raw: unknown, id: string, window: HistoryWindow) {
  const parsed = history.safeParse(raw);
  const error = () => Error("The daily transfer window could not be verified.");
  const count = transferDayCount(window);
  if (!parsed.success || !count) throw error();
  const data = parsed.data;
  const asset = assetKey(id);
  const snapshotLedger = BigInt(data.snapshot.through_ledger);
  const retainedFrom = data.coverage.retained_from_ledger;
  const retainedThrough = BigInt(data.coverage.retained_through_ledger ?? data.snapshot.through_ledger);
  if (data.asset !== asset || !sameRecordedChainTime(data.from, `${window.from}T00:00:00Z`) ||
      !sameRecordedChainTime(data.to, `${window.end}T00:00:00Z`) || retainedThrough > snapshotLedger ||
      (retainedFrom !== undefined && BigInt(retainedFrom) > retainedThrough)) throw error();

  if (data._links?.self) {
    try {
      const witness = assetTransferHistoryRequest(new URL(data._links.self.href, ORION_ORIGIN));
      if (witness?.id !== asset || witness.window.from !== window.from || witness.window.end !== window.end) throw error();
    } catch {
      throw error();
    }
  }

  const days = new Map<string, z.infer<typeof transferDay>>();
  for (const row of data._embedded.records) {
    const date = row.start.slice(0, 10);
    if (date < window.from || date >= window.end ||
        !sameRecordedChainTime(row.start, `${date}T00:00:00Z`) || days.has(date)) throw error();
    days.set(date, row);
  }
  const records = Array.from({ length: count }, (_, index): TransferDay => {
    const date = dayOffset(window.from, index);
    const row = days.get(date);
    if (!row) return { start: date, state: "uncovered", transfers: null, amount: null, senders: null, recipients: null };
    const { complete, provisional, by_kind, ...values } = row;
    const state = provisional ? "provisional" : complete && row.transfers !== null &&
      !recordedChainTimeAfter(`${dayOffset(date, 1)}T00:00:00Z`, data.snapshot.closed_at) ? "covered" : "uncovered";
    const kindCounts = state === "covered" ? verifiedKindCounts(by_kind, row.transfers) : undefined;
    return { ...values, state, ...(kindCounts && { kindCounts }) };
  });
  const complete = reportsCompleteArchiveCoverage(data.coverage) && records.every(row => row.state === "covered");
  return { ...data, records, complete };
}
