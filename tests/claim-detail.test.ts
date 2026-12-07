import assert from "node:assert/strict";
import { test } from "node:test";
import { StrKey } from "@stellar/stellar-sdk/base";
import { claimantReadings, claimantSummary, claimTrack } from "../src/lib/claim-detail";
import { hasClaimableBalanceIdentity, parseClaimableDetail } from "../src/lib/claimable-detail-read";
import { predicateWords } from "../src/lib/claimable-insights";
import type { Claimable } from "../src/lib/explorer-discovery";
import { readWatch } from "../src/lib/watch-digest";

const SPONSOR = "GBFJ5TMQINXXKN2CO3NFT2ESI4RZONHHBQ65CFWSWYUWUDSIPU6HWET2";
const OTHER = "GDUY7J7A33TQWOSOQGDO776GGLM3UQERL4J3SPT56F6YS4ID7MLDERI4";
const CREATED = Date.parse("2026-11-01T00:00:00Z");
const DAY = 86400000;
const epoch = (time: number) => String(Math.trunc(time / 1000));
const balance = (claimants: Claimable["claimants"]): Claimable => ({
  paging_token: "1", id: "00000000" + "ab".repeat(32), asset: "native", amount: "1.0000001", sponsor: SPONSOR,
  claimants, last_modified_ledger: 1, last_modified_time: "2026-11-01T00:00:00Z",
});

test("claimable admission binds exact hex identity without treating the cursor as an alias", () => {
  const record = balance([{ destination: OTHER, predicate: { unconditional: true } }]);
  const candidate = { ...record, paging_token: "9007199254740993" };
  const upper = record.id.toUpperCase();
  assert.equal(hasClaimableBalanceIdentity(candidate, upper), true);
  assert.equal(parseClaimableDetail(candidate, upper), candidate);
  assert.equal(hasClaimableBalanceIdentity(candidate, "00000000" + "c".repeat(64)), false);
  assert.equal(hasClaimableBalanceIdentity({ id: candidate.paging_token }, upper), false);
  assert.throws(() => parseClaimableDetail({ ...candidate, amount: 1.0000001 }, upper), /valid record/);
  assert.throws(() => parseClaimableDetail({ ...candidate, claimants: [null] }, upper), /valid record/);
});

const claimantSet = Array.from({ length: 11 }, (_, index) => ({
  destination: StrKey.encodeEd25519PublicKey(Buffer.alloc(32, index + 1)),
  predicate: { unconditional: true },
}));
const protocolMaximum = { ...balance(claimantSet.slice(0, 10)), amount: "922337203685.4775807" };

test("claimable detail and Watch preserve the maximum exact amount and 10 claimants", () => {
  const ref = { kind: "claimable" as const, id: protocolMaximum.id };
  assert.equal(parseClaimableDetail(protocolMaximum, ref.id).amount, protocolMaximum.amount);
  assert.deepEqual(readWatch(ref, protocolMaximum), {
    state: "read", facts: { amount: protocolMaximum.amount, claimants: "10", last_modified_ledger: "1" },
  });
});

test("one quantum above the claimable int64 limit is withheld", () => {
  const record = { ...protocolMaximum, amount: "922337203685.4775808" };
  const ref = { kind: "claimable" as const, id: record.id };
  assert.throws(() => parseClaimableDetail(record, ref.id), /valid record/);
  assert.deepEqual(readWatch(ref, record), {
    state: "read", facts: { claimants: "10", last_modified_ledger: "1" },
  });
});

test("an 11-member claimant list is withheld while exact amount and ledger remain available", () => {
  const record = { ...protocolMaximum, claimants: claimantSet };
  const ref = { kind: "claimable" as const, id: record.id };
  assert.throws(() => parseClaimableDetail(record, ref.id), /valid record/);
  assert.deepEqual(readWatch(ref, record), {
    state: "read", facts: { amount: record.amount, last_modified_ledger: "1" },
  });
});

test("older detail responses preserve optional omissions and raw unknown predicates", () => {
  const predicate = { not: {} };
  const record = {
    id: "00000000" + "ab".repeat(32), asset: "native", amount: "1.0000001",
    claimants: [{ destination: OTHER, predicate }], last_modified_ledger: 1,
  };
  for (const candidate of [record, { ...record, sponsor: null, last_modified_time: null }]) {
    const parsed = parseClaimableDetail(candidate, record.id);
    assert.equal(parsed, candidate);
    const [reading] = claimantReadings(parsed, CREATED + DAY);
    assert.equal(reading.state, "unverified");
    assert.equal(reading.predicate, predicate);
  }
  const legacy = parseClaimableDetail({ ...record, claimants: [{ destination: OTHER }] }, record.id);
  assert.equal(claimantReadings(legacy, CREATED + DAY)[0].state, "unverified");
});

test("active claimable detail admits only an optional open observation through its modification", () => {
  const record = { ...balance([{ destination: OTHER, predicate: { unconditional: true } }]), last_modified_ledger: 30 };
  for (const evidence of [
    {}, { state: null, snapshot: null }, { state: "open" },
    { state: "open", snapshot: { through_ledger: 30 } }, { snapshot: { through_ledger: "31" } },
  ]) {
    const candidate = { ...record, ...evidence };
    assert.equal(parseClaimableDetail(candidate, record.id), candidate);
  }
  for (const evidence of [
    { state: "claimed" }, { state: "clawed_back" }, { state: "unknown" },
    { state: "open", snapshot: { through_ledger: 29 } }, { snapshot: { through_ledger: "29" } },
    { snapshot: { through_ledger: "3e1" } }, { snapshot: [] },
  ]) assert.throws(() => parseClaimableDetail({ ...record, ...evidence }, record.id), /valid record/);
});

test("a predicate reads as a plain condition", () => {
  assert.equal(predicateWords({ unconditional: true }, CREATED), "at any time");
  assert.equal(predicateWords({ not: { unconditional: true } }, CREATED), "never");
  assert.equal(predicateWords({ abs_before: "2026-11-22T10:22:26Z", abs_before_epoch: "1795342946" }, CREATED), "before 22 Nov 2026, 10:22 UTC");
  assert.equal(predicateWords({ not: { abs_before: "2026-11-22T10:22:26Z", abs_before_epoch: "1795342946" } }, CREATED), "from 22 Nov 2026, 10:22 UTC");
  assert.equal(predicateWords({ rel_before: "86400" }, CREATED), "before 2 Nov 2026, 00:00 UTC");
  assert.equal(
    predicateWords({ and: [{ not: { abs_before_epoch: epoch(CREATED + DAY) } }, { abs_before_epoch: epoch(CREATED + 3 * DAY) }] }, CREATED),
    "from 2 Nov 2026, 00:00 UTC and before 4 Nov 2026, 00:00 UTC",
  );
});

test("a predicate it cannot read says so instead of guessing", () => {
  assert.equal(predicateWords(null, CREATED), "under a condition this page cannot read");
  assert.equal(predicateWords({ surprise: true }, CREATED), "under a condition this page cannot read");
});

test("relative claim windows use the creation time when Orion supplies it", () => {
  const subject = {
    ...balance([{ destination: OTHER, predicate: { rel_before: "86400" } }]),
    created_at: "2026-11-01T00:00:00Z",
    last_modified_time: "2026-11-03T00:00:00Z",
  };
  const now = CREATED + 2 * DAY;
  const readings = claimantReadings(subject, now);
  assert.equal(readings[0].state, "closed");
  assert.equal(claimTrack(subject, readings, now).from, CREATED);
  assert.equal(claimantReadings({ ...subject, created_at: null }, now)[0].state, "unverified");
});

test("claimant words and state reject the same inconsistent conditions and retain the raw predicate", () => {
  const predicates = [
    { abs_before: "2026-11-22T10:22:26Z", abs_before_epoch: "1" },
    { unconditional: true, rel_before: "10" },
    { rel_before: "0.5" },
    { not: { abs_before_epoch: "9223372036854775808" } },
    { or: [{ unconditional: true }, { rel_before: "-1" }] },
  ];
  const readings = claimantReadings(
    balance(predicates.map((predicate) => ({ destination: OTHER, predicate }))),
    CREATED,
  );
  for (const [index, reading] of readings.entries()) {
    assert.equal(reading.state, "unverified");
    assert.equal(reading.opensAt, null);
    assert.equal(reading.closesAt, null);
    assert.equal(reading.predicate, predicates[index]);
    assert.equal(reading.words, "under a condition this page cannot read");
  }
});

test("valid int64 deadlines outside the calendar remain readable", () => {
  const far = { abs_before: "+292277026596-12-04T15:30:07Z", abs_before_epoch: "9223372036854775807" };
  assert.equal(predicateWords(far, CREATED), "before the far future");
  assert.equal(predicateWords({ not: { rel_before: "9223372036854775807" } }, CREATED), "from the far future");
});

test("claimants get a role and a state now", () => {
  const now = CREATED + 2 * DAY;
  const readings = claimantReadings(
    balance([
      { destination: OTHER, predicate: { abs_before_epoch: epoch(CREATED + 5 * DAY) } },
      { destination: SPONSOR, predicate: { not: { abs_before_epoch: epoch(CREATED + 5 * DAY) } } },
    ]),
    now,
  );
  assert.deepEqual(readings.map((reading) => [reading.role, reading.state]), [["recipient", "open"], ["sponsor", "later"]]);
  assert.equal(readings[0].closesAt, CREATED + 5 * DAY);
  assert.equal(readings[1].opensAt, CREATED + 5 * DAY);
});

test("a claimant that can never claim is a marker, and a passed deadline is closed", () => {
  const readings = claimantReadings(
    balance([
      { destination: OTHER, predicate: { not: { unconditional: true } } },
      { destination: SPONSOR, predicate: { abs_before_epoch: epoch(CREATED + DAY) } },
    ]),
    CREATED + 2 * DAY,
  );
  assert.deepEqual(readings.map((reading) => [reading.role, reading.state]), [["marker", "never"], ["sponsor", "closed"]]);
});

test("a sole claimant that sponsors its own balance is the recipient", () => {
  const [reading] = claimantReadings(balance([{ destination: SPONSOR, predicate: { unconditional: true } }]), CREATED + DAY);
  assert.deepEqual([reading.role, reading.state], ["recipient", "open"]);
});

test("an unreadable predicate is unverified, never treated as open or closed", () => {
  const [reading] = claimantReadings(balance([{ destination: OTHER, predicate: { surprise: true } }]), CREATED + DAY);
  assert.equal(reading.state, "unverified");
  const track = claimTrack(balance([{ destination: OTHER, predicate: { surprise: true } }]), [reading], CREATED + DAY);
  assert.deepEqual(track.open, [[]]);
});

test("the track spans from the last change past the last boundary, with now inside it", () => {
  const now = CREATED + 2 * DAY;
  const subject = balance([
    { destination: OTHER, predicate: { abs_before_epoch: epoch(CREATED + 5 * DAY) } },
    { destination: SPONSOR, predicate: { not: { abs_before_epoch: epoch(CREATED + 5 * DAY) } } },
  ]);
  const readings = claimantReadings(subject, now);
  const track = claimTrack(subject, readings, now);
  assert.equal(track.from, CREATED);
  assert.ok(track.to > CREATED + 5 * DAY);
  assert.ok(track.now > 0 && track.now < 1);
  // The recipient is open from the start until the deadline; the sponsor from the deadline to the end.
  assert.equal(track.open[0].length, 1);
  assert.equal(track.open[0][0][0], 0);
  assert.ok(Math.abs(track.open[0][0][1] - track.open[1][0][0]) < 0.03);
  assert.equal(track.open[1][0][1], 1);
});

test("an unconditional claim fills the whole track", () => {
  const subject = balance([{ destination: OTHER, predicate: { unconditional: true } }]);
  const readings = claimantReadings(subject, CREATED + DAY);
  assert.deepEqual(claimTrack(subject, readings, CREATED + DAY).open, [[[0, 1]]]);
});

test("only a claimant whose window is open at the observed time counts as able to claim", () => {
  const now = CREATED + 2 * DAY;
  const readings = claimantReadings(
    balance([
      { destination: OTHER, predicate: { unconditional: true } },
      { destination: claimantSet[0].destination, predicate: { not: { abs_before_epoch: epoch(CREATED + 5 * DAY) } } },
      { destination: claimantSet[1].destination, predicate: { abs_before_epoch: epoch(CREATED + DAY) } },
      { destination: claimantSet[2].destination, predicate: { not: { unconditional: true } } },
      { destination: claimantSet[3].destination, predicate: { surprise: true } },
    ]),
    now,
  );
  assert.deepEqual(readings.map((reading) => reading.state), ["open", "later", "closed", "never", "unverified"]);
  assert.equal(claimantSummary(readings), "1 can claim now · 1 later · 1 closed · 1 never · 1 unverified");
});

test("a claimant stops counting as able to claim once its window closes", () => {
  const subject = balance([
    { destination: OTHER, predicate: { abs_before_epoch: epoch(CREATED + 5 * DAY) } },
    { destination: SPONSOR, predicate: { unconditional: true } },
  ]);
  assert.equal(claimantSummary(claimantReadings(subject, CREATED + 2 * DAY)), "2 can claim now");
  // The deadline itself is already outside the window.
  assert.equal(claimantSummary(claimantReadings(subject, CREATED + 5 * DAY)), "1 can claim now · 1 closed");
  assert.equal(claimantSummary(claimantReadings(subject, CREATED + 6 * DAY)), "1 can claim now · 1 closed");
});

test("a balance nobody can claim at the observed time says so with an exact zero", () => {
  const lapsed = claimantReadings(
    balance([
      { destination: OTHER, predicate: { abs_before_epoch: epoch(CREATED + DAY) } },
      { destination: SPONSOR, predicate: { not: { unconditional: true } } },
    ]),
    CREATED + 2 * DAY,
  );
  assert.equal(claimantSummary(lapsed), "0 can claim now · 1 closed · 1 never");
  const locked = claimantReadings(balance([{ destination: OTHER, predicate: { not: { abs_before_epoch: epoch(CREATED + 5 * DAY) } } }]), CREATED + 2 * DAY);
  assert.equal(claimantSummary(locked), "0 can claim now · 1 later");
  assert.equal(claimantSummary([]), "0 can claim now");
});

test("an unreadable predicate is counted as unverified, never as able to claim", () => {
  const readings = claimantReadings(balance([{ destination: OTHER, predicate: { surprise: true } }, { destination: SPONSOR, predicate: null }]), CREATED + DAY);
  assert.equal(claimantSummary(readings), "0 can claim now · 2 unverified");
});

