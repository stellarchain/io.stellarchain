import { ACCOUNT_ACTIVITY_PAGE_SIZE } from "./account-activity";
import { accountDetailOwner } from "./account-detail-read";
import { assertAccountOperationMembership } from "./account-payment-read";
import type { Collection } from "./explorer-discovery";
import { operationDetailId } from "./operation-detail-read";
import { ORION_ORIGIN } from "./orion-origin.mjs";
import type { EvidenceOperation } from "./transaction-evidence";
import { parseUtcDay, UTC_DAY_MS } from "./utc-day";

export type AccountActivityOperationPage = Collection<EvidenceOperation> & { has_more?: boolean };

function accountOperationsRequest(url: URL, joined: boolean) {
  const [, collection, account, resource, extra] = url.pathname.split("/");
  const params = url.searchParams, cursor = params.get("cursor"), from = params.get("from"),
    to = params.get("to"), throughLedger = params.get("through_ledger");
  if (url.origin !== ORION_ORIGIN || url.hash || url.username || url.password ||
      collection !== "accounts" || !account || accountDetailOwner(account) !== account || resource !== "operations" || extra !== undefined ||
      params.get("limit") !== String(ACCOUNT_ACTIVITY_PAGE_SIZE) || params.get("order") !== "desc" || params.get("include_failed") !== "true" ||
      params.get("join") !== (joined ? "transactions" : null) || (cursor !== null && !cursor.trim()) ||
      params.size !== 3 + Number(joined) + Number(cursor !== null) + Number(from !== null) + Number(to !== null) + Number(throughLedger !== null)) return null;
  if (from === null) {
    if (to !== null || throughLedger !== null) return null;
  } else {
    const day = parseUtcDay(from);
    if (joined || day === null || to === null || parseUtcDay(to) !== day + UTC_DAY_MS) return null;
    if (throughLedger !== null && (!/^\d+$/.test(throughLedger) || !Number.isSafeInteger(Number(throughLedger)) || Number(throughLedger) <= 0)) return null;
  }
  return { account, cursor, from, to, throughLedger };
}

export const accountActivityOperationsRequest = (url: URL) => accountOperationsRequest(url, false);
export const isAccountStatementOperationsRequest = (url: URL) => accountOperationsRequest(url, true) !== null;

const invalid = () => Error("The source returned invalid account operations. Please try again.");

function verifyOperation(value: unknown, account: string) {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw invalid();
  const row = value as Record<string, unknown>;
  const id = operationDetailId(row.id);
  if (!id || typeof row.type !== "string" || !row.type) throw invalid();
  assertAccountOperationMembership(row, account);
  return id;
}

/** A bad page must never contribute rows, observed bounds or staged head evidence. */
export function parseAccountActivityPage(raw: unknown, path: string | URL): AccountActivityOperationPage {
  const request = accountActivityOperationsRequest(new URL(path, ORION_ORIGIN));
  const page = raw as AccountActivityOperationPage | null | undefined;
  const rows = page?._embedded?.records;
  if (!request || !page || !Array.isArray(rows) || rows.length > ACCOUNT_ACTIVITY_PAGE_SIZE ||
      (page.has_more != null && typeof page.has_more !== "boolean") || (!rows.length && page.has_more === true)) throw invalid();

  const ids = new Set<string>();
  for (const row of rows) {
    const id = verifyOperation(row, request.account);
    if (ids.has(id)) throw invalid();
    ids.add(id);
  }
  return page;
}

/** Announcements can request a refresh. Only an admitted REST page can update the history. */
export function isAccountActivityAnnouncement(value: unknown, account: string): value is { id: string } {
  try {
    const id = verifyOperation(value, account);
    return (value as { id: unknown }).id === id;
  } catch {
    return false;
  }
}
