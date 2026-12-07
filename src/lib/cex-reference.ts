import { utcDateTime } from "./stellar-model";

/**
 * The visible words for a figure that depends on Orion's CEX XLM/USD quote.
 * Null while the quote is current. A stale quote says so in text, with the
 * time it was last updated: a hover title never reaches touch or keyboard.
 * `brief` is for cells with room for one word.
 */
export function staleReferenceNote(quote: { last_updated_at: string } | null | undefined, stale: boolean, brief = false): string | null {
  if (!quote || !stale) return null;
  return brief ? "stale" : `stale reference · ${utcDateTime(quote.last_updated_at)}`;
}
