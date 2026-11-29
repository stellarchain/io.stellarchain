import { test } from "node:test";
import assert from "node:assert/strict";
import { orionJson } from "../src/lib/stellar";
import {
  createQueuedReadCache,
  pauseQueuedReads,
  queueRead,
  queuedReadsRunning,
} from "../src/lib/read-queue";

const deferred = () => {
  let resolve!: () => void;
  const promise = new Promise<void>((done) => {
    resolve = done;
  });
  return { promise, resolve };
};
const tick = () => new Promise((done) => setTimeout(done, 0));

test("background reads run at most three at a time and drain in order", async () => {
  const gates = Array.from({ length: 5 }, deferred);
  const started: number[] = [];
  const reads = gates.map((gate, index) =>
    queueRead(async () => {
      started.push(index);
      await gate.promise;
      return index;
    }),
  );
  await tick();
  assert.deepEqual(started, [0, 1, 2]);
  assert.equal(queuedReadsRunning(), 3);
  gates[0].resolve();
  await reads[0];
  await tick();
  assert.deepEqual(started, [0, 1, 2, 3]);
  gates.slice(1).forEach((gate) => gate.resolve());
  assert.deepEqual(await Promise.all(reads), [0, 1, 2, 3, 4]);
  assert.equal(queuedReadsRunning(), 0);
});

test("a failed read rejects only its caller and the queue keeps draining", async () => {
  await assert.rejects(
    queueRead(async () => {
      throw new Error("Order book unavailable");
    }),
    /Order book unavailable/,
  );
  await assert.rejects(
    queueRead(() => {
      throw new Error("Synchronous failure");
    }),
    /Synchronous failure/,
  );
  assert.equal(await queueRead(async () => "next read"), "next read");
  assert.equal(queuedReadsRunning(), 0);
});

test("a rate-limit pause holds queued reads until it expires", async () => {
  pauseQueuedReads(60);
  const queuedAt = Date.now();
  const waited = await queueRead(async () => Date.now() - queuedAt);
  assert.ok(waited >= 50, `the read started after ${waited}ms`);
  // A shorter pause never shortens one already in force.
  pauseQueuedReads(80);
  pauseQueuedReads(10);
  const again = Date.now();
  assert.ok((await queueRead(async () => Date.now() - again)) >= 70);
});

test("queued reads are discarded only when their last consumer releases them", async () => {
  const gate = deferred();
  const running = Array.from({ length: 3 }, () => queueRead(() => gate.promise));
  const acquire = createQueuedReadCache<string>();
  let canceledStarts = 0;
  const stale = acquire("/unused", async () => {
    canceledStarts++;
    return "stale";
  });
  const canceled = assert.rejects(stale.read, { name: "AbortError" });
  stale.release();
  const replacement = acquire("/unused", async () => "fresh");
  const first = acquire("/shared", async () => "shared");
  const second = acquire("/shared", async () => "duplicate");
  first.release();
  first.release();
  gate.resolve();

  await canceled;
  await Promise.all(running);
  assert.equal(await replacement.read, "fresh");
  assert.equal(await second.read, "shared");
  assert.equal(canceledStarts, 0);
  replacement.release();
  second.release();
});

test("a running read can finish and be reused after its last consumer leaves", async () => {
  const started = deferred(), finish = deferred();
  const acquire = createQueuedReadCache<string>();
  const first = acquire("/pair", async () => {
    started.resolve();
    await finish.promise;
    return "completed";
  });
  await started.promise;
  first.release();
  const second = acquire("/pair", async () => "duplicate");
  finish.resolve();
  assert.equal(await second.read, "completed");
  second.release();
  const cached = acquire("/pair", async () => "reread");
  assert.equal(await cached.read, "completed");
  cached.release();
});

test("a 429 pauses queued reads for the advertised Retry-After interval", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout", "Date"], now: Date.now() });
  let upstream: Promise<Response>;
  t.mock.method(globalThis, "fetch", () => upstream);
  for (const seconds of [45, 2]) {
    const limitedGate = Promise.withResolvers<Response>();
    upstream = limitedGate.promise;
    const runningGate = deferred();
    const limited = queueRead(() => orionJson("/order_book"));
    const running = [queueRead(() => runningGate.promise), queueRead(() => runningGate.promise)];
    let started = false;
    const waiting = queueRead(async () => { started = true; });

    try {
      limitedGate.resolve(Response.json({}, { status: 429, headers: { "retry-after": String(seconds) } }));
      await assert.rejects(limited, { status: 429 });
      assert.equal(started, false);
      t.mock.timers.tick(seconds * 1000 - 1);
      await Promise.resolve();
      assert.equal(started, false, `waiting before ${seconds} seconds`);
      t.mock.timers.tick(1);
      await Promise.resolve();
      assert.equal(started, true, `resuming after ${seconds} seconds`);
      await waiting;
    } finally {
      runningGate.resolve();
      await Promise.all(running);
    }
  }
});

test("a long retry uses bounded timer slices without releasing the queue early", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout", "Date"], now: Date.now() });
  const schedule = globalThis.setTimeout;
  const scheduled: number[] = [];
  t.mock.method(globalThis, "setTimeout", (task: () => void, delay = 0) => {
    scheduled.push(delay);
    return schedule(task, delay);
  });
  const timerMax = 2_147_483_647;
  const remaining = 7000;
  pauseQueuedReads(timerMax + remaining);
  const abort = new AbortController();
  let started = false;
  const read = queueRead(async () => { started = true; }, abort.signal);
  try {
    assert.deepEqual(scheduled, [timerMax]);
    t.mock.timers.tick(timerMax);
    await Promise.resolve();
    assert.deepEqual(scheduled, [timerMax, remaining]);
    assert.equal(started, false);
    t.mock.timers.tick(remaining - 1);
    await Promise.resolve();
    assert.equal(started, false);
    t.mock.timers.tick(1);
    await read;
    assert.equal(started, true);
  } finally {
    abort.abort();
    await read.catch(() => {});
  }
});
