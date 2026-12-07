import { ORION_LIVE_HEAD_CACHE_MS } from "./request-control";
import type { Ledger, Transaction } from "./stellar-model";

/**
 * Whether the newest transactions held are older than the ledgers held: some later ledger
 * carried transactions that the window has not reached. Both lists are newest first.
 */
export function transactionWindowBehind(ledgers: readonly Ledger[], transactions: readonly Transaction[]): boolean {
  const carrying = ledgers.find(ledger => ledger.successful_transaction_count + ledger.failed_transaction_count > 0);
  return carrying !== undefined && (transactions[0]?.ledger ?? 0) < carrying.sequence;
}

/**
 * Whether a failed read is its reader's business yet. A rate limit says when to ask again, so it
 * is told at once; anything else may be one lost request, and is told when the next read fails too.
 */
export const reportsLiveFailure = (status: number | undefined, consecutive: number) => status === 429 || consecutive >= 2;

/**
 * Keeps a page's live transactions current with one read per ledger instead of a stream of
 * every transaction on the network. Closed ledgers are the clock: the newest page is read
 * once to fill the window, and again whenever a later ledger carried transactions.
 */
export function createLiveTransactionReads(options: {
  /** Reads the newest page. */
  read: () => Promise<Transaction[]>;
  /** How long to wait after a failed read, given how many have failed in a row. */
  retryDelay: (error: unknown, attempt: number) => number;
  /** The relay gives every reader the same page for this long, so an earlier read would return it again. */
  pace?: number;
  now?: () => number;
}) {
  const { read, retryDelay, pace = ORION_LIVE_HEAD_CACHE_MS, now = Date.now } = options;
  let filled = false, reading = false, nextAt = 0, failures = 0, behindSince = 0;
  let failure: { error: unknown; consecutive: number } | null = null;
  return {
    /** Since when the window has needed a page it does not have, in ms; 0 while it is current. */
    get behindSince() { return behindSince; },
    /** The latest failed read and how many have failed in a row; null once a read succeeds. */
    get failure() { return failure; },
    /** Forgets the window: the next call fills it again. For when nothing on the page shows transactions. */
    reset() { filled = false; nextAt = 0; failures = 0; behindSince = 0; failure = null; },
    /**
     * Reads the newest page if the window needs one. Resolves with that page, or with null when
     * the window is current, a read is under way or it is too soon to ask again. A failed read
     * rejects, and is not repeated before its retry delay.
     */
    async next(ledgers: readonly Ledger[], transactions: readonly Transaction[]): Promise<Transaction[] | null> {
      if (filled && !transactionWindowBehind(ledgers, transactions)) {
        behindSince = 0;
        return null;
      }
      behindSince ||= now();
      if (reading || now() < nextAt) return null;
      reading = true;
      try {
        const page = await read();
        filled = true;
        failures = 0;
        failure = null;
        nextAt = now() + pace;
        return page;
      } catch (error) {
        nextAt = now() + retryDelay(error, failures++);
        failure = { error, consecutive: failures };
        throw error;
      } finally {
        reading = false;
      }
    },
  };
}
