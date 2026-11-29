import { z } from "zod";
import { amountUnits } from "./entity-breakdown";

// SDF's published burn address. Exclusion is by identity, never by a label match.
export const STELLAR_BURN_ACCOUNT =
  "GALAXYVOIDAOPZTDLHILAJQKCVVFMD4IKLXLSZV5YHO7VY74IWZILUTO";
const decimal = z
  .string()
  .max(40)
  .regex(/^\d+(\.\d{1,7})?$/);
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
  coverage: z.object({ complete: z.boolean() }).optional(),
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
    latest_ledger: z.number().int().positive().safe(),
  }),
});
export type RichListResponse = z.infer<typeof response>;
export type RankedAccount = z.infer<typeof account>;
export function parseRichList(raw: unknown): RichListResponse {
  try {
    const data = response.parse(raw),
      seen = new Set<string>();
    let previous: bigint | null = null,
      rank = 0;
    for (const row of data._embedded.records) {
      const units = amountUnits(row.native_balance)!;
      if (
        seen.has(row.account_id) ||
        (previous !== null && units > previous) ||
        row.rank !== rank + 1
      )
        throw new Error("Inconsistent ranking");
      seen.add(row.account_id);
      previous = units;
      rank = row.rank;
    }
    return data;
  } catch {
    throw new Error(
      "The account ranking could not be verified. Refresh the list to request a consistent ranking.",
    );
  }
}
export function richListModel(data: RichListResponse, ledgerTotal?: string) {
  const burn = data._embedded.records.find(
    (row) => row.account_id === STELLAR_BURN_ACCOUNT,
  );
  const ledgerUnits = ledgerTotal ? amountUnits(ledgerTotal) : null;
  const burnUnits = burn ? amountUnits(burn.native_balance) : null;
  const supplyUnits =
    ledgerUnits !== null && burnUnits !== null && ledgerUnits > burnUnits
      ? ledgerUnits - burnUnits
      : null;
  let cumulative = BigInt("0");
  const rows = data._embedded.records
    .filter((row) => row.account_id !== STELLAR_BURN_ACCOUNT)
    .map((row, index) => {
      const balanceUnits = amountUnits(row.native_balance)!;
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
  const fraction = (units % BigInt("10000000")).toString().padStart(7, "0");
  return (
    (units / BigInt("10000000"))
      .toString()
      .replace(/\B(?=(\d{3})+(?!\d))/g, ",") + (fraction ? "." + fraction : "")
  );
}
/** A share with fixed decimals, so a column reads "0.60%" beside "0.59%" rather than "0.6%". */
export function formatRichShare(value: number | null): string {
  if (value === null) return "—";
  if (value === 0) return "0%";
  if (value > 0 && value < 0.0001) return "<0.0001%";
  const digits = value < 0.01 ? 4 : 2;
  return value.toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits }) + "%";
}
