import { accountDetailOwner } from "./account-detail-read";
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
export type AccountPaymentRecord = EvidenceOperation & { paymentParties: PaymentParties | null };
type AccountPaymentPage = Collection<AccountPaymentRecord> & { has_more?: boolean | null };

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

/** The list and Flow admit whole pages. Statements verify their prefix row by row. */
export function parseAccountPaymentsPage(raw: unknown, path: string | URL): AccountPaymentPage {
  const request = accountPaymentsRequest(new URL(path, ORION_ORIGIN));
  const page = raw as (Collection<EvidenceOperation> & { has_more?: boolean | null }) | null | undefined;
  if (!request || request.mode === "statement" || !Array.isArray(page?._embedded?.records) || page._embedded.records.length > request.limit ||
      (page.has_more != null && typeof page.has_more !== "boolean") ||
      (!page._embedded.records.length && page.has_more === true))
    throw Error("The source returned invalid account payments. Please try again.");

  const ids = new Set<string>();
  const records = page._embedded.records.map(row => {
    const id = operationDetailId(row?.id);
    if (!id || ids.has(id) || typeof row.type !== "string" || !row.type)
      throw Error("The source returned invalid account payments. Please try again.");
    ids.add(id);
    // A Soroban operation can be related through ledger changes not shown in
    // this feed. Keep it available to the cursor without claiming classic roles.
    return { ...row, paymentParties: accountPaymentParties(row, request.owner) };
  });
  return { ...page, _embedded: { ...page._embedded, records } };
}
