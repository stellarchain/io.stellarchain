import assert from "node:assert/strict";
import { afterEach, beforeEach, test, type TestContext } from "node:test";
import { streamAccountOperations } from "../src/lib/stellar";

// The account page is told about new operations by one event stream. These are its rules:
// what it opens, what it delivers, and when it reopens.

const account = "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN";
const CONNECTING = 0, CLOSED = 2;

class Source {
  static opened: Source[] = [];
  readonly url: URL;
  readyState = CONNECTING;
  onmessage: ((event: { data: unknown }) => void) | null = null;
  onerror: (() => void) | null = null;
  private listeners = new Map<string, () => void>();
  constructor(url: string | URL) {
    this.url = new URL(url);
    Source.opened.push(this);
  }
  addEventListener(type: string, listener: () => void) { this.listeners.set(type, listener); }
  close() { this.readyState = CLOSED; }
  record(value: unknown) { this.onmessage?.({ data: typeof value === "string" ? value : JSON.stringify(value) }); }
  heartbeat() { this.listeners.get("heartbeat")?.(); }
  /** The server answered with something other than a stream: the browser gives up on it. */
  refuse() { this.readyState = CLOSED; this.onerror?.(); }
  /** The connection dropped: the browser is already reconnecting. */
  drop() { this.readyState = CONNECTING; this.onerror?.(); }
}

const globals = globalThis as { EventSource?: unknown };
beforeEach(() => { Source.opened = []; globals.EventSource = Source; });
afterEach(() => { delete globals.EventSource; });

function follow(context: TestContext, cursor = "100") {
  context.mock.timers.enable({ apis: ["setTimeout"] });
  const records: unknown[] = [];
  const stop = streamAccountOperations(account, cursor, record => records.push(record));
  assert.ok(stop);
  return { records, stop, tick: (ms: number) => context.mock.timers.tick(ms) };
}
const open = () => Source.opened.filter(source => source.readyState !== CLOSED);

test("it opens the account's operations, failed ones included, after the cursor", (context) => {
  follow(context, "225392032494755867");
  assert.equal(Source.opened.length, 1);
  const { url } = Source.opened[0];
  assert.ok(url.pathname.endsWith(`/accounts/${account}/operations`), url.pathname);
  assert.deepEqual(Object.fromEntries(url.searchParams), { include_failed: "true", cursor: "225392032494755867" });
});

test("each record is delivered as it was sent, and a frame that is not a record is ignored", (context) => {
  const { records } = follow(context);
  const [source] = Source.opened;
  const operation = { id: "9007199254740993", paging_token: "9007199254740993", type: "payment" };
  source.record(operation);
  for (const frame of ['"hello"', "not json", "[1,2]", "null", "7", ""]) source.record(frame);
  source.onmessage?.({ data: undefined });
  assert.deepEqual(records, [operation]);
});

test("a refused stream is reopened after 15 seconds, from the last record it delivered", (context) => {
  const { tick } = follow(context);
  Source.opened[0].record({ id: "200", paging_token: "200" });
  Source.opened[0].refuse();
  tick(14_999);
  assert.equal(Source.opened.length, 1);
  tick(1);
  assert.equal(Source.opened.length, 2);
  assert.equal(Source.opened[1].url.searchParams.get("cursor"), "200");
  assert.equal(Source.opened[1].url.searchParams.get("include_failed"), "true");
  assert.equal(open().length, 1);
});

test("a stream refused again and again is retried each time, never twice at once", (context) => {
  const { tick } = follow(context);
  for (let attempt = 1; attempt <= 4; attempt++) {
    Source.opened.at(-1)!.refuse();
    tick(15_000);
    assert.equal(Source.opened.length, attempt + 1);
    assert.equal(open().length, 1);
  }
});

test("a dropped stream is left to the browser, which is already reconnecting", (context) => {
  const { tick } = follow(context);
  Source.opened[0].drop();
  tick(15_000);
  assert.equal(Source.opened.length, 1);
  assert.equal(open().length, 1);
});

test("heartbeats keep a quiet stream open; 45 seconds of silence reopens it from its cursor", (context) => {
  const { tick } = follow(context, "300");
  for (let beat = 0; beat < 12; beat++) {
    tick(8_000);
    Source.opened[0].heartbeat();
  }
  assert.equal(Source.opened.length, 1, "96 seconds of heartbeats");
  tick(44_999);
  assert.equal(Source.opened.length, 1);
  tick(1);
  assert.equal(Source.opened.length, 2);
  assert.equal(Source.opened[0].readyState, CLOSED);
  assert.equal(Source.opened[1].url.searchParams.get("cursor"), "300");
});

test("a stream that never says anything is reopened after 45 seconds", (context) => {
  const { tick } = follow(context);
  tick(45_000);
  assert.equal(Source.opened.length, 2);
  tick(45_000);
  assert.equal(Source.opened.length, 3);
  assert.equal(open().length, 1);
});

test("a record counts as a sign of life", (context) => {
  const { tick } = follow(context);
  tick(40_000);
  Source.opened[0].record({ id: "101", paging_token: "101" });
  tick(40_000);
  assert.equal(Source.opened.length, 1);
});

test("the cursor is kept exactly and never adopts a token that is not one", (context) => {
  const { records, tick } = follow(context, "100");
  const [source] = Source.opened;
  source.record({ id: "a", paging_token: "9007199254740993" });
  for (const token of ["now", "12-3", "", "1".repeat(20), 9007199254740993, null, undefined]) source.record({ id: "b", paging_token: token });
  assert.equal(records.length, 8, "an odd token does not hide the record");
  source.refuse();
  tick(15_000);
  assert.equal(Source.opened[1].url.searchParams.get("cursor"), "9007199254740993");
});

test("stopping closes the stream and cancels a pending reopen", (context) => {
  const { records, stop, tick } = follow(context);
  Source.opened[0].refuse();
  stop();
  tick(120_000);
  assert.equal(Source.opened.length, 1);
  assert.equal(open().length, 0);
  assert.deepEqual(records, []);
});

test("stopping a healthy stream leaves nothing open and nothing scheduled", (context) => {
  const { stop, tick } = follow(context);
  stop();
  assert.equal(open().length, 0);
  tick(120_000);
  assert.equal(Source.opened.length, 1);
});

test("where the browser has no event streams there is no stream, and nothing to stop", () => {
  delete globals.EventSource;
  assert.equal(streamAccountOperations(account, "100", () => assert.fail("no record can arrive")), undefined);
});
