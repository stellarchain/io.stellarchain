import { z } from "zod";
import { dayOffset, validDay } from "./utc-day";
import { USDC } from "./explorer-discovery";
import { EXPLORER_NETWORK } from "./orion-origin.mjs";

const ACCEPTED_ORION_NETWORKS = [
  EXPLORER_NETWORK.id === "mainnet" ? "pubnet" : EXPLORER_NETWORK.id,
  "stellar-mainnet",
] as const;

const SCALE = BigInt("1000000000000000000");
const day = z.string().refine(validDay);
const timestamp = z
  .string()
  .refine((value) => Number.isFinite(Date.parse(value)));
const decimal = z
  .string()
  .max(96)
  .regex(/^(0|[1-9]\d*)(\.\d{1,18})?$/);
const count = z.number().int().nonnegative().safe();
const schema = z.object({
  account_id: z.string(),
  network: z.enum(ACCEPTED_ORION_NETWORKS),
  definition_version: z.literal("classic-account-value-v1"),
  range: z.object({
    from: day,
    to: day,
    timezone: z.literal("UTC"),
    granularity: z.literal("day"),
  }),
  quote_asset: z.union([z.literal(USDC), z.literal("USD")]),
  method: z.object({
    holdings: z.literal("classic-account-balances"),
    prices: z.enum(["daily-dex-vwap", "daily-cex-reference"]),
    max_price_carry_days: count.max(7),
  }),
  snapshot: z.object({
    ledger: count.positive(),
    closed_at: timestamp,
    computed_at: timestamp,
  }),
  coverage: z.object({
    status: z.enum(["complete", "partial", "unavailable"]),
    gaps: z.array(
      z.object({
        from: timestamp,
        to: timestamp,
        reason: z.string().min(1).max(160),
      }),
    ),
  }),
  buckets: z
    .array(
      z.object({
        date: day,
        state: z.enum(["complete", "open", "partial", "unavailable"]),
        value: decimal.nullable(),
        priced_value: decimal.nullable(),
        balance_coverage: z.enum(["complete", "partial", "unavailable"]),
        held_asset_count: count.nullable(),
        priced_asset_count: count.nullable(),
        carried_price_count: count.nullable(),
        oldest_price_date: day.nullable(),
      }),
    )
    .max(365),
});
type RawHistory = z.infer<typeof schema>;
export type ValueHistoryPoint = RawHistory["buckets"][number] & {
  coordinate: number | null;
};
export type AccountValueHistory = Omit<RawHistory, "quote_asset"> & { quote_asset: typeof USDC | "USD"; points: ValueHistoryPoint[] };

export function accountValueHistoryPath(
  accountId: string,
  observedAt: number,
  days: number,
): string | null {
  if (
    !/^G[A-Z2-7]{55}$/.test(accountId) ||
    !Number.isFinite(observedAt) ||
    observedAt <= 0 ||
    !Number.isInteger(days) ||
    days < 1 ||
    days > 365
  )
    return null;
  const date = new Date(observedAt);
  if (!Number.isFinite(date.getTime())) return null;
  const today = date.toISOString().slice(0, 10);
  return (
    "/accounts/" +
    accountId +
    "/value-history?" +
    new URLSearchParams({
      from: dayOffset(today, 1 - days),
      to: dayOffset(today, 1),
      granularity: "day",
      quote: "USD",
    })
  );
}
export function valueUnits(value: string): bigint {
  const [whole, fraction = ""] = value.split(".");
  return BigInt(whole) * SCALE + BigInt(fraction.padEnd(18, "0"));
}
export function parseAccountValueHistory(
  raw: unknown,
  expected: { accountId: string; from: string; to: string },
): AccountValueHistory {
  try {
    const data = schema.parse(raw),
      length =
        (Date.parse(data.range.to) - Date.parse(data.range.from)) / 86400000;
    const check = (condition: unknown) => {
      if (!condition) throw new Error("Invalid account value history");
    };
    check(
      data.account_id === expected.accountId &&
        data.range.from === expected.from &&
        data.range.to === expected.to,
    );
    check(
      Number.isInteger(length) &&
        length >= 1 &&
        length <= 365 &&
        data.buckets.length === length,
    );
    const closed = Date.parse(data.snapshot.closed_at),
      computed = Date.parse(data.snapshot.computed_at),
      snapshotDay = new Date(closed).toISOString().slice(0, 10);
    check(closed <= computed);
    for (const gap of data.coverage.gaps)
      check(
        Date.parse(gap.from) < Date.parse(gap.to) &&
          Date.parse(gap.from) >= Date.parse(data.range.from) &&
          Date.parse(gap.to) <= Date.parse(data.range.to),
      );
    const points = data.buckets.map((point, i) => {
      check(point.date === dayOffset(data.range.from, i));
      const known = point.state === "complete" || point.state === "open";
      const held = point.held_asset_count,
        priced = point.priced_asset_count,
        carried = point.carried_price_count;
      if (held !== null && priced !== null) check(priced <= held);
      if (carried !== null && priced !== null) check(carried <= priced);
      if (point.oldest_price_date !== null)
        check(
          point.oldest_price_date <= point.date &&
            point.oldest_price_date >=
              dayOffset(point.date, -data.method.max_price_carry_days),
        );
      if (carried !== null && carried > 0)
        check(
          point.oldest_price_date !== null &&
            point.oldest_price_date < point.date,
        );
      if (point.balance_coverage !== "complete")
        check(point.value === null && point.priced_value === null);
      if (known) {
        check(
          point.balance_coverage === "complete" &&
            held !== null &&
            priced === held &&
            carried !== null &&
            point.value !== null &&
            point.priced_value !== null,
        );
        check(valueUnits(point.value!) === valueUnits(point.priced_value!));
        if (held === 0) check(valueUnits(point.value!) === BigInt("0"));
        if (point.state === "open")
          check(point.date === snapshotDay && i === length - 1);
        else check(Date.parse(dayOffset(point.date, 1)) <= closed);
      } else check(point.value === null);
      const coordinate =
        known && point.value !== null ? Number(point.value) : null;
      check(coordinate === null || Number.isFinite(coordinate));
      return { ...point, coordinate };
    });
    if (data.coverage.status === "complete")
      check(
        points.every((p) => p.coordinate !== null) &&
          data.coverage.gaps.length === 0,
      );
    if (data.coverage.status === "unavailable")
      check(points.every((p) => p.coordinate === null));
    return { ...data, points };
  } catch {
    throw new Error(
      "Account value history could not be verified. Please try again.",
    );
  }
}
export function accountValueSummary(data: AccountValueHistory) {
  const first = data.points[0],
    latest = data.points.at(-1);
  const firstUnits =
    first?.value !== null && first?.value !== undefined
      ? valueUnits(first.value)
      : null;
  const latestUnits =
    latest?.value !== null && latest?.value !== undefined
      ? valueUnits(latest.value)
      : null;
  return {
    latest,
    latestUnits,
    firstUnits,
    changeUnits:
      firstUnits !== null && latestUnits !== null
        ? latestUnits - firstUnits
        : null,
    valuedDays: data.points.filter((p) => p.coordinate !== null).length,
  };
}
export function formatValueUnits(units: bigint | null): string {
  if (units === null) return "—";
  const negative = units < BigInt("0"),
    absolute = negative ? -units : units,
    prefix = negative ? "−" : "";
  if (absolute > BigInt("0") && absolute < SCALE / BigInt("100"))
    return prefix + "<0.01";
  const cents = (absolute + SCALE / BigInt("200")) / (SCALE / BigInt("100"));
  return (
    prefix +
    (cents / BigInt("100")).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",") +
    "." +
    (cents % BigInt("100")).toString().padStart(2, "0")
  );
}
export function exactHistoryValue(value: string): string {
  const [whole, fraction] = value.split(".");
  return (
    whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",") +
    (fraction !== undefined ? "." + fraction : "")
  );
}
