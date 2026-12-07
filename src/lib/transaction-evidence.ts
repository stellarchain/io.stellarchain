import { StrKey } from "./strkey";
import { readOperationAsset } from "./operation-asset";
import { readClassicPathPayment } from "./classic-path-payment";
import { isReportedTransfer } from "./operation-balance-change";
import { isUnsignedStellarAmount } from "./stellar-amount";
import type { Transaction } from "./stellar-model";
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

export function operationAsset(op: EvidenceOperation | BalanceEffect, prefix = "") {
  return readOperationAsset(op, prefix) ?? UNAVAILABLE_ASSET_IDENTITY;
}

const reportedAmount = /^\d+(?:\.\d+)?$/;

export function transactionMovements(
  tx: Partial<Pick<EvidenceTransaction, "successful">>,
  operations: readonly EvidenceOperation[],
): Movement[] {
  if (tx.successful !== true) return [];
  return operations.flatMap((op) => {
    if (op.transaction_successful === false) return [];
    if (
      op.type === "invoke_host_function" &&
      Array.isArray(op.asset_balance_changes)
    )
      return op.asset_balance_changes.flatMap((change) => {
        if (!isReportedTransfer(change) || !reportedAmount.test(change.amount)) return [];
        const asset = readOperationAsset(change);
        return asset ? [{ operationId: op.id, from: change.from, to: change.to, amount: change.amount, asset, kind: "Soroban transfer" }] : [];
      });
    if (op.type === "create_account" && op.account && isUnsignedStellarAmount(op.starting_balance))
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
    const path = readClassicPathPayment(op, true);
    const amount = path ? path.destination.amount : op.amount;
    if ((op.type === "payment" || path) && op.to && isUnsignedStellarAmount(amount)) {
      return [
        {
          operationId: op.id,
          from: op.from ?? op.source_account,
          to: op.to,
          asset: path ? path.destination.asset ?? UNAVAILABLE_ASSET_IDENTITY : operationAsset(op),
          amount,
          kind: path ? "Path payment" : "Payment",
          ...(path
            ? {
                sendAsset: path.source.asset ?? UNAVAILABLE_ASSET_IDENTITY,
                sendAmount: path.source.amount,
              }
            : {}),
        },
      ];
    }
    return [];
  });
}
export function operationParameters(op: EvidenceOperation) {
  return Array.isArray(op.parameters) && op.parameters.every(parameter => typeof parameter?.value === "string")
    ? op.parameters
    : null;
}

// Horizon-format records name the XDR enum member; Orion's own records use the short form.
const INVOKE_CONTRACT_HOSTS: ReadonlySet<string> = new Set(["invoke_contract", "HostFunctionTypeHostFunctionTypeInvokeContract"]);

const SCV_SYMBOL = 15, SCV_ADDRESS = 18, CONTRACT_ADDRESS = 1;
const word = (bytes: Uint8Array, offset: number) =>
  ((bytes[offset] << 24) | (bytes[offset + 1] << 16) | (bytes[offset + 2] << 8) | bytes[offset + 3]) >>> 0;

/** The bytes of one base64 argument, read as the SDK reads them. */
function argumentBytes(encoded: string): Uint8Array | null {
  try {
    return Uint8Array.from(atob(encoded.replace(/-/g, "+").replace(/_/g, "/")), char => char.charCodeAt(0));
  } catch {
    return null;
  }
}

/** A call's first argument: an address value of the contract kind, which is exactly 40 bytes. */
function invokedContract(encoded: string): string | null {
  const bytes = argumentBytes(encoded);
  if (bytes?.length !== 40 || word(bytes, 0) !== SCV_ADDRESS || word(bytes, 4) !== CONTRACT_ADDRESS) return null;
  return StrKey.encodeContract(bytes.subarray(8));
}

/** A call's second argument: a symbol of at most 32 bytes, padded with zeros to a multiple of four. */
function invokedFunction(encoded: string): string | null {
  const bytes = argumentBytes(encoded);
  if (!bytes || bytes.length < 8 || word(bytes, 0) !== SCV_SYMBOL) return null;
  const length = word(bytes, 4);
  if (length > 32 || bytes.length !== 8 + Math.ceil(length / 4) * 4 || bytes.subarray(8 + length).some(byte => byte !== 0)) return null;
  try {
    return new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes.subarray(8, 8 + length));
  } catch {
    return null;
  }
}

/**
 * The contract and function a Soroban call names. These two values have a fixed layout, so a
 * row can name its call without the XDR runtime; tests hold every answer here to the SDK's.
 */
export function decodeInvocation(op: EvidenceOperation) {
  if (op.type !== "invoke_host_function") return null;
  const host = op.function;
  if (host != null && host !== "" && !(typeof host === "string" && INVOKE_CONTRACT_HOSTS.has(host))) return null;
  const parameters = operationParameters(op);
  if (!parameters || parameters.length < 2) return null;
  const contract = invokedContract(parameters[0].value);
  if (contract === null) return null;
  const functionName = invokedFunction(parameters[1].value);
  if (functionName === null) return null;
  return { contract, functionName, arguments: parameters.slice(2) };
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
