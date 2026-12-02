import type { Collection } from "./explorer-discovery";
import { isLedgerSequence } from "./ledger-sequence";
import { readOperationAsset } from "./operation-asset";
import { isReportedBalanceChange } from "./operation-balance-change";
import { operationConflictsWithTransaction } from "./operation-toid";
import { ORION_ORIGIN } from "./orion-origin.mjs";
import { readClassicPathPayment } from "./classic-path-payment";
import { isUnsignedStellarAmount, parseUnsignedStellarAmount } from "./stellar-amount";
import type { EvidenceOperation } from "./transaction-evidence";
import { transactionOuterHashEvidence } from "./transaction-identity";

export type TransactionCategory =
  "all" | "payments" | "trading" | "contracts" | "configuration" | "failed";
export const TRANSACTION_CATEGORIES: {
  id: TransactionCategory;
  label: string;
}[] = [
  { id: "all", label: "All" },
  { id: "payments", label: "Payments" },
  { id: "trading", label: "Trading" },
  { id: "contracts", label: "Contracts" },
  { id: "configuration", label: "Config" },
  { id: "failed", label: "Failed" },
];
type OperationCategory = Exclude<TransactionCategory, "all" | "failed">;
export const TRANSACTION_OPERATION_TYPES: {
  type: string;
  label: string;
  category: OperationCategory;
}[] = [
  { type: "create_account", label: "Create account", category: "payments" },
  { type: "payment", label: "Payment", category: "payments" },
  {
    type: "path_payment_strict_receive",
    label: "Path payment",
    category: "trading",
  },
  { type: "manage_sell_offer", label: "Sell offer", category: "trading" },
  {
    type: "create_passive_sell_offer",
    label: "Passive offer",
    category: "trading",
  },
  { type: "set_options", label: "Set options", category: "configuration" },
  { type: "change_trust", label: "Change trust", category: "configuration" },
  { type: "allow_trust", label: "Allow trust", category: "configuration" },
  { type: "account_merge", label: "Account merge", category: "payments" },
  { type: "inflation", label: "Inflation", category: "configuration" },
  { type: "manage_data", label: "Manage data", category: "configuration" },
  { type: "bump_sequence", label: "Bump sequence", category: "configuration" },
  { type: "manage_buy_offer", label: "Buy offer", category: "trading" },
  {
    type: "path_payment_strict_send",
    label: "Path payment",
    category: "trading",
  },
  {
    type: "create_claimable_balance",
    label: "Create claimable balance",
    category: "configuration",
  },
  {
    type: "claim_claimable_balance",
    label: "Claim balance",
    category: "configuration",
  },
  {
    type: "begin_sponsoring_future_reserves",
    label: "Begin sponsoring",
    category: "configuration",
  },
  {
    type: "end_sponsoring_future_reserves",
    label: "End sponsoring",
    category: "configuration",
  },
  {
    type: "revoke_sponsorship",
    label: "Revoke sponsorship",
    category: "configuration",
  },
  { type: "clawback", label: "Clawback", category: "configuration" },
  {
    type: "clawback_claimable_balance",
    label: "Clawback balance",
    category: "configuration",
  },
  {
    type: "set_trust_line_flags",
    label: "Trustline flags",
    category: "configuration",
  },
  {
    type: "liquidity_pool_deposit",
    label: "Pool deposit",
    category: "trading",
  },
  {
    type: "liquidity_pool_withdraw",
    label: "Pool withdraw",
    category: "trading",
  },
  { type: "invoke_host_function", label: "Invoke", category: "contracts" },
  { type: "extend_footprint_ttl", label: "Extend TTL", category: "contracts" },
  {
    type: "restore_footprint",
    label: "Restore footprint",
    category: "contracts",
  },
];
const catalog = new Map(
  TRANSACTION_OPERATION_TYPES.map((entry) => [entry.type, entry]),
);
const canonicalType = (type: string) =>
  type === "bump_footprint_expiration" ? "extend_footprint_ttl" : type;
export function transactionOperationType(type: string) {
  return (
    catalog.get(canonicalType(type)) ?? {
      type,
      label: type.replaceAll("_", " "),
      category: null,
    }
  );
}

export interface JoinedTransactionParent {
  hash: string;
  source_account: string;
  ledger: number;
  operation_count: number;
  successful: boolean;
  created_at: string;
  paging_token: string;
}
export interface JoinedTransactionOperation extends EvidenceOperation {
  paging_token: string;
  created_at: string;
  transaction: JoinedTransactionParent;
}
export type TransactionRecordPage = Collection<JoinedTransactionOperation> & { has_more?: boolean };
const recordQuery = { limit: "200", order: "desc", include_failed: "true", join: "transactions" };
const recordParams = Object.entries(recordQuery);
export const transactionRecordsPath = `/operations?${new URLSearchParams(recordQuery)}`;

export function isTransactionRecordsRequest(url: URL) {
  const params = url.searchParams, cursor = params.get("cursor");
  return url.origin === ORION_ORIGIN && url.pathname === "/operations" &&
    !url.hash && !url.username && !url.password &&
    params.size === recordParams.length + Number(cursor !== null) &&
    (cursor === null || cursor !== "") &&
    recordParams.every(([key, expected]) => params.get(key) === expected);
}
export interface TransactionRecordAmount {
  value: string;
  asset: string;
  kind:
    "Amount" | "Starting balance" | "Offer size" | "Reported balance change";
  additional: number;
  attempted: boolean;
}
/**
 * Reads the `tx_types` URL value: null when the type filter is off, otherwise
 * the selected Stellar operation types. Unknown types are dropped.
 */
export function parseTransactionTypes(value: string | null): string[] | null {
  return value === null
    ? null
    : value
        .split(",")
        .filter((type) =>
          TRANSACTION_OPERATION_TYPES.some((entry) => entry.type === type),
        );
}

export interface TransactionRecord {
  hash: string;
  source: string;
  ledger: number;
  successful: boolean;
  operationCount: number;
  createdAt: string;
  pagingToken: string;
  operations: JoinedTransactionOperation[];
  first: ReturnType<typeof transactionOperationType>;
  amount: TransactionRecordAmount | null;
}
const cursor = (value: unknown): value is string =>
  typeof value === "string" && /^[1-9]\d{0,19}$/.test(value);
const address = (value: unknown): value is string =>
  typeof value === "string" && /^G[A-Z2-7]{55}$/.test(value);
const decimal = (value: unknown): value is string =>
  typeof value === "string" &&
  value.length <= 40 &&
  isUnsignedStellarAmount(value) &&
  !/^0\d/.test(value);
function validParent(
  tx: JoinedTransactionParent | undefined,
): tx is JoinedTransactionParent {
  return (
    !!tx &&
    typeof tx.hash === "string" &&
    /^[a-f\d]{64}$/.test(tx.hash) &&
    transactionOuterHashEvidence(tx, tx.hash) === true &&
    address(tx.source_account) &&
    isLedgerSequence(tx.ledger) &&
    Number.isSafeInteger(tx.operation_count) &&
    tx.operation_count >= 1 &&
    tx.operation_count <= 100 &&
    typeof tx.successful === "boolean" &&
    cursor(tx.paging_token) &&
    typeof tx.created_at === "string" &&
    Number.isFinite(Date.parse(tx.created_at))
  );
}

function validJoinedOperation(op: JoinedTransactionOperation) {
  return !!op && validParent(op.transaction) && cursor(op.id) &&
    typeof op.type === "string" && op.transaction.hash === op.transaction_hash &&
    (op.paging_token == null || op.paging_token === op.id) &&
    !operationConflictsWithTransaction(op.id, op.transaction);
}

function sameJoinedParent(a: JoinedTransactionParent, b: JoinedTransactionParent) {
  return a.source_account === b.source_account && a.ledger === b.ledger &&
    a.operation_count === b.operation_count && a.successful === b.successful &&
    a.created_at === b.created_at && a.paging_token === b.paging_token;
}

function validJoinedNextLink(href: unknown, tail: JoinedTransactionOperation) {
  if (typeof href !== "string" || !href) return false;
  try {
    const next = new URL(href, ORION_ORIGIN + transactionRecordsPath);
    return isTransactionRecordsRequest(next) && next.searchParams.get("cursor") === tail.id;
  } catch {
    return false;
  }
}

export function parseTransactionRecordPage(
  raw: unknown,
  after: string | null = null,
): TransactionRecordPage {
  const page = raw as TransactionRecordPage | null;
  const invalid = () => Error("The source did not return valid transaction details. Please try again.");
  const rows = page?._embedded?.records;
  if (!page || !Array.isArray(rows) || (after !== null && !cursor(after))) throw invalid();
  const parents = new Map<string, JoinedTransactionParent>();
  let previous = after === null ? null : BigInt(after);
  for (const op of rows) {
    if (!validJoinedOperation(op) ||
        (op.transaction_successful != null && op.transaction_successful !== op.transaction.successful)) throw invalid();
    const position = BigInt(op.id);
    if (previous !== null && position >= previous) throw invalid();
    previous = position;
    const parent = parents.get(op.transaction.hash);
    if (parent && !sameJoinedParent(parent, op.transaction)) throw invalid();
    parents.set(op.transaction.hash, op.transaction);
  }
  const tail = rows.at(-1), next = page._links?.next;
  if (tail && next != null && page.has_more !== false && !validJoinedNextLink(next.href, tail))
    throw Error("The source did not return valid transaction details for the next page. Please try again.");
  return page;
}

export function validateTransactionRecordContinuation(loaded: TransactionRecordPage, next: TransactionRecordPage) {
  if (!next._embedded.records.length) return;
  const parents = new Map(next._embedded.records.map(({ transaction }) => [transaction.hash, transaction]));
  for (const { transaction } of loaded._embedded.records) {
    const parent = parents.get(transaction.hash);
    if (parent && !sameJoinedParent(parent, transaction)) {
      throw Error("The source returned conflicting transaction details for the next page. Please try again.");
    }
  }
}

function recordAsset(record: object, prefix = "") {
  const asset = readOperationAsset(record, prefix);
  return asset === "XLM" ? "native" : asset;
}
function operationAmount(
  op: EvidenceOperation,
  attempted: boolean,
): TransactionRecordAmount | null {
  const result = (
    value: unknown,
    id: string | null,
    kind: TransactionRecordAmount["kind"],
    additional = 0,
  ) =>
    decimal(value) && id
      ? { value, asset: id, kind, additional, attempted }
      : null;
  if (op.type === "create_account")
    return result(op.starting_balance, "native", "Starting balance");
  if (op.type === "payment") return result(op.amount, recordAsset(op), "Amount");
  const path = readClassicPathPayment(op, !attempted);
  if (path) return result(path.destination.amount, path.destination.asset === "XLM" ? "native" : path.destination.asset, "Amount");
  if (["manage_sell_offer", "create_passive_sell_offer"].includes(op.type))
    return result(op.amount, recordAsset(op, "selling_"), "Offer size");
  if (op.type === "manage_buy_offer")
    return result(op.amount, recordAsset(op, "buying_"), "Offer size");
  if (
    op.type === "invoke_host_function" &&
    Array.isArray(op.asset_balance_changes)
  ) {
    for (const change of op.asset_balance_changes) {
      if (!isReportedBalanceChange(change)) continue;
      const amount = result(
        change.amount,
        recordAsset(change),
        "Reported balance change",
        op.asset_balance_changes.length - 1,
      );
      if (amount) return amount;
    }
  }
  return null;
}

/** Only complete parent transactions become rows; pagination can finish a boundary transaction. */
export function projectTransactionRecords(
  operations: JoinedTransactionOperation[],
) {
  const groups = new Map<
    string,
    {
      tx: JoinedTransactionParent;
      invalid: boolean;
      ops: Map<string, JoinedTransactionOperation>;
    }
  >();
  for (const op of operations) {
    if (!validJoinedOperation(op)) continue;
    const tx = op.transaction;
    const group = groups.get(tx.hash) ?? {
      tx,
      invalid: false,
      ops: new Map(),
    };
    if (!sameJoinedParent(group.tx, tx) || op.transaction_successful !== tx.successful)
      group.invalid = true;
    group.ops.set(op.id, op);
    groups.set(tx.hash, group);
  }
  const rows: TransactionRecord[] = [];
  for (const { tx, ops, invalid } of groups.values()) {
    if (invalid || ops.size !== tx.operation_count) continue;
    const ordered = [...ops.values()].sort((a, b) =>
      BigInt(a.id) < BigInt(b.id) ? -1 : 1,
    );
    rows.push({
      hash: tx.hash,
      source: tx.source_account,
      ledger: tx.ledger,
      successful: tx.successful,
      operationCount: tx.operation_count,
      createdAt: tx.created_at,
      pagingToken: tx.paging_token,
      operations: ordered,
      first: transactionOperationType(ordered[0].type),
      amount:
        ordered.length === 1
          ? operationAmount(ordered[0], !tx.successful)
          : null,
    });
  }
  rows.sort((a, b) =>
    BigInt(a.pagingToken) > BigInt(b.pagingToken)
      ? -1
      : BigInt(a.pagingToken) < BigInt(b.pagingToken)
        ? 1
        : a.hash.localeCompare(b.hash),
  );
  return { rows, incomplete: groups.size - rows.length };
}

export function transactionRecordIsDust(row: TransactionRecord) {
  return (
    row.operations.length > 0 &&
    row.operations.every((op) => {
      if (
        ![
          "create_account",
          "payment",
          "path_payment_strict_receive",
          "path_payment_strict_send",
          "invoke_host_function",
        ].includes(op.type)
      )
        return false;
      if (op.type === "invoke_host_function") {
        const changes = op.asset_balance_changes;
        if (!Array.isArray(changes) || changes.length !== 1
          || !isReportedBalanceChange(changes[0]) || changes[0].type !== "transfer") return false;
      }
      const amount = operationAmount(op, !row.successful);
      if (!amount || amount.additional) return false;
      const units = parseUnsignedStellarAmount(amount.value);
      return units !== null && units > BigInt(0) && units < BigInt(1000);
    })
  );
}
export function transactionRecordMatches(
  row: TransactionRecord,
  filters: {
    category?: TransactionCategory;
    types?: string[] | null;
    hideFailed?: boolean;
    hideDust?: boolean;
    successfulOnly?: boolean;
  } = {},
) {
  const {
    category = "all",
    types = null,
    hideFailed = false,
    hideDust = false,
    successfulOnly = false,
  } = filters;
  if (
    (!row.successful && (hideFailed || successfulOnly)) ||
    (category === "failed" && row.successful) ||
    (hideDust && transactionRecordIsDust(row))
  )
    return false;
  return row.operations.some(
    (op) =>
      (types === null || types.includes(canonicalType(op.type))) &&
      (["all", "failed"].includes(category) ||
        transactionOperationType(op.type).category === category),
  );
}
export function formatTransactionRecordAmount(value: string) {
  const [whole, fraction] = value.split(".");
  const part = fraction?.replace(/0+$/, "");
  return BigInt(whole).toLocaleString("en-GB") + (part ? "." + part : "");
}
