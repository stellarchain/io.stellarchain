import { scValToNative, xdr } from "@stellar/stellar-sdk/base";
import { issuedAssetId, type Transaction } from "./stellar-model";
export interface EvidenceTransaction extends Transaction {
  source_account_sequence?: string;
  fee_account?: string;
  memo_type?: string;
  memo?: string;
  max_fee?: string;
  envelope_xdr?: string;
  result_xdr?: string;
  fee_meta_xdr?: string;
  result_meta_xdr?: string;
  source_account_muxed?: string;
}
export interface EvidenceOperation {
  id: string;
  type: string;
  source_account: string;
  transaction_hash: string;
  transaction_successful?: boolean;
  from?: string;
  to?: string;
  account?: string;
  /** create_account: who paid the starting balance. */
  funder?: string;
  /** create_claimable_balance: "native" or "CODE:ISSUER". */
  asset?: string;
  claimants?: { destination: string }[];
  starting_balance?: string;
  amount?: string;
  send_amount?: string;
  source_amount?: string;
  asset_type?: string;
  asset_code?: string;
  asset_issuer?: string;
  source_asset_type?: string;
  source_asset_code?: string;
  source_asset_issuer?: string;
  parameters?: { value: string; type: string }[];
  asset_balance_changes?:
    | {
        type: string;
        from?: string;
        to?: string;
        amount?: string;
        asset_type?: string;
        asset_code?: string;
        asset_issuer?: string;
      }[]
    | null;
  [key: string]: unknown;
}
export interface Movement {
  operationId: string;
  from: string;
  to: string;
  asset: string;
  amount: string;
  sendAsset?: string;
  sendAmount?: string;
  kind: string;
}
export interface BalanceEffect {
  id: string;
  type: string;
  account?: string;
  amount?: string;
  asset_type?: string;
  asset_code?: string;
  asset_issuer?: string;
  [key: string]: unknown;
}
export const UNAVAILABLE_ASSET_IDENTITY = "Unavailable asset identity";

function readOperationAsset(record: Record<string, unknown>, prefix = "") {
  const type = record[`${prefix}asset_type`], code = record[`${prefix}asset_code`], issuer = record[`${prefix}asset_issuer`];
  const reported = record[`${prefix}asset`];
  if (type === "native") {
    return (code == null || code === "" || code === "XLM") && (issuer == null || issuer === "") &&
      (reported == null || reported === "" || reported === "native" || reported === "XLM") ? "XLM" : null;
  }
  const asset = issuedAssetId(code, issuer, type);
  return type !== "liquidity_pool_shares" && (reported == null || reported === "" || reported === asset) ? asset : null;
}

export function operationAsset(op: EvidenceOperation | BalanceEffect, prefix = "") {
  return readOperationAsset(op, prefix) ?? UNAVAILABLE_ASSET_IDENTITY;
}
export function transactionMovements(
  tx: Partial<Pick<EvidenceTransaction, "successful">>,
  operations: EvidenceOperation[],
): Movement[] {
  if (tx.successful !== true) return [];
  return operations.flatMap((op) => {
    if (op.transaction_successful === false) return [];
    if (
      op.type === "invoke_host_function" &&
      Array.isArray(op.asset_balance_changes)
    )
      return op.asset_balance_changes.flatMap((change) => {
        if (change.type !== "transfer" || !change.from || !change.to || !change.amount) return [];
        const asset = readOperationAsset(change);
        return asset ? [{ operationId: op.id, from: change.from, to: change.to, amount: change.amount, asset, kind: "Soroban transfer" }] : [];
      });
    if (op.type === "create_account" && op.account && op.starting_balance)
      return [
        {
          operationId: op.id,
          from: op.source_account,
          to: op.account,
          asset: "XLM",
          amount: op.starting_balance,
          kind: "Account funding",
        },
      ];
    if (
      [
        "payment",
        "path_payment_strict_receive",
        "path_payment_strict_send",
      ].includes(op.type) &&
      op.to &&
      op.amount
    ) {
      const isPath = op.type !== "payment";
      return [
        {
          operationId: op.id,
          from: op.from ?? op.source_account,
          to: op.to,
          asset: operationAsset(op),
          amount: op.amount,
          kind: isPath ? "Path payment" : "Payment",
          ...(isPath
            ? {
                sendAsset: operationAsset(op, "source_"),
                sendAmount: op.source_amount ?? op.send_amount,
              }
            : {}),
        },
      ];
    }
    return [];
  });
}
export interface OperationValue {
  type: string;
  value?: string;
  structured?: object;
  children?: OperationValue[];
  entries?: { key: OperationValue; value: OperationValue }[];
  encoded?: string;
}
/** Decode for display without inferring token units or rounding protocol integers. */
export function decodeOperationValue(encoded: string): OperationValue {
  try {
    if (encoded.length > 262144) throw new Error("Argument too large");
    let nodes = 0;
    function visit(value: xdr.ScVal, depth: number): OperationValue {
      if (++nodes > 256 || depth > 12) throw new Error("Argument too deeply nested");
      const type = value.type.slice(3).toLowerCase();
      if (value.type === "scvVec")
        return value.vec === null ? { type, value: "null" } : { type, children: value.vec.map(child => visit(child, depth + 1)) };
      if (value.type === "scvMap")
        return value.map === null ? { type, value: "null" } : { type, entries: value.map.map(entry => ({ key: visit(entry.key, depth + 1), value: visit(entry.val, depth + 1) })) };
      const native = scValToNative(value);
      if (native instanceof Uint8Array)
        return { type, value: "0x" + Array.from(native, byte => byte.toString(16).padStart(2, "0")).join("") };
      if (native === undefined || native === null) return { type, value: "void" };
      if (typeof native === "object") return { type, structured: native };
      return { type, value: String(native) };
    }
    return visit(xdr.ScVal.fromXdr(encoded, "base64"), 0);
  } catch {
    return { type: "undecoded", value: "Argument could not be decoded", encoded };
  }
}

export function operationParameters(op: EvidenceOperation) {
  return Array.isArray(op.parameters) && op.parameters.every(parameter => typeof parameter?.value === "string")
    ? op.parameters
    : null;
}

export function decodeInvocation(op: EvidenceOperation) {
  if (op.type !== "invoke_host_function") return null;
  const parameters = operationParameters(op);
  if (!parameters || parameters.length < 2) return null;
  try {
    const [contract, functionName] = parameters.slice(0, 2).map((p) =>
      scValToNative(xdr.ScVal.fromXdr(p.value, "base64")),
    );
    if (
      typeof contract !== "string" ||
      !contract.startsWith("C") ||
      typeof functionName !== "string"
    )
      return null;
    return {
      contract,
      functionName,
      arguments: parameters.slice(2),
    };
  } catch {
    return null;
  }
}
export function transactionExplanation(
  tx: EvidenceTransaction,
  ops: EvidenceOperation[],
) {
  if (!tx.successful)
    return `Execution failed. The ${tx.operation_count} operation${tx.operation_count === 1 ? "" : "s"} did not commit; the charged transaction fee still applies.`;
  const moves = transactionMovements(tx, ops);
  if (moves.length === 1) {
    const m = moves[0];
    return `${m.kind === "Account funding" ? "Funded a new account with" : "Transferred"} ${m.amount} ${m.asset.split(":")[0]}${m.sendAmount ? ` via a payment path, sending ${m.sendAmount} ${m.sendAsset?.split(":")[0]}` : ""}. Finalized in ledger ${tx.ledger.toLocaleString("en-US")}.`;
  }
  if (moves.length)
    return `${moves.length} payment or account-funding operations completed. Each movement below links to its supporting operation.`;
  const calls = ops.map(decodeInvocation).filter(Boolean);
  if (calls.length)
    return `Executed ${calls.length} Soroban invocation${calls.length === 1 ? "" : "s"}${calls.length === 1 ? ` of ${calls[0]!.functionName}` : ""}. Token movements require effects or events; a function name alone does not establish a transfer.`;
  return `${tx.operation_count} operation${tx.operation_count === 1 ? "" : "s"} completed and finalized in ledger ${tx.ledger.toLocaleString("en-US")}. Inspect the decoded operation records for the actions performed.`;
}
/** Decode the transaction code and ordered operation results from one XDR record. */
export function decodeTransactionOutcome(value?: string): {
  code: string | null;
  operations: { index: number; action: string; code: string }[];
} {
  if (!value) return { code: null, operations: [] };
  try {
    const outer = xdr.TransactionResult.fromXdr(value, "base64").result;
    const result =
      outer.type === "txFeeBumpInnerFailed" ||
      outer.type === "txFeeBumpInnerSuccess"
        ? outer.innerResultPair.result.result
        : outer;
    return {
      code: outer.type,
      operations:
        result.type === "txFailed" || result.type === "txSuccess"
          ? result.results.map((op, index) => ({
              index: index + 1,
              action: op.type === "opInner" ? op.tr.type : "Operation",
              code: op.type === "opInner" ? op.tr.value.type : op.type,
            }))
          : [],
    };
  } catch {
    return { code: null, operations: [] };
  }
}
