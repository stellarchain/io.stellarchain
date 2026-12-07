import { strict as assert } from "node:assert";
import { test } from "node:test";
import { createLiveTransactionReads, reportsLiveFailure, transactionWindowBehind } from "../src/lib/live-transactions";
import type { Ledger, Transaction } from "../src/lib/stellar-model";

const ledger = (sequence: number, successful = 0, failed = 0) => ({
  id: String(sequence), paging_token: String(sequence), sequence,
  successful_transaction_count: successful, failed_transaction_count: failed,
}) as Ledger;
const transaction = (ledger: number, index = 0) => ({
  id: `${ledger}-${index}`, paging_token: String(ledger * 1000 + index), ledger,
}) as Transaction;

// --- When does the window need a newer page?

test("a window is current when its newest transaction is in the newest ledger that carried any", () => {
  assert.equal(transactionWindowBehind([ledger(12, 3), ledger(11, 5)], [transaction(12, 2), transaction(12, 1), transaction(11)]), false);
  // The page was read a moment after a ledger the stream has not announced yet.
  assert.equal(transactionWindowBehind([ledger(12, 3)], [transaction(13)]), false);
});

test("a later ledger that carried transactions leaves the window behind", () => {
  assert.equal(transactionWindowBehind([ledger(13, 1), ledger(12, 3)], [transaction(12)]), true);
  assert.equal(transactionWindowBehind([ledger(13, 0, 4), ledger(12, 3)], [transaction(12)]), true, "failed transactions are listed too");
});

test("a later ledger without transactions changes nothing to show", () => {
  assert.equal(transactionWindowBehind([ledger(14), ledger(13), ledger(12, 3)], [transaction(12)]), false);
});

test("an empty window is behind only when some ledger held carried transactions", () => {
  assert.equal(transactionWindowBehind([ledger(12, 3)], []), true);
  assert.equal(transactionWindowBehind([ledger(12), ledger(11)], []), false);
  assert.equal(transactionWindowBehind([], []), false);
  assert.equal(transactionWindowBehind([], [transaction(12)]), false);
});

// --- One read per ledger

function reads(pace = 2000) {
  let now = 100_000, calls = 0;
  const delays: number[] = [];
  let outcome: () => Promise<Transaction[]> = async () => [transaction(12)];
  const feed = createLiveTransactionReads({
    read: () => { calls++; return outcome(); },
    retryDelay: (_error, attempt) => { delays.push(attempt); return 3000 * 2 ** attempt; },
    pace, now: () => now,
  });
  return {
    feed, delays,
    calls: () => calls,
    advance: (ms: number) => { now += ms; },
    now: () => now,
    reply: (next: () => Promise<Transaction[]>) => { outcome = next; },
  };
}

test("the first call fills the window, whatever the ledgers say", async () => {
  const r = reads();
  assert.deepEqual(await r.feed.next([], []), [transaction(12)]);
  assert.equal(r.calls(), 1);
  // A quiet network: no ledger held carried a transaction, yet older ones exist to show.
  const quiet = reads();
  assert.deepEqual(await quiet.feed.next([ledger(12), ledger(11)], []), [transaction(12)]);
});

test("a current window is not read again", async () => {
  const r = reads();
  const page = (await r.feed.next([ledger(12, 1)], []))!;
  r.advance(60_000);
  assert.equal(await r.feed.next([ledger(12, 1)], page), null);
  assert.equal(await r.feed.next([ledger(13), ledger(12, 1)], page), null, "an empty ledger is not a reason to read");
  assert.equal(r.calls(), 1);
});

test("each ledger that carried transactions is followed by one read", async () => {
  const r = reads();
  let page = (await r.feed.next([ledger(12, 1)], []))!;
  for (const sequence of [13, 14, 15]) {
    r.advance(5000);
    r.reply(async () => [transaction(sequence)]);
    const ledgers = [ledger(sequence, 2), ledger(sequence - 1, 1)];
    page = (await r.feed.next(ledgers, page))!;
    assert.equal(page[0].ledger, sequence);
    assert.equal(await r.feed.next(ledgers, page), null);
  }
  assert.equal(r.calls(), 4);
});

test("only one read is under way at a time", async () => {
  const r = reads();
  let finish: (page: Transaction[]) => void = () => assert.fail("no read started");
  r.reply(() => new Promise(resolve => { finish = resolve; }));
  const first = r.feed.next([ledger(12, 1)], []);
  assert.equal(await r.feed.next([ledger(12, 1)], []), null);
  assert.equal(await r.feed.next([ledger(13, 1), ledger(12, 1)], []), null);
  finish([transaction(12)]);
  assert.deepEqual(await first, [transaction(12)]);
  assert.equal(r.calls(), 1);
});

test("a page that does not reach the newest ledger is read again only after the shared page has changed", async () => {
  const r = reads(2000);
  const stale = (await r.feed.next([ledger(13, 1), ledger(12, 1)], []))!;
  assert.equal(stale[0].ledger, 12);
  r.advance(1999);
  assert.equal(await r.feed.next([ledger(13, 1), ledger(12, 1)], stale), null, "the relay would return the same page");
  r.advance(1);
  r.reply(async () => [transaction(13)]);
  assert.deepEqual(await r.feed.next([ledger(13, 1), ledger(12, 1)], stale), [transaction(13)]);
  assert.equal(r.calls(), 2);
});

test("a failed read rejects, waits out its retry delay and backs off; a success starts over", async () => {
  const r = reads();
  const failure = new Error("unavailable");
  r.reply(async () => { throw failure; });
  await assert.rejects(r.feed.next([], []), failure);
  r.advance(2999);
  assert.equal(await r.feed.next([], []), null);
  r.advance(1);
  await assert.rejects(r.feed.next([], []), failure);
  r.advance(5999);
  assert.equal(await r.feed.next([], []), null);
  r.advance(1);
  r.reply(async () => [transaction(12)]);
  assert.deepEqual(await r.feed.next([], []), [transaction(12)]);
  assert.deepEqual(r.delays, [0, 1]);

  r.advance(5000);
  r.reply(async () => { throw failure; });
  await assert.rejects(r.feed.next([ledger(13, 1)], [transaction(12)]), failure);
  assert.deepEqual(r.delays, [0, 1, 0], "an earlier outage does not lengthen the next one");
  assert.equal(r.calls(), 4);
});

test("how long the window has been behind is known, and ends when it is current", async () => {
  const r = reads();
  assert.equal(r.feed.behindSince, 0);
  r.reply(async () => { throw new Error("unavailable"); });
  const since = r.now();
  await assert.rejects(r.feed.next([], []));
  assert.equal(r.feed.behindSince, since);
  r.advance(40_000);
  await assert.rejects(r.feed.next([], []));
  assert.equal(r.feed.behindSince, since, "failed retries do not restart the clock");

  r.advance(20_000);
  r.reply(async () => [transaction(12)]);
  const page = (await r.feed.next([ledger(12, 1)], []))!;
  assert.equal(await r.feed.next([ledger(12, 1)], page), null);
  assert.equal(r.feed.behindSince, 0);

  r.advance(1000);
  assert.equal(await r.feed.next([ledger(13, 1), ledger(12, 1)], page), null, "too soon after the last read");
  assert.equal(r.feed.behindSince, r.now(), "the next ledger starts a new clock");
});

test("once nothing shows transactions the window is forgotten: the next reader fills it again", async () => {
  const r = reads();
  const page = (await r.feed.next([ledger(13, 1), ledger(12, 1)], []))!;
  await r.feed.next([ledger(13, 1), ledger(12, 1)], page);
  assert.notEqual(r.feed.behindSince, 0);
  r.feed.reset();
  assert.equal(r.feed.behindSince, 0);
  // No ledger asks for it and the pace has not passed, yet a new reader has nothing to show.
  assert.deepEqual(await r.feed.next([ledger(12)], []), [transaction(12)]);
  assert.equal(r.calls(), 2);
});

// --- When is a failed read the reader's business?

test("one lost request is not news; the next failure in a row is, and a rate limit is at once", () => {
  assert.equal(reportsLiveFailure(503, 1), false);
  assert.equal(reportsLiveFailure(undefined, 1), false, "a request that never got an answer");
  assert.equal(reportsLiveFailure(502, 2), true);
  assert.equal(reportsLiveFailure(undefined, 3), true);
  assert.equal(reportsLiveFailure(429, 1), true, "the source said when to ask again: waiting quietly would be minutes");
});

test("the latest failed read is kept with how many have failed in a row, filled window or not", async () => {
  const r = reads();
  assert.equal(r.feed.failure, null);
  const invalid = new Error("The live transaction feed returned an invalid response. Please try again.");
  r.reply(async () => { throw invalid; });
  await assert.rejects(r.feed.next([], []), invalid);
  assert.deepEqual(r.feed.failure, { error: invalid, consecutive: 1 });
  // Nothing changes while the read waits out its delay.
  r.advance(1000);
  assert.equal(await r.feed.next([], []), null);
  assert.deepEqual(r.feed.failure, { error: invalid, consecutive: 1 });
  r.advance(2000);
  const later = new Error("still unavailable");
  r.reply(async () => { throw later; });
  await assert.rejects(r.feed.next([], []), later);
  assert.deepEqual(r.feed.failure, { error: later, consecutive: 2 });
});

test("a read that succeeds ends the run of failures: the next one counts from one again", async () => {
  const r = reads();
  const failure = new Error("unavailable");
  r.reply(async () => { throw failure; });
  await assert.rejects(r.feed.next([], []), failure);
  r.advance(3000);
  await assert.rejects(r.feed.next([], []), failure);
  assert.equal(r.feed.failure?.consecutive, 2);
  r.advance(6000);
  r.reply(async () => [transaction(12)]);
  const page = (await r.feed.next([ledger(12, 1)], []))!;
  assert.equal(r.feed.failure, null);
  r.advance(5000);
  r.reply(async () => { throw failure; });
  await assert.rejects(r.feed.next([ledger(13, 1), ledger(12, 1)], page), failure);
  assert.deepEqual(r.feed.failure, { error: failure, consecutive: 1 });
});

test("forgetting the window forgets its failures and lets the next reader ask at once", async () => {
  const r = reads();
  const failure = new Error("unavailable");
  r.reply(async () => { throw failure; });
  await assert.rejects(r.feed.next([], []), failure);
  r.feed.reset();
  assert.equal(r.feed.failure, null);
  // Without the reset this call would wait out the three-second retry delay.
  r.reply(async () => [transaction(12)]);
  assert.deepEqual(await r.feed.next([], []), [transaction(12)]);
  // A falsy rejection is still a failed read.
  r.feed.reset();
  r.reply(async () => { throw undefined; });
  await assert.rejects(r.feed.next([], []));
  assert.deepEqual(r.feed.failure, { error: undefined, consecutive: 1 });
});
