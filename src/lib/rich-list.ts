import { z } from "zod";
import { ledgerTotalCoins } from "./ledger-detail-read";
import { isLedgerSequence } from "./ledger-sequence";
import { formatStellarAmount, parseStellarAmount, UNSIGNED_STELLAR_AMOUNT } from "./stellar-amount";

// SDF's published burn address. Exclusion is by identity, never by a label match.
export const STELLAR_BURN_ACCOUNT =
  "GALAXYVOIDAOPZTDLHILAJQKCVVFMD4IKLXLSZV5YHO7VY74IWZILUTO";
const decimal = z
  .string()
  .max(40)
  .regex(UNSIGNED_STELLAR_AMOUNT);
const account = z.object({
  account_id: z.string().regex(/^G[A-Z2-7]{55}$/),
  paging_token: z.string().max(128),
  rank: z.number().int().positive().safe(),
  native_balance: decimal,
  label: z.string().max(160).nullish(),
  label_source: z.string().max(80).nullish(),
  category: z.string().max(40).nullish(),
  home_domain: z.string().max(255).nullish(),
  last_modified_time: z.string().nullish(),
  last_modified_ledger: z.number().int().nonnegative().optional(),
});
const response = z.object({
  _embedded: z.object({ records: z.array(account) }),
  _links: z
    .object({ next: z.object({ href: z.string() }).optional() })
    .optional(),
  has_more: z.boolean().optional(),
  coverage: z.object({ complete: z.boolean() }).optional(),
  burn_account: z
    .object({
      account_id: z.string(),
      excluded_from_rankings: z.boolean().optional(),
      balance: z.string().nullable().optional(),
      balance_stroops: z.string().nullable().optional(),
    })
    .optional(),
  leaderboard: z.object({
    sort: z.literal("balance"),
    order: z.literal("desc"),
    total_tracked: z.number().int().nonnegative().safe(),
    funded_accounts: z
      .number()
      .int()
      .nonnegative()
      .safe()
      .nullable()
      .optional(),
    latest_ledger: z.number().refine(isLedgerSequence),
  }),
});
export type RichListResponse = z.infer<typeof response>;
export type RankedAccount = z.infer<typeof account>;
const RANKING_ERROR = "The account ranking could not be verified. Refresh the list to request a consistent ranking.";

function rankedRowsAreConsistent(rows: readonly RankedAccount[], total: number, previous: readonly RankedAccount[] = []): boolean {
  const accounts = new Set(previous.map(row => row.account_id));
  const cursors = new Set(previous.map(row => row.paging_token));
  const last = previous.at(-1);
  let rank = last ? last.rank + 1 : rows[0]?.rank ?? 1;
  let balance = last ? parseStellarAmount(last.native_balance) : null;

  for (const row of rows) {
    const units = parseStellarAmount(row.native_balance)!;
    if (row.rank !== rank || row.rank > total || (balance !== null && units > balance) ||
      accounts.has(row.account_id) || cursors.has(row.paging_token)) return false;
    accounts.add(row.account_id);
    cursors.add(row.paging_token);
    rank++;
    balance = units;
  }
  return true;
}

/** Decode one page before caching or merging its records, including continuations past rank one. */
export function parseRichListPage(raw: unknown): RichListResponse {
  const result = response.safeParse(raw);
  if (!result.success || !rankedRowsAreConsistent(result.data._embedded.records, result.data.leaderboard.total_tracked))
    throw new Error(RANKING_ERROR);
  return result.data;
}

export function parseRichList(raw: unknown): RichListResponse {
  const data = parseRichListPage(raw);
  if ((data._embedded.records[0]?.rank ?? 1) !== 1) throw new Error(RANKING_ERROR);
  return data;
}

/** Check the next page against the admitted snapshot and all ranks already loaded. */
export function validateRichListContinuation(first: RichListResponse, next: RichListResponse): void {
  const snapshot = first.leaderboard;
  const continuation = next.leaderboard;
  if (snapshot.latest_ledger !== continuation.latest_ledger ||
    snapshot.total_tracked !== continuation.total_tracked ||
    (snapshot.funded_accounts ?? null) !== (continuation.funded_accounts ?? null) ||
    first.coverage?.complete !== next.coverage?.complete ||
    !rankedRowsAreConsistent(next._embedded.records, snapshot.total_tracked, first._embedded.records)) {
    throw new Error("The account ranking snapshot changed or could not be verified. Refresh the ranking to continue.");
  }
}

export function parseRichListLedgerTotal(raw: unknown, sequence: number): bigint {
  const units = ledgerTotalCoins(raw, sequence);
  if (units === null) throw new Error("The ledger total could not be verified for this ranking ledger.");
  return units;
}

export function richListModel(data: RichListResponse, ledger?: { sequence: number; units: bigint } | null) {
  const embeddedBurn = data._embedded.records.find(
    (row) => row.account_id === STELLAR_BURN_ACCOUNT,
  );
  const metaBurn =
    !embeddedBurn && data.burn_account?.account_id === STELLAR_BURN_ACCOUNT
      ? data.burn_account
      : null;
  const ledgerUnits = ledger?.sequence === data.leaderboard.latest_ledger ? ledger.units : null;
  const burnUnits = embeddedBurn
    ? parseStellarAmount(embeddedBurn.native_balance)
    : metaBurn?.balance
      ? parseStellarAmount(metaBurn.balance)
      : metaBurn?.balance_stroops && /^\d+$/.test(metaBurn.balance_stroops)
        ? BigInt(metaBurn.balance_stroops)
        : null;
  const burn = embeddedBurn
    ? embeddedBurn
    : metaBurn && burnUnits !== null
      ? { account_id: metaBurn.account_id, native_balance: metaBurn.balance ?? undefined }
      : undefined;
  const supplyUnits =
    ledgerUnits !== null && burnUnits !== null && ledgerUnits > burnUnits
      ? ledgerUnits - burnUnits
      : null;
  let cumulative = BigInt("0");
  const rows = data._embedded.records
    .filter((row) => row.account_id !== STELLAR_BURN_ACCOUNT)
    .map((row, index) => {
      const balanceUnits = parseStellarAmount(row.native_balance)!;
      cumulative += balanceUnits;
      return {
        ...row,
        rank: index + 1,
        balanceUnits,
        cumulativeUnits: cumulative,
        share: richShare(balanceUnits, supplyUnits),
        cumulativeShare: richShare(cumulative, supplyUnits),
      };
    });
  const concentration = (count: number) =>
    rows.length >= count && count > 0
      ? richShare(rows[count - 1].cumulativeUnits, supplyUnits)
      : null;
  return { rows, burn, burnUnits, supplyUnits, concentration };
}
export function richShare(units: bigint, total: bigint | null): number | null {
  if (
    total === null ||
    total <= BigInt("0") ||
    units < BigInt("0") ||
    units > total
  )
    return null;
  // Round only the display coordinate, after exact integer sums. Eight decimal places in percent.
  return Number((units * BigInt("10000000000")) / total) / 100000000;
}
export function formatRichBalance(units: bigint): string {
  const [whole, fraction] = formatStellarAmount(units).split(".");
  return whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",") + "." + fraction;
}
/** A share with fixed decimals, so a column reads "0.60%" beside "0.59%" rather than "0.6%". */
export function formatRichShare(value: number | null): string {
  if (value === null) return "—";
  if (value === 0) return "0%";
  if (value > 0 && value < 0.0001) return "<0.0001%";
  const digits = value < 0.01 ? 4 : 2;
  return value.toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits }) + "%";
}
