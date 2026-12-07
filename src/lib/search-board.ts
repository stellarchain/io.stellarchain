// What the search board's count widgets may say. A count needs a completed
// read, and a capped list is "the first N", never a total.

export interface IssuerCount {
  /** Null when no read has returned the issuers. */
  figure: number | null;
  more: boolean;
  note: string;
}

/** Issuers sharing an asset code. `loaded` is false until a read has returned them. */
export function issuerCount({ loaded, issuers, more }: { loaded: boolean; issuers: number; more: boolean }): IssuerCount {
  if (!loaded) return { figure: null, more: false, note: "Issuers unavailable" };
  return { figure: issuers, more, note: more ? "loaded so far · scroll the list for more" : issuers === 1 ? "issuer in total" : "issuers in total" };
}

/** Directory label matches: every match is counted, and at most `limit` are listed. */
export function labelMatches<T>(matches: readonly T[], limit: number, verified: (entry: T) => boolean): { shown: T[]; total: number; verified: number } {
  return { shown: matches.slice(0, limit), total: matches.length, verified: matches.filter(verified).length };
}

/** The line under the label count; it names the cut when fewer matches are listed than exist. */
export function labelMatchNote(total: number, shown: number): string {
  if (total === 0) return "No label matches this search";
  if (total > shown) return `labels match · first ${shown} below`;
  return total === 1 ? "label matches · listed below" : "labels match · listed below";
}
