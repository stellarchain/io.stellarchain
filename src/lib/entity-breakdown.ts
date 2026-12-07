import { readClassicPathPayment } from "./classic-path-payment";
import { isUnsignedStellarAmount, parseStellarAmount } from "./stellar-amount";
import { stroopsToXlm } from "./stellar-model";
import {
  decodeInvocation,
  operationAsset,
  transactionMovements,
  UNAVAILABLE_ASSET_IDENTITY,
  type EvidenceOperation,
} from "./transaction-evidence";
export interface BalanceEntry {
  asset_type: string;
  asset_code?: string;
  asset_issuer?: string;
  liquidity_pool_id?: string;
  balance: string;
  limit?: string;
  buying_liabilities?: string;
  selling_liabilities?: string;
  is_authorized?: boolean;
}
export interface AccountRecord {
  account_id: string;
  sequence: string;
  sequence_time?: string;
  label?: unknown;
  subentry_count: number;
  num_sponsoring?: number;
  num_sponsored?: number;
  home_domain?: string;
  last_modified_ledger: number;
  last_modified_time?: string;
  balances: BalanceEntry[];
  thresholds: Record<string, number>;
  flags?: Record<string, boolean>;
  signers: { key: string; weight: number; type: string }[];
  data?: Record<string, string>;
}
export function accountReservePosition(
  a: Pick<
    AccountRecord,
    "subentry_count" | "num_sponsoring" | "num_sponsored" | "balances"
  >,
  base?: number,
) {
  // A count or liability the response did not carry is unknown, not zero: the figures built on it stay unavailable.
  const entries = a.num_sponsoring != null && a.num_sponsored != null
      ? 2 + a.subentry_count + a.num_sponsoring - a.num_sponsored
      : null,
    native = a.balances.find((b) => b.asset_type === "native");
  const reserve =
      base != null && entries !== null && Number.isSafeInteger(entries) && entries >= 0
        ? BigInt(entries) * BigInt(base)
        : null,
    balance = native ? parseStellarAmount(native.balance) : null,
    liability = native?.selling_liabilities != null ? parseStellarAmount(native.selling_liabilities) : null;
  const available =
    reserve !== null && balance !== null && liability !== null
      ? balance - reserve - liability
      : null;
  const usable = available === null ? null : available > BigInt(0) ? available : BigInt(0);
  const availablePercent = usable !== null && balance !== null && balance >= BigInt(0)
    ? balance === BigInt(0) ? 0
      : Number(((usable > balance ? balance : usable) * BigInt(10000) + balance / BigInt(2)) / balance) / 100
    : null;
  return {
    entries,
    reserve: reserve === null ? null : stroopsToXlm(reserve.toString()),
    available:
      available === null
        ? null
        : stroopsToXlm(
            (available > BigInt(0) ? available : BigInt(0)).toString(),
          ),
    availablePercent,
  };
}
export function summarizeLedgerFees(
  rows: { hash: string; fee_charged: string }[],
  expected: number,
) {
  const unique = [...new Map(rows.map((r) => [r.hash, r])).values()];
  return {
    stroops: unique
      .reduce((s, r) => s + BigInt(r.fee_charged), BigInt(0))
      .toString(),
    records: unique.length,
    complete: unique.length === expected,
  };
}
export function operationFamily(type: string) {
  if (/invoke_host|footprint/.test(type)) return "contracts";
  if (
    /payment|create_account|account_merge|claimable_balance|clawback/.test(type)
  )
    return "payments";
  if (/offer|liquidity_pool/.test(type)) return "trading";
  return "configuration";
}
const titles: Record<string, string> = {
  invoke_host_function: "Invoke contract",
  payment: "Payment",
  path_payment_strict_send: "Path payment · strict send",
  path_payment_strict_receive: "Path payment · strict receive",
  create_account: "Create account",
  change_trust: "Change trustline",
  allow_trust: "Authorize trustline",
  manage_sell_offer: "Manage sell offer",
  manage_buy_offer: "Manage buy offer",
  create_passive_sell_offer: "Create passive offer",
  set_options: "Set account options",
  account_merge: "Merge account",
  manage_data: "Manage account data",
  bump_sequence: "Bump sequence",
  liquidity_pool_deposit: "Deposit liquidity",
  liquidity_pool_withdraw: "Withdraw liquidity",
  create_claimable_balance: "Create claimable balance",
  claim_claimable_balance: "Claim balance",
  clawback: "Claw back asset",
  extend_footprint_ttl: "Extend contract TTL",
  restore_footprint: "Restore contract state",
};
export const operationTitle = (type: string) =>
  titles[type] ??
  type.replaceAll("_", " ").replace(/^./, (s) => s.toUpperCase());
/** A row's type tag: short enough that every tag fits one column; the full title is the tag's tooltip. */
const tags: Record<string, string> = {
  invoke_host_function: "Invoke",
  path_payment_strict_send: "Path payment",
  path_payment_strict_receive: "Path payment",
  create_account: "New account",
  change_trust: "Trustline",
  allow_trust: "Authorize",
  set_trust_line_flags: "Trust flags",
  manage_sell_offer: "Sell offer",
  manage_buy_offer: "Buy offer",
  create_passive_sell_offer: "Passive offer",
  set_options: "Set options",
  account_merge: "Merge",
  manage_data: "Manage data",
  bump_sequence: "Sequence",
  liquidity_pool_deposit: "LP deposit",
  liquidity_pool_withdraw: "LP withdraw",
  create_claimable_balance: "Claimable",
  claim_claimable_balance: "Claim",
  clawback_claimable_balance: "Clawback",
  begin_sponsoring_future_reserves: "Sponsor",
  end_sponsoring_future_reserves: "End sponsor",
  revoke_sponsorship: "Revoke",
  extend_footprint_ttl: "Extend TTL",
  restore_footprint: "Restore",
  clawback: "Clawback",
};
export const operationTag = (type: string) => tags[type] ?? operationTitle(type);

const classicAmountOperations = new Set([
  "payment",
  "manage_offer",
  "manage_sell_offer",
  "manage_buy_offer",
  "create_passive_sell_offer",
  "create_claimable_balance",
  "clawback",
]);

const codeOnly = (asset: string) => asset.split(":")[0];
/** An issued asset's whole identity, for a summary that names it by code. XLM is whole already. */
const issued = (asset: string) => (asset.includes(":") ? { asset } : {});

/**
 * One operation in a few words. `name` writes the asset the summary mentions:
 * its code on screen, where `asset` carries the issuer-qualified identity to
 * show beside it, or the identity itself in an export.
 */
function describeOperation(
  op: EvidenceOperation,
  pathOutcome: boolean | undefined,
  name: (asset: string) => string,
): { text: string; action: string; contract?: string; asset?: string } {
  const call = decodeInvocation(op);
  if (call)
    return {
      text: `${call.functionName}()`,
      contract: call.contract,
      action: "Invoke contract",
    };
  if (op.type === "create_account") {
    if (!isUnsignedStellarAmount(op.starting_balance))
      return { text: "Amount unavailable", action: "Create account" };
    const wording = op.transaction_successful === true ? "Funded account with"
      : op.transaction_successful === false ? "Attempted to fund account with" : "Account funding of";
    return {
      text: `${wording} ${op.starting_balance} XLM`,
      action: "Create account",
    };
  }
  const path = readClassicPathPayment(op, pathOutcome);
  if (path) {
    const action = operationTitle(op.type);
    const { amount, asset } = path.destination;
    if (amount === undefined) return { text: "Amount unavailable", action };
    if (asset || op.asset_type) {
      const identity = asset ?? UNAVAILABLE_ASSET_IDENTITY;
      return { text: `${amount} ${name(identity)}`, action, ...issued(identity) };
    }
    return { text: action, action };
  }
  if (op.asset_type && classicAmountOperations.has(op.type) && !isUnsignedStellarAmount(op.amount))
    return { text: "Amount unavailable", action: operationTitle(op.type) };
  if (op.amount && op.asset_type) {
    const identity = operationAsset(op);
    return { text: `${op.amount} ${name(identity)}`, action: operationTitle(op.type), ...issued(identity) };
  }
  if (op.type === "change_trust") {
    const identity = operationAsset(op);
    return {
      text: `${name(identity)} · limit ${String(op.limit ?? "unavailable")}`,
      action: "Change trustline",
      ...issued(identity),
    };
  }
  if (op.type === "manage_data")
    return {
      text: String(op.name ?? "Account data entry"),
      action: "Manage account data",
    };
  return { text: operationTitle(op.type), action: operationTitle(op.type) };
}

/**
 * The summary as the screen prints it. A code is not an asset: when the text
 * names an issued asset, `asset` is its `CODE:ISSUER` and the issuer is shown with it.
 */
export function operationDescription(op: EvidenceOperation, pathOutcome?: boolean) {
  return describeOperation(op, pathOutcome, codeOnly);
}

/** The summary as an export writes it: an issued asset whole, as `CODE:ISSUER`; the native asset as `XLM`. */
export function operationExportSummary(op: EvidenceOperation): string {
  return describeOperation(op, undefined, (asset) => asset).text;
}

/** The issuer half of an issuer-qualified asset identity. */
export const assetIssuerOf = (asset: string) => asset.slice(asset.indexOf(":") + 1);

export type AccountActionPart =
  | { kind: "text"; text: string }
  | { kind: "amount"; amount: string; asset: string }
  | { kind: "entity"; id: string; entity: "account" | "contract" }
  | { kind: "function"; text: string };

/**
 * Describe Orion's reported quantities from the account's perspective. A row prints the operation's
 * type beside these words; `standalone` is for a sentence read without one, which names the type itself.
 */
export function accountOperationPresentation(op: EvidenceOperation, account: string, standalone = false) {
  const source = op.from ?? op.source_account;
  const destination = op.to ?? (op.type === "create_account" ? op.account : undefined);
  const self = source === account;
  const incoming = destination === account && !self;
  const direction = incoming ? "incoming" : self && destination !== account ? "outgoing" : "related";
  const successful = op.transaction_successful === true;
  const failed = op.transaction_successful === false;
  const path = readClassicPathPayment(op);
  const wording = (completed: string, attempted: string, unobserved: string) =>
    successful ? completed : failed ? attempted : unobserved;
  const parts: AccountActionPart[] = [];
  const text = (value: string) => parts.push({ kind: "text", text: value });
  const entity = (id: string | undefined, kind: "account" | "contract" = "account") => {
    if (id) parts.push({ kind: "entity", id, entity: kind });
  };
  const amount = (value: string | undefined, asset: string) => {
    if (!isUnsignedStellarAmount(value)) text("amount unavailable");
    else if (asset === UNAVAILABLE_ASSET_IDENTITY) text(`${value} · ${asset}`);
    else parts.push({ kind: "amount", amount: value, asset });
  };
  const call = decodeInvocation(op);
  if (call) {
    if (!self) entity(source);
    text(wording("invoked", "attempted to invoke", "call to"));
    parts.push({ kind: "function", text: call.functionName + "()" });
    text("on");
    entity(call.contract, "contract");
  } else if (op.type === "payment" || path) {
    const receivedAmount = path ? path.destination.amount : op.amount;
    const receivedAsset = path ? path.destination.asset ?? UNAVAILABLE_ASSET_IDENTITY : operationAsset(op);
    if (incoming) {
      text(wording("received", "attempted payment of", "payment of"));
      amount(receivedAmount, receivedAsset);
      text("from"); entity(source);
    } else {
      if (!self) entity(source);
      text(wording("sent", "attempted to send", "payment of"));
      amount(path ? path.source.amount : op.amount, path ? path.source.asset ?? UNAVAILABLE_ASSET_IDENTITY : receivedAsset);
      if (path) { text("→"); amount(receivedAmount, receivedAsset); }
      text("to");
      if (destination === account) text("self"); else entity(destination);
    }
    if (path) text("via path payment");
  } else if (op.type === "create_account") {
    if (incoming) {
      text(wording("account created · funded with", "attempted account funding of", "account funding of"));
      amount(op.starting_balance, "XLM"); text("by"); entity(source);
    } else {
      if (!self) entity(source);
      text(wording("created", "attempted to create", "account creation for")); entity(destination);
      text(successful || failed ? "· funded with" : "· starting balance"); amount(op.starting_balance, "XLM");
    }
  } else {
    // A payment's `from` is its sender. A clawback's is the account the asset was taken from: a row
    // leads with it under its tag, and a sentence on its own leads with who acted.
    const actor = standalone ? op.source_account : source;
    if (actor !== account) entity(actor);
    if (failed) text("attempted:");
    else if (standalone && actor !== account) text("·");
    const summary = operationDescription(op);
    if (standalone && summary.text !== summary.action) text(summary.action + " ·");
    text(summary.text);
    // The code in that text is not an identity; its issuer completes it.
    if (summary.asset) { text("· issuer"); entity(assetIssuerOf(summary.asset)); }
    if (standalone && op.from && op.from !== actor) { text("· from"); entity(op.from); }
  }
  // A signed payment amount is not a net balance change: fees are excluded.
  // Do not infer Soroban transfers from invocation names or use payment limits.
  const movement = !successful || path || op.type === "invoke_host_function" ? undefined
    : transactionMovements({ successful }, [op])[0];
  const from = path ? op.from ?? op.source_account : movement?.from;
  const to = path ? op.to : movement?.to;
  const debit = from === account && to !== account && (!path || successful && !!to);
  const credit = to === account && from !== account && (!path || successful && !!from);
  const pathLeg = debit ? path?.source : path?.destination;
  const deltaAmount = path ? pathLeg?.amount : movement?.amount;
  const deltaAsset = path ? pathLeg?.asset : movement?.asset;
  const delta = (debit || credit) && deltaAmount && deltaAsset && deltaAsset !== UNAVAILABLE_ASSET_IDENTITY
    && parseStellarAmount(deltaAmount) !== null && parseStellarAmount(deltaAmount)! > BigInt(0)
    ? { sign: credit ? "+" : "−", amount: deltaAmount, asset: deltaAsset } : null;
  const description = parts.map(part => part.kind === "entity" ? part.id : part.kind === "amount" ? part.amount + " " + part.asset : part.text).join(" ");
  return { direction, parts, delta, description };
}
export function decodeAccountData(value: string) {
  try {
    const bytes = Uint8Array.from(atob(value), (c) => c.charCodeAt(0));
    const text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    return /[\x00-\x08\x0e-\x1f]/.test(text) ? null : text;
  } catch {
    return null;
  }
}
