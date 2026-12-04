import { z } from "zod";

const count = z.number().int().nonnegative().safe();
const stroops = z.string().regex(/^-?\d+$/);
const decimal = z.string().regex(/^-?\d+(?:\.\d+)?$/);
const accountId = z.string().regex(/^G[A-Z2-7]{55}$/);

const mergeEvidenceSchema = z.object({
  operation_id: z.string().min(1),
  transaction_hash: z.string().min(1),
  ledger_sequence: count,
  closed_at: z.string().min(1),
  into: z.string().min(1),
  amount: decimal.nullable().optional(),
});

const createdRecordSchema = z.object({
  lifetime_id: z.string().min(1),
  account_id: accountId,
  recreation_index: count,
  creation_operation_id: z.string().min(1),
  transaction_hash: z.string().min(1),
  ledger_sequence: count,
  closed_at: z.string().min(1),
  funder: accountId,
  transaction_source_account: z.string().min(1),
  funder_differs_from_tx_source: z.boolean(),
  starting_balance: decimal,
  starting_balance_stroops: stroops,
  state: z.enum(["exists", "merged", "unknown"]),
  exists_at_observation_ledger: z.boolean().nullable(),
  observation_ledger: count,
  recreated: z.boolean(),
  next_creation_operation_id: z.string().nullable().optional(),
  merge_evidence: mergeEvidenceSchema.nullable().optional(),
});

const perMonthSchema = z.object({
  month: z.string().regex(/^\d{4}-\d{2}$/),
  creation_events: count,
  merged_events: count,
});

const schema = z.object({
  funder: accountId,
  observation_ledger: count,
  headline_unit: z.string().min(1),
  distinct_accounts: count,
  has_more: z.boolean(),
  next_cursor: z.string().nullable().optional(),
  summary: z.object({
    headline_unit: z.string().min(1),
    creation_events_count: count,
    distinct_accounts: count,
    distinct_accounts_count: count,
    existing_count: count,
    merged_count: count,
    total_starting_balance: decimal,
    total_starting_stroops: stroops,
    per_month: z.array(perMonthSchema).default([]),
  }),
  coverage: z.object({
    complete: z.boolean(),
    source: z.string().min(1),
    minimum_ledger: count,
    valid_through: count,
    missing_ranges: z.array(z.object({
      from_ledger: count,
      to_ledger: count,
      reason: z.string().nullable().optional(),
    })).default([]),
    observed_at: z.string().min(1),
    reason: z.string().nullable().optional(),
  }),
  _embedded: z.object({
    records: z.array(createdRecordSchema).max(200),
  }),
});

export type CreatedAccountRecord = z.infer<typeof createdRecordSchema>;
export type CreatedAccountMonth = z.infer<typeof perMonthSchema>;
export type AccountCreatedSummary = z.infer<typeof schema>["summary"];
export type AccountCreatedCoverage = z.infer<typeof schema>["coverage"];
export type AccountCreatedResponse = {
  funder: string;
  observationLedger: number;
  headlineUnit: string;
  distinctAccounts: number;
  hasMore: boolean;
  nextCursor: string | null;
  summary: AccountCreatedSummary;
  coverage: AccountCreatedCoverage;
  records: CreatedAccountRecord[];
};

export function accountCreatedPath(
  accountIdValue: string,
  options: { limit?: number; order?: "asc" | "desc"; cursor?: string | null } = {},
): string | null {
  if (!/^G[A-Z2-7]{55}$/.test(accountIdValue)) return null;
  const limit = Math.max(1, Math.min(100, Math.trunc(options.limit ?? 12)));
  const order = options.order === "asc" ? "asc" : "desc";
  const params = new URLSearchParams({ limit: String(limit), order });
  if (options.cursor) params.set("cursor", options.cursor);
  return `/accounts/${accountIdValue}/created-accounts?${params.toString()}`;
}

export function decodeAccountCreated(raw: unknown): AccountCreatedResponse {
  const result = schema.safeParse(raw);
  if (!result.success) {
    throw new Error("Orion returned an invalid account creations response.");
  }
  return {
    funder: result.data.funder,
    observationLedger: result.data.observation_ledger,
    headlineUnit: result.data.headline_unit,
    distinctAccounts: result.data.distinct_accounts,
    hasMore: result.data.has_more,
    nextCursor: result.data.next_cursor ?? null,
    summary: result.data.summary,
    coverage: result.data.coverage,
    records: result.data._embedded.records,
  };
}
