import { accountDetailOwner } from "./account-detail-read";
import { accountOperationOrder, witnessedAccountOperationPosition } from "./account-operation-order";
import type { Collection } from "./explorer-discovery";
import { operationDetailId } from "./operation-detail-read";
import { ORION_ORIGIN } from "./orion-origin.mjs";
import type { EvidenceOperation } from "./transaction-evidence";

const pageSizes = { list: 50, flow: 200, statement: 200 } as const;
type PaymentReadMode = keyof typeof pageSizes;
const classicRoles: ReadonlyMap<string, readonly [string, string]> = new Map([
  ["payment", ["from", "to"]],
  ["path_payment_strict_send", ["from", "to"]],
  ["path_payment_strict_receive", ["from", "to"]],
  ["create_account", ["funder", "account"]],
  ["account_merge", ["account", "into"]],
] as const);

export interface PaymentParties {
  sender: string | undefined;
  recipient: string | undefined;
  sponsor: string | undefined;
}
export type AccountPaymentRecord = EvidenceOperation & { paging_token?: string | null; paymentParties: PaymentParties | null };
type AccountPaymentPage = Collection<AccountPaymentRecord> & { has_more?: boolean | null };
type PaymentWirePage = Collection<EvidenceOperation> & {
  has_more?: boolean | null;
  _links?: { self?: { href: string } };
};

export function accountPaymentsPath(owner: string, cursor = "", mode: PaymentReadMode = "list") {
  const join = mode === "statement" ? "&join=transactions" : "";
  return `/accounts/${encodeURIComponent(owner)}/payments?limit=${pageSizes[mode]}&order=desc${join}${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`;
}

export function accountPaymentsRequest(url: URL) {
  const [, scope, owner, collection, extra] = url.pathname.split("/");
  const params = url.searchParams, cursor = params.get("cursor");
  const mode = params.has("join") ? "statement" : params.get("limit") === String(pageSizes.flow) ? "flow" : "list";
  const limit = pageSizes[mode];
  if (url.origin !== ORION_ORIGIN || url.hash || url.username || url.password ||
      scope !== "accounts" || !owner || accountDetailOwner(owner) !== owner ||
      collection !== "payments" || extra !== undefined ||
      params.get("limit") !== String(limit) || params.get("order") !== "desc" ||
      params.get("join") !== (mode === "statement" ? "transactions" : null) ||
      params.size !== 2 + Number(mode === "statement") + Number(cursor !== null) ||
      (cursor !== null && !cursor.trim())) return null;
  return { owner, cursor, mode, limit };
}

const inconsistent = () => Error("The source returned payments outside this account. Please try again.");
const invalid = () => Error("The source returned invalid account payments. Please try again.");

export function accountPaymentRecordKey(row: unknown) {
  const id = operationDetailId((row as { id?: unknown } | null)?.id);
  if (!id) throw invalid();
  return id;
}

export function accountPaymentOrderingValue(row: unknown) {
  return witnessedAccountOperationPosition(row as AccountPaymentRecord, invalid)?.id;
}

function roleOwner(row: Record<string, unknown>, ...keys: string[]) {
  let owner: string | undefined;
  for (const role of keys) {
    for (const value of [row[role], row[role + "_muxed"]]) {
      if (value == null || value === "") continue;
      const next = typeof value === "string" ? accountDetailOwner(value) : null;
      if (!next || (owner !== undefined && owner !== next)) throw inconsistent();
      owner = next;
    }
  }
  return owner;
}

/** Horizon indexes classic operation sources, destinations, and reported sponsors. */
export function accountPaymentParties(row: Record<string, unknown>, owner: string): PaymentParties | null {
  const roles = typeof row.type === "string" ? classicRoles.get(row.type) : undefined;
  if (!roles) return null;
  const parties = {
    sender: roleOwner(row, "source_account", roles[0]),
    recipient: roleOwner(row, roles[1]),
    sponsor: roleOwner(row, "sponsor"),
  };
  if (parties.sender !== owner && parties.recipient !== owner && parties.sponsor !== owner) throw inconsistent();
  return parties;
}

/** Verify membership where Horizon reports the operation's participant roles. */
export function assertAccountOperationMembership(row: Record<string, unknown>, owner: string): void {
  try {
    if (row.type === "manage_data") {
      const source = roleOwner(row, "source_account"), sponsor = roleOwner(row, "sponsor");
      if (source !== owner && sponsor !== owner) throw inconsistent();
    } else accountPaymentParties(row, owner);
  } catch {
    throw Error("The source returned operations outside this account. Please try again.");
  }
}

/** The list and Flow admit whole pages. Statements verify their prefix row by row. */
export function parseAccountPaymentsPage(raw: unknown, path: string | URL): AccountPaymentPage {
  const url = new URL(path, ORION_ORIGIN);
  const request = accountPaymentsRequest(url);
  const page = raw as PaymentWirePage | null | undefined;
  if (!request || request.mode === "statement" || !Array.isArray(page?._embedded?.records) || page._embedded.records.length > request.limit ||
      (page.has_more != null && typeof page.has_more !== "boolean") ||
      (!page._embedded.records.length && page.has_more === true))
    throw invalid();

  const verifyOrder = accountOperationOrder(request.cursor, invalid);
  const records: AccountPaymentRecord[] = [];
  let tail: string | null = null;
  for (const row of page._embedded.records) {
    const id = accountPaymentRecordKey(row);
    if (typeof row.type !== "string" || !row.type) throw invalid();
    tail = verifyOrder(row, id).token;
    // A Soroban operation can be related through ledger changes not shown in
    // this feed. Keep it available to the cursor without claiming classic roles.
    records.push({ ...row, paymentParties: accountPaymentParties(row, request.owner) });
  }

  const matchesPage = (href: unknown, cursor: string | null) => {
    if (typeof href !== "string" || !href) return false;
    try {
      const link = new URL(href, url);
      const cursors = link.searchParams.getAll("cursor");
      // Some compatible responses spell the head's empty cursor explicitly.
      if (cursor === null && cursors.length === 1 && cursors[0] === "") link.searchParams.delete("cursor");
      const target = accountPaymentsRequest(link);
      return target?.owner === request.owner && target.mode === request.mode && target.cursor === cursor;
    } catch {
      return false;
    }
  };
  const { self, next } = page._links ?? {};
  if (self != null && !matchesPage(self.href, request.cursor))
    throw Error("The payment page could not be verified. Please try again.");
  if (next != null && tail !== null && page.has_more !== false && !matchesPage(next.href, tail))
    throw Error("The payment continuation could not be verified. Please try again.");
  return { ...page, _embedded: { ...page._embedded, records } };
}

/** The loaded window can prove a continuation boundary even when the requested cursor is opaque. */
export function validateAccountPaymentContinuation(previous: AccountPaymentPage, incoming: AccountPaymentPage) {
  const held = previous._embedded.records;
  const ids = new Set<string>(), cursors = new Set<string>();
  let before: bigint | null = null;
  for (let index = held.length - 1; index >= 0; index--) {
    const row = held[index];
    ids.add(accountPaymentRecordKey(row));
    cursors.add(row.paging_token ?? row.id);
    if (before === null) {
      const position = witnessedAccountOperationPosition(row, invalid);
      if (position) before = BigInt(position.id);
    }
  }
  for (const row of incoming._embedded.records) {
    if (before !== null) {
      const position = witnessedAccountOperationPosition(row, invalid);
      if (position) {
        if (BigInt(position.id) >= before) throw Error("The payment continuation is out of order. Please try again.");
        // The page parser has already checked the rest of this page against this witness.
        before = null;
      }
    }
    if (ids.has(accountPaymentRecordKey(row)) || cursors.has(row.paging_token ?? row.id))
      throw Error("The payment continuation repeated an earlier operation or cursor. Please try again.");
  }
}
