"use client";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { createBrowserStorageChannel } from "@/lib/browser-storage-channel";
import { entityKey } from "@/lib/investigations";
import { OrionHttpError, readableError } from "@/lib/orion-error";
import { parseIssuedAssetLookup, type EntityRef } from "@/lib/stellar-model";
import {
  WATCH_DIGEST_KEY,
  adoptReading,
  compareWatch,
  markSeen,
  parseWatchStore,
  readWatch,
  readWatchAsset,
  serializeWatchStore,
  summarizeWatch,
  watchRank,
  watchTarget,
  type WatchReading,
  type WatchStore,
  type WatchVerdict,
} from "@/lib/watch-digest";
import { cachedRead } from "./use-explorer-query";
import { useRateLimitRecovery } from "./use-rate-limit-recovery";
import { waitForPageVisible } from "./use-page-visible";

/** Records read per visit before the reader asks for more. */
export const WATCH_VISIT_CAP = 20;
/** Pause between two reads: one record at a time, never a burst. */
const GAP_MS = 200;
const storage = createBrowserStorageChannel(WATCH_DIGEST_KEY, "stellarchain-watch-digest", "");

/** Applies a change to the latest stored baselines; false when the browser refuses the write. */
function write(change: (store: WatchStore) => WatchStore, watched: readonly string[]) {
  try {
    const current = parseWatchStore(storage.getSnapshot());
    const next = change(current);
    if (next === current) return true;
    storage.write(serializeWatchStore(next, watched));
    return true;
  } catch {
    return false;
  }
}
const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export interface WatchRow {
  ref: EntityRef;
  key: string;
  verdict: WatchVerdict;
}

/**
 * "Since you last looked" for the watched records: reads each mutable record
 * once per visit and compares it with the baseline kept in this browser.
 *
 * Reads are deliberately gentle: one at a time with a pause, through the
 * shared read cache, only while the tab is visible, at most
 * `WATCH_VISIT_CAP` per visit until the reader asks for more, and they stop
 * at the first rate limit. Leaving the page ends the run.
 */
export function useWatchDigest(refs: readonly EntityRef[]) {
  const json = useSyncExternalStore(storage.subscribe, storage.getSnapshot, storage.getServerSnapshot);
  const store = useMemo(() => parseWatchStore(json), [json]);
  const [readings, setReadings] = useState<ReadonlyMap<string, WatchReading>>(() => new Map());
  // Records whose baseline was first written in this visit: "tracking starts now", not "unchanged".
  const [adopted, setAdopted] = useState<ReadonlySet<string>>(() => new Set());
  const [budget, setBudget] = useState(WATCH_VISIT_CAP);
  const [halted, setHalted] = useState<null | "rate-limit">(null);
  const [run, setRun] = useState(0);
  const [failed, setFailed] = useState(false);
  // What this visit has read, for the walk below; `readings` is its copy for rendering.
  const known = useRef(new Map<string, WatchReading>());
  // Set by "Check again": the next walk reads past the shared cache.
  const fresh = useRef(false);

  const signature = refs.map(entityKey).join("\n");
  // The list is rebuilt on every render; its content, not its identity, is what matters.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const list = useMemo(() => refs.map((ref) => ({ ref, key: entityKey(ref), ...watchTarget(ref) })), [signature]);
  const watched = useMemo(() => list.map((entry) => entry.key), [list]);
  const queue = useMemo(() => list.filter((entry) => entry.path).slice(0, budget), [list, budget]);
  const checkable = list.filter((entry) => entry.path).length;

  useEffect(() => {
    if (halted) return;
    const controller = new AbortController();
    const { signal } = controller;
    void (async () => {
      for (const entry of queue) {
        // Read once per visit; "Check again" empties this first.
        if (known.current.has(entry.key)) continue;
        try {
          await waitForPageVisible(signal);
        } catch (error) {
          if (signal.aborted) return;
          throw error;
        }
        if (signal.aborted) return;
        let reading: WatchReading;
        try {
          if (entry.ref.kind === "asset") {
            const record = await cachedRead(entry.path!, fresh.current, (raw) => parseIssuedAssetLookup(raw, entry.ref.id));
            reading = readWatchAsset(record);
          } else {
            reading = await cachedRead(entry.path!, fresh.current, (raw) => {
              const observed = readWatch(entry.ref, raw);
              if (observed.state === "unreadable") throw new Error(observed.reason);
              return observed;
            });
          }
        } catch (error) {
          if (error instanceof OrionHttpError && error.status === 429) {
            if (!signal.aborted) setHalted("rate-limit");
            return;
          }
          if (error instanceof OrionHttpError && error.status === 404) {
            // An asset search can prove absence only with a successful empty collection.
            reading = entry.ref.kind === "asset"
              ? { state: "unreadable", reason: "The issued-asset collection could not be read (404)." }
              : { state: "gone" };
          } else reading = { state: "unreadable", reason: readableError(error) };
        }
        if (signal.aborted) return;
        known.current.set(entry.key, reading);
        let first = false;
        const stored = write((current) => {
          const next = adoptReading(current, entry.key, reading, new Date().toISOString());
          first = next !== current;
          return next;
        }, watched);
        if (!stored) setFailed(true);
        if (first) setAdopted((previous) => new Set(previous).add(entry.key));
        setReadings(new Map(known.current));
        await pause(GAP_MS);
      }
      if (!signal.aborted) fresh.current = false;
    })();
    return () => controller.abort();
    // Membership and budget changes can restart the walk only while it is running.
  }, [halted, queue, watched, run]);

  const rows: WatchRow[] = useMemo(
    () =>
      list
        .map(({ ref, key, note }) => {
          const reading: WatchReading = note ? { state: "untracked", note } : (readings.get(key) ?? { state: "pending" });
          const verdict = compareWatch(store.entries[key], reading);
          // A baseline written a moment ago compares as unchanged; say what it is instead.
          return { ref, key, verdict: adopted.has(key) && verdict.status === "unchanged" ? ({ status: "new", missing: verdict.missing } as WatchVerdict) : verdict };
        })
        .map((row, order) => ({ row, order }))
        .sort((a, b) => watchRank(a.row.verdict) - watchRank(b.row.verdict) || a.order - b.order)
        .map(({ row }) => row),
    [list, readings, store, adopted],
  );
  const summary = useMemo(() => summarizeWatch(rows.map((row) => row.verdict)), [rows]);
  const read = queue.filter((entry) => readings.has(entry.key)).length;
  const checking = !halted && read < queue.length;

  const markAllSeen = useCallback(() => {
    const stored = write((current) => markSeen(current, readings, new Date().toISOString()), watched);
    setFailed(!stored);
    if (stored) setAdopted(new Set());
    return stored;
  }, [readings, watched]);
  const checkMore = useCallback(() => setBudget((current) => current + WATCH_VISIT_CAP), []);
  /** Reads everything again, past the cache; also resumes after a rate limit. */
  const recheck = useCallback(() => {
    fresh.current = true;
    known.current = new Map();
    setHalted(null);
    setReadings(new Map());
    setRun((current) => current + 1);
  }, []);
  const resume = useCallback(() => {
    setHalted(null);
    setRun((current) => current + 1);
  }, []);
  // "Try again" in the explorer's rate-limit notice resumes this walk with everything else.
  useRateLimitRecovery(!!halted, resume);

  return {
    rows,
    summary,
    /** When the reader last marked the list as seen. */
    reviewedAt: store.reviewedAt,
    /** Still reading this visit's records. */
    checking,
    canMarkSeen: !checking && summary.changed + summary.gone + summary.review > 0,
    halted,
    read,
    queued: queue.length,
    /** Mutable records beyond this visit's cap, not read yet. */
    beyondCap: Math.max(0, checkable - queue.length),
    /** The browser refused to store a baseline. */
    storageFailed: failed,
    markAllSeen,
    checkMore,
    recheck,
    resume,
  };
}
