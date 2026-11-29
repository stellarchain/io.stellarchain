import { accountDetailOwner } from "./account-detail-read";
import type { Collection } from "./explorer-discovery";
import { operationDetailId } from "./operation-detail-read";
import { ORION_ORIGIN } from "./orion-origin.mjs";
import type { EvidenceOperation } from "./transaction-evidence";

const PAGE_SIZE = 50;
const classicRoles: ReadonlyMap<string, readonly [string, string]> = new Map([
  ["payment", ["from", "to"]],
  ["path_payment_strict_send", ["from", "to"]],
  ["path_payment_strict_receive", ["from", "to"]],
  ["create_account", ["funder", "account"]],
  ["account_merge", ["account", "into"]],
] as const);

interface PaymentParties {
  sender: string | undefined;
  recipient: string | undefined;
  sponsor: string | undefined;
}
export type AccountPaymentRecord = EvidenceOperation & { paymentParties: PaymentParties | null };
type AccountPaymentPage = Collection<AccountPaymentRecord> & { has_more?: boolean | null };

export function accountPaymentsPath(owner: string, cursor = "") {
  return `/accounts/${owner}/payments?limit=${PAGE_SIZE}&order=desc${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`;
}

export function accountPaymentsRequest(url: URL) {
  const [, scope, owner, collection, extra] = url.pathname.split("/");
  const params = url.searchParams, cursor = params.get("cursor");
  if (scope !== "accounts" || !owner || accountDetailOwner(owner) !== owner ||
      collection !== "payments" || extra !== undefined ||
      params.get("limit") !== String(PAGE_SIZE) || params.get("order") !== "desc" ||
      params.size !== (cursor === null ? 2 : 3) || (cursor !== null && !cursor.trim())) return null;
  return { owner, cursor };
}

const inconsistent = () => Error("The source returned payments outside this account. Please try again.");

function roleOwner(row: EvidenceOperation, ...keys: string[]) {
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
function paymentParties(row: EvidenceOperation): PaymentParties | null {
  const roles = classicRoles.get(row.type);
  if (!roles) return null;
  return {
    sender: roleOwner(row, "source_account", roles[0]),
    recipient: roleOwner(row, roles[1]),
    sponsor: roleOwner(row, "sponsor"),
  };
}

/** The Account Payments table and boards use this exact admitted scope. */
export function parseAccountPaymentsPage(raw: unknown, path: string | URL): AccountPaymentPage {
  const request = accountPaymentsRequest(new URL(path, ORION_ORIGIN));
  const page = raw as (Collection<EvidenceOperation> & { has_more?: boolean | null }) | null | undefined;
  if (!request || !Array.isArray(page?._embedded?.records) || page._embedded.records.length > PAGE_SIZE ||
      (page.has_more != null && typeof page.has_more !== "boolean") ||
      (!page._embedded.records.length && page.has_more === true))
    throw Error("The source returned invalid account payments. Please try again.");

  const ids = new Set<string>();
  const records = page._embedded.records.map(row => {
    const id = operationDetailId(row?.id);
    if (!id || ids.has(id) || typeof row.type !== "string" || !row.type)
      throw Error("The source returned invalid account payments. Please try again.");
    ids.add(id);
    const parties = paymentParties(row);
    if (parties && parties.sender !== request.owner && parties.recipient !== request.owner && parties.sponsor !== request.owner)
      throw inconsistent();
    // A Soroban operation can be related through ledger changes not shown in
    // this feed. Keep it available to the cursor without claiming classic roles.
    return { ...row, paymentParties: parties };
  });
  return { ...page, _embedded: { ...page._embedded, records } };
}
