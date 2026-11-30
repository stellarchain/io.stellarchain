import { StrKey } from "@stellar/stellar-sdk/base";
import { accountDetailOwner } from "./account-detail-read";
import { effectIdentity } from "./effects";
import { parseLedgerSequence } from "./ledger-sequence";
import { operationDetailId } from "./operation-detail-read";
import { isPoolId } from "./pool-detail";
import {
  claimableBalanceHex, decodeClaimableBalanceStrKey, decodeEntityId, decodeLiquidityPoolStrKey,
  type EntityKind,
} from "./stellar-model";
import { isTransactionHash } from "./transaction-identity";

export type RecordRouteKind = Exclude<EntityKind, "asset"> | "effect";

const admits = {
  account: accountDetailOwner,
  contract: StrKey.isValidContract,
  effect: effectIdentity,
  operation: operationDetailId,
  transaction: isTransactionHash,
};

const aliasLookup = {
  claimable: (id: string) => claimableBalanceHex(id) ?? decodeClaimableBalanceStrKey(id),
  pool: (id: string) => {
    const hex = id.toLowerCase();
    return isPoolId(hex) ? hex : decodeLiquidityPoolStrKey(id);
  },
};

/** Prove the identifier locally, retaining the public spelling and its record lookup. */
export function recordRouteIdentity(kind: RecordRouteKind, segment: string): { id: string; lookupId: string; ledger?: number } | null {
  const id = decodeEntityId(segment);
  if (id === null) return null;
  if (kind === "claimable" || kind === "pool") {
    const lookupId = aliasLookup[kind](id);
    return lookupId === null ? null : { id, lookupId };
  }
  if (kind === "ledger") {
    const ledger = parseLedgerSequence(id);
    return ledger === null ? null : { id, lookupId: id, ledger };
  }
  return admits[kind](id) ? { id, lookupId: id } : null;
}
