import { isLedgerSequence } from "./ledger-sequence";
import { number } from "./stellar-model";

/** What an events page says about the span of history behind its count. */
export interface ContractEventCoverage {
  complete?: boolean;
  retained_from_ledger?: number;
  retained_through_ledger?: number;
}

/**
 * Whether an events page counts the contract's whole history. Orion keeps
 * contract events for a recent ledger window only, so its `total_count` is that
 * window's count unless the page itself reports complete coverage.
 */
export function eventsCoverWholeHistory(coverage: ContractEventCoverage | null | undefined): boolean {
  return coverage?.complete === true;
}

function retainedWindow(coverage: ContractEventCoverage | null | undefined): string | null {
  const from = coverage?.retained_from_ledger, through = coverage?.retained_through_ledger;
  if (!isLedgerSequence(from) || !isLedgerSequence(through) || from > through) return null;
  return from === through ? `ledger ${number(from)}` : `ledgers ${number(from)}–${number(through)}`;
}

/**
 * The count line under the events list. It never calls a count the contract's
 * total unless the source says the list is complete: a retained window is named
 * as retained, with its ledgers when reported, and rows without any reported
 * count are only "loaded".
 */
export function contractEventSummary({ loaded, total, filtered, coverage }: {
  loaded: number;
  total?: number | null;
  filtered: boolean;
  coverage?: ContractEventCoverage | null;
}): string {
  const matching = filtered ? "matching " : "";
  if (typeof total !== "number" || !Number.isSafeInteger(total) || total < loaded)
    return `${number(loaded)} loaded ${matching}events · newest first`;
  const counted = `${number(loaded)} of ${number(total)} ${matching}`;
  if (eventsCoverWholeHistory(coverage)) return `${counted}events · newest first`;
  const window = retainedWindow(coverage);
  return `${counted}retained events${window ? ` · ${window}` : ""} · newest first`;
}
