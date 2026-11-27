"use client";
import { useState } from "react";

interface Seen {
  signature: string;
  known: ReadonlySet<string>;
  fresh: ReadonlySet<string>;
}

/**
 * Keys of rows that arrived at the top of a live list after it first loaded.
 * Rows appended at the bottom (older pages) are not fresh, and nothing is
 * fresh on the first load. Used to highlight new rows in every live list.
 */
export function useFreshRows(keys: readonly string[]): ReadonlySet<string> {
  const signature = keys.join("|");
  const [seen, setSeen] = useState<Seen>(() => ({
    signature,
    known: new Set(keys),
    fresh: new Set(),
  }));
  if (seen.signature !== signature) {
    // Derived state: recompute during render when the list changes.
    const next = nextFreshRows(seen, keys);
    setSeen({ signature, ...next });
    return next.fresh;
  }
  return seen.fresh;
}

/**
 * Pure update behind useFreshRows: keys inserted above the first key already
 * seen become fresh; keys appended below, or seen on the first load, do not.
 */
export function nextFreshRows(
  previous: { known: ReadonlySet<string>; fresh: ReadonlySet<string> },
  keys: readonly string[],
): { known: Set<string>; fresh: Set<string> } {
  const firstKnown = keys.findIndex((key) => previous.known.has(key));
  const prepended =
    previous.known.size === 0 || firstKnown <= 0 ? [] : keys.slice(0, firstKnown);
  const fresh = new Set(previous.fresh);
  for (const key of prepended) fresh.add(key);
  return { known: new Set([...previous.known, ...keys]), fresh };
}
