import { parseCanonicalLedgerSequence } from "./ledger-sequence";

export { ORION_EPOCH_HEADER, ORION_EPOCH_QUERY, ORION_EPOCH_PATH } from "./network-epoch-wire.mjs";

export function isExplorerEpoch(value: unknown): value is string {
  if (typeof value !== "string" || value.length > 75) return false;
  const [ledger, hash, extra] = value.split(".");
  return extra === undefined && parseCanonicalLedgerSequence(ledger) !== null && /^[a-f0-9]{64}$/.test(hash ?? "");
}
