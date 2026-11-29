import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { runInNewContext } from "node:vm";
import { ledgerCapacity } from "../src/lib/ledger-capacity";
import { toLedger } from "../src/lib/stellar";
import type { Ledger } from "../src/lib/stellar-model";

function worker() {
  const streams: Source[] = [];
  const intervals = new Set<() => void>();
  class Source {
    closed = false;
    onmessage?: (event: { data: string }) => void;
    onerror?: () => void;
    onopen?: () => void;
    listeners = new Map<string, () => void>();
    constructor(public url: string) { streams.push(this); }
    close() { this.closed = true; }
    addEventListener(name: string, callback: () => void) { this.listeners.set(name, callback); }
    record(token: number) {
      this.onmessage?.({ data: JSON.stringify({ id: String(token), paging_token: String(token) }) });
    }
  }
  const scope: { onconnect?: (event: { ports: unknown[] }) => void } = {};
  runInNewContext(readFileSync(new URL("../public/stellar-live-worker.js", import.meta.url), "utf8"), {
    self: scope, EventSource: Source, URL, URLSearchParams, Date, Map, Set, JSON,
    setInterval: (fn: () => void) => { intervals.add(fn); return fn; },
    clearInterval: (fn: () => void) => intervals.delete(fn),
  });
  function connect(visible = true) {
    const messages: { type: string; ledgers?: Ledger[]; transactions?: unknown[]; ledgerState?: string }[] = [];
    const port = {
      onmessage: undefined as undefined | ((event: { data: unknown }) => void),
      postMessage: (message: typeof messages[number]) => messages.push(structuredClone(message)),
      start() {}, close() {},
    };
    scope.onconnect?.({ ports: [port] });
    const send = (data: unknown) => port.onmessage?.({ data });
    send({ type: "subscribe", ledgersCursor: "10", transactionsCursor: "20", visible });
    return { messages, send };
  }
  return { streams, connect, flush: () => { for (const fn of intervals) fn(); }, intervals };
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

test("streamed ledgers retain the same capacity evidence as REST snapshots", () => {
  const w = worker(), tab = w.connect();
  const ledger = {
    id: "30", paging_token: "1152921504606846977", sequence: 30,
    hash: "a".repeat(64), closed_at: "2026-11-14T12:00:10Z",
    successful_transaction_count: 135, failed_transaction_count: 349,
    operation_count: 265, tx_set_operation_count: 831, max_tx_set_size: 1000,
    base_fee_in_stroops: 100, base_reserve_in_stroops: 5000000,
    protocol_version: 29, header_xdr: "AAAA",
  } satisfies Ledger;
  for (const tx_set_operation_count of [831, 0, undefined]) {
    const raw = { ...ledger, tx_set_operation_count };
    w.streams[0].onmessage?.({ data: JSON.stringify(raw) });
    w.flush();
    const streamed = tab.messages.at(-1)?.ledgers?.[0];
    assert.ok(streamed);
    const snapshot = toLedger(raw as unknown as Parameters<typeof toLedger>[0]);
    assert.deepEqual(streamed, snapshot);
    assert.equal(ledgerCapacity(streamed)?.used, tx_set_operation_count);
  }
});
