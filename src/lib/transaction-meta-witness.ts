import { z } from "zod";
import { isLedgerSequence } from "./ledger-sequence";
import { parseTransactionToid } from "./operation-toid";
import { decodeTransactionMetaDetails } from "./transaction-detail-model";
import type { DetailTransaction } from "./transaction-detail-read";
import { isTransactionHash } from "./transaction-identity";

const xdr = (limit: number) => z.string().min(4).max(limit).regex(/^[A-Za-z0-9+/]+={0,2}$/).refine(value => value.length % 4 === 0);
const transactionMetaWitness = z.object({
  status: z.enum(["SUCCESS", "FAILED"]),
  txHash: z.string().refine(isTransactionHash),
  ledger: z.number().refine(isLedgerSequence),
  applicationOrder: z.number().int().positive().max(1_048_575),
  createdAt: z.string().regex(/^[1-9][0-9]{0,11}$/),
  resultMetaXdr: xdr(4_000_000),
  envelopeXdr: xdr(256_000),
  resultXdr: xdr(256_000),
});
export type TransactionMetaWitness = z.infer<typeof transactionMetaWitness>;

export function transactionMetaWitnessPath(hash: string): string {
  if (!isTransactionHash(hash)) throw new Error("Enter a 64-character transaction hash.");
  return `/api/transaction-meta/${hash.toLowerCase()}`;
}

export function parseTransactionMetaWitness(value: unknown, hash: string): TransactionMetaWitness | null {
  const parsed = transactionMetaWitness.safeParse(value);
  return parsed.success && parsed.data.txHash.toLowerCase() === hash.toLowerCase() ? parsed.data : null;
}

/** Attach a retained RPC witness only when independent transaction fields identify the same bytes and position. */
export function applyTransactionMetaWitness(transaction: DetailTransaction, value: unknown): DetailTransaction | null {
  const witness = parseTransactionMetaWitness(value, transaction.hash);
  const toid = parseTransactionToid(transaction.paging_token);
  if (!witness || !toid || witness.ledger !== toid.ledger || witness.ledger !== transaction.ledger ||
      witness.envelopeXdr !== transaction.envelope_xdr || witness.resultXdr !== transaction.result_xdr ||
      (witness.status === "SUCCESS") !== transaction.successful || Number(witness.createdAt) * 1000 !== Date.parse(transaction.created_at)) return null;
  const applicationOrder = Number((BigInt(toid.id) % (BigInt(1) << BigInt(32))) >> BigInt(12));
  const details = decodeTransactionMetaDetails(witness.resultMetaXdr);
  if (witness.applicationOrder !== applicationOrder || !details?.executionMeta || details.operationCount !== transaction.operation_count) return null;
  return { ...transaction, result_meta_xdr: witness.resultMetaXdr };
}
