"use client";

import { useEffect, useState } from "react";
import type { Collection } from "@/lib/explorer-discovery";
import type { Ledger } from "@/lib/stellar-model";
import { LEADER_WINDOW, isContiguous, mergeLed, toLedRecord, type LedRecord } from "@/lib/validators";
import { cachedRead, useExplorerQuery } from "./use-explorer-query";

const NONE: readonly LedRecord[] = [];
const PATH = `/ledgers?order=desc&limit=${LEADER_WINDOW}`;
/** Ledgers the stream may run ahead of the window before the window is read again. */
const MAX_BEHIND = 3;
/** While the window cannot catch up, it is read again once in this many ledgers (about a minute). */
const RETRY_EVERY = 12;

async function load(): Promise<readonly LedRecord[]> {
  const page = await cachedRead<Collection<Ledger>>(PATH, true);
  const records = page._embedded.records.flatMap((ledger) => toLedRecord(ledger) ?? []);
  if (!records.length) throw Error("Orion returned no ledger headers, so the validators that led recent ledgers cannot be read.");
  return records.sort((a, b) => a.sequence - b.sequence);
}

/**
 * The newest `LEADER_WINDOW` ledgers as records of their close, oldest first.
 * One read fills the window; after that each ledger the shared stream delivers
 * joins it, so a page that stays open costs no further requests. The window is
 * read again only when it has a hole or has fallen behind the stream, which
 * happens after the tab was hidden or the stream reconnected.
 */
export function useLeaderWindow(ledgers: readonly Ledger[]) {
  const read = useExplorerQuery("validators:window", load, { refreshInterval: 0 });
  const [records, setRecords] = useState(NONE);
  const [base, setBase] = useState<readonly LedRecord[] | undefined>(undefined);

  // Derived during render: a fresh read replaces a broken window, then the stream's newer ledgers join.
  let next = records;
  if (read.data !== base) {
    setBase(read.data);
    if (read.data) next = mergeLed(isContiguous(records) ? records : NONE, read.data);
  }
  const newest = next.at(-1)?.sequence;
  if (newest !== undefined) {
    const fresh = ledgers.filter((ledger) => ledger.sequence > newest && ledger.header_xdr).flatMap((ledger) => toLedRecord(ledger) ?? []);
    if (fresh.length) next = mergeLed(next, fresh);
  }
  if (next !== records) setRecords(next);

  const head = ledgers[0]?.sequence;
  const behind = head !== undefined && newest !== undefined && head - newest >= MAX_BEHIND;
  const broken = !isContiguous(next);
  const turn = broken || behind ? Math.floor((head ?? 0) / RETRY_EVERY) : 0;
  const { retry } = read;
  useEffect(() => {
    if (broken || behind) retry();
  }, [broken, behind, turn, retry]);

  return {
    records: next,
    loading: !next.length && !read.error,
    /** A failed first read. A failed re-read keeps the window it had. */
    error: next.length ? null : (read.error ?? null),
    retry,
  };
}
