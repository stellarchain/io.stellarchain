import { ACCOUNT_ACTIVITY_PAGE_SIZE } from "./account-activity";
import { accountDetailOwner } from "./account-detail-read";
import { assertAccountOperationMembership } from "./account-payment-read";
import { completeArchiveLedgerRange, reportsPartialArchiveCoverage, type LedgerRange } from "./archive-coverage";
import type { Collection } from "./explorer-discovery";
import { operationDetailId } from "./operation-detail-read";
import { operationParentToken, parseOperationToid } from "./operation-toid";
import { ORION_ORIGIN } from "./orion-origin.mjs";
import { recordedChainTimeAfter, recordedUtcDay } from "./recorded-chain-time";
import type { EvidenceOperation } from "./transaction-evidence";
import { parseUtcDay, UTC_DAY_MS } from "./utc-day";

export type AccountActivityOperationPage = Collection<EvidenceOperation> & { has_more?: boolean; coverage?: unknown };

type ActivityMetadata = {
  has_more?: unknown;
  next_cursor?: unknown;
  through_ledger?: unknown;
  coverage?: unknown;
};
type ActivityWirePage = AccountActivityOperationPage & ActivityMetadata & { _links?: { self?: { href: unknown } } };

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

function activityPosition(value: unknown) {
  const id = operationDetailId(value), position = id && parseOperationToid(id);
  return position && operationParentToken(position) !== null ? position : null;
}

/** Either recorded identifier can prove the operation's application position. */
export function accountActivityOperationPosition(row: { id: string; paging_token?: unknown }) {
  const id = activityPosition(row.id), token = activityPosition(row.paging_token);
  if (id && token && id.id !== token.id) throw invalid();
  return id ?? token;
}

function reportedMore(value: unknown): boolean | undefined {
  if (value == null) return undefined;
  if (typeof value !== "boolean") throw invalid();
  return value;
}

function reportedLedger(value: unknown): number | null {
  if (value == null) return null;
  const ledger = typeof value === "number" || typeof value === "string" && /^\d+$/.test(value) ? Number(value) : NaN;
  if (!Number.isSafeInteger(ledger) || ledger <= 0) throw invalid();
  return ledger;
}

/** Only the unpinned newest page can establish this scoped upper boundary. */
export function accountActivityHeadCoverage(page: AccountActivityOperationPage): LedgerRange | undefined {
  const { coverage } = page;
  const nested = page._embedded.coverage;
  const top = completeArchiveLedgerRange(coverage), embedded = completeArchiveLedgerRange(nested);
  if (top && embedded && (top.from !== embedded.from || top.through !== embedded.through)) throw invalid();
  if ((coverage != null && !top) || (nested != null && !embedded)) return undefined;
  return top ?? embedded;
}

export function accountActivityReportsGaps(page: AccountActivityOperationPage): boolean {
  return [page.coverage, page._embedded.coverage].some(value => value !== null && typeof value === "object" &&
    reportsPartialArchiveCoverage(value as Record<string, unknown>));
}

/** A bad page must never contribute rows, observed bounds or staged head evidence. */
export function parseAccountActivityPage(raw: unknown, path: string | URL): AccountActivityOperationPage {
  const url = new URL(path, ORION_ORIGIN);
  const request = accountActivityOperationsRequest(url);
  const page = raw as ActivityWirePage | null | undefined;
  const rows = page?._embedded?.records;
  if (!request || !page || !Array.isArray(rows) || rows.length > ACCOUNT_ACTIVITY_PAGE_SIZE) throw invalid();
  const snapshot = reportedLedger(request.throughLedger);
  const metadata = [page, page._embedded];
  let ceiling = request.from === null && request.cursor === null ? accountActivityHeadCoverage(page)?.through ?? null : snapshot;
  if (request.from !== null) {
    for (const source of metadata) {
      const coverage = source.coverage as Record<string, unknown> | null | undefined;
      if ((coverage?.from != null && coverage.from !== request.from) || (coverage?.to != null && coverage.to !== request.to) ||
          (coverage?.include_failed != null && coverage.include_failed !== true)) throw invalid();
      for (const reported of [source.through_ledger, coverage?.through_ledger]) {
        const bound = reportedLedger(reported);
        if (bound === null) continue;
        if (ceiling !== null && ceiling !== bound) throw invalid();
        ceiling = bound;
      }
    }
  }

  const topMore = reportedMore(page.has_more), embeddedMore = reportedMore(page._embedded.has_more);
  if (topMore !== undefined && embeddedMore !== undefined && topMore !== embeddedMore) throw invalid();
  const more = topMore ?? embeddedMore ?? ((page.next_cursor ?? page._embedded.next_cursor) != null ? true : undefined);
  if (!rows.length && more === true) throw invalid();

  const matchesPage = (href: unknown, cursor: string | null) => {
    if (typeof href !== "string" || !href) return false;
    try {
      const link = new URL(href, url);
      const cursors = link.searchParams.getAll("cursor");
      if (cursor === null && cursors.length === 1 && cursors[0] === "") link.searchParams.delete("cursor");
      const target = accountActivityOperationsRequest(link);
      if (!target) return false;
      const ledger = target.throughLedger === null ? null : Number(target.throughLedger);
      return target.account === request.account && target.cursor === cursor && target.from === request.from &&
        target.to === request.to && ledger === snapshot;
    } catch {
      return false;
    }
  };

  const ids = new Set<string>(), cursors = new Set<string>();
  const start = activityPosition(request.cursor);
  let before = start ? BigInt(start.id) : null;
  let previousTime: string | undefined, tail: string | null = null;
  for (const row of rows) {
    const id = verifyOperation(row, request.account);
    const token = row.paging_token ?? row.id;
    if (typeof token !== "string" || !token.trim() || ids.has(id) || cursors.has(token) ||
        token === request.cursor || row.id === request.cursor) throw invalid();
    const witnessed = accountActivityOperationPosition(row);
    if (witnessed) {
      const order = BigInt(witnessed.id);
      if ((ceiling !== null && witnessed.ledger > ceiling) ||
          (before !== null && order >= before)) throw invalid();
      before = order;
    }
    const time = row.created_at, day = recordedUtcDay(time);
    if ((time != null && day === null) || (request.from !== null && day !== request.from)) throw invalid();
    if (typeof time === "string") {
      if (previousTime !== undefined && recordedChainTimeAfter(time, previousTime)) throw invalid();
      previousTime = time;
    }
    ids.add(id);
    cursors.add(token);
    tail = token;
  }

  const { self, next } = page._links ?? {};
  if (self != null && !matchesPage(self.href, request.cursor)) throw invalid();
  const activeNext = tail !== null && more !== false;
  if (activeNext && next != null && !matchesPage(next.href, tail)) throw invalid();

  if (activeNext && metadata.some(source => source.next_cursor != null && source.next_cursor !== tail)) throw invalid();
  return page.has_more === more ? page as AccountActivityOperationPage : { ...page, has_more: more };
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
