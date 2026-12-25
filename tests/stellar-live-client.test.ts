import { strict as assert } from "node:assert";
import { test, type TestContext } from "node:test";
import { publishExplorerEpoch } from "../src/lib/network-epoch-client";
import { connectStellarLive, type LiveBatch } from "../src/lib/stellar-live";

function browser(t: TestContext) {
  const messages: unknown[] = [];
  const document = Object.assign(new EventTarget(), { hidden: false });
  const window = new EventTarget();
  const cleanups: (() => void)[] = [];
  let closeCount = 0;
  const port = {
    onmessage: null as ((event: { data: unknown }) => void) | null,
    onmessageerror: null as (() => void) | null,
    postMessage: (data: unknown) => messages.push(data),
    start() {}, close() { closeCount++; },
  };
  const instances: Worker[] = [];
  class Worker {
    port = port;
    onerror: ((event?: { lineno?: number }) => void) | null = null;
    constructor(readonly script: string, readonly options: { name: string }) { instances.push(this); }
  }
  const descriptors = new Map<string, PropertyDescriptor | undefined>();
  for (const [key, value] of Object.entries({ document, window, SharedWorker: Worker })) {
    descriptors.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
    Object.defineProperty(globalThis, key, { configurable: true, value, writable: true });
  }
  t.after(() => {
    for (const close of cleanups) close();
    publishExplorerEpoch(null);
    for (const [key, descriptor] of descriptors) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else Reflect.deleteProperty(globalThis, key);
    }
  });
  return { messages, document, window, port, instance: () => instances[0], closeCount: () => closeCount,
    cleanup: (close: () => void) => cleanups.push(close) };
}

const cursors = { ledgersCursor: "10" };

test("verified sandbox ledger streams start a new worker version", t => {
  const b = browser(t);
  b.cleanup(connectStellarLive({ ...cursors, onBatch() {}, onUnavailable: () => assert.fail("unexpected fallback") }));
  const worker = b.instance();
  assert.equal(worker.script, "/stellar-live-worker.js?v=11");
  assert.equal(worker.options.name, "stellarchain-live-v11");
});

test("sandbox history has an independent worker name and URL", t => {
  const b = browser(t);
  const epoch = `128.${"a".repeat(64)}`;
  publishExplorerEpoch(epoch);
  b.cleanup(connectStellarLive({ ...cursors, onBatch() {}, onUnavailable: () => assert.fail("unexpected fallback") }));
  const worker = b.instance();
  assert.equal(worker.script, `/stellar-live-worker.js?v=11&epoch=${epoch}`);
  assert.equal(worker.options.name, `stellarchain-live-v11-${epoch}`);
});

test("client unsubscribes on page exit and ignores late worker messages", t => {
  const b = browser(t);
  let batches = 0;
  const close = connectStellarLive({ ...cursors, onBatch: () => batches++, onUnavailable: () => assert.fail("unexpected fallback") });
  const receive = b.port.onmessage!;
  receive({ data: { type: "ready" } });
  b.window.dispatchEvent(new Event("pagehide"));
  receive({ data: { type: "batch" } });
  close();
  assert.equal(batches, 0);
  assert.equal(b.closeCount(), 1);
  assert.deepEqual(b.messages.at(-1), { type: "disconnect" });
});

test("client suppresses hidden-tab messages and tells the worker when the tab returns", t => {
  const b = browser(t);
  const batches: LiveBatch[] = [];
  const close = connectStellarLive({ ...cursors, onBatch: batch => batches.push(batch), onUnavailable: () => assert.fail("unexpected fallback") });
  b.cleanup(close);
  b.port.onmessage!({ data: { type: "ready" } });
  b.document.hidden = true;
  b.document.dispatchEvent(new Event("visibilitychange"));
  b.port.onmessage!({ data: { type: "batch" } });
  assert.equal(batches.length, 0);
  assert.deepEqual(b.messages.at(-1), { type: "visibility", visible: false });
  b.document.hidden = false;
  b.document.dispatchEvent(new Event("visibilitychange"));
  assert.deepEqual(b.messages.at(-1), { type: "visibility", visible: true });
  b.port.onmessage!({ data: { type: "batch" } });
  assert.equal(batches.length, 1);
});

test("a hidden tab gives its pending worker handshake fresh time to finish on return", t => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const b = browser(t);
  let fallbacks = 0;
  b.cleanup(connectStellarLive({ ...cursors, onBatch() {}, onUnavailable: () => fallbacks++ }));
  t.mock.timers.tick(4000);
  b.document.hidden = true;
  t.mock.timers.tick(1000);
  assert.equal(fallbacks, 0);
  b.document.dispatchEvent(new Event("visibilitychange"));
  t.mock.timers.tick(10000);
  assert.equal(fallbacks, 0);

  b.document.hidden = false;
  b.document.dispatchEvent(new Event("visibilitychange"));
  t.mock.timers.tick(4000);
  b.port.onmessage!({ data: { type: "ready" } });
  t.mock.timers.tick(5000);
  assert.equal(fallbacks, 0);
});

test("an unanswered worker handshake still falls back after becoming visible", t => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const b = browser(t);
  b.document.hidden = true;
  let fallbacks = 0;
  b.cleanup(connectStellarLive({ ...cursors, onBatch() {}, onUnavailable: () => fallbacks++ }));
  t.mock.timers.tick(10000);

  b.document.hidden = false;
  b.document.dispatchEvent(new Event("visibilitychange"));
  t.mock.timers.tick(4999);
  assert.equal(fallbacks, 0);
  t.mock.timers.tick(1);
  assert.equal(fallbacks, 1);
  assert.equal(b.closeCount(), 1);
});

test("a blocked or failed worker releases its port and starts fallback exactly once", t => {
  const b = browser(t);
  let fallbacks = 0;
  const close = connectStellarLive({ ...cursors, onBatch() {}, onUnavailable: () => fallbacks++ });
  const error = b.instance().onerror!;
  error(); error(); close();
  assert.equal(fallbacks, 1);
  assert.equal(b.closeCount(), 1);
  Reflect.deleteProperty(globalThis, "SharedWorker");
  connectStellarLive({ ...cursors, onBatch() {}, onUnavailable: () => fallbacks++ })();
  assert.equal(fallbacks, 2);
});

test("the page subscribes with its ledger cursor and whether it is on screen, and asks for nothing else", t => {
  const b = browser(t);
  b.cleanup(connectStellarLive({ ledgersCursor: "9007199254740993", onBatch() {}, onUnavailable: () => assert.fail("unexpected fallback") }));
  assert.deepEqual(b.messages, [{ type: "subscribe", ledgersCursor: "9007199254740993", visible: true }]);
});

test("unavailable reason is handshake_timeout after handshake deadline", t => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const b = browser(t);
  const reasons: string[] = [];
  b.cleanup(connectStellarLive({ ...cursors, onBatch() {}, onUnavailable: reason => { reasons.push(reason); } }));
  t.mock.timers.tick(5000);
  assert.deepEqual(reasons, ["handshake_timeout"]);
});

test("worker_script_error carries numeric line from worker ErrorEvent", t => {
  const b = browser(t);
  const details: Array<[string, number | undefined]> = [];
  b.cleanup(connectStellarLive({ ...cursors, onBatch() {}, onUnavailable: (reason, line) => { details.push([reason, line]); } }));
  b.instance().onerror?.({ lineno: 123 });
  assert.deepEqual(details, [["worker_script_error", 123]]);
});

test("script load failure lineno 0 is passed through on worker_script_error", t => {
  const b = browser(t);
  const details: Array<[string, number | undefined]> = [];
  b.cleanup(connectStellarLive({ ...cursors, onBatch() {}, onUnavailable: (reason, line) => { details.push([reason, line]); } }));
  b.instance().onerror?.({ lineno: 0 });
  assert.deepEqual(details, [["worker_script_error", 0]]);
});

test("worker_message_error is distinguished from script errors", t => {
  const b = browser(t);
  const reasons: string[] = [];
  b.cleanup(connectStellarLive({ ...cursors, onBatch() {}, onUnavailable: reason => { reasons.push(reason); } }));
  b.port.onmessageerror?.();
  assert.deepEqual(reasons, ["worker_message_error"]);
});

test("worker_init_failed is reported when SharedWorker constructor throws", t => {
  browser(t);
  Object.defineProperty(globalThis, "SharedWorker", {
    configurable: true,
    value: class { constructor() { throw new Error("blocked"); } },
  });
  const reasons: string[] = [];
  connectStellarLive({ ...cursors, onBatch() {}, onUnavailable: reason => { reasons.push(reason); } })();
  assert.deepEqual(reasons, ["worker_init_failed"]);
});

test("unavailable reason is unsupported when SharedWorker is missing", t => {
  browser(t);
  const reasons: string[] = [];
  Reflect.deleteProperty(globalThis, "SharedWorker");
  connectStellarLive({ ...cursors, onBatch() {}, onUnavailable: reason => { reasons.push(reason); } })();
  assert.deepEqual(reasons, ["unsupported"]);
});
