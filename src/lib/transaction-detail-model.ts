import { xdr } from "@stellar/stellar-sdk/base";
import { StrKey } from "./strkey";
import { effectAsset, effectLabel } from "./effects";
import { operationPositionForTransaction, parseOperationToid, parseTransactionToid } from "./operation-toid";
import { formatStellarAmount, parseUnsignedStellarAmount } from "./stellar-amount";
import { isPoolShareAsset } from "./stellar-model";
import type { DetailTransaction } from "./transaction-detail-read";
import { isTransactionAddress, isUnsignedIntegerString, transactionHashes } from "./transaction-identity";
import type { parseTransactionOperations } from "./transaction-operation-read";
import { transactionOperationType } from "./transaction-records";
import type {
  BalanceEffect,
  EvidenceOperation,
} from "./transaction-evidence";
export { parseTransactionOperations } from "./transaction-operation-read";

export interface TransactionBalanceChange {
  account: string;
  asset: string;
  delta: string;
}
export interface MetaResourceFees {
  nonRefundable: string;
  refundable: string;
  rent: string;
}
/** Keep the operation and parent as independent witnesses of commit status. */
export function operationParentContext(op: EvidenceOperation, parent?: DetailTransaction) {
  const outcome = op.transaction_successful;
  if (!parent) return { parent, position: null, outcome, conflict: null } as const;
  const operation = parseOperationToid(op.id);
  const token = parseTransactionToid(parent.paging_token)?.id ?? null;
  const position = operationPositionForTransaction(op.id, token, parent.ledger) ?? null;
  if (!transactionHashes(parent).some(hash => hash.toLowerCase() === op.transaction_hash.toLowerCase()) ||
      (operation && (operation.ledger !== parent.ledger || operation.position > parent.operation_count ||
        (token !== null && position === null))))
    return { parent: undefined, position: null, outcome: undefined, conflict: "parent" } as const;
  if (outcome !== undefined && outcome !== parent.successful)
    return { parent, position, outcome: undefined, conflict: "outcome" } as const;
  return { parent, position, outcome, conflict: null } as const;
}
const legacyOperationTypes = new Map([
  ["path_payment", "path_payment_strict_receive"],
  ["manage_offer", "manage_sell_offer"],
  ["create_passive_offer", "create_passive_sell_offer"],
]);

/** Convert a typed XDR operation result to the canonical operation route vocabulary. */
export function transactionResultOperationType(action: string): string | null {
  return action === "Operation" ? null : action.replace(/[A-Z]/g, letter => "_" + letter.toLowerCase());
}

/** Join outcome codes to witnessed operation positions and compatible actions. */
export function transactionOperationRows(
  page: ReturnType<typeof parseTransactionOperations> | undefined,
  tx: Pick<DetailTransaction, "ledger" | "paging_token" | "operation_count">,
  results: readonly { action: string; code: string }[],
) {
  if (!page) return [];
  const transactionId = parseTransactionToid(tx.paging_token)?.id ?? null;
  const completeResults = results.length === tx.operation_count;
  return page.records.map(op => {
    const witnessed = operationPositionForTransaction(op.id, transactionId, tx.ledger);
    const position = witnessed !== undefined && witnessed <= tx.operation_count ? witnessed : undefined;
    const outcome = completeResults && position !== undefined ? results[position - 1] : undefined;
    const action = outcome && transactionResultOperationType(outcome.action);
    const result = outcome && (
      action === null || action === (legacyOperationTypes.get(op.type) ?? transactionOperationType(op.type).type)
    ) ? outcome.code : undefined;
    return { op, position, result };
  });
}

const hex = (bytes: Uint8Array) =>
  "0x" +
  Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
function publicKey(key: xdr.PublicKey) {
  return StrKey.encodeEd25519PublicKey(key.toXdrObject().ed25519);
}
function trustlineAsset(asset: xdr.TrustLineAsset) {
  const wire = asset.toXdrObject();
  if (wire.type === 0) return "native";
  if (wire.type === 3) return "pool:" + hex(wire.liquidityPoolId).slice(2);
  const value = wire.type === 1 ? wire.alphaNum4 : wire.alphaNum12;
  return (
    new TextDecoder().decode(value.assetCode).replace(/\0+$/, "") +
    ":" +
    StrKey.encodeEd25519PublicKey(value.issuer.ed25519)
  );
}
function balanceEntry(data: xdr.LedgerEntryData) {
  if (data.type === "account")
    return {
      account: publicKey(data.account.accountId),
      asset: "native",
      balance: data.account.balance,
    };
  if (data.type === "trustline")
    return {
      account: publicKey(data.trustLine.accountId),
      asset: trustlineAsset(data.trustLine.asset),
      balance: data.trustLine.balance,
    };
  return null;
}
function balanceKey(key: xdr.LedgerKey) {
  if (key.type === "account")
    return { account: publicKey(key.account.accountId), asset: "native" };
  if (key.type === "trustline")
    return {
      account: publicKey(key.trustLine.accountId),
      asset: trustlineAsset(key.trustLine.asset),
    };
  return null;
}
function balanceRows(
  totals: Map<string, { account: string; asset: string; units: bigint }>,
): TransactionBalanceChange[] {
  return [...totals.values()]
    .filter((row) => row.units !== BigInt(0))
    .sort((a, b) =>
      a.units < BigInt(0) && b.units >= BigInt(0)
        ? -1
        : a.units >= BigInt(0) && b.units < BigInt(0)
          ? 1
          : 0,
    )
    .map(({ account, asset, units }) => ({
      account,
      asset,
      delta: formatStellarAmount(units),
    }));
}
function metaBalances(operations: { changes: xdr.LedgerEntryChange[] }[]) {
  const before = new Map<string, bigint>(),
    totals = new Map<
      string,
      { account: string; asset: string; units: bigint }
    >();
  // Transaction-level before/after changes include fees; inspect only operation changes.
  for (const operation of operations)
    for (const change of operation.changes) {
      const removed = change.type === "ledgerEntryRemoved";
      const entry = removed ? null : balanceEntry(change.value.data);
      const row = removed ? balanceKey(change.removed) : entry;
      if (!row) continue;
      const key = row.account + "|" + row.asset;
      if (
        change.type === "ledgerEntryState" ||
        change.type === "ledgerEntryRestored"
      ) {
        before.set(key, entry!.balance);
        continue;
      }
      const current = entry?.balance ?? BigInt(0);
      const previous =
        change.type === "ledgerEntryCreated" ? BigInt(0) : before.get(key);
      if (previous === undefined) return null;
      const known = totals.get(key);
      totals.set(key, {
        account: row.account,
        asset: row.asset,
        units: (known?.units ?? BigInt(0)) + current - previous,
      });
      before.set(key, current);
    }
  return balanceRows(totals);
}
export function decodeTransactionMetaDetails(value?: string) {
  if (!value || value.length > 4000000) return null;
  try {
    const decoded = xdr.TransactionMeta.fromXdr(value, "base64");
    const operations =
      decoded.type === "operations"
        ? decoded.operations
        : decoded.value.operations;
    const soroban =
      decoded.type === "v3" || decoded.type === "v4"
        ? decoded.value.sorobanMeta
        : null;
    const charges = soroban?.ext.type === "v1" ? soroban.ext.v1 : null;
    const fees: MetaResourceFees | null =
      charges &&
      charges.totalNonRefundableResourceFeeCharged >= BigInt(0) &&
      charges.totalRefundableResourceFeeCharged >= BigInt(0) &&
      charges.rentFeeCharged >= BigInt(0) &&
      charges.rentFeeCharged <= charges.totalRefundableResourceFeeCharged
        ? {
            nonRefundable: String(charges.totalNonRefundableResourceFeeCharged),
            refundable: String(charges.totalRefundableResourceFeeCharged),
            rent: String(charges.rentFeeCharged),
          }
        : null;
    return {
      version: decoded.type,
      balances: metaBalances(operations),
      operationCount: operations.length,
      soroban: !!soroban,
      fees,
      executionMeta: decoded.type === "v3" || decoded.type === "v4" ? decoded : null,
    };
  } catch {
    return null;
  }
}
export function transactionResourceFees(
  fees: MetaResourceFees | null | undefined,
  bid: string | undefined,
  charged: string,
) {
  if (!fees || !isUnsignedIntegerString(bid) || !isUnsignedIntegerString(charged)) return null;
  const resource = BigInt(fees.nonRefundable) + BigInt(fees.refundable);
  if (resource > BigInt(bid) || resource > BigInt(charged)) return null;
  return {
    resourceCharged: String(resource),
    refunded: String(BigInt(bid) - resource),
    inclusionCharged: String(BigInt(charged) - resource),
    ...fees,
  };
}
const NETTED_EFFECTS = new Set(["account_credited", "contract_credited", "account_created", "account_debited", "contract_debited"]);
// Effects with no account or trustline balance of their own. Where a balance
// moves with one (a claim, a merge, a pool swap), a credit or debit records it.
const BALANCE_NEUTRAL_EFFECTS = new Set([
  "account_removed", "account_thresholds_updated", "account_home_domain_updated", "account_flags_updated",
  "account_inflation_destination_updated", "sequence_bumped", "liquidity_pool_trade", "liquidity_pool_created", "liquidity_pool_removed",
]);
const balanceNeutral = (type: string) =>
  BALANCE_NEUTRAL_EFFECTS.has(type) || type.includes("sponsorship") || /^(?:signer|data|trustline|offer|claimable_balance)_/.test(type);
/**
 * The effect types that credits and debits cannot net: order-book trades,
 * pool deposits, withdrawals and revocations, and any type not known to leave
 * balances alone. While one is present, effects do not give the net change.
 */
export function unnettedEffectTypes(effects: readonly Pick<BalanceEffect, "type">[]): string[] {
  return [...new Set(effects.map(effect => effect.type).filter(type => !NETTED_EFFECTS.has(type) && !balanceNeutral(type)))];
}
/** Says which effects kept the net balance changes from being derived. */
export const unnettedEffectsNote = (types: readonly string[]) =>
  `Not netted here: ${types.map(type => effectLabel(type).toLowerCase()).join(", ")}. These effects carry no credit or debit, so the net change per account is not derived. Open Raw effects to read them.`;
export function transactionEffectBalances(
  effects: BalanceEffect[],
  complete: boolean,
) {
  // An empty result must mean nothing changed, so every effect has to be one this nets or one that moves no balance.
  if (!complete || unnettedEffectTypes(effects).length) return null;
  const totals = new Map<
    string,
    { account: string; asset: string; units: bigint }
  >();
  for (const effect of effects) {
    const sign = [
      "account_credited",
      "contract_credited",
      "account_created",
    ].includes(effect.type)
      ? BigInt(1)
      : ["account_debited", "contract_debited"].includes(effect.type)
        ? BigInt(-1)
        : null;
    if (sign === null) continue;
    const amount =
      effect.type === "account_created"
        ? effect.starting_balance
        : effect.amount;
    const asset = effect.type === "account_created" ? "native" : effectAsset(effect);
    if (!isTransactionAddress(effect.account) || !asset || isPoolShareAsset(asset)) return null;
    const magnitude = parseUnsignedStellarAmount(amount);
    if (magnitude === null) return null;
    const units = sign * magnitude;
    const key = effect.account + "|" + asset;
    totals.set(key, {
      account: effect.account,
      asset,
      units: (totals.get(key)?.units ?? BigInt(0)) + units,
    });
  }
  return balanceRows(totals);
}
export function formatTransactionFee(stroops: string | undefined | null) {
  if (!isUnsignedIntegerString(stroops)) return null;
  const [whole, fraction] = formatStellarAmount(BigInt(stroops)).split(".");
  return BigInt(whole).toLocaleString("en-GB") + "." + fraction;
}
export type TransactionXdrPart = "envelope" | "result" | "meta" | "fee";
export function transactionXdrJson(part: TransactionXdrPart, value?: string) {
  if (!value || value.length > 4000000) return null;
  try {
    const decoded =
      part === "fee"
        ? null
        : part === "envelope"
          ? xdr.TransactionEnvelope.fromXdr(value, "base64")
          : part === "result"
            ? xdr.TransactionResult.fromXdr(value, "base64")
            : xdr.TransactionMeta.fromXdr(value, "base64");
    // Fee metadata is a bare vector of changes; decode via a one-operation v0 wrapper.
    let wire: unknown = decoded?.toXdrObject();
    if (part === "fee") {
      const wrapped = xdr.TransactionMeta.fromXdr(
        Uint8Array.from("\x00\x00\x00\x00\x00\x00\x00\x01" + atob(value), (c) =>
          c.charCodeAt(0),
        ),
      );
      if (wrapped.type !== "operations") return null;
      wire = wrapped.operations[0].changes.map((change) =>
        change.toXdrObject(),
      );
    }
    return JSON.stringify(
      wire,
      (_, entry) =>
        typeof entry === "bigint"
          ? String(entry)
          : entry instanceof Uint8Array
            ? hex(entry)
            : entry,
      2,
    );
  } catch {
    return null;
  }
}
