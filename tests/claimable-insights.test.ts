import { test } from "node:test";
import assert from "node:assert/strict";
import {
  balanceInsight,
  canClaimAt,
  claimableModel,
  claimObservationBoundaries,
  claimObservationTimes,
  claimWindow,
  conditionKind,
  neverClaimable,
  claimableSearch,
} from "../src/lib/claimable-insights";
import type { Claimable } from "../src/lib/explorer-discovery";

const T = Date.parse("2026-11-08T12:00:00Z");
const H = 3600000;
const iso = (t: number) => new Date(t).toISOString();
const before = (t: number) => ({ abs_before: iso(t) });
const SPONSOR = "GSPONSOR", ALICE = "GALICE", BOB = "GBOB";
const balance = (over: Partial<Claimable> = {}): Claimable => ({
  paging_token: "p",
  id: over.id ?? "b1",
  asset: "AQUA:GISSUER",
  amount: "10",
  sponsor: SPONSOR,
  claimants: [{ destination: ALICE, predicate: { unconditional: true } }],
  last_modified_ledger: 1,
  last_modified_time: iso(T - H),
  ...over,
});

test("the local claim observation advances at exact predicate boundaries and minute ticks", () => {
  const start = T;
  const closing = start + 25_000;
  const reopening = start + 45_000;
  const upcoming = start + H;
  const times = claimObservationBoundaries([
    balance({ claimants: [
      { destination: ALICE, predicate: before(closing) },
      { destination: BOB, predicate: { and: [{ not: before(reopening) }, before(upcoming)] } },
    ] }),
    balance({ claimants: [
      { destination: ALICE, predicate: { abs_before_epoch: "9223372036854775807" } },
      { destination: BOB, predicate: { or: [before(start + 10_000), { not: {} }] } },
      { destination: SPONSOR, predicate: { not: before(closing) } },
    ] }),
  ]);
  assert.deepEqual(times, [closing, reopening, upcoming]);
  assert.deepEqual(claimObservationTimes(times, closing - 1), { observedAt: start, nextAt: closing });
  assert.deepEqual(claimObservationTimes(times, closing), { observedAt: closing, nextAt: reopening });
  assert.deepEqual(claimObservationTimes(times, reopening + 1), { observedAt: reopening, nextAt: start + 60_000 });
  assert.deepEqual(claimObservationTimes(times, start + 60_000), { observedAt: start + 60_000, nextAt: start + 120_000 });
});

// Predicate evaluation
test("unconditional is always claimable; unknown shapes never are", () => {
  assert.equal(canClaimAt({ unconditional: true }, T, T), true);
  assert.equal(canClaimAt({}, T, T), false);
  assert.equal(canClaimAt(null, T, T), false);
});
test("unknown nested predicates cannot become claimable or known impossible", () => {
  for (const predicate of [
    { not: {} }, { not: { abs_before: "invalid" } },
    { not: { rel_before: "invalid" } },
    { or: [{ unconditional: true }, {}] },
    { and: [{ unconditional: true }, { not: {} }] },
    { unconditional: true, not: { unconditional: true } },
    { and: [{ unconditional: true }] },
    { not: { not: { not: { not: { unconditional: true } } } } },
    { abs_before: iso(T + H), abs_before_epoch: String(T / 1000) },
  ]) {
    assert.equal(canClaimAt(predicate, T, T), false);
    assert.equal(neverClaimable(predicate, T), false);
    assert.throws(() => claimWindow(predicate, T, T), /claim conditions.*verified/i);
    assert.throws(() => balanceInsight(balance({ claimants: [{ destination: ALICE, predicate }] }), T), /claim condition.*verified/i);
  }
});
test("valid int64 deadlines retain claimability beyond the calendar range", () => {
  const distant = { abs_before: "+292277026596-12-04T15:30:07Z", abs_before_epoch: "9223372036854775807" };
  assert.equal(canClaimAt(distant, T, T), true);
  assert.equal(canClaimAt({ abs_before: "+10000-01-01T00:00:00Z", abs_before_epoch: "253402300800" }, T, T), true);
  assert.equal(balanceInsight(balance({ claimants: [{ destination: ALICE, predicate: distant }] }), T).status, "open");
  const locked = claimWindow({ not: distant }, T, T);
  assert.equal(locked.open, false);
  assert.equal(locked.ever, true);
  assert.equal(canClaimAt({ rel_before: "9223372036854775807" }, T, T), true);
  assert.equal(canClaimAt({ not: { abs_before_epoch: "9223372036854775808" } }, T, T), false);
  assert.equal(canClaimAt({ not: { not: { not: { unconditional: true } } } }, T, T), false);
  assert.equal(neverClaimable({ not: { not: { not: { unconditional: true } } } }, T), true);
  assert.equal(claimWindow({ and: [{ not: { abs_before_epoch: "9223372036854775806" } }, distant] }, T, T).ever, true);
});
test("abs_before is claimable strictly before the deadline", () => {
  assert.equal(canClaimAt(before(T + 1), T, T), true);
  assert.equal(canClaimAt(before(T), T, T), false);
  assert.equal(canClaimAt({ abs_before_epoch: String((T + 1000) / 1000) }, T, T), true);
});
test("rel_before counts seconds from creation", () => {
  assert.equal(canClaimAt({ rel_before: "3600" }, T + H - 1, T), true);
  assert.equal(canClaimAt({ rel_before: 3600 }, T + H, T), false);
});
test("not, and, or combine predicates", () => {
  assert.equal(canClaimAt({ not: before(T + H) }, T, T), false);
  assert.equal(canClaimAt({ not: before(T + H) }, T + H, T), true);
  const windowed = { and: [{ not: before(T + H) }, before(T + 2 * H)] };
  assert.equal(canClaimAt(windowed, T, T), false);
  assert.equal(canClaimAt(windowed, T + 1.5 * H, T), true);
  assert.equal(canClaimAt(windowed, T + 2 * H, T), false);
  assert.equal(canClaimAt({ or: [before(T - 1), { unconditional: true }] }, T, T), true);
  assert.equal(canClaimAt({ and: [] }, T, T), false);
});
test("claim windows report when claimability opens and closes", () => {
  assert.deepEqual(claimWindow(before(T + H), T, T), { open: true, opensAt: null, closesAt: T + H, ever: true });
  assert.deepEqual(claimWindow({ not: before(T + H) }, T, T), { open: false, opensAt: T + H, closesAt: null, ever: true });
  const windowed = { and: [{ not: before(T + H) }, before(T + 2 * H)] };
  assert.deepEqual(claimWindow(windowed, T, T), { open: false, opensAt: T + H, closesAt: T + 2 * H, ever: true });
  assert.deepEqual(claimWindow(before(T - H), T, T), { open: false, opensAt: null, closesAt: null, ever: false });
});
test("conditions are classified by shape", () => {
  assert.equal(conditionKind({ unconditional: true }), "unconditional");
  assert.equal(conditionKind(before(T)), "deadline");
  assert.equal(conditionKind({ rel_before: "60" }), "deadline");
  assert.equal(conditionKind({ not: before(T) }), "timelock");
  assert.equal(conditionKind({ and: [{ not: before(T) }, before(T + H)] }), "window");
  assert.equal(conditionKind({ or: [{ unconditional: true }] }), "custom");
});

// Balance-level status
test("the common airdrop shape is open for the recipient and reclaimable by the sponsor later", () => {
  const r = balanceInsight(
    balance({
      claimants: [
        { destination: SPONSOR, predicate: { not: before(T + 24 * H) } },
        { destination: ALICE, predicate: { unconditional: true } },
      ],
    }),
    T,
  );
  assert.equal(r.status, "open");
  assert.equal(r.condition, "unconditional");
  assert.deepEqual(r.recipients, [ALICE]);
  assert.equal(r.closesAt, null);
  assert.equal(r.reclaimable, true);
  assert.equal(r.reclaimAt, T + 24 * H);
});
test("locked balances report when the first recipient can claim", () => {
  const r = balanceInsight(
    balance({
      claimants: [
        { destination: ALICE, predicate: { not: before(T + 2 * H) } },
        { destination: BOB, predicate: { not: before(T + H) } },
      ],
    }),
    T,
  );
  assert.equal(r.status, "locked");
  assert.equal(r.opensAt, T + H);
  assert.equal(r.reclaimable, false);
});
test("lapsed balances can no longer be claimed by recipients", () => {
  const r = balanceInsight(
    balance({
      claimants: [
        { destination: ALICE, predicate: before(T - 1) },
        { destination: SPONSOR, predicate: { unconditional: true } },
      ],
    }),
    T,
  );
  assert.equal(r.status, "lapsed");
  assert.equal(r.reclaimAt, T);
});
test("an open balance closes when the last open recipient's deadline passes", () => {
  const r = balanceInsight(
    balance({
      claimants: [
        { destination: ALICE, predicate: before(T + H) },
        { destination: BOB, predicate: before(T + 3 * H) },
      ],
    }),
    T,
  );
  assert.equal(r.closesAt, T + 3 * H);
});
test("overlapping and same-instant claimant handoffs never create a balance deadline", () => {
  for (const opens of [T + H, T + 2 * H]) {
    const balanceWithHandoff = balance({
      claimants: [
        { destination: ALICE, predicate: before(T + 2 * H) },
        { destination: BOB, predicate: { not: before(opens) } },
      ],
    });
    const insight = balanceInsight(balanceWithHandoff, T);
    assert.equal(insight.status, "open");
    assert.equal(insight.closesAt, null);
    assert.deepEqual(claimableModel([balanceWithHandoff], T).closingSoon, []);
  }
});

test("overlapping finite claimant windows delay closure but a disjoint window does not", () => {
  const closes = T + 2 * H;
  const laterCloses = T + 4 * H;
  const subject = (opens: number) => balance({
    claimants: [
      { destination: ALICE, predicate: before(closes) },
      { destination: BOB, predicate: { and: [{ not: before(opens) }, before(laterCloses)] } },
    ],
  });
  assert.equal(balanceInsight(subject(T + H), T).closesAt, laterCloses);
  assert.equal(balanceInsight(subject(T + 3 * H), T).closesAt, closes);
  assert.equal(balanceInsight(subject(T + 3 * H), closes).opensAt, T + 3 * H);
  assert.equal(balanceInsight(subject(T + 3 * H), laterCloses).status, "lapsed");
});

test("a recipient's reopen can cover another claimant's later closing boundary", () => {
  const interval = (opens: number, closes: number) => ({ and: [{ not: before(opens) }, before(closes)] });
  const alternating = balance({
    claimants: [
      { destination: ALICE, predicate: { or: [before(T + H), interval(T + 2 * H, T + 4 * H)] } },
      { destination: BOB, predicate: interval(T + H, T + 3 * H) },
    ],
  });
  assert.equal(balanceInsight(alternating, T).closesAt, T + 4 * H);
});

test("a balance whose only claimant is the sponsor treats it as the recipient", () => {
  const r = balanceInsight(balance({ claimants: [{ destination: SPONSOR, predicate: { unconditional: true } }] }), T);
  assert.equal(r.status, "open");
  assert.equal(r.reclaimable, false);
  assert.deepEqual(r.recipients, [SPONSOR]);
});

// Model
test("the model aggregates status, assets, sponsors, claimants and last updates", () => {
  const m = claimableModel(
    [
      balance({ id: "a", last_modified_time: iso(T - 2 * H), asset: "native", amount: "5" }),
      balance({ id: "b", last_modified_time: iso(T - H), claimants: [{ destination: BOB, predicate: { not: before(T + H) } }] }),
      balance({ id: "c", last_modified_time: iso(T), sponsor: "GOTHER", claimants: [{ destination: ALICE, predicate: before(T - 1) }, { destination: BOB, predicate: { unconditional: true } }, { destination: "GC", predicate: { unconditional: true } }] }),
    ],
    T + 1,
  );
  assert.equal(m.count, 3);
  assert.deepEqual(m.status, { open: 2, locked: 1, lapsed: 0 });
  assert.equal(m.from, T - 2 * H);
  assert.equal(m.to, T);
  assert.equal(m.xlm, 5);
  assert.deepEqual(m.assets.map((a) => [a.key, a.count]), [["AQUA:GISSUER", 2], ["native", 1]]);
  assert.deepEqual(m.sponsors.map((s) => [s.key, s.count]), [[SPONSOR, 2], ["GOTHER", 1]]);
  assert.equal(m.recipients, 3);
  assert.deepEqual(m.claimantCounts, { "1": 2, "2": 0, "3–5": 1, "6+": 0 });
  assert.deepEqual(m.unlockingSoon.map((r) => r.id), ["b"]);
  const total = m.timeline.reduce((n, b) => n + b.open + b.locked + b.lapsed, 0);
  assert.equal(total, 3);
  assert.ok(m.timeline.length <= 49);
});
test("an empty window yields an empty model", () => {
  const m = claimableModel([], T);
  assert.equal(m.count, 0);
  assert.deepEqual(m.timeline, []);
  assert.equal(m.from, null);
});
test("a multi-year balance sample keeps the timeline bounded without losing balances", () => {
  const m = claimableModel([
    balance({ id: "old", last_modified_time: "2020-01-01T00:00:00Z" }),
    balance({ id: "recent", last_modified_time: iso(T) }),
  ], T);
  assert.ok(m.timeline.length <= 49, `Expected at most 49 buckets, got ${m.timeline.length}`);
  assert.equal(m.timeline.reduce((n, b) => n + b.open + b.locked + b.lapsed, 0), 2);
  assert.equal(m.timeline[0].open, 1);
  assert.equal(m.timeline.at(-1)?.open, 1);
});
test("records with unparseable times are ignored", () => {
  assert.equal(claimableModel([balance({ last_modified_time: "bad" })], T).count, 0);
});

test("never-claimable predicates are detected", () => {
  assert.equal(neverClaimable({ not: { unconditional: true } }, T), true);
  assert.equal(neverClaimable({}, T), false);
  assert.equal(neverClaimable({ unconditional: true }, T), false);
  assert.equal(neverClaimable({ not: before(T) }, T), false);
});
test("vote-style locks: a never-claimable marker is not a recipient", () => {
  const r = balanceInsight(
    balance({
      sponsor: "GRELAYER",
      claimants: [
        { destination: "GMARKET", predicate: { not: { unconditional: true } } },
        { destination: ALICE, predicate: { not: before(T + H) } },
      ],
    }),
    T,
  );
  assert.equal(r.marker, true);
  assert.deepEqual(r.recipients, [ALICE]);
  assert.equal(r.condition, "timelock");
  assert.equal(r.status, "locked");
  assert.equal(r.opensAt, T + H);
  assert.equal(claimableModel([balance({ claimants: [{ destination: "GM", predicate: { not: { unconditional: true } } }, { destination: ALICE, predicate: { unconditional: true } }] })], T).markers, 1);
});

test("one search box: address → claimant, CODE:ISSUER or XLM → asset, else loaded-row text", () => {
  const G = "GB4NLVHUFFJYUG5PMJRPSOOXGM6GRKNKWJ2BMJQATAZOEG2GZD2PVN27";
  const issuer = G;
  assert.deepEqual(claimableSearch(G), { params: "&claimant=" + G, claimant: G, asset: null, text: "" });
  const b = claimableSearch("AQUA:" + issuer);
  assert.equal(b.asset, "AQUA:" + issuer);
  assert.equal(b.params, "&asset=" + encodeURIComponent("AQUA:" + issuer));
  assert.deepEqual(claimableSearch(" xlm "), { params: "&asset=native", claimant: null, asset: "native", text: "" });
  assert.deepEqual(claimableSearch("dICE"), { params: "", claimant: null, asset: null, text: "dICE" });
  assert.deepEqual(claimableSearch(""), { params: "", claimant: null, asset: null, text: "" });
  assert.equal(claimableSearch("GNOTANADDRESS").text, "GNOTANADDRESS");
});

test("malformed issued claimable searches remain loaded-row text", () => {
  const asset = "AQUA:GB4NLVHUFFJYUG5PMJRPSOOXGM6GRKNKWJ2BMJQATAZOEG2GZD2PVN27";
  for (const query of [asset + ":", asset + "::extra", asset.slice(0, -1) + "A"]) {
    assert.deepEqual(claimableSearch(query), { params: "", claimant: null, asset: null, text: query });
  }
});
