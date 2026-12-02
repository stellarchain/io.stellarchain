import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { runInNewContext } from "node:vm";
import { ledgerCapacity } from "../src/lib/ledger-capacity";
import { toLedger } from "../src/lib/stellar";
import type { Ledger, Transaction } from "../src/lib/stellar-model";

function worker(epoch?: string, verify?: typeof fetch) {
  const streams: Source[] = [];
  const intervals = new Set<() => void>();
  let now = 10000;
  class Clock extends Date {
    static now() { return now; }
  }
  class Source {
    static CLOSED = 2;
    closed = false;
    readyState = 0;
    onmessage?: (event: { data: string }) => void;
    onerror?: () => void;
    onopen?: () => void;
    listeners = new Map<string, () => void>();
    constructor(public url: string) { streams.push(this); }
    close() { this.closed = true; this.readyState = Source.CLOSED; }
    addEventListener(name: string, callback: () => void) { this.listeners.set(name, callback); }
    emit(raw: unknown) { this.onmessage?.({ data: JSON.stringify(raw) }); }
    record(token: number | string) { this.emit({ id: String(token), paging_token: String(token) }); }
    fail(terminal: boolean) { this.readyState = terminal ? Source.CLOSED : 0; this.onerror?.(); }
  }
  const scope: { location?: URL; onconnect?: (event: { ports: unknown[] }) => void } = {};
  if (epoch) scope.location = new URL(`https://example.test/stellar-live-worker.js?v=10&epoch=${epoch}`);
  runInNewContext(readFileSync(new URL("../public/stellar-live-worker.js", import.meta.url), "utf8"), {
    self: scope, EventSource: Source, URL, URLSearchParams, Date: Clock, Map, Set, JSON,
    fetch: verify, AbortController, AbortSignal,
    setInterval: (fn: () => void) => { intervals.add(fn); return fn; },
    clearInterval: (fn: () => void) => intervals.delete(fn),
  });
  function connect(visible = true, ledgersCursor = "10", transactionsCursor = "20") {
    const messages: { type: string; ledgers?: Ledger[]; transactions?: Transaction[]; ledgerState?: string; transactionState?: string; lastLedgerAt?: number; received?: number }[] = [];
    const port = {
      onmessage: undefined as undefined | ((event: { data: unknown }) => void),
      postMessage: (message: typeof messages[number]) => messages.push(structuredClone(message)),
      start() {}, close() {},
    };
    scope.onconnect?.({ ports: [port] });
    const send = (data: unknown) => port.onmessage?.({ data });
    send({ type: "subscribe", ledgersCursor, transactionsCursor, visible });
    return { messages, send };
  }
  return { streams, connect, advance: (ms: number) => { now += ms; }, flush: () => { for (const fn of intervals) fn(); }, intervals };
}

test("four tabs share exactly two live streams, and late tabs receive the current records", () => {
  const w = worker();
  const first = w.connect();
  w.connect(); w.connect();
  assert.equal(w.streams.length, 2);
  assert.match(w.streams[0].url, /ledgers/);
  assert.match(w.streams[1].url, /include_failed=true/);
  w.streams[0].record(11); w.streams[1].record(21);
  w.flush();
  const fourth = w.connect();
  assert.equal(w.streams.length, 2);
  assert.equal(first.messages.at(-1)?.ledgers?.[0].paging_token, "11");
  assert.equal(fourth.messages.at(-1)?.ledgers?.[0].paging_token, "11");
});

test("a quiet transaction stream is live after opening, while a ledger handshake does not count as progress", () => {
  const w = worker(), tab = w.connect();
  const [ledger, transaction] = w.streams;
  ledger.onopen?.();
  transaction.onopen?.();
  w.flush();
  const batch = tab.messages.at(-1);
  assert.equal(batch?.transactionState, "live");
  assert.deepEqual(batch?.transactions, []);
  assert.equal(batch?.ledgerState, "connecting");
  assert.equal(batch?.lastLedgerAt, 0);
});

test("only exact cursor progress refreshes ledger age, while replays retain their evidence", () => {
  const w = worker();
  const seed = "9007199254740995", newest = "9007199254740997", late = "9007199254740996";
  const tab = w.connect(true, seed), stream = w.streams[0];
  stream.record(seed);
  w.flush();
  assert.equal(tab.messages.at(-1)?.lastLedgerAt, 0);

  w.advance(1000);
  stream.record(newest);
  w.flush();
  assert.equal(tab.messages.at(-1)?.lastLedgerAt, 11000);

  w.advance(5000);
  stream.emit({ id: newest, paging_token: newest, header_xdr: "AAAA" });
  stream.record(late);
  w.flush();
  const batch = tab.messages.at(-1);
  assert.equal(batch?.lastLedgerAt, 11000);
  assert.equal(batch?.ledgers?.[0].header_xdr, "AAAA");
  assert.deepEqual(batch?.ledgers?.map(record => record.paging_token), [newest, late, seed]);
});

test("terminal stream failures retry from the exact cursor with bounded backoff", () => {
  const w = worker();
  w.connect();
  const ledgerStreams = () => w.streams.filter(stream => stream.url.startsWith("/api/orion/ledgers?"));
  const cursor = "9007199254740997";
  ledgerStreams()[0].record(cursor);

  for (const delay of [3000, 6000, 12000, 20000, 20000]) {
    const before = ledgerStreams();
    const failed = before.at(-1)!;
    failed.fail(true);
    w.advance(delay - 1);
    failed.fail(true);
    w.flush();
    assert.equal(ledgerStreams().length, before.length, "No retry before the deadline, even after another error");
    w.advance(1);
    w.flush();
    assert.equal(ledgerStreams().length, before.length + 1);
    assert.equal(failed.closed, true);
    assert.equal(new URL(ledgerStreams().at(-1)!.url, "http://localhost").searchParams.get("cursor"), cursor);
  }

  const recovered = ledgerStreams().at(-1)!;
  recovered.onopen?.();
  recovered.fail(true);
  w.advance(3000);
  w.flush();
  assert.notEqual(ledgerStreams().at(-1), recovered, "A successful open restores the first retry delay");

  const replayed = ledgerStreams().at(-1)!;
  replayed.record(cursor);
  replayed.fail(true);
  w.advance(3000);
  w.flush();
  assert.notEqual(ledgerStreams().at(-1), replayed, "A received replay also resets the transport backoff");
});

test("native stream retry and hidden suspension do not start an extra connection", () => {
  const w = worker(), tab = w.connect();
  const ledger = w.streams[0];
  ledger.record("11");
  ledger.fail(false);
  w.advance(6000);
  w.flush();
  assert.equal(w.streams.length, 2, "EventSource is still reconnecting natively");
  ledger.fail(true);
  tab.send({ type: "visibility", visible: false });
  w.advance(60_000);
  w.flush();
  assert.equal(w.streams.length, 2, "A pending retry cannot resume a hidden feed");
  tab.send({ type: "visibility", visible: true });
  assert.equal(w.streams.length, 4);
  assert.match(w.streams[2].url, /cursor=11/);
});

test("sandbox worker uses the same history witness for both streams and reconnects", async () => {
  const epoch = `128.${"a".repeat(64)}`;
  const ledger = sandboxLedger(11, "b");
  const w = worker(epoch, async () => Response.json(ledger, { headers: { "x-stellarchain-network-epoch": epoch } }));
  w.connect();
  w.streams[0].emit(ledger);
  await new Promise<void>(resolve => setImmediate(resolve));
  w.streams[0].listeners.get("close")?.();
  assert.equal(w.streams.length, 3);
  for (const source of w.streams) {
    assert.equal(new URL(source.url, "https://example.test").searchParams.get("explorer_epoch"), epoch);
  }
  assert.equal(new URL(w.streams[2].url, "http://localhost").searchParams.get("cursor"), ledger.paging_token);
});

function sandboxLedger(sequence: number, digit: string) {
  const hash = digit.repeat(64);
  return {
    sequence, id: hash, hash, paging_token: String(BigInt(sequence) << BigInt(32)),
    closed_at: "2026-11-30T12:00:10Z", operation_count: 7,
  };
}

test("only a verified same-history ledger snapshot can enter sandbox batches and move the replay cursor", async () => {
  const epoch = `128.${"a".repeat(64)}`;
  const witness = sandboxLedger(13, "d");
  const incompatible = sandboxLedger(11, "b");
  const missing = sandboxLedger(12, "c");
  const wrongHistory = sandboxLedger(14, "e");
  const calls: [string, string | null][] = [];
  const w = worker(epoch, async (input, options) => {
    const path = String(input);
    calls.push([path, new Headers(options?.headers).get("x-stellarchain-network-epoch")]);
    if (path.endsWith("/11")) return Response.json(sandboxLedger(11, "f"), { headers: { "x-stellarchain-network-epoch": epoch } });
    if (path.endsWith("/12")) return Response.json(null, { status: 503 });
    if (path.endsWith("/14")) return Response.json(wrongHistory, { headers: { "x-stellarchain-network-epoch": `128.${"f".repeat(64)}` } });
    return Response.json(witness, { headers: { "x-stellarchain-network-epoch": epoch } });
  });
  const tab = w.connect(true, "10");
  const source = w.streams[0];
  source.emit(incompatible);
  source.emit(missing);
  source.emit({ ...witness, operation_count: 999 });
  source.emit(wrongHistory);
  await new Promise<void>(resolve => setImmediate(resolve));
  w.flush();
  assert.deepEqual(tab.messages.at(-1)?.ledgers?.map(row => [row.sequence, row.operation_count]), [[13, 7]]);
  assert.deepEqual(calls, [11, 12, 13, 14].map(sequence => [`/api/orion/ledgers/${sequence}`, epoch]));
  source.listeners.get("close")?.();
  assert.equal(new URL(w.streams[2].url, "http://localhost").searchParams.get("cursor"), witness.paging_token);
});

test("hiding all tabs cancels the one pending sandbox ledger check and discards queued events", async () => {
  const epoch = `128.${"a".repeat(64)}`;
  const ledger = sandboxLedger(11, "b");
  let requests = 0;
  let signal: AbortSignal | null | undefined;
  let finish: (response: Response) => void = () => assert.fail("expected ledger lookup to start");
  const w = worker(epoch, async (_input, options) => {
    requests++;
    signal = options?.signal;
    return new Promise(resolve => { finish = resolve; });
  });
  const tab = w.connect();
  w.streams[0].emit(ledger);
  w.streams[0].emit(sandboxLedger(12, "c"));
  assert.equal(requests, 1);
  tab.send({ type: "visibility", visible: false });
  assert.equal(signal?.aborted, true);
  finish(Response.json(ledger, { headers: { "x-stellarchain-network-epoch": epoch } }));
  await new Promise<void>(resolve => setImmediate(resolve));
  tab.send({ type: "visibility", visible: true });
  assert.deepEqual(tab.messages.at(-1)?.ledgers, []);
  assert.equal(requests, 1);
  assert.equal(new URL(w.streams[2].url, "http://localhost").searchParams.get("cursor"), "10");
});

test("hidden tabs receive no batches and catch up immediately on return", () => {
  const w = worker(), tab = w.connect();
  w.connect(); // Another visible tab keeps the shared feeds active.
  tab.send({ type: "visibility", visible: false });
  const count = tab.messages.length;
  for (let token = 11; token < 211; token++) w.streams[0].record(token);
  w.flush();
  assert.equal(tab.messages.length, count);
  tab.send({ type: "visibility", visible: true });
  const records = tab.messages.at(-1)?.ledgers;
  assert.equal(records?.[0].paging_token, "210");
  assert.equal(records?.length, 60, "catch-up history stays bounded");
});

test("all hidden clients suspend feeds and timers, then resume from retained cursors", () => {
  const w = worker(), first = w.connect(), second = w.connect();
  w.streams[0].record(11); w.streams[1].record(21); w.flush();
  first.send({ type: "visibility", visible: false });
  assert.equal(w.streams.filter(s => !s.closed).length, 2);
  second.send({ type: "visibility", visible: false });
  assert.equal(w.streams.filter(s => !s.closed).length, 0);
  assert.equal(w.intervals.size, 0);
  w.streams[0].record(999); // A queued event from a closed source is ignored.
  w.streams[0].listeners.get("close")?.();
  w.flush();
  assert.equal(w.streams.filter(s => !s.closed).length, 0, "A late close event cannot restart hidden feeds");
  first.send({ type: "visibility", visible: true });
  assert.equal(w.streams.filter(s => !s.closed).length, 2);
  assert.equal(w.intervals.size, 1);
  assert.match(w.streams[2].url, /cursor=11/); assert.match(w.streams[3].url, /cursor=21/);
  w.streams[2].record(12); w.flush();
  assert.equal(first.messages.at(-1)?.ledgers?.[0].paging_token, "12");
  first.send({ type: "disconnect" });
  assert.equal(w.streams.filter(s => !s.closed).length, 0, "Only a hidden client remains");
});

test("clients that start hidden open no feeds until one becomes visible", () => {
  const w = worker(), first = w.connect(false);
  w.connect(false);
  assert.equal(w.streams.length, 0); assert.equal(w.intervals.size, 0);
  first.send({ type: "visibility", visible: true });
  assert.equal(w.streams.filter(s => !s.closed).length, 2);
  assert.match(w.streams[0].url, /cursor=10/); assert.match(w.streams[1].url, /cursor=20/);
});

test("pausing or closing one tab preserves other tabs, and the last disconnect closes resources", () => {
  const w = worker(), first = w.connect(), second = w.connect();
  first.send({ type: "disconnect" });
  assert.equal(w.streams.filter(s => !s.closed).length, 2);
  w.streams[0].record(12); w.flush();
  assert.equal(second.messages.at(-1)?.ledgers?.[0].paging_token, "12");
  second.send({ type: "disconnect" });
  assert.equal(w.streams.filter(s => !s.closed).length, 0);
  assert.equal(w.intervals.size, 0);
});

test("reconnects resume from the latest cursor and do not duplicate records", () => {
  const w = worker(), tab = w.connect();
  w.streams[0].record(11);
  w.streams[0].listeners.get("close")?.();
  assert.equal(w.streams[0].closed, true);
  assert.match(w.streams[2].url, /cursor=11/);
  w.streams[2].record(11); w.streams[2].record(12); w.flush();
  assert.deepEqual(tab.messages.at(-1)?.ledgers?.map(r => r.paging_token), ["12", "11"]);
});

test("late events cannot lower the seed or observed high-water cursor", () => {
  const w = worker();
  const seed = "9007199254740995";
  const ledgerHigh = "9007199254740997";
  const transactionHigh = "9223372036854775809";
  const tab = w.connect(true, seed);
  const cursor = (stream: typeof w.streams[number]) => new URL(stream.url, "http://localhost").searchParams.get("cursor");

  w.streams[0].record("9007199254740994");
  w.streams[0].listeners.get("close")?.();
  assert.equal(cursor(w.streams[2]), seed);

  w.streams[2].record(ledgerHigh);
  w.streams[2].record("9007199254740996");
  w.streams[2].emit({ id: ledgerHigh, paging_token: `0${ledgerHigh}` });
  w.streams[1].record(transactionHigh);
  w.streams[1].record("9223372036854775808");
  tab.send({ type: "visibility", visible: false });
  tab.send({ type: "visibility", visible: true });
  assert.equal(cursor(w.streams[3]), ledgerHigh);
  assert.equal(cursor(w.streams[4]), transactionHigh);
});

test("only decimal string cursors are used for resume and retention", () => {
  const w = worker(), tab = w.connect(true, "invalid cursor", "now");
  assert.equal(new URL(w.streams[0].url, "http://localhost").searchParams.get("cursor"), "now");
  assert.equal(new URL(w.streams[1].url, "http://localhost").searchParams.get("cursor"), "now");
  w.streams[0].onmessage?.({ data: '{"id":"numeric","paging_token":9007199254740993}' });
  w.streams[1].emit({ id: "array", paging_token: ["42"] });
  w.flush();
  assert.deepEqual(tab.messages.at(-1)?.ledgers, []);
  assert.deepEqual(tab.messages.at(-1)?.transactions, []);
});

test("replayed and out-of-order events retain the newest bounded cursor window", () => {
  const w = worker(), tab = w.connect();
  const scenarios = [
    { stream: w.streams[0], feed: "ledgers", limit: 60 },
    { stream: w.streams[1], feed: "transactions", limit: 120 },
  ] as const;
  for (const { stream, feed, limit } of scenarios) {
    const newest = 50 + limit;
    const gap = 80;
    const expected = Array.from({ length: limit }, (_, index) => String(newest - index));
    for (let token = 50; token <= newest; token++) if (token !== gap) stream.record(token);
    stream.record(gap); // This late record still belongs in the window.
    stream.record(49); // An older replay cannot displace a newer retained record.
    stream.record(49);
    stream.record(75);
    w.flush();
    const batch = tab.messages.at(-1);
    assert.deepEqual(batch?.[feed]?.map(record => record.paging_token), expected);
  }
  assert.equal(tab.messages.at(-1)?.received, 61, "Dropped replays are not counted again");
});

test("sparse stream replays retain ledger evidence for a late subscriber and keep zero and false", () => {
  const w = worker(), tab = w.connect();
  const [ledger, transaction] = w.streams;
  ledger.emit({ id: "30", paging_token: "30", tx_set_operation_count: 831, max_tx_set_size: 1000, header_xdr: "AAAA" });
  transaction.emit({ id: "40", paging_token: "40", hash: "ab", successful: false, fee_charged: "0" });
  ledger.record("30");
  transaction.record("40");
  w.flush();
  assert.equal(tab.messages.at(-1)?.ledgers?.[0].tx_set_operation_count, 831);
  assert.equal(tab.messages.at(-1)?.ledgers?.[0].header_xdr, "AAAA");
  assert.equal(tab.messages.at(-1)?.transactions?.[0].hash, "ab");
  assert.equal(tab.messages.at(-1)?.transactions?.[0].successful, false);
  assert.equal(tab.messages.at(-1)?.transactions?.[0].fee_charged, "0");

  ledger.emit({ id: "30", paging_token: "30", tx_set_operation_count: null, max_tx_set_size: null, header_xdr: null });
  const lateLedger = w.connect().messages.at(-1)?.ledgers?.[0];
  assert.equal(lateLedger?.tx_set_operation_count, 831);
  assert.equal(lateLedger?.max_tx_set_size, 1000);
  assert.equal(lateLedger?.header_xdr, "AAAA");

  ledger.emit({ id: "30", paging_token: "30", tx_set_operation_count: 0, max_tx_set_size: 2000, header_xdr: "BBBB" });
  ledger.record("30");
  ledger.emit({ id: "30", paging_token: "31", tx_set_operation_count: 123 });
  w.flush();
  ledger.listeners.get("close")?.();
  assert.equal(new URL(w.streams[2].url, "http://localhost").searchParams.get("cursor"), "30");
  assert.equal(tab.messages.at(-1)?.ledgers?.[0].paging_token, "30");
  assert.equal(tab.messages.at(-1)?.ledgers?.[0].tx_set_operation_count, 0);
  assert.equal(tab.messages.at(-1)?.ledgers?.[0].max_tx_set_size, 2000);
  assert.equal(tab.messages.at(-1)?.ledgers?.[0].header_xdr, "BBBB");
});

test("a streamed ledger keeps its header, which names the validator that led it, and still drops links and envelopes", () => {
  const w = worker(), tab = w.connect();
  w.streams[0].onmessage?.({ data: JSON.stringify({ id: "30", paging_token: "30", sequence: 7, header_xdr: "AAAA", _links: { self: { href: "x" } }, total_coins: "1.0" }) });
  w.streams[1].onmessage?.({ data: JSON.stringify({ id: "40", paging_token: "40", hash: "ab", envelope_xdr: "BBBB", result_xdr: "CCCC", _links: {} }) });
  w.flush();
  const batch = tab.messages.at(-1) as unknown as { ledgers: Record<string, unknown>[]; transactions: Record<string, unknown>[] };
  assert.equal(batch.ledgers[0].header_xdr, "AAAA");
  assert.equal(batch.ledgers[0].sequence, 7);
  assert.equal("_links" in batch.ledgers[0], false);
  assert.equal("total_coins" in batch.ledgers[0], false);
  assert.equal(batch.transactions[0].hash, "ab");
  assert.equal("envelope_xdr" in batch.transactions[0], false);
  assert.equal("result_xdr" in batch.transactions[0], false);
});

test("a first streamed ledger retains the same capacity evidence as a REST snapshot", () => {
  const ledger = {
    id: "30", paging_token: "1152921504606846977", sequence: 30,
    hash: "a".repeat(64), closed_at: "2026-11-14T12:00:10Z",
    successful_transaction_count: 135, failed_transaction_count: 349,
    operation_count: 265, tx_set_operation_count: 831, max_tx_set_size: 1000,
    base_fee_in_stroops: 100, base_reserve_in_stroops: 5000000,
    protocol_version: 29, header_xdr: "AAAA",
  } satisfies Ledger;
  for (const tx_set_operation_count of [831, 0, undefined, null]) {
    const w = worker(), tab = w.connect();
    const raw = { ...ledger, tx_set_operation_count };
    w.streams[0].onmessage?.({ data: JSON.stringify(raw) });
    w.flush();
    const streamed = tab.messages.at(-1)?.ledgers?.[0];
    assert.ok(streamed);
    const snapshot = toLedger(raw as unknown as Parameters<typeof toLedger>[0]);
    assert.deepEqual(streamed, snapshot);
    assert.equal(ledgerCapacity(streamed)?.used, tx_set_operation_count ?? undefined);
  }
});

test("heartbeat frames keep quiet streams alive past the watchdog window", () => {
  const w = worker();
  const tab = w.connect();
  const [ledgerStream, txStream] = w.streams;
  ledgerStream.onopen?.();
  txStream.onopen?.();
  w.flush();
  assert.equal(tab.messages.at(-1)?.transactionState, "live");
  for (let i = 0; i < 6; i++) {
    w.advance(10_000);
    ledgerStream.listeners.get("heartbeat")?.();
    txStream.listeners.get("heartbeat")?.();
    w.flush();
  }
  assert.equal(w.streams.length, 2, "Heartbeats prevent watchdog reconnect during quiet 60s periods");
  assert.equal(tab.messages.at(-1)?.transactionState, "live");
});

test("graceful close event hands over live feed without dropping live state", () => {
  const w = worker();
  const tab = w.connect();
  const [ledger] = w.streams;
  ledger.record("11");
  w.flush();
  assert.equal(tab.messages.at(-1)?.ledgerState, "live");
  ledger.listeners.get("close")?.();
  w.flush();
  assert.equal(w.streams.length, 3);
  assert.equal(tab.messages.at(-1)?.ledgerState, "live");
});

test("transient native retry stays within grace period without flashing reconnecting", () => {
  const w = worker();
  const tab = w.connect();
  const [ledger] = w.streams;
  ledger.record("11");
  w.flush();
  assert.equal(tab.messages.at(-1)?.ledgerState, "live");
  ledger.fail(false); // readyState !== CLOSED (native EventSource auto-retry)
  w.advance(5_000);
  w.flush();
  assert.equal(tab.messages.at(-1)?.ledgerState, "live");
  ledger.onopen?.();
  w.advance(5_000);
  w.flush();
  assert.equal(tab.messages.at(-1)?.ledgerState, "live");
});
