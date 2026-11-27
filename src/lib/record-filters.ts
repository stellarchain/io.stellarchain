import { operationFamily } from "@/lib/entity-breakdown";
import type { Transaction } from "@/lib/stellar-model";

export interface ActiveAccount {
  id: string;
  transactions: number;
  operations: number;
  last_seen: string;
}

/** Unknown outcomes match neither explicit result filter; invalid URL filters use All. */
export function matchesResult(successful: unknown, filter: string): boolean {
  if (filter === "success") return successful === true;
  if (filter === "failed") return successful === false;
  return true;
}

/** Case-insensitive search across a record's fields. An empty term matches everything. */
export function matchesQuery(term: string, fields: readonly string[]): boolean {
  const needle = term.trim().toLowerCase();
  return (
    !needle || fields.some((field) => field.toLowerCase().includes(needle))
  );
}

/** Loaded operations per family. The "all" key counts every loaded operation. */
export function operationFamilyCounts(
  operations: readonly { type: string }[],
): Record<string, number> {
  const counts: Record<string, number> = { all: operations.length };
  for (const op of operations) {
    const family = operationFamily(op.type);
    counts[family] = (counts[family] ?? 0) + 1;
  }
  return counts;
}

/**
 * Accounts that source the loaded transactions. Input is newest first, so the
 * first appearance of an account is its most recent activity.
 */
export function groupActiveAccounts(
  transactions: readonly Pick<
    Transaction,
    "source_account" | "operation_count" | "created_at"
  >[],
): ActiveAccount[] {
  const byAccount = new Map<string, ActiveAccount>();
  for (const tx of transactions) {
    const current = byAccount.get(tx.source_account);
    if (current) {
      current.transactions++;
      current.operations += tx.operation_count;
    } else {
      byAccount.set(tx.source_account, {
        id: tx.source_account,
        transactions: 1,
        operations: tx.operation_count,
        last_seen: tx.created_at,
      });
    }
  }
  return [...byAccount.values()];
}
