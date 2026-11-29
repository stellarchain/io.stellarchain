import { accountActivityOperationPosition } from "./account-activity-read";
import type { LedgerRange } from "./archive-coverage";
import { operationConflictsWithTransaction, operationParentToken, transactionApplicationToken } from "./operation-toid";
import { recordedChainTimeAfter } from "./recorded-chain-time";
import { spamTransactions, transactionOrigin, type SpamContext, type SpamReason } from "./spam";
import type { EvidenceOperation, EvidenceTransaction } from "./transaction-evidence";

export const ACCOUNT_SPAM_ACTION_LIMIT = 2000;

export type AccountTransactionSpamStatus = SpamReason | null | "head" | "older" | "unverified";

type ActivityWindow = {
  rows: readonly EvidenceOperation[];
  hasMore: boolean;
  headCoverage?: LedgerRange;
  reportsGaps?: boolean;
};

function recordedParent(row: EvidenceOperation | undefined) {
  const position = row && accountActivityOperationPosition(row);
  const parent = position && operationParentToken(position);
  return position && parent ? { ...position, parent: BigInt(parent) } : undefined;
}

function relativeToBoundary(
  time: string, ledger: number | null, parent: bigint | null,
  row: EvidenceOperation | undefined, boundary: ReturnType<typeof recordedParent>,
) {
  if (boundary && parent !== null) return parent < boundary.parent ? -1 : parent > boundary.parent ? 1 : 0;
  if (boundary && ledger !== null) return Math.sign(ledger - boundary.ledger);
  if (typeof row?.created_at !== "string" || typeof time !== "string") return 0;
  if (recordedChainTimeAfter(time, row.created_at)) return 1;
  return recordedChainTimeAfter(row.created_at, time) ? -1 : 0;
}

/** Account operations can prove spam only for a complete slice of the transaction. */
export function accountTransactionSpam(
  transactions: readonly EvidenceTransaction[],
  activity: ActivityWindow | undefined,
  context: SpamContext & { account: string },
): Map<string, AccountTransactionSpamStatus> {
  const transactionByHash = new Map(transactions.map(transaction => [transaction.hash, transaction]));
  const counts = new Map<string, number>();
  const conflicts = new Set<string>();
  const observed = (activity?.rows ?? []).filter(row => {
    const transaction = transactionByHash.get(row.transaction_hash);
    if (!transaction) return false;
    const position = accountActivityOperationPosition(row);
    if (position && operationConflictsWithTransaction(position.id, transaction)) {
      conflicts.add(row.transaction_hash);
      return false;
    }
    counts.set(row.transaction_hash, (counts.get(row.transaction_hash) ?? 0) + 1);
    return true;
  });
  const verdicts = spamTransactions(observed, context);
  const newest = activity?.rows[0], oldest = activity?.rows.at(-1);
  const first = recordedParent(newest), last = recordedParent(oldest);
  const coverage = activity?.headCoverage;

  const statuses = new Map<string, AccountTransactionSpamStatus>();
  for (const transaction of transactions) {
    const { hash } = transaction;
    const verdict = verdicts.get(hash), count = counts.get(hash) ?? 0;
    if (transactionOrigin(transaction, context.account) === "self") {
      statuses.set(hash, null);
      continue;
    }
    const token = transactionApplicationToken(transaction.paging_token);
    const parent = token === null ? null : BigInt(token);
    const ledger = Number.isInteger(transaction.ledger) && transaction.ledger > 0 && transaction.ledger <= 0xffffffff
      ? transaction.ledger : null;
    const contradictoryLedger = parent !== null && ledger !== null && Number(parent >> BigInt(32)) !== ledger;
    if (contradictoryLedger || conflicts.has(hash)) {
      statuses.set(hash, "unverified");
      continue;
    }
    if (verdict === null || (verdict && count === transaction.operation_count)) {
      statuses.set(hash, verdict);
      continue;
    }
    const comparedWithHead = relativeToBoundary(transaction.created_at, ledger, parent, newest, first);
    const atFirstParent = first && parent === first.parent && count > 0;
    // At the live edge the transaction and Activity indexes can settle separately.
    const hasHead = (coverage && ledger !== null && ledger < coverage.through) || comparedWithHead < 0 || atFirstParent;
    if (!hasHead || !activity) {
      statuses.set(hash, "head");
      continue;
    }

    if (activity.reportsGaps || (coverage && (ledger === null || ledger < coverage.from))) {
      statuses.set(hash, "unverified");
      continue;
    }
    const comparedWithTail = relativeToBoundary(transaction.created_at, ledger, parent, oldest, last);
    const atLastParent = last && parent === last.parent && last.position === 1 && count > 0;
    const hasTail = !activity.hasMore || comparedWithTail > 0 || atLastParent;
    statuses.set(hash, hasTail ? verdict ?? null
      : activity.hasMore && activity.rows.length < ACCOUNT_SPAM_ACTION_LIMIT ? "older" : "unverified");
  }
  return statuses;
}
