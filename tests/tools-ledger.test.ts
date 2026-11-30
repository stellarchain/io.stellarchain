import assert from "node:assert/strict";
import { test } from "node:test";
import { MAX_LEDGER_READS, estimateLedgerAt, findLedgerAt, formatSpan, formatUtc, nextProbe, parseLedgerInput, parseTimeInput, type LedgerAtResult, type LedgerPoint } from "../src/lib/tools-ledger";

/**
 * A deterministic chain: ledger 1 carries no close time (the epoch), ledger 2
 * closes at `start`, and every later ledger closes 4 to 8 seconds after the one
 * before, with a long halt at one point. Close times strictly increase.
 */
function chain(length: number, start = Date.UTC(2015, 8, 30, 16, 46, 54)) {
  const times = [0, 0, start];
  let seed = 7;
  for (let sequence = 3; sequence <= length; sequence++) {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    const halt = sequence === Math.floor(length / 3) ? 67 * 60 * 1000 : 0;
    times.push(times[sequence - 1] + (4 + (seed % 5)) * 1000 + halt);
  }
  let reads = 0;
  const point = (sequence: number): LedgerPoint => ({ sequence, closedAt: times[sequence] });
  return {
    times, point, latest: point(length),
    read: async (sequence: number) => { reads++; assert.ok(sequence >= 1 && sequence <= length, `read ${sequence} inside the chain`); return point(sequence); },
    reads: () => reads,
    /** The last ledger closed at or before `time`, by brute force. */
    at: (time: number) => { let found = 0; for (let sequence = 1; sequence <= length; sequence++) if (times[sequence] <= time) found = sequence; return found; },
  };
}
const exact = (result: LedgerAtResult) => { assert.equal(result.kind, "exact", JSON.stringify(result)); return result as Extract<LedgerAtResult, { kind: "exact" }>; };

test("the ledger at a time is the last one closed at or before it, confirmed by its successor", async () => {
  const net = chain(200_000);
  for (const sequence of [3, 4, 1000, 66_666, 66_667, 123_456, 199_998, 199_999]) {
    const target = net.times[sequence] + 500; // half a second after the ledger closed, before the next
    const result = exact(await findLedgerAt(target, net.latest, net.read));
    assert.equal(result.ledger.sequence, net.at(target), `ledger at ${sequence}`);
    assert.equal(result.ledger.sequence, sequence);
    assert.equal(result.next?.sequence, sequence + 1);
    assert.ok(result.next!.closedAt > target);
    assert.ok(result.reads <= MAX_LEDGER_READS, `reads ${result.reads}`);
  }
});

test("a time that is exactly a close time settles on that ledger", async () => {
  const net = chain(50_000);
  const result = exact(await findLedgerAt(net.times[31_337], net.latest, net.read));
  assert.equal(result.ledger.sequence, 31_337);
  assert.equal(result.ledger.closedAt, net.times[31_337]);
});

test("a time inside a long halt resolves to the ledger before the halt", async () => {
  const net = chain(90_000);
  const before = 30_000 - 1; // the halt sits before ledger length / 3
  const target = net.times[before] + 30 * 60 * 1000;
  const result = exact(await findLedgerAt(target, net.latest, net.read));
  assert.equal(result.ledger.sequence, before);
  assert.equal(result.next?.sequence, before + 1);
});

test("lookups stay within the read bound across the whole chain", async () => {
  const net = chain(300_000);
  let worst = 0;
  for (let sequence = 5; sequence < 300_000; sequence += 7919) {
    const start = net.reads();
    const result = await findLedgerAt(net.times[sequence] + 1, net.latest, net.read);
    const used = net.reads() - start;
    worst = Math.max(worst, used);
    assert.equal(result.reads, used);
    assert.ok(used <= MAX_LEDGER_READS);
    assert.equal(exact(result).ledger.sequence, sequence);
  }
  assert.ok(worst >= 1);
});

test("a time at or after the latest ledger is reported as such, without a read", async () => {
  const net = chain(1000);
  for (const target of [net.latest.closedAt, net.latest.closedAt + 1, net.latest.closedAt + 86_400_000]) {
    assert.deepEqual(await findLedgerAt(target, net.latest, net.read), { kind: "after-latest", latest: net.latest, reads: 0 });
  }
  assert.equal(net.reads(), 0);
});

test("a time before the network's first timestamped ledger is reported, not answered with ledger 1", async () => {
  const net = chain(100_000);
  for (const target of [net.times[2] - 1, Date.UTC(2010, 0, 1), 1000]) {
    const result = await findLedgerAt(target, net.latest, net.read);
    assert.equal(result.kind, "before-first", String(target));
    assert.equal((result as Extract<LedgerAtResult, { kind: "before-first" }>).first.sequence, 2);
  }
  // The first timestamped ledger itself is an ordinary answer.
  assert.equal(exact(await findLedgerAt(net.times[2] + 100, net.latest, net.read)).ledger.sequence, 2);
});

test("a source that starts later is never read below its first ledger", async () => {
  const net = chain(100_000);
  const read = async (sequence: number) => { assert.ok(sequence >= 500, `read ${sequence} at or above the source's first ledger`); return net.point(sequence); };
  const early = await findLedgerAt(net.times[100], net.latest, read, { first: 500 });
  assert.deepEqual(early, { kind: "before-first", first: net.point(500), reads: early.reads });
  assert.equal(exact(await findLedgerAt(net.times[500] + 1, net.latest, read, { first: 500 })).ledger.sequence, 500);
  assert.equal(exact(await findLedgerAt(net.times[50_000] + 1, net.latest, read, { first: 500 })).ledger.sequence, 50_000);
});

test("when the read bound runs out the result is a range, not a claim", async () => {
  const net = chain(200_000);
  const target = net.times[77_777] + 1;
  const result = await findLedgerAt(target, net.latest, net.read, { maxReads: 2 });
  assert.equal(result.reads, 2);
  if (result.kind === "nearest") {
    assert.ok(result.low.closedAt <= target && result.high.closedAt > target);
    assert.ok(result.low.sequence <= 77_777 && result.high.sequence > 77_777);
  } else {
    assert.equal(result.kind, "before-first"); // no lower bound was read yet
  }
  const none = await findLedgerAt(target, net.latest, net.read, { maxReads: 0 });
  assert.equal(none.reads, 0);
  assert.notEqual(none.kind, "exact");
});

test("each read is reported and a failing read surfaces its error", async () => {
  const net = chain(10_000);
  const seen: number[] = [];
  await findLedgerAt(net.times[5000] + 1, net.latest, net.read, { onRead: (point, reads) => { seen.push(point.sequence); assert.equal(reads, seen.length); } });
  assert.ok(seen.length >= 1 && seen.every((sequence) => sequence >= 1 && sequence < 10_000));
  await assert.rejects(findLedgerAt(net.times[5000] + 1, net.latest, async () => { throw new Error("Ledger unavailable"); }), /Ledger unavailable/);
});

test("probes stay strictly inside the range and reach back when no lower bound is known", () => {
  const low = { sequence: 100, closedAt: 100_000 }, high = { sequence: 200, closedAt: 600_000 };
  assert.equal(nextProbe(low, high, 350_000, 5000), 150);
  assert.equal(nextProbe(low, high, 100_001, 5000), 101);
  assert.equal(nextProbe(low, high, 599_999, 5000), 199);
  assert.equal(nextProbe(low, high, 100_001, 5000, true), 150);
  assert.equal(nextProbe(null, high, 100_000, 5000), 100);
  assert.equal(nextProbe(null, high, 599_999, 5000), 199);
  // Never below ledger 2: the genesis ledger carries no close time.
  assert.equal(nextProbe(null, { sequence: 50, closedAt: 10_000_000 }, 0, 5000), 2);
});

test("a future time gets an estimate from the pace between two read ledgers", () => {
  const earlier = { sequence: 1000, closedAt: 0 }, latest = { sequence: 2000, closedAt: 6_000_000 };
  assert.deepEqual(estimateLedgerAt(6_000_000 + 60_000, latest, earlier), { sequence: 2010, secondsPerLedger: 6 });
  assert.equal(estimateLedgerAt(5_000_000, latest, earlier), null);
  assert.equal(estimateLedgerAt(7_000_000, latest, latest), null);
});

test("ledger sequences are read as typed, with separators", () => {
  assert.deepEqual(parseLedgerInput("50000000"), { ok: true, value: 50_000_000 });
  assert.deepEqual(parseLedgerInput(" #65,686,271 "), { ok: true, value: 65_686_271 });
  assert.deepEqual(parseLedgerInput("65 686 271"), { ok: true, value: 65_686_271 });
  assert.deepEqual(parseLedgerInput("4294967295"), { ok: true, value: 4294967295 });
  for (const text of ["", "  ", "0", "4294967296", "-5", "1.5", "abc", "12345678901", "1e6"]) assert.equal(parseLedgerInput(text).ok, false, text);
});

test("times are read as UTC unless a zone is given", () => {
  const expected = Date.UTC(2024, 1, 20, 17, 0, 0);
  for (const text of ["2024-02-20T17:00:00Z", "2024-02-20 17:00", "2024-02-20T17:00", "2024-02-20 17:00:00 UTC", "2024-02-20T18:00:00+01:00", "2024-02-20T12:00:00-0500", String(expected / 1000), String(expected)])
    assert.deepEqual(parseTimeInput(text), { ok: true, value: expected }, text);
  assert.deepEqual(parseTimeInput("2024-02-20"), { ok: true, value: Date.UTC(2024, 1, 20) });
  assert.deepEqual(parseTimeInput("2024-02-29T23:59:59.5Z"), { ok: true, value: Date.UTC(2024, 1, 29, 23, 59, 59, 500) });
});

test("times that are not real are refused", () => {
  for (const text of ["", "tomorrow", "2024-02-30", "2023-02-29", "2024-13-01", "2024-00-10", "2024-02-20 24:00", "2024-02-20 12:60", "2024-02-20T12:00:00+15:00", "20240220", "1969-12-31", "12345"])
    assert.equal(parseTimeInput(text).ok, false, text);
});

test("times and spans are written out exactly", () => {
  assert.equal(formatUtc(Date.UTC(2024, 1, 20, 17, 0, 5)), "2024-02-20 17:00:05 UTC");
  assert.equal(formatUtc(Date.UTC(2024, 1, 20, 17, 0, 5, 838)), "2024-02-20 17:00:05.838 UTC");
  assert.equal(formatSpan(0), "0 seconds");
  assert.equal(formatSpan(1000), "1 second");
  assert.equal(formatSpan(-90_000), "1 minute 30 seconds");
  assert.equal(formatSpan(3 * 86_400_000 + 4 * 3_600_000 + 5 * 60_000), "3 days 4 hours");
  assert.equal(formatSpan(400 * 86_400_000), "1 year 35 days");
});
