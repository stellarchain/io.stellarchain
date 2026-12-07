import { encodeMuxedContractAddress } from "@stellar/stellar-sdk/base";
import { StrKey } from "./strkey";
import type { EvidenceOperation } from "./transaction-evidence";
import { uint64Decimal } from "./stellar-model";

/** Horizon puts the base contract in `to` and the destination ID alongside it. */
export function operationMuxedDestinations(operation: EvidenceOperation) {
  if (operation.type !== "invoke_host_function" || operation.transaction_successful !== true || !Array.isArray(operation.asset_balance_changes)) return [];

  return operation.asset_balance_changes.flatMap((change, index) => {
    if (change?.type !== "transfer" && change?.type !== "mint") return [];
    if (typeof change.to !== "string" || !StrKey.isValidContract(change.to) || !("destination_muxed_id" in change)) return [];
    const muxedId = uint64Decimal(change.destination_muxed_id);
    if (muxedId === null || muxedId !== change.destination_muxed_id) return [];
    return [{
      index: index + 1,
      type: change.type,
      address: encodeMuxedContractAddress(change.to, muxedId),
      base: change.to,
      muxedId,
    }];
  });
}
