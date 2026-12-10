import { StrKey } from "./strkey";
import { accountDetailOwner } from "./account-detail-read";
import { accountPaymentParties, accountPaymentsPath, assertAccountOperationMembership } from "./account-payment-read";
import { completeArchiveLedgerRange, reportsPartialArchiveCoverage } from "./archive-coverage";
import type { CsvColumn } from "./csv";
import { ledgerCloseMilliseconds } from "./ledger-detail-read";
import { isLedgerSequence } from "./ledger-sequence";
import { readOperationAsset } from "./operation-asset";
import { isReportedBalanceChange, isReportedTransfer } from "./operation-balance-change";
import { operationDetailId } from "./operation-toid";
import { readClassicPathPayment } from "./classic-path-payment";
import { isUnsignedStellarAmount } from "./stellar-amount";
import { transactionOuterHashEvidence } from "./transaction-identity";
import { calendarYearsAgo, parseUtcDay, UTC_DAY_MS as DAY } from "./utc-day";

/**
 * A period-bounded statement of one account, collected in the browser through
 * the existing read relay: newest first, with a cap per part. It lists the
 * records returned for the period. Payments omit fees, offers and trades.
 */
export const STATEMENT_PAGE = 200;
/** Records read per part: at most 25 pages of 200. */
export const STATEMENT_RECORD_CAP = 5_000;
export const STATEMENT_MAX_YEARS = 10;
const SEEK_TOLERANCE = 10 * 60_000;
/** Ledger reads spent locating a period: two to four in practice. */
const SEEK_PROBES = 8;

export type StatementKind = "payments" | "operations";

// ── Period ──────────────────────────────────────────────────────────────────

export interface StatementPeriod {
  /** First instant included, UTC milliseconds. */
  start: number;
  /** First instant after the period. */
  end: number;
}
/** Whole UTC days, both inclusive. Returns the reason when the period cannot be used. */
export function statementPeriod(from: string, to: string, now: number, maxDays?: number): StatementPeriod | string {
  const start = parseUtcDay(from),
    last = parseUtcDay(to);
  if (start === null || last === null) return "Choose a start and an end date.";
  if (last < start) return "The end date is before the start date.";
  if (start > now) return "The period has not started yet.";
  if (maxDays !== undefined && last - start >= maxDays * DAY) return `A statement covers at most ${maxDays} days. Shorten the period.`;
  if (from < calendarYearsAgo(to, STATEMENT_MAX_YEARS)) return `A statement covers at most ${STATEMENT_MAX_YEARS} years. Shorten the period.`;
  return { start, end: last + DAY };
}

// ── Finding where the period ends in the chain ──────────────────────────────

export interface LedgerPoint {
  sequence: number;
  /** Close time, UTC milliseconds. */
  time: number;
}
export interface LedgerSeek {
  /** The latest known ledger that closed before the target, if any. */
  low: LedgerPoint | null;
  /** A ledger known to close at or after the target. */
  high: LedgerPoint;
}

/**
 * The next ledger to look at while narrowing down the first ledger that closed
 * at or after `target`, or null when `high` is close enough. `high` never drops
 * below the target, so starting a newest-first read just after it cannot skip a
 * record of the period.
 *
 * The guess interpolates between the bounds and aims a little after the
 * target, because `high` is the bound the read starts from. Ledgers have closed
 * at different speeds over the years, so guesses can keep landing on one side
 * while the other bound stays far away; then the next one aims as far past the
 * target as the near bound is from it, to bring the far bound in.
 */
export function seekProbe({ low, high }: LedgerSeek, target: number): number | null {
  const ahead = high.time - target;
  if (ahead <= SEEK_TOLERANCE || high.sequence <= 2) return null;
  if (low && high.sequence - low.sequence <= 1) return null;
  if (!low) {
    // Assume two-second ledgers: that overshoots into the past and yields a lower bound.
    return Math.min(high.sequence - 1, Math.max(2, high.sequence - Math.ceil(ahead / 2000)));
  }
  const behind = target - low.time;
  const aim = target + (ahead > 4 * behind ? Math.max(SEEK_TOLERANCE / 2, behind) : behind > 4 * ahead ? -ahead : SEEK_TOLERANCE / 2);
  const guess = low.sequence + Math.ceil(((aim - low.time) / (high.time - low.time)) * (high.sequence - low.sequence));
  return Math.min(high.sequence - 1, Math.max(low.sequence + 1, guess));
}
export const seekApply = (seek: LedgerSeek, point: LedgerPoint, target: number): LedgerSeek => (point.time >= target ? { ...seek, high: point } : { ...seek, low: point });

/** A newest-first cursor that starts just after `sequence`: every record of that ledger and earlier follows it. */
export const cursorAfterLedger = (sequence: number) => (BigInt(sequence + 1) * BigInt(4294967296)).toString();
/** The ledger an operation id belongs to (its high 32 bits); empty when the id is not numeric. */
export const ledgerOfOperation = (id: string) => (/^\d{1,20}$/.test(id) ? (BigInt(id) / BigInt(4294967296)).toString() : "");

// ── Rows ────────────────────────────────────────────────────────────────────

type Loose = Record<string, unknown>;
const text = (value: unknown) => (typeof value === "string" ? value : "");
const object = (value: unknown): Loose | null => (value && typeof value === "object" && !Array.isArray(value) ? (value as Loose) : null);
/** A joined transaction normally reports the operation's canonical parent hash. */
function joinedStatementTransaction(operation: Loose): { transaction: Loose; parentVerified: boolean } | null {
  const transaction = object(operation.transaction);
  if (!transaction) return null;
  const parentVerified = transactionOuterHashEvidence(transaction, operation.transaction_hash);
  // Older joined rows can omit the transaction identifiers entirely.
  if (parentVerified === null) return object(transaction.inner_transaction)?.hash === undefined
    ? { transaction, parentVerified: false }
    : null;
  return parentVerified ? { transaction, parentVerified } : null;
}

const code = (record: Loose, prefix = "") => (record[prefix + "asset_type"] === "native" ? "XLM" : text(record[prefix + "asset_code"]));
const issuer = (record: Loose, prefix = "") => text(record[prefix + "asset_issuer"]);

export interface StatementRow {
  closedAt: string;
  ledger: string;
  type: string;
  /** Relative to the account: `in`, `out`, `self` or `other` (the account is not a party). */
  direction: string;
  from: string;
  to: string;
  amount: string;
  assetCode: string;
  assetIssuer: string;
  sourceAmount: string;
  sourceAssetCode: string;
  sourceAssetIssuer: string;
  successful: boolean | null;
  memoType: string;
  memo: string;
  transactionHash: string;
  operationId: string;
  sourceAccount: string;
}

const isNonAccountMovementEndpoint = (value: string) =>
  StrKey.isValidContract(value) || StrKey.isValidMuxedContract(value) ||
  StrKey.isValidClaimableBalance(value) || StrKey.isValidLiquidityPool(value);

const direction = (account: string, from: string, to: string) => (from === account && to === account ? "self" : to === account ? "in" : from === account ? "out" : "other");

/** The statement rows of one payments-collection record: one per movement. */
export function paymentRows(
  record: unknown,
  account: string,
  parties?: ReturnType<typeof accountPaymentParties>,
): StatementRow[] {
  const op = object(record);
  if (!op) return [];
  const transaction = joinedStatementTransaction(op)?.transaction;
  const id = text(op.id);
  const base = {
    closedAt: text(op.created_at),
    ledger: ledgerOfOperation(id),
    successful: typeof op.transaction_successful === "boolean" ? op.transaction_successful : null,
    memoType: text(transaction?.memo_type),
    memo: text(transaction?.memo),
    transactionHash: text(op.transaction_hash),
    operationId: id,
    sourceAccount: text(op.source_account),
    sourceAmount: "",
    sourceAssetCode: "",
    sourceAssetIssuer: "",
  };
  const type = text(op.type);
  const row = (
    kind: string, from: string, to: string, amount: string, assetCode: string, assetIssuer: string,
    rowDirection = direction(account, parties?.sender ?? from, parties?.recipient ?? to),
  ): StatementRow => ({ ...base, type: kind, direction: rowDirection, from, to, amount, assetCode, assetIssuer });
  if (type === "create_account") return [row(type, text(op.funder) || base.sourceAccount, text(op.account), text(op.starting_balance), "XLM", "")];
  // The merged balance is recorded in the transaction's effects, not on the operation.
  if (type === "account_merge") return [row(type, text(op.account) || base.sourceAccount, text(op.into), "", "XLM", "")];
  if (type === "invoke_host_function") {
    if (!Array.isArray(op.asset_balance_changes)) return [];
    return op.asset_balance_changes.flatMap(change => {
      if (!isReportedBalanceChange(change) || !isUnsignedStellarAmount(change.amount)) return [];
      let from = text(change.from), to = text(change.to);
      let movementDirection: ReturnType<typeof direction>;
      switch (change.type) {
        case "transfer": {
          if (!isReportedTransfer(change)) return [];
          const sender = accountDetailOwner(from), recipient = accountDetailOwner(to);
          if ((!sender && !isNonAccountMovementEndpoint(from)) || (!recipient && !isNonAccountMovementEndpoint(to))) return [];
          movementDirection = direction(account, sender ?? "", recipient ?? "");
          break;
        }
        case "mint":
          if (accountDetailOwner(to) !== account) return [];
          from = "";
          movementDirection = "in";
          break;
        case "burn":
        case "clawback":
          if (accountDetailOwner(from) !== account) return [];
          to = "";
          movementDirection = "out";
          break;
        default:
          return [];
      }
      const asset = movementDirection !== "other" && readOperationAsset(change);
      if (!asset) return [];
      const [assetCode, assetIssuer = ""] = asset.split(":");
      return [row(`${type}:${change.type}`, from, to, change.amount, assetCode, assetIssuer, movementDirection)];
    });
  }
  const path = readClassicPathPayment(op, op.transaction_successful !== false);
  const from = text(op.from) || base.sourceAccount, to = text(op.to);
  if (path) {
    const [assetCode, assetIssuer = ""] = (path.destination.asset ?? "").split(":");
    const [sourceAssetCode, sourceAssetIssuer = ""] = (path.source.asset ?? "").split(":");
    const payment = row(type, from, to, path.destination.asset ? path.destination.amount ?? "" : "", assetCode, assetIssuer);
    return [{ ...payment, sourceAmount: path.source.asset ? path.source.amount ?? "" : "", sourceAssetCode, sourceAssetIssuer }];
  }
  return [row(type, from, to, text(op.amount), code(op), issuer(op))];
}

/** Keep recorded endpoint strings and use admitted account roles for the direction column. */
export function statementPaymentRows(record: unknown, account: string): StatementRow[] {
  const op = object(record);
  return op ? paymentRows(op, account, accountPaymentParties(op, account)) : [];
}

export const PAYMENT_COLUMNS: readonly CsvColumn<StatementRow>[] = [
  { header: "closed_at_utc", value: (row) => row.closedAt },
  { header: "ledger", type: "number", value: (row) => row.ledger },
  { header: "type", value: (row) => row.type },
  { header: "direction", value: (row) => row.direction },
  { header: "from", value: (row) => row.from },
  { header: "to", value: (row) => row.to },
  { header: "amount", type: "number", value: (row) => row.amount },
  { header: "asset_code", value: (row) => row.assetCode },
  { header: "asset_issuer", value: (row) => row.assetIssuer },
  { header: "source_amount", type: "number", value: (row) => row.sourceAmount },
  { header: "source_asset_code", value: (row) => row.sourceAssetCode },
  { header: "source_asset_issuer", value: (row) => row.sourceAssetIssuer },
  { header: "memo_type", value: (row) => row.memoType },
  { header: "memo", value: (row) => row.memo },
  { header: "transaction_hash", value: (row) => row.transactionHash },
  { header: "operation_id", value: (row) => row.operationId },
];

export interface OperationStatementRow {
  closedAt: string;
  ledger: string;
  type: string;
  sourceAccount: string;
  successful: boolean | null;
  memoType: string;
  memo: string;
  transactionHash: string;
  operationId: string;
}
export function operationRow(record: unknown): OperationStatementRow | null {
  const op = object(record);
  if (!op) return null;
  const joined = joinedStatementTransaction(op);
  const transaction = joined?.transaction, id = text(op.id);
  const reported = typeof op.transaction_successful === "boolean" ? op.transaction_successful : null;
  const verifiedOutcome = joined?.parentVerified ? transaction?.successful : undefined;
  return {
    closedAt: text(op.created_at),
    ledger: ledgerOfOperation(id),
    type: text(op.type),
    sourceAccount: text(op.source_account),
    successful: typeof verifiedOutcome === "boolean" && verifiedOutcome !== reported ? null : reported,
    memoType: text(transaction?.memo_type),
    memo: text(transaction?.memo),
    transactionHash: text(op.transaction_hash),
    operationId: id,
  };
}
export const OPERATION_STATEMENT_COLUMNS: readonly CsvColumn<OperationStatementRow>[] = [
  { header: "closed_at_utc", value: (row) => row.closedAt },
  { header: "ledger", type: "number", value: (row) => row.ledger },
  { header: "type", value: (row) => row.type },
  { header: "source_account", value: (row) => row.sourceAccount },
  { header: "transaction_successful", value: (row) => row.successful },
  { header: "memo_type", value: (row) => row.memoType },
  { header: "memo", value: (row) => row.memo },
  { header: "transaction_hash", value: (row) => row.transactionHash },
  { header: "operation_id", value: (row) => row.operationId },
];

// ── Collection ──────────────────────────────────────────────────────────────

export interface StatementProgress {
  phase: "locating" | "reading";
  requests: number;
  /** Records of the period collected so far. */
  records: number;
  /** Close time of the oldest record read so far. */
  reached: string | null;
}
export interface StatementResult {
  /** Raw records of the period, newest first. */
  records: unknown[];
  /** Why collection stopped early, independently of the provider's coverage. */
  stopped: null | "cap" | "cancelled" | "error";
  part: number;
  continuation?: StatementContinuation;
  /** The collection failure or known coverage gap. */
  reason?: string;
  coverage: "complete" | "partial" | "unconfirmed";
  /** Confirmed part of the requested period across all parts read, end exclusive. */
  coveredPeriod: StatementPeriod | null;
  /** Close time of the oldest record read (in or before the period). */
  reached: string | null;
  requests: number;
}
type StatementContinuation = Readonly<{
  account: string;
  kind: StatementKind;
  period: Readonly<StatementPeriod>;
  cursor: string;
  reached: string;
  part: number;
  head: LedgerPoint | null;
  indexed: LedgerBounds | null | undefined;
  reportedPartial: boolean;
}>;
export interface StatementSource {
  /** One relay read; rejects with whatever the transport throws. */
  read: (path: string, signal: AbortSignal) => Promise<unknown>;
  /** Milliseconds to wait before retrying after `error`, or null to give up. */
  retryAfter: (error: unknown, attempt: number) => number | null;
  wait: (ms: number, signal: AbortSignal) => Promise<void>;
  /** Pause between requests, so a statement never bursts. */
  gap?: number;
}

const ledgerPoint = (value: unknown): LedgerPoint | null => {
  const ledger = object(value);
  if (!isLedgerSequence(ledger?.sequence)) return null;
  const { sequence, closed_at, header_xdr } = ledger;
  const time = ledgerCloseMilliseconds({ sequence, closed_at: text(closed_at), header_xdr });
  return Number.isFinite(time) ? { sequence, time } : null;
};
const recordsOf = (page: Loose | null): unknown[] | null => {
  const records = object(page?._embedded)?.records;
  return Array.isArray(records) ? records : null;
};
const cursorOf = (entry: Loose | null) => {
  const token = text(entry?.paging_token ?? entry?.id);
  return operationDetailId(token) === token ? token : "";
};
type LedgerBounds = { first: number; last: number };

/**
 * Reads one account's records for a period, newest first, until the period's
 * start, the end of history, the cap, a cancellation or a failure. Partial
 * results are returned with the reason, never presented as complete.
 */
export async function collectStatement({ account, kind, period, source, signal, onProgress, continuation }: {
  account: string;
  kind: StatementKind;
  period: StatementPeriod;
  source: StatementSource;
  signal: AbortSignal;
  onProgress?: (progress: StatementProgress) => void;
  continuation?: StatementContinuation;
}): Promise<StatementResult> {
  const gap = source.gap ?? 250;
  let requests = 0;
  let pages = 0;
  const part = continuation?.part ?? 1;
  let cursor = continuation?.cursor ?? "";
  let reached = continuation?.reached ?? null;
  let oldestTime = reached ? Date.parse(reached) : Infinity;
  let head = continuation?.head ?? null;
  let beforeStart: LedgerPoint | null = null;
  let reportedPartial = continuation?.reportedPartial ?? false;
  // `null` means at least one response lacked a valid contiguous range.
  let indexed = continuation?.indexed;
  const records: unknown[] = [];
  const report = (phase: StatementProgress["phase"]) => onProgress?.({ phase, requests, records: records.length, reached });
  const done = (stopped: StatementResult["stopped"], reason?: string, coverage: StatementResult["coverage"] = stopped ? "partial" : "unconfirmed", coveredPeriod: StatementPeriod | null = null): StatementResult => ({ records, stopped, reason, coverage, coveredPeriod, reached, requests, part });
  if (continuation && (continuation.account !== account || continuation.kind !== kind ||
    continuation.period.start !== period.start || continuation.period.end !== period.end)) {
    return done("error", "The continuation belongs to a different statement.");
  }
  /** One read with polite retries; throws the last error when they run out. */
  const read = async (path: string) => {
    for (let attempt = 0; ; attempt++) {
      if (requests && gap) await source.wait(gap, signal);
      signal.throwIfAborted();
      requests++;
      try {
        const value = await source.read(path, signal);
        signal.throwIfAborted();
        return value;
      } catch (error) {
        signal.throwIfAborted();
        const delay = attempt < 2 ? source.retryAfter(error, attempt) : null;
        if (delay === null) throw error;
        await source.wait(delay, signal);
      }
    }
  };
  const readLedger = async (sequence: number) => {
    const point = ledgerPoint(await read(`/ledgers/${sequence}`));
    return point?.sequence === sequence ? point : null;
  };
  const finish = async (): Promise<StatementResult> => {
    if (reportedPartial) return done(null, "Orion reported incomplete history for at least one page.", "partial");
    if (!indexed) return done(null);
    if (indexed.first > indexed.last) return done(null, "Orion reported inconsistent ledger coverage across pages.", "partial");
    if (head && head.sequence < indexed.first) return done(null, "Orion's verified ledger range does not cover the requested period.", "partial");
    try {
      // A record before the requested start can prove the lower boundary.
      // A sparse or empty history instead needs the close of Orion's first indexed ledger.
      const low = beforeStart && beforeStart.sequence >= indexed.first && beforeStart.sequence <= indexed.last ? beforeStart : await readLedger(indexed.first);
      const high = head && head.sequence <= indexed.last ? head : await readLedger(indexed.last);
      if (!low || !high || low.time > high.time) return done(null);
      const start = Math.max(period.start, low.time);
      const end = Math.min(period.end, high.time + 1);
      if (start === period.start && end === period.end) return done(null, undefined, "complete", { start, end });
      return done(null, "Orion's verified ledger range does not cover the full requested period.", "partial", start < end ? { start, end } : null);
    } catch {
      signal.throwIfAborted();
      return done(null);
    }
  };
  try {
    if (!continuation) {
      report("locating");
      // Locate the end so an old period does not read everything since.
      const latest = ledgerPoint(recordsOf(object(await read("/ledgers?order=desc&limit=1")))?.[0]);
      head = latest;
      if (latest && period.end <= latest.time) {
        let seek: LedgerSeek = { low: null, high: latest };
        for (let probe = seekProbe(seek, period.end), probes = 0; probe !== null && probes < SEEK_PROBES; probe = seekProbe(seek, period.end), probes++) {
          report("locating");
          const point = await readLedger(probe);
          if (!point || point.time > seek.high.time || (seek.low && point.time < seek.low.time)) break;
          seek = seekApply(seek, point, period.end);
        }
        head = seek.high;
        if (seek.high !== latest) cursor = cursorAfterLedger(seek.high.sequence);
      }
    }
    const operationsPath = `/accounts/${encodeURIComponent(account)}/operations?limit=${STATEMENT_PAGE}&order=desc&join=transactions&include_failed=true`;
    for (;;) {
      report("reading");
      const path = kind === "payments"
        ? accountPaymentsPath(account, cursor, "statement")
        : operationsPath + (cursor ? `&cursor=${cursor}` : "");
      const response = object(await read(path));
      const page = recordsOf(response);
      if (!response || !page || page.length > STATEMENT_PAGE) return done("error", "The response did not have the expected fields.");
      const embedded = object(response._embedded);
      const pagination = [response.has_more, embedded?.has_more].filter(value => value != null);
      if (pagination.some(value => typeof value !== "boolean" || value !== pagination[0])) {
        return done("error", "Orion reported conflicting paging information.");
      }
      pages++;
      let previousCursor = cursor ? BigInt(cursor) : null;
      for (const record of page) {
        const entry = object(record),
          time = Date.parse(text(entry?.created_at));
        if (!entry || !Number.isFinite(time)) return done("error", "A record came without a close time.");
        if (kind === "payments") accountPaymentParties(entry, account);
        else assertAccountOperationMembership(entry, account);
        if (time > oldestTime) return done("error", "The response was not ordered newest first.");
        const inPeriod = time >= period.start && time < period.end;
        if (inPeriod && kind === "payments" && (entry.transaction_successful === false || joinedStatementTransaction(entry)?.transaction.successful === false))
          return done("error", "Orion returned a payment with a failed or inconsistent transaction outcome.");
        const token = cursorOf(entry);
        if (token) {
          if (entry.id != null && entry.paging_token != null && operationDetailId(entry.id) !== token)
            return done("error", "The paging cursor does not match the operation identity.");
          const position = BigInt(token);
          if (previousCursor !== null && position >= previousCursor) return done("error", "The paging cursor did not advance.");
          previousCursor = position;
        } else if (entry.paging_token !== undefined) return done("error", "The response contained an invalid paging cursor.");
        else indexed = null;
        oldestTime = time;
        reached = text(entry.created_at);
        if (time < period.start) {
          const sequence = Number(ledgerOfOperation(token));
          if (!beforeStart && isLedgerSequence(sequence)) beforeStart = { sequence, time };
        } else if (inPeriod) records.push(record);
      }
      const coverage = [response.coverage, embedded?.coverage].filter(value => value != null);
      if (coverage.some(value => reportsPartialArchiveCoverage(object(value)))) reportedPartial = true;
      if (indexed !== null) {
        if (!coverage.length) indexed = null;
        for (const value of coverage) {
          const bounds = completeArchiveLedgerRange(value);
          if (!bounds) { indexed = null; break; }
          indexed = { first: Math.max(indexed?.first ?? bounds.from, bounds.from), last: Math.min(indexed?.last ?? bounds.through, bounds.through) };
        }
      }
      if (oldestTime < period.start) return await finish();
      const nextLink = text(object(object(response._links)?.next)?.href);
      const more = pagination[0] ?? (page.length > 0 && (page.length === STATEMENT_PAGE || !!nextLink));
      if (!more) return await finish();
      // A link can signal continuation. Build the scoped request from the last row's exact cursor.
      const next = cursorOf(object(page.at(-1)));
      if (!next || reached === null) return done("error", "The response did not have a paging cursor to continue.");
      if (pages * STATEMENT_PAGE >= STATEMENT_RECORD_CAP) {
        return {
          ...done("cap"),
          continuation: { account, kind, period: { ...period }, cursor: next, reached, part: part + 1, head, indexed, reportedPartial },
        };
      }
      cursor = next;
    }
  } catch (error) {
    if (signal.aborted) return done("cancelled");
    return done("error", error instanceof Error ? error.message : "The request could not be completed.");
  }
}

/** The known reason for a partial statement, shared by the CSV and dialog. */
export function statementTruncation(result: Pick<StatementResult, "coverage" | "stopped" | "reason">): string | undefined {
  if (result.coverage !== "partial") return undefined;
  if (result.stopped === "cap") return `stopped at the browser limit of ${STATEMENT_RECORD_CAP / STATEMENT_PAGE} pages (up to ${STATEMENT_RECORD_CAP.toLocaleString("en-US")} records).`;
  if (result.stopped === "cancelled") return "cancelled before the read finished.";
  if (result.stopped === "error") return `stopped by an error (${result.reason ?? "unknown"}).`;
  return result.reason;
}

/** Report verified coverage separately from the timestamps on the returned rows. */
export function statementCoverageNotes({ coverage, coveredPeriod, records, part, continuation }: StatementResult): string[] {
  const label = { complete: "Complete", partial: "Partial", unconfirmed: "Unconfirmed" }[coverage];
  const utc = (time: number) => new Date(time).toISOString().replace(/\.000Z$/, "Z");
  const observed = records.length ? [`Observed record timestamps: ${text(object(records.at(-1))?.created_at)} to ${text(object(records[0])?.created_at)}.`] : [];
  return [
    ...(part > 1 || continuation ? [`Part ${part} of this statement. Coverage applies across all parts read so far.`] : []),
    `Coverage: ${label}`,
    coveredPeriod ? `Covered UTC interval: ${utc(coveredPeriod.start)} to ${utc(coveredPeriod.end)} (end excluded).` : "Covered UTC interval: unconfirmed",
    ...observed,
  ];
}
