import { Account, FeeBumpTransaction, MuxedAccount, TransactionBuilder, type Asset, type OperationRecord } from "@stellar/stellar-sdk/base";
import { StrKey } from "./strkey";
import { accountDetailOwner } from "./account-detail-read";
import type { EvidenceSection } from "./evidence-bundle.mjs";
import { isReportedBalanceChange } from "./operation-balance-change";
import { readOperationAsset } from "./operation-asset";
import { operationDetailId } from "./operation-toid";
import { operationMuxedDestinations } from "./operation-muxed-destinations";
import { operationValuation, pathPaymentAmounts } from "./operation-value";
import { EXPLORER_NETWORK } from "./orion-origin.mjs";
import { recordedChainTime, sameRecordedChainTime } from "./recorded-chain-time";
import { parseUnsignedStellarAmount } from "./stellar-amount";
import { uint64Decimal } from "./stellar-model";
import { operationParentContext } from "./transaction-detail-model";
import type { DetailTransaction } from "./transaction-detail-read";
import type { EvidenceOperation } from "./transaction-evidence";
import { transactionOuterHashEvidence } from "./transaction-identity";

const CLASSIC_TYPES = new Set(["payment", "path_payment_strict_send", "path_payment_strict_receive", "create_account"]);
const MAX_CHANGES = 100;
const MAX_XDR_SIZE = 524_288;
const MAX_STROOPS = BigInt("9223372036854775807");

type MovementKind = "payment" | "funding" | "path-source" | "path-destination" | "transfer" | "mint";
export type PaymentReceiptMovement = { kind: MovementKind; from: string | null; to: string; amount: string; asset: string };
type Memo = { type: "none"; value: null } | { type: "id"; value: string } | { type: "text" | "hash" | "return"; value: string; encoding: "utf-8" | "hex" };
export interface PaymentReceipt {
  operationId: string;
  operationType: string;
  transactionHash: string;
  ledger: number;
  position: number;
  closedAt: string;
  status: "committed" | "failed";
  movementCoverage: "recorded" | "partial" | "unavailable";
  movementEvidence: "envelope-and-orion" | "orion" | null;
  fee: { account: string | null; chargedStroops: string | null; evidence: "envelope" | "orion" | null };
  memo: Memo | null;
  movements: PaymentReceiptMovement[];
  attempted: PaymentReceiptMovement[];
  envelopeXdr: string | null;
}

type Operation = EvidenceOperation & { created_at: string };
export function supportsPaymentReceipt(op: EvidenceOperation): boolean {
  return CLASSIC_TYPES.has(op.type) || (op.type === "invoke_host_function" &&
    Array.isArray(op.asset_balance_changes) && op.asset_balance_changes.slice(0, MAX_CHANGES).some(change =>
      isReportedBalanceChange(change) && (change.type === "transfer" || change.type === "mint")));
}

function account(value: unknown) {
  return typeof value === "string" ? accountDetailOwner(value) : null;
}

function exactClassicParty(op: EvidenceOperation, roles: readonly string[]): string | null {
  let base: string | null = null;
  let exact: string | null = null;
  for (const role of roles) {
    const value = op[role];
    const muxed = op[`${role}_muxed`];
    const muxedId = op[`${role}_muxed_id`];
    for (const address of [value, muxed]) {
      if (address == null || address === "") continue;
      const owner = account(address);
      if (!owner || (base && owner !== base)) return null;
      base = owner;
      if (typeof address === "string" && address !== owner) {
        if (exact && exact !== address) return null;
        exact = address;
      } else if (address === muxed) return null;
    }
    if (muxedId != null && muxedId !== "") {
      const valid = uint64Decimal(muxedId);
      if (!base || valid === null || valid !== muxedId) return null;
      const derived = new MuxedAccount(new Account(base, "0"), valid).accountId();
      if (exact && exact !== derived) return null;
      exact = derived;
    }
  }
  return exact ?? base;
}

function boundedClassicAmount(amount: unknown): amount is string {
  if (typeof amount !== "string" || amount.length > 28) return false;
  const stroops = parseUnsignedStellarAmount(amount);
  return stroops !== null && stroops > BigInt(0) && stroops <= MAX_STROOPS;
}

function classicMovements(op: Operation) {
  const funding = op.type === "create_account";
  const from = exactClassicParty(op, ["source_account", funding ? "funder" : "from"]);
  const to = exactClassicParty(op, [funding ? "account" : "to"]);
  const rows: PaymentReceiptMovement[] = [];
  if (!from || !to) return { rows, coverage: "unavailable" as const };

  const add = (kind: MovementKind, amount: unknown, asset: string | null) => {
    if (asset && boundedClassicAmount(amount)) rows.push({ kind, from, to, amount, asset });
  };
  const path = pathPaymentAmounts(op);
  if (path) {
    add("path-source", path.sent, readOperationAsset(op, "source_"));
    add("path-destination", path.received, readOperationAsset(op));
  } else {
    const [known] = operationValuation(op);
    if (known) add(funding ? "funding" : "payment", known.amount, known.asset);
  }
  const coverage = rows.length === 0 ? "unavailable" : rows.length === (path ? 2 : 1) ? "recorded" : "partial";
  return { rows, coverage } as const;
}

function movementAddress(value: unknown): value is string {
  return typeof value === "string" && (account(value) !== null || StrKey.isValidContract(value) || StrKey.isValidMuxedContract(value));
}

function sorobanMovements(op: Operation) {
  const rows: PaymentReceiptMovement[] = [];
  if (op.transaction_successful !== true || !Array.isArray(op.asset_balance_changes)) return { rows, coverage: "unavailable" as const };
  const changes = op.asset_balance_changes;
  const checked = changes.slice(0, MAX_CHANGES);
  const muxed = new Map(operationMuxedDestinations({ ...op, asset_balance_changes: checked }).map(destination => [destination.index, destination.address]));
  let partial = changes.length > MAX_CHANGES;
  for (const [index, raw] of checked.entries()) {
    const change: unknown = raw;
    if (!isReportedBalanceChange(change) || (change.type !== "transfer" && change.type !== "mint")) continue;
    const from = change.type === "mint" ? null : change.from;
    const to = change.destination_muxed_id == null ? change.to : muxed.get(index + 1);
    const asset = readOperationAsset(change);
    if ((change.type === "transfer" && !movementAddress(from)) || !movementAddress(to) || !asset || !boundedClassicAmount(change.amount)) {
      partial = true;
      continue;
    }
    rows.push({ kind: change.type, from: typeof from === "string" ? from : null, to, amount: change.amount, asset });
  }
  // An operation's reported changes may omit other forms of asset movement.
  return { rows, coverage: rows.length ? partial ? "partial" : "recorded" : "unavailable" } as const;
}

function encodedHex(bytes: Uint8Array): string {
  return Array.from(bytes, byte => byte.toString(16).padStart(2, "0")).join("");
}

function memoValue(type: string, raw: string | Uint8Array | null): Memo | null {
  if (type === "none") return raw === null ? { type, value: null } : null;
  if (type === "id") return typeof raw === "string" && uint64Decimal(raw) === raw ? { type, value: raw } : null;
  if (type === "hash" || type === "return") return raw instanceof Uint8Array && raw.length === 32 ? { type, value: encodedHex(raw), encoding: "hex" } : null;
  if (type !== "text" || raw === null) return null;
  const bytes = typeof raw === "string" ? new TextEncoder().encode(raw) : raw;
  if (bytes.length > 28) return null;
  try {
    return { type, value: new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes), encoding: "utf-8" };
  } catch {
    return { type, value: encodedHex(bytes), encoding: "hex" };
  }
}

function memoAgrees(memo: Memo, reported: string | undefined, raw: string | Uint8Array | null) {
  if (reported === undefined) return true;
  if (memo.type === "none") return reported === "";
  if (memo.value === reported) return true;
  return (memo.type === "hash" || memo.type === "return") && raw instanceof Uint8Array && reported === btoa(String.fromCharCode(...raw));
}

function transactionEvidence(parent: DetailTransaction, position: number) {
  const chargedStroops = typeof parent.fee_charged === "string" && /^\d{1,19}$/.test(parent.fee_charged) && BigInt(parent.fee_charged) <= MAX_STROOPS ? parent.fee_charged : null;
  const withoutEnvelope = { fee: { chargedStroops, account: null, evidence: null }, memo: null, envelopeXdr: null, operation: null };
  const raw = parent.envelope_xdr;
  if (!raw) {
    const reported = account(parent.fee_account) ? parent.fee_account! : null;
    return { ...withoutEnvelope, fee: { ...withoutEnvelope.fee, account: reported, evidence: reported ? "orion" as const : null } };
  }
  if (typeof raw !== "string" || raw.length > MAX_XDR_SIZE) return withoutEnvelope;
  try {
    const envelope = TransactionBuilder.fromXDR(raw, EXPLORER_NETWORK.networkPassphrase);
    if (transactionOuterHashEvidence(parent, encodedHex(envelope.hash())) !== true) return withoutEnvelope;
    const bumped = envelope instanceof FeeBumpTransaction;
    const inner = bumped ? envelope.innerTransaction : envelope;
    if (account(inner.source) !== account(parent.source_account) ||
      (parent.inner_transaction?.hash != null && (!bumped || encodedHex(inner.hash()) !== parent.inner_transaction.hash.toLowerCase()))) return withoutEnvelope;
    const source = bumped ? envelope.feeSource : inner.source;
    // Orion's fee_account is generally a G address even for an M fee source.
    const feeAccount = parent.fee_account == null || parent.fee_account === source ||
      parent.fee_account === account(source) ? source : null;
    const { type, value } = inner.memo;
    const memo = memoValue(type, value);
    const matchingMemo = memo && (parent.memo_type === undefined || parent.memo_type === type) && memoAgrees(memo, parent.memo, value);
    const operation = { record: inner.operations[position - 1], source: inner.source };
    return { fee: { chargedStroops, account: feeAccount, evidence: feeAccount ? "envelope" as const : null }, memo: matchingMemo ? memo : null, envelopeXdr: raw, operation };
  } catch {
    return withoutEnvelope;
  }
}

function assetId(asset: Asset) {
  return asset.isNative() ? "XLM" : `${asset.getCode()}:${asset.getIssuer()}`;
}

function classicMatchesEnvelope({ record, source }: { record: OperationRecord | undefined; source: string }, row: PaymentReceiptMovement) {
  if (!record || !["payment", "createAccount", "pathPaymentStrictSend", "pathPaymentStrictReceive"].includes(record.type) ||
    (record.source ?? source) !== row.from || !("destination" in record) || record.destination !== row.to) return false;
  const amount = parseUnsignedStellarAmount(row.amount)!;
  switch (record.type) {
    case "payment":
      return row.kind === "payment" && row.asset === assetId(record.asset) && amount === parseUnsignedStellarAmount(record.amount);
    case "createAccount":
      return row.kind === "funding" && row.asset === "XLM" && amount === parseUnsignedStellarAmount(record.startingBalance);
    case "pathPaymentStrictReceive":
      return row.kind === "path-source" ? row.asset === assetId(record.sendAsset) && amount <= parseUnsignedStellarAmount(record.sendMax)! :
        row.kind === "path-destination" && row.asset === assetId(record.destAsset) && amount === parseUnsignedStellarAmount(record.destAmount);
    case "pathPaymentStrictSend":
      return row.kind === "path-source" ? row.asset === assetId(record.sendAsset) && amount === parseUnsignedStellarAmount(record.sendAmount) :
        row.kind === "path-destination" && row.asset === assetId(record.destAsset) && amount >= parseUnsignedStellarAmount(record.destMin)!;
    default: return false;
  }
}

/** An operation receipt requires independent agreement with its recorded parent. */
export function paymentReceipt(op: Operation, tx: DetailTransaction | undefined): PaymentReceipt | null {
  if (!supportsPaymentReceipt(op)) return null;
  const operationId = operationDetailId(op.id);
  if (!operationId) return null;
  const { parent, position, outcome, conflict } = operationParentContext({ ...op, id: operationId }, tx);
  if (!parent || position === null || outcome === undefined || conflict ||
    !recordedChainTime.safeParse(op.created_at).success || !recordedChainTime.safeParse(parent.created_at).success ||
    !sameRecordedChainTime(op.created_at, parent.created_at)) return null;

  const classic = op.type !== "invoke_host_function";
  const { rows, coverage } = classic ? classicMovements(op) : sorobanMovements(op);
  const { fee, memo, envelopeXdr, operation } = transactionEvidence(parent, position);
  const admitted = operation === null ? rows : classic ? rows.filter(row => classicMatchesEnvelope(operation, row)) :
    operation.record?.type === "invokeHostFunction" ? rows : [];
  return {
    operationId, operationType: op.type, transactionHash: parent.hash.toLowerCase(), ledger: parent.ledger, position,
    closedAt: parent.created_at, status: outcome ? "committed" : "failed",
    movementCoverage: admitted.length === 0 ? "unavailable" : admitted.length < rows.length ? "partial" : coverage,
    movementEvidence: admitted.length === 0 ? null : operation && classic ? "envelope-and-orion" : "orion",
    fee, memo, movements: outcome ? admitted : [], attempted: outcome ? [] : admitted, envelopeXdr,
  };
}

export function paymentReceiptSections(receipt: PaymentReceipt, reference?: EvidenceSection): readonly EvidenceSection[] {
  const { envelopeXdr, ...payment } = receipt;
  const path = `/transactions/${receipt.transactionHash}`;
  return [
    { name: "Payment operation", state: receipt.movementCoverage === "recorded" ? "recorded" : "partial",
      path: `/operations/${receipt.operationId}`, representation: "json", data: payment },
    envelopeXdr ? { name: "Transaction envelope", state: "recorded", path, representation: "xdr", data: envelopeXdr } :
      { name: "Transaction envelope", state: "unavailable", path, detail: "A matching envelope was not available." },
    reference ?? { name: "Historical reference", state: "unavailable", detail: "This export contains ledger evidence. Historical reference quotes are optional in the Explorer receipt." },
  ];
}
