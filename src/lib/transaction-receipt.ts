import { TRANSACTION_RECORD_EVIDENCE_SECTION, type EvidenceSection } from "./evidence-bundle.mjs";
import type { DetailTransaction } from "./transaction-detail-read";

/** The transaction record and its exact wire attachments are shared by the UI and HTTP export. */
export function transactionReceiptSections(transaction: DetailTransaction, requestedHash = transaction.hash): EvidenceSection[] {
  const hash = transaction.hash.toLowerCase(), lookup = requestedHash.toLowerCase();
  const path = `/transactions/${lookup}`;
  const sections: EvidenceSection[] = [{
    name: TRANSACTION_RECORD_EVIDENCE_SECTION, state: "recorded", path, representation: "json",
    data: {
      hash, ...(lookup !== hash && { requestedHash: lookup }), ledger: transaction.ledger, closedAt: transaction.created_at,
      successful: transaction.successful, operationCount: transaction.operation_count,
      source: transaction.source_account, feeChargedStroops: transaction.fee_charged,
    },
  }];
  for (const [name, value] of [
    ["Envelope XDR", transaction.envelope_xdr],
    ["Result XDR", transaction.result_xdr],
    ["Execution metadata XDR", transaction.result_meta_xdr],
    ["Fee metadata XDR", transaction.fee_meta_xdr],
  ] as const) {
    if (typeof value === "string" && value.length > 0 && value.length % 4 === 0 && /^[A-Za-z0-9+/]+={0,2}$/.test(value)) {
      sections.push({ name, state: "recorded", path, representation: "xdr", data: value, detail: "Wire bytes reported by Orion." });
    } else {
      sections.push({ name, state: "unavailable", path, detail: "The admitted transaction did not supply this attachment." });
    }
  }
  return sections;
}
