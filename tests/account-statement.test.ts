import assert from "node:assert/strict";
import { test } from "node:test";
import { StrKey } from "@stellar/stellar-sdk/base";
import {
  OPERATION_STATEMENT_COLUMNS,
  PAYMENT_COLUMNS,
  STATEMENT_PAGE,
  STATEMENT_RECORD_CAP,
  collectStatement,
  cursorAfterLedger,
  ledgerOfOperation,
  operationRow,
  paymentRows,
  seekApply,
  seekProbe,
  statementPeriod,
  statementPaymentRows,
  statementCoverageNotes,
  statementTruncation,
  type LedgerPoint,
  type LedgerSeek,
  type StatementPeriod,
  type StatementSource,
} from "../src/lib/account-statement";
import { toCsv } from "../src/lib/csv";

const ME = "GALAXYVOIDAOPZTDLHILAJQKCVVFMD4IKLXLSZV5YHO7VY74IWZILUTO";
const OTHER = "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN";
const THIRD = "GDUY7J7A33TQWOSOQGDO776GGLM3UQERL4J3SPT56F6YS4ID7MLDERI4";
const NOW = Date.parse("2026-11-27T12:00:00Z");
const DAY = 86_400_000;

// ── Period ──────────────────────────────────────────────────────────────────

test("a period is whole UTC days, both inclusive", () => {
  assert.deepEqual(statementPeriod("2026-10-01", "2026-10-31", NOW), { start: Date.parse("2026-10-01T00:00:00Z"), end: Date.parse("2026-11-01T00:00:00Z") });
  assert.deepEqual(statementPeriod("2026-11-27", "2026-11-27", NOW), { start: Date.parse("2026-11-27T00:00:00Z"), end: Date.parse("2026-11-28T00:00:00Z") });
});

test("an unusable period is refused with the reason", () => {
  assert.match(statementPeriod("", "2026-10-31", NOW) as string, /Choose a start and an end date/);
  assert.match(statementPeriod("2026-10-01", "31/10/2026", NOW) as string, /Choose/);
  assert.match(statementPeriod("2026-10-31", "2026-10-01", NOW) as string, /before the start/);
  assert.match(statementPeriod("2026-12-01", "2026-12-31", NOW) as string, /not started/);
  assert.match(statementPeriod("2016-11-26", "2026-11-27", NOW) as string, /at most 10 years/);
});

test("ten calendar years fit, including a leap-day end", () => {
  assert.deepEqual(statementPeriod("2016-11-27", "2026-11-27", NOW), {
    start: Date.parse("2016-11-27T00:00:00Z"), end: Date.parse("2026-11-28T00:00:00Z"),
  });
  assert.equal(typeof statementPeriod("2014-02-28", "2024-02-29", NOW), "object");
  assert.equal(typeof statementPeriod("2014-02-27", "2024-02-29", NOW), "string");
  assert.equal(typeof statementPeriod("2024-01-01", "2024-12-31", NOW, 366), "object");
  assert.match(statementPeriod("2024-01-01", "2025-01-01", NOW, 366) as string, /at most 366 days/);
});

test("statement dates cannot silently roll into another UTC month", () => {
  assert.equal(statementPeriod("2026-02-30", "2026-03-05", NOW), "Choose a start and an end date.");
  assert.equal(statementPeriod("2026-02-28", "2026-02-29", NOW), "Choose a start and an end date.");
  assert.deepEqual(statementPeriod("2024-02-29", "2024-02-29", NOW), { start: Date.parse("2024-02-29"), end: Date.parse("2024-03-01") });
});

// ── Cursors ─────────────────────────────────────────────────────────────────

test("ledger cursors and operation ids convert exactly, beyond double precision", () => {
  assert.equal(cursorAfterLedger(65649999), "281964602982400000");
  assert.equal(ledgerOfOperation("282040464991182849"), "65667663");
  assert.equal(ledgerOfOperation("281964602982400000"), "65650000");
  assert.equal(ledgerOfOperation("281964602982399999"), "65649999");
  assert.equal(ledgerOfOperation(""), "");
  assert.equal(ledgerOfOperation("abc"), "");
});

// ── Locating the end of a period ────────────────────────────────────────────

/** Narrows down like the collector does and reports where it ends and what it cost. */
function locate(timeOf: (sequence: number) => number, latest: number, target: number) {
  let seek: LedgerSeek = { low: null, high: { sequence: latest, time: timeOf(latest) } };
  let probes = 0;
  for (let probe = seekProbe(seek, target); probe !== null && probes < 8; probe = seekProbe(seek, target), probes++) {
    assert.ok(probe > (seek.low?.sequence ?? 0) && probe < seek.high.sequence, "a probe lies strictly between the bounds");
    seek = seekApply(seek, { sequence: probe, time: timeOf(probe) }, target);
  }
  return { seek, probes };
}

test("the seek ends on a ledger at or just after the target, in a few reads", () => {
  const start = Date.parse("2015-09-30T16:46:54Z");
  const chains: [string, (sequence: number) => number][] = [
    ["five-second ledgers", (sequence) => start + sequence * 5000],
    ["slower ledgers", (sequence) => start + sequence * 5870],
    ["faster ledgers", (sequence) => start + sequence * 4300],
    ["a chain that sped up", (sequence) => start + (sequence < 30_000_000 ? sequence * 6500 : 30_000_000 * 6500 + (sequence - 30_000_000) * 5100)],
    ["a chain that slowed down", (sequence) => start + (sequence < 30_000_000 ? sequence * 5000 : 30_000_000 * 5000 + (sequence - 30_000_000) * 5900)],
    ["two-second ledgers", (sequence) => start + sequence * 2000],
    ["a chain that slowed threefold", (sequence) => start + (sequence < 40_000_000 ? sequence * 2000 : 40_000_000 * 2000 + (sequence - 40_000_000) * 6000)],
    ["a chain that sped up threefold", (sequence) => start + (sequence < 40_000_000 ? sequence * 6000 : 40_000_000 * 6000 + (sequence - 40_000_000) * 2000)],
  ];
  for (const [name, timeOf] of chains) {
    const latest = 65_000_000;
    for (const back of [DAY, 30 * DAY, 400 * DAY, 1500 * DAY]) {
      const target = timeOf(latest) - back;
      const { seek, probes } = locate(timeOf, latest, target);
      assert.ok(seek.high.time >= target, `${name}: never before the target`);
      assert.ok(seek.high.time - target <= 10 * 60_000, `${name}, ${back / DAY} days back: within ten minutes (${(seek.high.time - target) / 1000}s)`);
      // Ledgers that kept one pace, or changed it as Stellar's have, take a handful of reads.
      assert.ok(probes <= (name.includes("threefold") ? 8 : 5), `${name}, ${back / DAY} days back: ${probes} reads`);
    }
  }
});

test("a target at or after the latest ledger needs no seek, and a bad bound cannot loop", () => {
  const high: LedgerPoint = { sequence: 1000, time: NOW };
  assert.equal(seekProbe({ low: null, high }, NOW), null);
  assert.equal(seekProbe({ low: null, high }, NOW - 5 * 60_000), null);
  assert.equal(seekProbe({ low: { sequence: 999, time: NOW - DAY }, high }, NOW - 3600_000), null, "adjacent bounds end the search");
  assert.equal(seekProbe({ low: null, high: { sequence: 2, time: NOW } }, NOW - DAY), null);
  // A target before the first ledger clamps to the earliest probe instead of going negative.
  assert.equal(seekProbe({ low: null, high }, NOW - 400 * DAY), 2);
  assert.equal(seekProbe({ low: null, high: { sequence: 65_000_000, time: NOW } }, NOW - DAY), 65_000_000 - DAY / 2000);
});

// ── Rows ────────────────────────────────────────────────────────────────────

const op = (fields: Record<string, unknown>) => ({ id: "282040464991182849", created_at: "2026-11-25T16:32:55Z", transaction_hash: "ab".repeat(32), transaction_successful: true, source_account: OTHER, transaction: { memo_type: "text", memo: "=invoice 7" }, ...fields });

test("a payment row keeps exact amounts and states the direction for the account", () => {
  const [incoming] = paymentRows(op({ type: "payment", from: OTHER, to: ME, amount: "0.0000001", asset_type: "native" }), ME);
  assert.deepEqual(incoming, {
    closedAt: "2026-11-25T16:32:55Z", ledger: "65667663", type: "payment", direction: "in", from: OTHER, to: ME, amount: "0.0000001", assetCode: "XLM", assetIssuer: "",
    sourceAmount: "", sourceAssetCode: "", sourceAssetIssuer: "", successful: true, memoType: "text", memo: "=invoice 7", transactionHash: "ab".repeat(32), operationId: "282040464991182849", sourceAccount: OTHER,
  });
  const issued = { asset_type: "credit_alphanum4", asset_code: "USDC", asset_issuer: OTHER };
  assert.equal(paymentRows(op({ type: "payment", from: ME, to: OTHER, amount: "922337203685.4775807", ...issued }), ME)[0].direction, "out");
  assert.equal(paymentRows(op({ type: "payment", from: ME, to: OTHER, amount: "922337203685.4775807", ...issued }), ME)[0].amount, "922337203685.4775807");
  assert.equal(paymentRows(op({ type: "payment", from: ME, to: ME, amount: "1.0000000", ...issued }), ME)[0].direction, "self");
  assert.equal(paymentRows(op({ type: "payment", from: OTHER, to: OTHER, amount: "1.0000000", ...issued }), ME)[0].direction, "other");
});

test("path payments carry what was spent and what was received", () => {
  const [row] = paymentRows(op({ type: "path_payment_strict_send", from: ME, to: OTHER, amount: "9.5000000", asset_type: "credit_alphanum4", asset_code: "USDC", asset_issuer: OTHER, source_amount: "100.0000000", source_asset_type: "native" }), ME);
  assert.deepEqual([row.amount, row.assetCode, row.assetIssuer, row.sourceAmount, row.sourceAssetCode, row.sourceAssetIssuer], ["9.5000000", "USDC", OTHER, "100.0000000", "XLM", ""]);
});

test("path statement rows leave disputed amounts blank while retaining exact independent facts", () => {
  const path = op({ type: "path_payment_strict_receive", from: ME, to: OTHER, amount: "9.5000000", asset_type: "native",
    source_amount: "100.0000001", send_amount: "100.0000000", source_asset_type: "native", source_max: "100.0000000" });
  const quantities = (record: Record<string, unknown>) => paymentRows(record, ME).map(row => [row.operationId, row.sourceAmount, row.amount]);
  assert.deepEqual(quantities(path), [[path.id, "", "9.5000000"]]);
  assert.deepEqual(quantities({ ...path, source_amount: undefined }), [[path.id, "100.0000000", "9.5000000"]]);
  const send = { ...path, type: "path_payment_strict_send", send_amount: undefined, destination_min: "9.5000001" };
  assert.deepEqual(quantities(send), [[path.id, "100.0000001", ""]]);
  assert.deepEqual(quantities({ ...send, transaction_successful: undefined }), [[path.id, "100.0000001", ""]]);
  assert.deepEqual(quantities({ ...send, transaction_successful: false, amount: "0.0000000" }), [[path.id, "100.0000001", ""]]);
  const [unqualified] = paymentRows({ ...path, source_amount: undefined, source_asset: `USDC:${OTHER}` }, ME);
  assert.deepEqual([unqualified.sourceAmount, unqualified.sourceAssetCode, unqualified.sourceAssetIssuer], ["", "", ""]);
});

test("account creation, merges and contract transfers", () => {
  const [created] = paymentRows(op({ type: "create_account", funder: OTHER, account: ME, starting_balance: "2.5000000" }), ME);
  assert.deepEqual([created.direction, created.from, created.to, created.amount, created.assetCode], ["in", OTHER, ME, "2.5000000", "XLM"]);
  // The merged balance is not on the operation, so the amount stays empty rather than guessed.
  const [merged] = paymentRows(op({ type: "account_merge", account: OTHER, into: ME }), ME);
  assert.deepEqual([merged.direction, merged.amount, merged.assetCode], ["in", "", "XLM"]);
  const moves = paymentRows(op({ type: "invoke_host_function", asset_balance_changes: [{ type: "transfer", from: ME, to: OTHER, amount: "5.0000000", asset_type: "native" }, { type: "transfer", from: OTHER, to: ME, amount: "4.9000000", asset_type: "credit_alphanum4", asset_code: "USDC", asset_issuer: OTHER }] }), ME);
  assert.deepEqual(moves.map((row) => [row.type, row.direction, row.amount, row.assetCode]), [["invoke_host_function:transfer", "out", "5.0000000", "XLM"], ["invoke_host_function:transfer", "in", "4.9000000", "USDC"]]);
  assert.deepEqual(paymentRows(null, ME), []);
  assert.deepEqual(paymentRows("text", ME), []);
});

test("statement files neutralise memos and keep amounts numeric", () => {
  const rows = paymentRows(op({ type: "payment", from: OTHER, to: ME, amount: "12.5000000", asset_type: "native" }), ME);
  const csv = toCsv({ columns: PAYMENT_COLUMNS, rows });
  const [header, line] = csv.slice(1).trimEnd().split("\r\n");
  assert.equal(header, "closed_at_utc,ledger,type,direction,from,to,amount,asset_code,asset_issuer,source_amount,source_asset_code,source_asset_issuer,memo_type,memo,transaction_hash,operation_id");
  assert.equal(line, `2026-11-25T16:32:55Z,65667663,payment,in,${OTHER},${ME},12.5000000,XLM,,,,,text,'=invoice 7,${"ab".repeat(32)},282040464991182849`);
  const operation = operationRow(op({ type: "manage_data", transaction_successful: false }))!;
  assert.equal(toCsv({ columns: OPERATION_STATEMENT_COLUMNS, rows: [operation] }).slice(1).trimEnd().split("\r\n")[1], `2026-11-25T16:32:55Z,65667663,manage_data,${OTHER},false,text,'=invoice 7,${"ab".repeat(32)},282040464991182849`);
  assert.equal(operationRow(null), null);
});

// ── Collection ──────────────────────────────────────────────────────────────

const GENESIS = Date.parse("2026-01-01T00:00:00Z");
const CLOSE = 6000;
const timeOf = (sequence: number) => GENESIS + sequence * CLOSE;
const iso = (time: number) => new Date(time).toISOString().replace(".000Z", "Z");
const idOf = (ledger: number) => (BigInt(ledger) * BigInt(4294967296) + BigInt(1)).toString();

/** A fake chain: the account has one payment every `every` ledgers up to `latest`. */
function chain({ latest, every, fail }: { latest: number; every: number; fail?: (path: string, call: number) => unknown }) {
  const paths: string[] = [];
  const waits: number[] = [];
  const source: StatementSource = {
    gap: 250,
    retryAfter: (error, attempt) => ((error as { status?: number }).status === 429 ? 1000 * (attempt + 1) : null),
    wait: async (ms, signal) => {
      signal.throwIfAborted();
      waits.push(ms);
    },
    read: async (path) => {
      paths.push(path);
      const failure = fail?.(path, paths.length);
      if (failure) throw failure;
      if (path === "/ledgers?order=desc&limit=1") return { _embedded: { records: [{ sequence: latest, closed_at: iso(timeOf(latest)) }] } };
      const ledger = /^\/ledgers\/(\d+)$/.exec(path);
      if (ledger) return { sequence: Number(ledger[1]), closed_at: iso(timeOf(Number(ledger[1]))) };
      const url = new URL("http://x" + path);
      const before = url.searchParams.get("cursor") ? BigInt(url.searchParams.get("cursor")!) : null;
      const records = [];
      for (let sequence = latest - (latest % every); sequence > 0 && records.length < STATEMENT_PAGE; sequence -= every) {
        if (before !== null && BigInt(idOf(sequence)) >= before) continue;
        records.push({ id: idOf(sequence), paging_token: idOf(sequence), created_at: iso(timeOf(sequence)), type: "payment", from: OTHER, to: ME, amount: "1.0000000", asset_type: "native" });
      }
      return { _embedded: { records } };
    },
  };
  return { source, paths, waits };
}
const period = (from: string, to: string) => statementPeriod(from, to, Date.parse("2027-01-01T00:00:00Z")) as StatementPeriod;
const times = (records: unknown[]) => records.map((record) => Date.parse((record as { created_at: string }).created_at));
const collect = (source: StatementSource, range: StatementPeriod, signal = new AbortController().signal, kind: "payments" | "operations" = "payments") => collectStatement({ account: ME, kind, period: range, source, signal });

test("a period inside history is located first, then read newest first until its start", async () => {
  // One payment every 100 ledgers (10 minutes); 200 days of history.
  const latest = (200 * DAY) / CLOSE;
  const { source, paths } = chain({ latest, every: 100 });
  const range = period("2026-03-01", "2026-03-02");
  const result = await collect(source, range);
  assert.equal(result.stopped, null);
  assert.equal(result.records.length, 2 * 144, "one record every ten minutes for two days");
  assert.ok(times(result.records).every((time) => time >= range.start && time < range.end));
  assert.deepEqual(times(result.records), [...times(result.records)].sort((a, b) => b - a), "newest first");
  // It did not read the months between now and the period.
  const pages = paths.filter((path) => path.startsWith("/accounts/"));
  assert.equal(pages.length, 2);
  assert.match(pages[0], /^\/accounts\/GALAXY[A-Z0-9]+\/payments\?limit=200&order=desc&join=transactions&cursor=\d+$/);
  assert.ok(paths.filter((path) => path.startsWith("/ledgers/")).length <= 4);
  assert.equal(result.requests, paths.length);
});

test("a period that reaches today starts from the newest record without a seek", async () => {
  const latest = (30 * DAY) / CLOSE;
  const { source, paths } = chain({ latest, every: 1000 });
  const result = await collect(source, period("2026-01-25", "2026-02-15"));
  assert.equal(result.stopped, null);
  assert.deepEqual(paths.filter((path) => path.startsWith("/ledgers/")), []);
  assert.ok(!paths.find((path) => path.startsWith("/accounts/"))!.includes("cursor="));
  assert.ok(result.records.length > 0 && times(result.records).every((time) => time >= Date.parse("2026-01-25T00:00:00Z")));
});

test("the end of legacy account history returns the records with coverage unconfirmed", async () => {
  const { source } = chain({ latest: 5000, every: 500 });
  const result = await collect(source, period("2026-01-01", "2026-01-31"));
  assert.equal(result.stopped, null);
  assert.equal(result.records.length, 10);
  assert.equal(result.coverage, "unconfirmed", "legacy responses return the records without a coverage claim");
});

test("a period with no records and no coverage is empty and unconfirmed", async () => {
  const latest = (200 * DAY) / CLOSE;
  const { source } = chain({ latest, every: latest + 1 });
  const result = await collect(source, period("2026-03-01", "2026-03-31"));
  assert.deepEqual([result.stopped, result.records.length, result.reached], [null, 0, null]);
  assert.equal(result.coverage, "unconfirmed");
  assert.equal(result.coveredPeriod, null);
});

test("a short page with explicit continuation is followed and partial coverage is retained", async () => {
  const { source, paths } = chain({ latest: 100, every: 10 });
  const read = source.read;
  source.read = async (path, signal) => {
    const page = await read(path, signal);
    if (!path.startsWith("/accounts/")) return page;
    const records = (page as { _embedded: { records: unknown[] } })._embedded.records.slice(0, 1);
    return { _embedded: { records }, has_more: !path.includes("cursor="), coverage: { complete: path.includes("cursor="), minimum_ledger: 3, valid_through: 100 } };
  };
  const result = await collect(source, period("2026-01-01", "2026-01-01"));
  assert.deepEqual(times(result.records), [timeOf(100), timeOf(90)]);
  assert.match(paths.at(-1)!, new RegExp(`&cursor=${idOf(100)}$`));
  assert.equal(result.stopped, null);
  assert.equal(result.coverage, "partial");
  assert.equal(result.coveredPeriod, null);
  assert.match(statementCoverageNotes(result).join(" "), /Coverage: Partial.*Covered UTC interval: unconfirmed.*Observed record timestamps:/);
});

test("embedded pagination and archive gaps cannot be hidden by complete top-level coverage", async () => {
  const { source, paths } = chain({ latest: 100, every: 10 });
  const read = source.read;
  source.read = async (path, signal) => {
    const page = await read(path, signal);
    if (!path.startsWith("/accounts/")) return page;
    const records = (page as { _embedded: { records: unknown[] } })._embedded.records.slice(0, 1);
    const first = !path.includes("cursor=");
    return {
      coverage: { complete: true, minimum_ledger: 1, valid_through: 100 },
      _embedded: { records, has_more: first, ...(first && { coverage: { complete: false } }) },
    };
  };
  const result = await collect(source, period("2026-01-01", "2026-01-01"));
  assert.deepEqual(times(result.records), [timeOf(100), timeOf(90)]);
  assert.match(paths.at(-1)!, new RegExp(`&cursor=${idOf(100)}$`));
  assert.equal(result.coverage, "partial");
});

test("a next link can continue a short legacy page, and an explicit end takes precedence", async () => {
  const { source, paths } = chain({ latest: 100, every: 10 });
  const read = source.read;
  source.read = async (path, signal) => {
    const page = await read(path, signal);
    if (!path.startsWith("/accounts/")) return page;
    // Only the exact cursor from a link may enter the next request. The destination and filters are fixed.
    const continued = path.includes("cursor=");
    const records = (page as { _embedded: { records: unknown[] } })._embedded.records.slice(0, 1);
    return { _embedded: { records }, has_more: continued ? false : undefined,
      _links: { next: { href: `https://untrusted.invalid/wrong?order=asc&cursor=${idOf(continued ? 90 : 100)}` } } };
  };
  const result = await collect(source, period("2026-01-01", "2026-01-01"));
  assert.equal(result.records.length, 2);
  assert.equal(result.coverage, "unconfirmed");
  assert.match(paths.at(-1)!, new RegExp(`^/accounts/${ME}/payments\\?limit=200&order=desc&join=transactions&cursor=${idOf(100)}$`));
});

test("a continuing page with no usable cursor ends partial and preserves earlier rows", async () => {
  const { source, paths } = chain({ latest: 100, every: 10 });
  const read = source.read;
  source.read = async (path, signal) => {
    const page = await read(path, signal);
    if (!path.startsWith("/accounts/")) return page;
    const records = (page as { _embedded: { records: object[] } })._embedded.records.slice(0, 1);
    return { _embedded: { records: path.includes("cursor=") ? [] : records }, has_more: true };
  };
  const result = await collect(source, period("2026-01-01", "2026-01-01"));
  assert.equal(result.records.length, 1);
  assert.equal(result.stopped, "error");
  assert.equal(result.coverage, "partial");
  assert.match(result.reason!, /paging cursor/);
  assert.equal(paths.length, 3);
});

test("a repeated cursor cannot add duplicate rows or keep paging", async () => {
  const { source } = chain({ latest: 100, every: 10 });
  const read = source.read;
  source.read = async (path, signal) => {
    const page = await read(path.split("&cursor=")[0], signal);
    return path.startsWith("/accounts/") ? { _embedded: { records: (page as { _embedded: { records: unknown[] } })._embedded.records.slice(0, 1) }, has_more: true } : page;
  };
  const result = await collect(source, period("2026-01-01", "2026-01-01"));
  assert.equal(result.records.length, 1);
  assert.equal(result.requests, 3);
  assert.equal(result.coverage, "partial");
  assert.match(result.reason!, /paging cursor/);
});

test("crossing the lower boundary does not accept a misordered page", async () => {
  const latest = (2 * DAY) / CLOSE;
  const { source } = chain({ latest, every: latest + 1 });
  const read = source.read;
  source.read = async (path, signal) => path.startsWith("/accounts/") ? {
    _embedded: { records: [latest - 1, 10, latest - 2].map((ledger) => ({ id: idOf(ledger), created_at: iso(timeOf(ledger)) })) },
    has_more: false, coverage: { complete: true, minimum_ledger: 3, valid_through: latest },
  } : read(path, signal);
  const result = await collect(source, period("2026-01-02", "2026-01-02"));
  assert.equal(result.coverage, "partial");
  assert.match(result.reason!, /not ordered newest first/);
  assert.deepEqual(times(result.records), [timeOf(latest - 1)]);
});

test("verified ledger bounds establish complete and partial UTC intervals, including an empty history", async () => {
  const latest = (20 * DAY) / CLOSE;
  const minimumLedger = (5 * DAY) / CLOSE;
  const { source } = chain({ latest, every: latest + 1 });
  const read = source.read;
  source.read = async (path, signal) => {
    const page = await read(path, signal);
    return path.startsWith("/accounts/") ? { ...page as object, has_more: false, coverage: { complete: true, minimum_ledger: minimumLedger, valid_through: latest } } : page;
  };
  const covered = period("2026-01-07", "2026-01-08");
  const complete = await collect(source, covered);
  assert.equal(complete.coverage, "complete");
  assert.deepEqual(complete.coveredPeriod, covered);
  assert.equal(complete.records.length, 0);

  const lowerGap = await collect(source, period("2026-01-04", "2026-01-08"));
  assert.equal(lowerGap.coverage, "partial");
  assert.deepEqual(lowerGap.coveredPeriod, { start: timeOf(minimumLedger), end: covered.end });

  const upperGap = await collect(source, period("2026-01-07", "2026-01-21"));
  assert.equal(upperGap.coverage, "partial");
  assert.deepEqual(upperGap.coveredPeriod, { start: covered.start, end: timeOf(latest) + 1 });
});

const missingLedger = (6.5 * DAY) / CLOSE;
const partialCoverageMarkers = {
  truncation: { truncated: true },
  "missing ledgers": { missing_ranges: [{ from_ledger: missingLedger, to_ledger: missingLedger }] },
};

for (const [marker, coverageFields] of Object.entries(partialCoverageMarkers)) {
  test(`a statement retains the returned records and reports provider ${marker} despite complete bounds`, async () => {
    const latest = (20 * DAY) / CLOSE;
    const { source } = chain({ latest, every: DAY / CLOSE });
    const read = source.read;
    source.read = async (path, signal) => {
      const page = await read(path, signal);
      return path.startsWith("/accounts/") ? {
        ...page as object,
        has_more: false,
        coverage: { complete: true, minimum_ledger: 1, valid_through: latest, ...coverageFields },
      } : page;
    };

    const range = period("2026-01-07", "2026-01-08");
    const result = await collect(source, range);
    assert.deepEqual(times(result.records), [range.start + DAY, range.start]);
    assert.equal(result.stopped, null);
    assert.equal(result.coverage, "partial");
    assert.equal(result.coveredPeriod, null);
    assert.match(statementTruncation(result)!, /Orion reported incomplete history/);
    assert.deepEqual(statementCoverageNotes(result).slice(0, 2), ["Coverage: Partial", "Covered UTC interval: unconfirmed"]);
  });
}

test("the cap stops a busy period and says how far it got", async () => {
  // A payment in every ledger: 14,400 a day.
  const latest = (20 * DAY) / CLOSE;
  const { source, paths } = chain({ latest, every: 1 });
  const range = period("2026-01-05", "2026-01-10");
  const result = await collect(source, range);
  assert.equal(result.stopped, "cap");
  assert.equal(paths.filter((path) => path.startsWith("/accounts/")).length, STATEMENT_RECORD_CAP / STATEMENT_PAGE);
  assert.ok(result.records.length <= STATEMENT_RECORD_CAP && result.records.length > STATEMENT_RECORD_CAP - STATEMENT_PAGE);
  assert.ok(Date.parse(result.reached!) > range.start, "it did not reach the start of the period");
  assert.equal(result.coverage, "partial");
  assert.match(statementTruncation(result)!, /browser limit of 25 pages \(up to 5,000 records\)/);
});

test("a busy history continues in a second bounded CSV part without rereading or dropping rows", async () => {
  const latest = STATEMENT_RECORD_CAP + STATEMENT_PAGE + 1;
  const { source, paths } = chain({ latest, every: 1 });
  const range = period("2016-01-31", "2026-01-31");
  const first = await collect(source, range);
  assert.equal(first.records.length, STATEMENT_RECORD_CAP);
  assert.equal(first.part, 1);
  assert.ok(first.continuation);

  const requestsBefore = paths.length;
  const readOlder = (account: string) => collectStatement({
    account, kind: "payments", period: range, source, signal: new AbortController().signal,
    continuation: first.continuation,
  });
  const wrongAccount = await readOlder(OTHER);
  assert.equal(wrongAccount.stopped, "error");
  assert.equal(paths.length, requestsBefore);

  const older = await readOlder(ME);
  assert.match(paths[requestsBefore], new RegExp(`&cursor=${idOf(latest - STATEMENT_RECORD_CAP + 1)}$`));
  assert.equal(older.part, 2);
  assert.equal(older.stopped, null);
  assert.equal(older.continuation, undefined);
  assert.equal(older.coverage, "unconfirmed");
  assert.deepEqual(times([...first.records, ...older.records]), Array.from({ length: latest }, (_, i) => timeOf(latest - i)));
  assert.match(statementCoverageNotes(older).join(" "), /Part 2.*all parts/);
});

test("cancelling stops at once and reports it", async () => {
  const controller = new AbortController();
  const { source, paths } = chain({ latest: (20 * DAY) / CLOSE, every: 1, fail: (path, call) => (call === 4 ? (controller.abort(), null) : null) });
  const result = await collect(source, period("2026-01-05", "2026-01-10"), controller.signal);
  assert.equal(result.stopped, "cancelled");
  assert.ok(paths.length <= 5);
});

test("a rate limit is waited out and the read retried", async () => {
  let limited = 0;
  const { source, waits } = chain({ latest: 5000, every: 500, fail: (path) => (path.startsWith("/accounts/") && limited++ < 2 ? Object.assign(new Error("Too many requests."), { status: 429 }) : null) });
  const result = await collect(source, period("2026-01-01", "2026-01-31"));
  assert.equal(result.stopped, null);
  assert.equal(result.records.length, 10);
  assert.ok(waits.includes(1000) && waits.includes(2000), "waited as the API asked");
});

test("a failure that persists returns what was read, marked incomplete", async () => {
  const latest = (20 * DAY) / CLOSE;
  let pages = 0;
  const { source } = chain({ latest, every: 10, fail: (path) => (path.startsWith("/accounts/") && ++pages > 2 ? new Error("Data is temporarily unavailable (502). Please try again.") : null) });
  const range = period("2026-01-05", "2026-01-12");
  const result = await collect(source, range);
  assert.equal(result.stopped, "error");
  assert.equal(result.reason, "Data is temporarily unavailable (502). Please try again.");
  // Two pages were read; the first opens with a few records from just after the period.
  assert.ok(result.records.length <= 2 * STATEMENT_PAGE && result.records.length > 2 * STATEMENT_PAGE - 10, String(result.records.length));
  assert.equal(result.coverage, "partial");
  assert.match(statementTruncation(result)!, /stopped by an error \(Data is temporarily unavailable \(502\)\. Please try again\.\)\./);
});

test("requests are spaced, never a burst", async () => {
  const { source, waits, paths } = chain({ latest: (20 * DAY) / CLOSE, every: 10 });
  await collect(source, period("2026-01-05", "2026-01-06"));
  assert.equal(waits.filter((ms) => ms === 250).length, paths.length - 1);
});

test("a malformed page ends the statement as an error, not as complete", async () => {
  const source: StatementSource = { gap: 0, retryAfter: () => null, wait: async () => {}, read: async (path) => (path.startsWith("/ledgers") ? { _embedded: { records: [] } } : { unexpected: true }) };
  const malformed = await collect(source, period("2026-01-05", "2026-01-06"));
  assert.equal(malformed.stopped, "error");
  assert.equal(malformed.coverage, "partial");
  assert.equal(malformed.reason, "The response did not have the expected fields.");
  const undated: StatementSource = { ...source, read: async (path) => (path.startsWith("/ledgers") ? {} : { _embedded: { records: [{ id: "1" }] } }) };
  assert.equal((await collect(undated, period("2026-01-05", "2026-01-06"))).reason, "A record came without a close time.");
});

test("operations include failed ones; payments do not ask for them", async () => {
  const { source, paths } = chain({ latest: 5000, every: 500 });
  await collect(source, period("2026-01-01", "2026-01-31"), undefined, "operations");
  assert.match(paths.at(-1)!, /^\/accounts\/[A-Z0-9]+\/operations\?limit=200&order=desc&join=transactions&include_failed=true$/);
});

function statementPaymentPages(fields: Record<string, unknown>) {
  const record = (ledger: number, amount: string) => op({
    id: idOf(ledger), paging_token: idOf(ledger), created_at: iso(timeOf(ledger)),
    type: "payment", transaction_successful: undefined, from: OTHER, to: ME, amount, asset_type: "native",
  });
  const earlier = [record(100, "1.0000001"), record(95, "2.0000001")];
  const disputed = { ...record(90, "42.0000001"), ...fields };
  const later = record(85, "3.0000001");
  const { source, paths } = chain({ latest: 101, every: 1 });
  const read = source.read;
  source.read = async (path, signal) => {
    if (!path.startsWith("/accounts/")) return read(path, signal);
    paths.push(path);
    const continued = path.includes("&cursor=");
    return {
      _embedded: { records: continued ? [earlier[1], disputed, later] : [earlier[0]] },
      has_more: !continued,
      coverage: { complete: true, minimum_ledger: 1, valid_through: 101 },
    };
  };
  return { source, paths, earlier, disputed, later, range: { start: timeOf(1), end: timeOf(101) } };
}

test("a failed or contradictory payment outcome stops the statement and preserves its verified prefix", async () => {
  for (const outcome of [
    { transaction_successful: false },
    { transaction: { successful: false } },
    { transaction_successful: true, transaction: { successful: false } },
    { transaction_successful: false, transaction: { successful: true } },
  ]) {
    const { source, paths, earlier, range } = statementPaymentPages(outcome);
    const result = await collect(source, range);
    assert.equal(result.stopped, "error");
    assert.equal(result.coverage, "partial");
    assert.match(result.reason!, /payment.*failed or inconsistent transaction outcome/i);
    assert.deepEqual(result.records, earlier);
    assert.equal(result.reached, earlier.at(-1)!.created_at);
    assert.equal(result.coveredPeriod, null);
    assert.equal(paths.length, 3);
    const csv = toCsv({ columns: PAYMENT_COLUMNS, rows: result.records.flatMap(record => paymentRows(record, ME)) });
    assert.match(csv, /2\.0000001/);
    assert.doesNotMatch(csv, /42\.0000001|3\.0000001/);
  }
});

test("failed records outside the selected period do not reduce statement coverage", async () => {
  const after = statementPaymentPages({ transaction_successful: false });
  const recent = await collect(after.source, { start: timeOf(91), end: timeOf(101) });
  assert.equal(recent.coverage, "complete");
  assert.deepEqual(recent.records, after.earlier);

  const before = statementPaymentPages({ transaction_successful: false });
  const earlier = await collect(before.source, { start: timeOf(1), end: timeOf(89) });
  assert.equal(earlier.coverage, "complete");
  assert.deepEqual(earlier.records, [before.later]);
});

test("legacy payments keep missing outcomes and the operations statement retains failed evidence", async () => {
  const legacy = statementPaymentPages({});
  const payments = await collect(legacy.source, legacy.range);
  assert.equal(payments.coverage, "complete");
  assert.deepEqual(payments.records, [...legacy.earlier, legacy.disputed, legacy.later]);
  assert.equal(paymentRows(legacy.disputed, ME)[0].successful, null);

  const failed = statementPaymentPages({ transaction_successful: false, transaction: { successful: false } });
  const operations = await collect(failed.source, failed.range, undefined, "operations");
  assert.equal(operations.coverage, "complete");
  assert.deepEqual(operations.records, [...failed.earlier, failed.disputed, failed.later]);
  const operation = operationRow(operations.records[2])!;
  assert.equal(operation.successful, false);
  assert.match(toCsv({ columns: OPERATION_STATEMENT_COLUMNS, rows: [operation] }), /,false,/);
});

test("a foreign classic payment stops the statement and preserves its verified prefix", async () => {
  const { source, paths, earlier, range } = statementPaymentPages({ to: THIRD });
  const result = await collect(source, range);

  assert.equal(result.stopped, "error");
  assert.equal(result.coverage, "partial");
  assert.match(result.reason!, /payments outside this account/);
  assert.deepEqual(result.records, earlier);
  assert.equal(result.reached, earlier.at(-1)!.created_at);
  assert.equal(result.coveredPeriod, null);
  assert.equal(paths.length, 3);

  const csv = toCsv({
    columns: PAYMENT_COLUMNS,
    rows: result.records.flatMap(record => paymentRows(record, ME)),
    notes: statementCoverageNotes(result),
  });
  assert.match(csv, /Coverage: Partial/);
  assert.match(csv, /2\.0000001/);
  assert.doesNotMatch(csv, /42\.0000001|3\.0000001|,payment,other,/);
});

test("an out-of-period foreign payment cannot certify a statement boundary or advance its scan", async () => {
  for (const [start, end, recordsKept] of [[91, 101, 2], [1, 89, 0]]) {
    const { source, paths, earlier } = statementPaymentPages({ to: THIRD });
    const result = await collect(source, { start: timeOf(start), end: timeOf(end) });

    assert.equal(result.coverage, "partial");
    assert.equal(result.stopped, "error");
    assert.deepEqual(result.records, earlier.slice(0, recordsKept));
    assert.equal(result.reached, earlier.at(-1)!.created_at);
    assert.equal(result.coveredPeriod, null);
    assert.equal(paths.length, 3);
  }
});

test("statement membership keeps sponsor-only, legacy and nonclassic payment evidence", async () => {
  const sponsor = statementPaymentPages({
    type: "create_account", funder: OTHER, account: THIRD, sponsor: ME, starting_balance: "0.0000001",
    from: undefined, to: undefined,
  });
  const sponsored = await collect(sponsor.source, sponsor.range);
  assert.equal(sponsored.coverage, "complete");
  assert.deepEqual(sponsored.records, [...sponsor.earlier, sponsor.disputed, sponsor.later]);
  assert.equal(statementPaymentRows(sponsored.records[2], ME)[0].direction, "other");

  const legacy = statementPaymentPages({ source_account: undefined, transaction: undefined });
  const legacyResult = await collect(legacy.source, legacy.range);
  assert.equal(legacyResult.coverage, "complete");
  assert.deepEqual(legacyResult.records, [...legacy.earlier, legacy.disputed, legacy.later]);
  assert.equal(paymentRows(legacy.disputed, ME)[0].successful, null);

  const nonclassic = statementPaymentPages({ type: "invoke_host_function", to: THIRD });
  const nonclassicResult = await collect(nonclassic.source, nonclassic.range);
  assert.equal(nonclassicResult.coverage, "complete");
  assert.deepEqual(nonclassicResult.records, [...nonclassic.earlier, nonclassic.disputed, nonclassic.later]);

  const operations = statementPaymentPages({ type: "invoke_host_function", to: THIRD });
  const operationsResult = await collect(operations.source, operations.range, undefined, "operations");
  assert.equal(operationsResult.coverage, "complete");
  assert.deepEqual(operationsResult.records, [...operations.earlier, operations.disputed, operations.later]);
});

test("collected muxed payments export canonical direction and preserve recorded endpoints", async () => {
  const ownerBytes = StrKey.decodeEd25519PublicKey(ME);
  const muxedOwner = StrKey.encodeMed25519PublicKey(Buffer.concat([ownerBytes, Buffer.alloc(8, 1)]));
  const sameOwner = StrKey.encodeMed25519PublicKey(Buffer.concat([ownerBytes, Buffer.alloc(8, 2)]));
  for (const [from, to, expected] of [
    [OTHER, muxedOwner, "in"],
    [muxedOwner, OTHER, "out"],
    [muxedOwner, sameOwner, "self"],
  ]) {
    const { source, range, disputed } = statementPaymentPages({ from, to, source_account: undefined });
    const result = await collect(source, range);

    assert.equal(result.coverage, "complete");
    const [row] = statementPaymentRows(result.records[2], ME);
    assert.deepEqual([row.operationId, row.direction, row.from, row.to], [disputed.id, expected, from, to]);
    assert.match(toCsv({ columns: PAYMENT_COLUMNS, rows: [row] }), new RegExp(`,payment,${expected},${from},${to},`));
  }
});

test("a foreign joined transaction cannot supply statement memos or veto an independently admitted payment", async () => {
  const parent = "ab".repeat(32), foreign = "cd".repeat(32);
  const memo = { memo_type: "text", memo: "foreign memo", successful: false };
  for (const transaction of [
    { ...memo, hash: foreign },
    { ...memo, hash: foreign, fee_bump_transaction: { hash: foreign }, inner_transaction: { hash: parent } },
    { ...memo, id: foreign, hash: parent },
    { ...memo, hash: parent, fee_bump_transaction: { hash: foreign } },
    { ...memo, hash: "unavailable" },
    { ...memo, inner_transaction: { hash: parent } },
  ]) {
    const fixture = statementPaymentPages({ transaction_hash: parent, transaction });
    const result = await collect(fixture.source, fixture.range);
    assert.equal(result.coverage, "complete");
    assert.deepEqual(result.records, [...fixture.earlier, fixture.disputed, fixture.later]);
    const [payment] = statementPaymentRows(result.records[2], ME);
    assert.deepEqual([payment.amount, payment.memoType, payment.memo, payment.successful], ["42.0000001", "", "", null]);

    const operations = statementPaymentPages({ transaction_hash: parent, transaction });
    const all = await collect(operations.source, operations.range, undefined, "operations");
    assert.equal(all.coverage, "complete");
    assert.deepEqual(all.records, [...operations.earlier, operations.disputed, operations.later]);
    assert.deepEqual([operationRow(all.records[2])!.memoType, operationRow(all.records[2])!.memo], ["", ""]);
  }
});

test("statement joined memos keep canonical fee bumps and legacy omitted witnesses", async () => {
  const parent = "ab".repeat(32);
  const memo = { memo_type: "text", memo: "recorded memo" };
  const feeBump = { id: parent, hash: parent, fee_bump_transaction: { hash: parent }, inner_transaction: { hash: "cd".repeat(32) } };
  for (const transaction of [
    { ...memo, successful: true },
    { ...memo, ...feeBump, successful: true },
    { ...memo, id: parent },
  ]) {
    const fixture = statementPaymentPages({ transaction_hash: parent.toUpperCase(), transaction });
    const result = await collect(fixture.source, fixture.range);
    assert.equal(result.coverage, "complete");
    assert.equal(statementPaymentRows(result.records[2], ME)[0].memo, memo.memo);
    assert.equal(statementPaymentRows(result.records[2], ME)[0].successful, null);
    assert.equal(operationRow(result.records[2])!.memo, memo.memo);
  }

  for (const fixture of [
    statementPaymentPages({ transaction_hash: parent, transaction: { ...feeBump, successful: false } }),
    statementPaymentPages({ transaction_hash: parent, transaction_successful: false, transaction: { hash: "cd".repeat(32), successful: true } }),
  ]) {
    const result = await collect(fixture.source, fixture.range);
    assert.equal(result.coverage, "partial");
    assert.deepEqual(result.records, fixture.earlier);
  }
});

test("statement projects only exact account-scoped Soroban movements and keeps operation coverage", async () => {
  const muxedOwner = StrKey.encodeMed25519PublicKey(Buffer.concat([StrKey.decodeEd25519PublicKey(ME), Buffer.alloc(8, 1)]));
  const transfer = { type: "transfer", from: muxedOwner, to: OTHER, amount: "19.2352889", asset_type: "native" };
  const mint = { type: "mint", from: THIRD, to: ME, amount: "0.0000001", asset_type: "native" };
  const burn = { type: "burn", from: ME, to: THIRD, amount: "2.5000000", asset_type: "credit_alphanum4", asset_code: "USDC", asset_issuer: OTHER };
  const clawback = { type: "clawback", from: muxedOwner, to: THIRD, amount: "1.1000000", asset_type: "native" };
  const muxedContract = StrKey.encodeMuxedContract(Buffer.alloc(40, 1));
  const incoming = { ...transfer, from: muxedContract, to: ME, amount: "2.0000000" };
  const foreign = [
    { ...transfer, from: THIRD, amount: "2.3620938" },
    { ...mint, from: ME, to: THIRD },
    { ...burn, from: THIRD, to: ME },
    { ...clawback, from: undefined, to: ME },
  ];
  const fixture = statementPaymentPages({
    type: "invoke_host_function", asset_balance_changes: [
      transfer, ...foreign, mint, burn, clawback, incoming,
      { ...transfer, to: undefined }, { ...transfer, to: "not-an-address" }, { ...transfer, amount: "-1.0000000" },
      { ...transfer, asset: "USDC:" + OTHER }, { ...transfer, type: "unknown" },
    ],
  });
  const result = await collect(fixture.source, fixture.range);
  assert.equal(result.coverage, "complete");
  assert.deepEqual(result.records, [...fixture.earlier, fixture.disputed, fixture.later]);
  const rows = statementPaymentRows(result.records[2], ME);
  assert.deepEqual(rows.map(row => [row.type, row.direction, row.from, row.to, row.amount, row.assetCode, row.assetIssuer]), [
    ["invoke_host_function:transfer", "out", muxedOwner, OTHER, "19.2352889", "XLM", ""],
    ["invoke_host_function:mint", "in", "", ME, "0.0000001", "XLM", ""],
    ["invoke_host_function:burn", "out", ME, "", "2.5000000", "USDC", OTHER],
    ["invoke_host_function:clawback", "out", muxedOwner, "", "1.1000000", "XLM", ""],
    ["invoke_host_function:transfer", "in", muxedContract, ME, "2.0000000", "XLM", ""],
  ]);

  const unrelated = statementPaymentPages({
    type: "invoke_host_function", asset_balance_changes: foreign,
  });
  const noMovements = await collect(unrelated.source, unrelated.range);
  assert.equal(noMovements.coverage, "complete");
  assert.deepEqual(noMovements.records, [...unrelated.earlier, unrelated.disputed, unrelated.later]);
  assert.deepEqual(statementPaymentRows(noMovements.records[2], ME), []);
  assert.deepEqual(statementPaymentRows({ ...unrelated.disputed, asset_balance_changes: undefined }, ME), []);
});

test("the operations statement rejects foreign classic and manage-data scope before scan advancement", async () => {
  for (const row of [
    { to: THIRD },
    { type: "manage_data", from: undefined, to: undefined, name: "example", value: "YQ==" },
  ]) {
    const fixture = statementPaymentPages(row);
    const result = await collect(fixture.source, fixture.range, undefined, "operations");
    assert.equal(result.coverage, "partial");
    assert.equal(result.stopped, "error");
    assert.match(result.reason!, /operations outside this account/);
    assert.deepEqual(result.records, fixture.earlier);
    assert.equal(result.reached, fixture.earlier.at(-1)!.created_at);
    assert.equal(result.coveredPeriod, null);
    const csv = toCsv({
      columns: OPERATION_STATEMENT_COLUMNS,
      rows: result.records.map(operationRow).filter(row => row !== null),
    });
    assert.match(csv, new RegExp(fixture.earlier[1].id));
    assert.ok(!csv.includes(fixture.disputed.id));
  }

  const sponsored = statementPaymentPages({ type: "manage_data", name: "example", sponsor: ME });
  const result = await collect(sponsored.source, sponsored.range, undefined, "operations");
  assert.equal(result.coverage, "complete");
  assert.deepEqual(result.records, [...sponsored.earlier, sponsored.disputed, sponsored.later]);
  assert.equal(operationRow(result.records[2])!.sourceAccount, OTHER);
});

test("a foreign operations row outside the selected period cannot certify the lower boundary", async () => {
  const fixture = statementPaymentPages({ type: "manage_data", name: "example", to: undefined });
  const result = await collect(fixture.source, { start: timeOf(91), end: timeOf(101) }, undefined, "operations");
  assert.equal(result.coverage, "partial");
  assert.deepEqual(result.records, fixture.earlier);
  assert.equal(result.reached, fixture.earlier.at(-1)!.created_at);
  assert.equal(result.coveredPeriod, null);
});

test("the operations statement withholds only a same-parent contradictory outcome", async () => {
  const parent = "ab".repeat(32);
  for (const { row, transaction, expected } of [
    { row: true, transaction: { hash: parent, successful: false }, expected: null },
    { row: false, transaction: { hash: parent, successful: true }, expected: null },
    { row: false, transaction: { hash: parent, successful: false }, expected: false },
    { row: undefined, transaction: { hash: parent, successful: true }, expected: null },
    { row: true, transaction: { hash: "cd".repeat(32), successful: false }, expected: true },
    { row: true, transaction: { successful: false }, expected: true },
  ]) {
    const fixture = statementPaymentPages({ transaction_hash: parent, transaction_successful: row, transaction });
    const result = await collect(fixture.source, fixture.range, undefined, "operations");
    assert.equal(result.coverage, "complete");
    assert.deepEqual(result.records, [...fixture.earlier, fixture.disputed, fixture.later]);
    assert.equal(operationRow(result.records[2])!.successful, expected);
  }
});

test("a statement stops before a mismatched operation cursor can skip an eligible row", async () => {
  for (const kind of ["payments", "operations"] as const) {
    const rows = [100, 95, 90].map(ledger => op({
      id: idOf(ledger), paging_token: idOf(ledger), created_at: iso(timeOf(ledger)),
      type: "payment", from: OTHER, to: ME, amount: "1.0000000", asset_type: "native",
    }));
    for (const contradictory of [true, false]) {
      const { source } = chain({ latest: 101, every: 1 });
      const read = source.read;
      const cursors: (string | null)[] = [];
      source.read = async (path, signal) => {
        if (!path.startsWith("/accounts/")) return read(path, signal);
        const cursor = new URL(path, "http://localhost").searchParams.get("cursor");
        cursors.push(cursor);
        const head = [rows[0], { ...rows[1], paging_token: contradictory ? idOf(85) : rows[1].id }];
        return {
          _embedded: { records: cursor ? rows.filter(row => BigInt(row.id) < BigInt(cursor)) : head },
          has_more: cursor === null,
          coverage: { complete: true, minimum_ledger: 1, valid_through: 101 },
        };
      };
      const result = await collect(source, { start: timeOf(1), end: timeOf(101) }, undefined, kind);

      assert.equal(result.coverage, contradictory ? "partial" : "complete");
      assert.equal(result.stopped, contradictory ? "error" : null);
      assert.deepEqual(result.records, contradictory ? [rows[0]] : rows);
      assert.equal(result.reached, (contradictory ? rows[0] : rows[2]).created_at);
      assert.deepEqual(cursors, contradictory ? [null] : [null, rows[1].id]);
      if (contradictory) {
        assert.match(result.reason!, /paging cursor does not match the operation identity/i);
        assert.equal(result.coveredPeriod, null);
      }
    }
  }
});

test("statement identity admission keeps older omitted fields and unmodified padded ids", async () => {
  for (const fields of [
    { paging_token: undefined },
    { paging_token: null },
    { id: undefined },
    { id: "000" + idOf(90) },
  ]) {
    const fixture = statementPaymentPages(fields);
    const result = await collect(fixture.source, fixture.range, undefined, "operations");

    assert.equal(result.coverage, "complete");
    assert.deepEqual(result.records, [...fixture.earlier, fixture.disputed, fixture.later]);
    assert.equal(operationRow(result.records[2])!.operationId, fixture.disputed.id ?? "");
  }
});

test("a complete statement has no truncation note", () => {
  assert.equal(statementTruncation({ coverage: "complete", stopped: null }), undefined);
  assert.match(statementTruncation({ coverage: "partial", stopped: "error", reason: "x" })!, /stopped by an error \(x\)/);
});
