import type { CsvColumn } from "./csv";

/**
 * A period-bounded statement of one account, collected in the browser through
 * the existing read relay: newest first, 200 records a request, with a hard
 * cap. It is a list of what the API returns for the period, not a reconciled
 * ledger: fees, offers and trades are outside the payments collection (the
 * server-side statement is requirement R-EXP-1).
 */
export const STATEMENT_PAGE = 200;
/** Records read at most: 25 requests of 200. */
export const STATEMENT_RECORD_CAP = 5_000;
export const STATEMENT_MAX_DAYS = 366;
const DAY = 86_400_000;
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
const utcDay = (value: string) => (/^\d{4}-\d{2}-\d{2}$/.test(value) ? Date.parse(value + "T00:00:00Z") : Number.NaN);

/** Whole UTC days, both inclusive. Returns the reason when the period cannot be used. */
export function statementPeriod(from: string, to: string, now: number): StatementPeriod | string {
  const start = utcDay(from),
    last = utcDay(to);
  if (!Number.isFinite(start) || !Number.isFinite(last)) return "Choose a start and an end date.";
  if (last < start) return "The end date is before the start date.";
  if (start > now) return "The period has not started yet.";
  if ((last - start) / DAY + 1 > STATEMENT_MAX_DAYS) return `A statement covers at most ${STATEMENT_MAX_DAYS} days. Shorten the period.`;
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

const direction = (account: string, from: string, to: string) => (from === account && to === account ? "self" : to === account ? "in" : from === account ? "out" : "other");

/** The statement rows of one payments-collection record: one per movement. */
export function paymentRows(record: unknown, account: string): StatementRow[] {
  const op = object(record);
  if (!op) return [];
  const transaction = object(op.transaction);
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
  const row = (kind: string, from: string, to: string, amount: string, assetCode: string, assetIssuer: string): StatementRow => ({ ...base, type: kind, direction: direction(account, from, to), from, to, amount, assetCode, assetIssuer });
  if (type === "create_account") return [row(type, text(op.funder) || base.sourceAccount, text(op.account), text(op.starting_balance), "XLM", "")];
  // The merged balance is recorded in the transaction's effects, not on the operation.
  if (type === "account_merge") return [row(type, text(op.account) || base.sourceAccount, text(op.into), "", "XLM", "")];
  const changes = Array.isArray(op.asset_balance_changes) ? op.asset_balance_changes.map(object).filter((change): change is Loose => !!change) : [];
  if (type === "invoke_host_function" && changes.length) return changes.map((change) => row(`${type}:${text(change.type) || "change"}`, text(change.from), text(change.to), text(change.amount), code(change), issuer(change)));
  const payment = row(type, text(op.from) || base.sourceAccount, text(op.to), text(op.amount), code(op), issuer(op));
  return type.startsWith("path_payment") ? [{ ...payment, sourceAmount: text(op.source_amount), sourceAssetCode: code(op, "source_"), sourceAssetIssuer: issuer(op, "source_") }] : [payment];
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
  const transaction = object(op.transaction),
    id = text(op.id);
  return {
    closedAt: text(op.created_at),
    ledger: ledgerOfOperation(id),
    type: text(op.type),
    sourceAccount: text(op.source_account),
    successful: typeof op.transaction_successful === "boolean" ? op.transaction_successful : null,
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
  /** Why collection ended before the start of the period, or null when the period is complete. */
  stopped: null | "cap" | "cancelled" | "error";
  /** The failure, when `stopped` is `error`. */
  reason?: string;
  /** Close time of the oldest record read (in or before the period). */
  reached: string | null;
  requests: number;
}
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
  const time = Date.parse(text(ledger?.closed_at));
  return ledger && typeof ledger.sequence === "number" && Number.isFinite(time) ? { sequence: ledger.sequence, time } : null;
};
const recordsOf = (value: unknown): unknown[] | null => {
  const embedded = object(object(value)?._embedded);
  return embedded && Array.isArray(embedded.records) ? embedded.records : null;
};

/**
 * Reads one account's records for a period, newest first, until the period's
 * start, the end of history, the cap, a cancellation or a failure. Partial
 * results are returned with the reason, never presented as complete.
 */
export async function collectStatement({ account, kind, period, source, signal, onProgress }: {
  account: string;
  kind: StatementKind;
  period: StatementPeriod;
  source: StatementSource;
  signal: AbortSignal;
  onProgress?: (progress: StatementProgress) => void;
}): Promise<StatementResult> {
  const gap = source.gap ?? 250;
  let requests = 0,
    pages = 0,
    reached: string | null = null;
  const records: unknown[] = [];
  const report = (phase: StatementProgress["phase"]) => onProgress?.({ phase, requests, records: records.length, reached });
  const done = (stopped: StatementResult["stopped"], reason?: string): StatementResult => ({ records, stopped, reason, reached, requests });
  /** One read with polite retries; throws the last error when they run out. */
  const read = async (path: string) => {
    for (let attempt = 0; ; attempt++) {
      if (requests && gap) await source.wait(gap, signal);
      signal.throwIfAborted();
      requests++;
      try {
        return await source.read(path, signal);
      } catch (error) {
        signal.throwIfAborted();
        const delay = attempt < 2 ? source.retryAfter(error, attempt) : null;
        if (delay === null) throw error;
        await source.wait(delay, signal);
      }
    }
  };
  try {
    report("locating");
    // Where the period ends in the chain, so an old period does not read everything since.
    let cursor = "";
    const latest = ledgerPoint(recordsOf(await read("/ledgers?order=desc&limit=1"))?.[0]);
    if (latest && period.end <= latest.time) {
      let seek: LedgerSeek = { low: null, high: latest };
      for (let probe = seekProbe(seek, period.end), probes = 0; probe !== null && probes < SEEK_PROBES; probe = seekProbe(seek, period.end), probes++) {
        report("locating");
        const point = ledgerPoint(await read(`/ledgers/${probe}`));
        if (!point) break;
        seek = seekApply(seek, point, period.end);
      }
      if (seek.high !== latest) cursor = cursorAfterLedger(seek.high.sequence);
    }
    const base = `/accounts/${encodeURIComponent(account)}/${kind}?limit=${STATEMENT_PAGE}&order=desc&join=transactions${kind === "operations" ? "&include_failed=true" : ""}`;
    for (;;) {
      report("reading");
      const page = recordsOf(await read(base + (cursor ? `&cursor=${encodeURIComponent(cursor)}` : "")));
      if (!page) return done("error", "The response did not have the expected fields.");
      pages++;
      for (const record of page) {
        const entry = object(record),
          time = Date.parse(text(entry?.created_at));
        if (!entry || !Number.isFinite(time)) return done("error", "A record came without a close time.");
        reached = text(entry.created_at);
        if (time < period.start) return done(null);
        if (time < period.end) records.push(record);
      }
      const next = text(object(page.at(-1))?.paging_token);
      if (page.length < STATEMENT_PAGE || !next) return done(null);
      // Whole pages are read, so the cap on records read is checked between them.
      if (pages * STATEMENT_PAGE >= STATEMENT_RECORD_CAP) return done("cap");
      cursor = next;
    }
  } catch (error) {
    if (signal.aborted) return done("cancelled");
    return done("error", error instanceof Error ? error.message : "The request could not be completed.");
  }
}

/** One sentence on what a stopped statement covers, for the file and the dialog. */
export function statementTruncation(result: Pick<StatementResult, "stopped" | "reason" | "reached">, period: StatementPeriod): string | undefined {
  if (!result.stopped) return undefined;
  const from = new Date(period.start).toISOString().slice(0, 10);
  const covered = result.reached ? `Records older than ${result.reached} are missing, back to ${from}.` : `No record of the period was read.`;
  if (result.stopped === "cap") return `stopped at the cap of ${STATEMENT_RECORD_CAP.toLocaleString("en-US")} records. ${covered}`;
  if (result.stopped === "cancelled") return `cancelled before the start of the period. ${covered}`;
  return `stopped by an error (${result.reason ?? "unknown"}). ${covered}`;
}
