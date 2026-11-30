import { ORION_EPOCH_HEADER } from "./network-epoch";
import { currentExplorerEpoch } from "./network-epoch-client";
import { orionResponseError } from "./orion-error";
import type { DetailTransaction } from "./transaction-detail-read";
import { applyTransactionMetaWitness, transactionMetaWitnessPath } from "./transaction-meta-witness";

export async function readTransactionMetaWitness(transaction: DetailTransaction, signal?: AbortSignal) {
  const epoch = currentExplorerEpoch();
  const response = await fetch(transactionMetaWitnessPath(transaction.hash), {
    cache: "no-store", signal, headers: epoch ? { [ORION_EPOCH_HEADER]: epoch } : undefined,
  });
  if (response.status === 404) return null;
  if (!response.ok) throw await orionResponseError(response);
  const value: unknown = await response.json();
  if (epoch !== currentExplorerEpoch()) return null;
  const witnessed = applyTransactionMetaWitness(transaction, value);
  if (!witnessed) throw new Error("The retained metadata does not match this transaction’s recorded position and bytes.");
  return witnessed;
}
