import { StrKey } from "./strkey";
import { accountDetailOwner } from "./account-detail-read";
import { isOperationDetailRecord } from "./operation-detail-read";
import { operationDetailId } from "./operation-toid";
import type { PaymentReceipt, PaymentReceiptMovement } from "./payment-receipt";
import { parseIssuedAssetId, uint64Decimal } from "./stellar-model";
import type { DetailTransaction } from "./transaction-detail-read";
import { transactionOuterHashEvidence } from "./transaction-identity";

export type LocatorMemoType = "any" | "text" | "id";
export type LocatorInput = { account: string; counterparty: string; asset: string; memoType: LocatorMemoType; memo: string };
type LocatorMemo = { type: "text" | "id"; value: string };
type LocatorFilter = { account: string; counterparty: string; asset: string; memo: LocatorMemo | null };
type LocatorRow = PaymentReceiptMovement & { href: string; closedAt: string; memoSource: "Envelope" | "Orion" | null };

export const PAYMENT_LOCATOR_RESULT_LIMIT = 30;

function typedMemo(type: "text" | "id", value: unknown): LocatorMemo | null {
  if (typeof value !== "string" || !value.length || value.length > 28) return null;
  if (type === "text") return new TextEncoder().encode(value).byteLength <= 28 && !/[\uD800-\uDFFF]/u.test(value) ? { type, value } : null;
  const id = uint64Decimal(value);
  return id === null ? null : { type, value: id };
}

export function paymentLocatorFilter(input: LocatorInput): LocatorFilter | string {
  const account = input.account.trim(), counterparty = input.counterparty.trim(), asset = input.asset.trim();
  if (!StrKey.isValidEd25519PublicKey(account)) return "Enter the full G account address to search.";
  if (counterparty && !accountDetailOwner(counterparty) && !StrKey.isValidContract(counterparty) && !StrKey.isValidMuxedContract(counterparty))
    return "Enter a full G, M, C, or W counterparty address.";
  if (asset && asset !== "XLM" && !parseIssuedAssetId(asset)) return "Enter XLM or an exact asset code and issuer, such as USDC:G…";
  const memo = input.memoType === "any" ? null : typedMemo(input.memoType, input.memo);
  if (input.memoType !== "any" && !memo) return input.memoType === "id" ? "Enter an unsigned 64-bit memo ID." : "Enter a text memo of up to 28 UTF-8 bytes.";
  return { account, counterparty, asset, memo };
}

/** Undefined means the parent has insufficient evidence. A null value is a known different memo type. */
function locatorMemo(receipt: PaymentReceipt, tx: DetailTransaction): { value: LocatorMemo | null; source: "Envelope" | "Orion" } | undefined {
  const verified = receipt.memo;
  if (verified) return { value: verified.type === "id" || verified.type === "text" ? { type: verified.type, value: verified.value } : null, source: "Envelope" };
  if (tx.envelope_xdr) return undefined;
  // Some joined archive rows omit the envelope. These fields belong to a parent
  // already checked against the operation's hash, position, ledger and outcome.
  const { memo_type: type, memo } = tx;
  if (type === "text" || type === "id") {
    const value = typedMemo(type, memo);
    return value ? { value, source: "Orion" } : undefined;
  }
  if ((type === "none" && (memo === undefined || memo === "")) ||
    ((type === "hash" || type === "return") && typeof memo === "string" && /^[a-zA-Z0-9+/]{43}=$/.test(memo)))
    return { value: null, source: "Orion" };
}

const owner = (value: string | null) => value ? accountDetailOwner(value) : null;

/** Project an already collected, account-scoped payment window into exact receipt matches. */
export async function locateAccountPayments(records: readonly unknown[], filter: LocatorFilter) {
  // A receipt is checked against the transaction's envelope and result, which the SDK reads. Loaded for the search only.
  const [{ paymentReceipt }, { isTransactionDetailRecord }] = await Promise.all([import("./payment-receipt"), import("./transaction-detail-read")]);
  const rows: LocatorRow[] = [];
  let matches = 0, unavailable = 0;
  for (const record of records) {
    const operation = record as { id?: unknown; transaction?: unknown } | null;
    const id = operationDetailId(operation?.id);
    if (!id || !isOperationDetailRecord(record, id)) { unavailable++; continue; }
    const parent = operation?.transaction;
    if (transactionOuterHashEvidence(parent, record.transaction_hash) !== true || !isTransactionDetailRecord(parent, record.transaction_hash)) {
      unavailable++;
      continue;
    }
    const tx = parent as DetailTransaction;
    const receipt = paymentReceipt(record, tx);
    if (!receipt || receipt.status !== "committed") { unavailable++; continue; }

    const owned = receipt.movements.filter(row => {
      const fromAccount = owner(row.from) === filter.account, toAccount = owner(row.to) === filter.account;
      return (fromAccount || toAccount) && (!filter.asset || row.asset === filter.asset) &&
        (!filter.counterparty || (fromAccount && row.to === filter.counterparty) || (toAccount && row.from === filter.counterparty));
    });
    const memo = filter.memo && owned.length ? locatorMemo(receipt, tx) : null;
    if (receipt.movementCoverage !== "recorded" || memo === undefined) unavailable++;
    if (!owned.length || (filter.memo && (memo?.value?.type !== filter.memo.type || memo.value.value !== filter.memo.value))) continue;

    matches += owned.length;
    for (const row of owned.slice(0, PAYMENT_LOCATOR_RESULT_LIMIT - rows.length)) {
      const params = new URLSearchParams({ tab: "receipt", receipt_for: receipt.transactionHash });
      rows.push({ ...row, closedAt: receipt.closedAt, memoSource: memo?.source ?? null, href: `/operations/${receipt.operationId}?${params}` });
    }
  }
  return { rows, matches, unavailable };
}
