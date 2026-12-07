import { z } from "zod";

const count = z.number().int().nonnegative().safe();
const stroops = z.string().regex(/^-?\d+$/);
const decimal = z.string().regex(/^-?\d+(?:\.\d+)?$/);
const tierSchema = z.object({
  top_n: count.positive(),
  holders: count,
  balance_stroops: stroops,
  balance_xlm: decimal,
  share_bps: z.number().nonnegative(),
  share_pct: z.number().nonnegative(),
});

const recordSchema = z.object({
  month: z.string().regex(/^\d{4}-\d{2}$/),
  label: z.string().min(1).max(40),
  status: z.enum(["measured", "provisional", "missing"]).or(z.string().min(1)),
  complete: z.boolean(),
  reason: z.string().nullable().optional(),
  snapshot_ledger: count,
  snapshot_closed_at: z.string().nullable().optional(),
  circulating_stroops: stroops,
  circulating_xlm: decimal,
  burn_account_stroops: stroops,
  fee_pool_stroops: stroops,
  funded_accounts: count,
  contract_balances: count,
  source: z.string().min(1),
  top_10: tierSchema,
  top_100: tierSchema,
  top_1000: tierSchema,
});

const schema = z.object({
  _embedded: z.object({
    records: z.array(recordSchema).max(60),
  }),
  coverage: z.object({
    complete: z.boolean(),
    measured_months: count,
    provisional_months: count,
    minimum_ledger: count,
    valid_through: count,
    missing_months: z.array(z.string()).default([]),
    missing_ranges: z.array(z.object({ from_ledger: count, to_ledger: count, reason: z.string().optional() })).default([]),
    observed_at: z.string().min(1),
    reason: z.string().nullable().optional(),
    source: z.string().min(1),
  }),
  methodology: z.object({
    burn_account_id: z.string(),
    contract_sac_balances: z.string(),
    excluded_balances: z.string(),
    inactive_accounts: z.string(),
    ledger_pinning: z.string(),
    ties: z.string(),
  }).optional(),
});

export type XlmConcentrationTier = z.infer<typeof tierSchema>;
export type XlmConcentrationMonth = z.infer<typeof recordSchema>;
export type XlmConcentrationSeries = {
  records: XlmConcentrationMonth[];
  coverage: z.infer<typeof schema>["coverage"];
  methodology?: z.infer<typeof schema>["methodology"];
};

export function xlmConcentrationPath(months = 12): string {
  const clamped = Math.max(1, Math.min(36, Math.trunc(months)));
  return `/statistics/accounts/xlm-concentration?months=${clamped}`;
}

export function decodeXlmConcentration(raw: unknown): XlmConcentrationSeries {
  const result = schema.safeParse(raw);
  if (!result.success) {
    throw new Error("Orion returned an invalid XLM concentration response.");
  }
  return {
    records: result.data._embedded.records,
    coverage: result.data.coverage,
    methodology: result.data.methodology,
  };
}

export type XlmConcentrationTierKey = "top_10" | "top_100" | "top_1000";
/** A month Orion measured. `provisional` marks an open month read at the observation ledger, not at month end. */
export interface XlmConcentrationPoint {
  month: string;
  label: string;
  /** Share of circulating XLM, in percent. */
  share: number;
  holders: number;
  ledger: number;
  provisional: boolean;
}
export interface XlmConcentrationTrend {
  /** One slot per calendar month of the window, oldest first; null where no measurement exists. */
  slots: (XlmConcentrationPoint | null)[];
  first: XlmConcentrationPoint | null;
  latest: XlmConcentrationPoint | null;
  /** Latest minus first measurement, in percentage points; null without two measured months. */
  change: number | null;
  measured: number;
  provisional: number;
  /** Labels of the months in the window that carry no measurement. */
  gaps: string[];
  /** Incomplete for a reason other than an open month: unmeasured months or uncovered ledgers. */
  partial: boolean;
  /** How much of the window the series covers, for the widget's subtitle. */
  coverage: string;
  /** What qualifies the series, or an empty string when every month is a month-end measurement. */
  note: string;
}

const monthIndex = (month: string) => Number(month.slice(0, 4)) * 12 + Number(month.slice(5, 7)) - 1;
const monthKey = (index: number) => `${String(Math.floor(index / 12)).padStart(4, "0")}-${String((index % 12) + 1).padStart(2, "0")}`;
const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;
const MAX_SLOTS = 60;

/** Orion says which months it measured. Any other status is a gap, whatever numbers the row carries. */
function measurement(record: XlmConcentrationMonth): "measured" | "provisional" | null {
  if (record.status === "measured" && record.complete) return "measured";
  return record.status === "measured" || record.status === "provisional" ? "provisional" : null;
}

/**
 * The series one tier's chart may draw. Months without a measurement stay
 * empty slots, so they are neither plotted nor bridged, and neither the latest
 * figure nor the change is ever taken from one.
 */
export function xlmConcentrationTrend(series: XlmConcentrationSeries, tier: XlmConcentrationTierKey): XlmConcentrationTrend {
  const records = new Map(series.records.filter((record) => MONTH.test(record.month)).map((record) => [record.month, record]));
  const named = [...records.keys(), ...series.coverage.missing_months.filter((month) => MONTH.test(month))].map(monthIndex);
  const through = named.length ? Math.max(...named) : -1;
  const from = named.length ? Math.max(Math.min(...named), through - MAX_SLOTS + 1) : 0;
  const slots: (XlmConcentrationPoint | null)[] = [];
  const gaps: string[] = [];
  for (let index = from; index <= through; index++) {
    const month = monthKey(index), record = records.get(month), kind = record ? measurement(record) : null;
    if (!record || !kind) {
      slots.push(null);
      gaps.push(record?.label ?? month);
      continue;
    }
    slots.push({
      month, label: record.label, share: record[tier].share_pct, holders: record[tier].holders,
      ledger: record.snapshot_ledger, provisional: kind === "provisional",
    });
  }
  const points = slots.filter((slot) => slot !== null);
  const first = points[0] ?? null, latest = points.at(-1) ?? null;
  const provisional = points.filter((point) => point.provisional).length, measured = points.length - provisional;
  const { coverage } = series;
  const partial = gaps.length > 0 || coverage.missing_ranges.length > 0 || (!coverage.complete && provisional === 0);
  const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;
  const notes = [
    gaps.length ? `${plural(gaps.length, "month")} not measured` : !points.length ? "" : partial ? "Coverage is partial" : "",
    latest?.provisional ? `${latest.label} is provisional` : "",
  ].filter(Boolean);
  return {
    slots, first, latest,
    change: first && latest && first !== latest ? latest.share - first.share : null,
    measured, provisional, gaps, partial,
    coverage: !slots.length ? "" : gaps.length ? `${points.length} of ${slots.length} months measured` : plural(slots.length, "monthly snapshot"),
    note: notes.join(" · "),
  };
}
