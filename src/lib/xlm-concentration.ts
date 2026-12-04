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
