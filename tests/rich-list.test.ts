import { test } from "node:test";
import assert from "node:assert/strict";
import * as rich from "../src/lib/rich-list";

const SNAPSHOT_LEDGER = 65340394;
const BURN = "GALAXYVOIDAOPZTDLHILAJQKCVVFMD4IKLXLSZV5YHO7VY74IWZILUTO";
const record = (
  rank: number,
  balance: string,
  id = "G" + String.fromCharCode(64 + rank).repeat(55),
) => ({
  account_id: id,
  paging_token: id,
  rank,
  native_balance: balance,
  label: rank === 2 ? "SDF Direct Development" : undefined,
  label_source: rank === 2 ? "directory" : undefined,
  category: rank === 2 ? "foundation" : undefined,
});
const raw = () => ({
  _embedded: {
    records: [
      record(1, "55.0000001", BURN),
      record(2, "20.0000002"),
      record(3, "10.0000003"),
    ],
  },
  leaderboard: {
    sort: "balance",
    order: "desc",
    total_tracked: 10000,
    funded_accounts: 9960820,
    latest_ledger: SNAPSHOT_LEDGER,
  },
  coverage: { complete: false },
});
test("ranked balances retain exact decimal strings and source-backed identity", () => {
  assert.equal(typeof rich.parseRichList, "function");
  const data = rich.parseRichList(raw());
  assert.equal(data._embedded.records[1].native_balance, "20.0000002");
  assert.equal(data._embedded.records[1].label, "SDF Direct Development");
  assert.equal(data._embedded.records[1].label_source, "directory");
});
test("burned XLM is excluded explicitly and remaining ranks/cumulative sums reconcile", () => {
  assert.equal(typeof rich.richListModel, "function");
  const model = rich.richListModel(rich.parseRichList(raw()), { sequence: SNAPSHOT_LEDGER, units: BigInt("1000000009") });
  assert.equal(model.burn?.account_id, BURN);
  assert.deepEqual(
    model.rows.map((r) => r.rank),
    [1, 2],
  );
  assert.equal(model.rows[0].balanceUnits, BigInt("200000002"));
  assert.equal(model.rows[1].cumulativeUnits, BigInt("300000005"));
  assert.equal(model.supplyUnits, BigInt("450000008"));
});
test("supply and concentration stay unavailable without a valid denominator or enough accounts", () => {
  assert.equal(typeof rich.richListModel, "function");
  const noLedger = rich.richListModel(rich.parseRichList(raw()));
  assert.equal(noLedger.supplyUnits, null);
  assert.equal(noLedger.concentration(10), null);
  assert.equal(noLedger.rows[0].share, null);
  const model = rich.richListModel(rich.parseRichList(raw()), { sequence: SNAPSHOT_LEDGER, units: BigInt("1000000009") });
  assert.equal(model.concentration(10), null);
  assert.ok(model.concentration(2)! > 66.66 && model.concentration(2)! < 66.67);
  assert.equal(
    rich.richListModel(rich.parseRichList(raw()), { sequence: SNAPSHOT_LEDGER, units: BigInt("10000000") }).supplyUnits,
    null,
  );
});
test("large XLM amounts and tiny shares format without losing stroops", () => {
  assert.equal(typeof rich.formatRichBalance, "function");
  assert.equal(
    rich.formatRichBalance(BigInt("554421152499502153")),
    "55,442,115,249.9502153",
  );
  assert.equal(rich.formatRichBalance(BigInt("1")), "0.0000001");
  assert.equal(rich.formatRichBalance(BigInt("10000000")), "1.0000000");
  assert.equal(rich.formatRichBalance(BigInt("12000000")), "1.2000000");
  assert.equal(rich.formatRichBalance(BigInt("0")), "0.0000000");
  assert.equal(rich.formatRichShare(0), "0%");
  assert.equal(rich.formatRichShare(0.000004), "<0.0001%");
  assert.equal(rich.formatRichShare(null), "—");
  // Fixed decimals, so neighbours in one column align: never "0.6%" beside "0.59%".
  assert.equal(rich.formatRichShare(0.6), "0.60%");
  assert.equal(rich.formatRichShare(0.59), "0.59%");
  assert.equal(rich.formatRichShare(53.1), "53.10%");
  assert.equal(rich.formatRichShare(0.005), "0.0050%");
});
test("invalid, duplicate and misordered records never become a plausible ranking", () => {
  assert.equal(typeof rich.parseRichList, "function");
  const duplicate = raw();
  duplicate._embedded.records[2].account_id =
    duplicate._embedded.records[1].account_id;
  assert.throws(() => rich.parseRichList(duplicate));
  const unsorted = raw();
  unsorted._embedded.records[2].native_balance = "30";
  assert.throws(() => rich.parseRichList(unsorted));
  const imprecise = raw();
  (imprecise._embedded.records[1] as Record<string, unknown>).native_balance =
    20.0000002;
  assert.throws(() => rich.parseRichList(imprecise));
  const gap = raw();
  gap._embedded.records[2].rank = 5;
  assert.throws(() => rich.parseRichList(gap));
});

test("a Rich List snapshot ledger is a positive uint32 sequence", () => {
  for (const latest_ledger of [0, -1, 12.5, 0x100000000]) {
    const source = raw();
    assert.throws(() => rich.parseRichList({ ...source, leaderboard: { ...source.leaderboard, latest_ledger } }), /ranking could not be verified/);
  }
  const source = raw();
  assert.equal(rich.parseRichList({
    ...source,
    leaderboard: { ...source.leaderboard, latest_ledger: 0xffffffff },
  }).leaderboard.latest_ledger, 0xffffffff);
});

const rankingPages = () => {
  const source = raw();
  const [first, second, third] = source._embedded.records;
  return {
    head: { ...source, _embedded: { records: [first] } },
    tail: { ...source, _embedded: { records: [second, third] }, has_more: false },
  };
};

test("a continuation can start after rank one and retains an explicit partial snapshot", () => {
  const { head, tail } = rankingPages();
  assert.throws(() => rich.parseRichList(tail), /ranking could not be verified/);
  const next = rich.parseRichListPage(tail);
  assert.deepEqual(next._embedded.records.map(row => row.rank), [2, 3]);
  assert.equal(next.coverage?.complete, false);
  assert.equal(next.has_more, false);
  assert.doesNotThrow(() => rich.validateRichListContinuation(rich.parseRichList(head), next));

  const olderHead = rich.parseRichList({
    ...head, coverage: undefined, leaderboard: { ...head.leaderboard, funded_accounts: null },
  });
  const olderTail = rich.parseRichListPage({
    ...tail, coverage: undefined, leaderboard: { ...tail.leaderboard, funded_accounts: undefined },
  });
  assert.doesNotThrow(() => rich.validateRichListContinuation(olderHead, olderTail));
});

test("a Rich List continuation cannot change the snapshot or contradict known coverage", () => {
  const { head, tail } = rankingPages();
  const first = rich.parseRichList(head);
  for (const changed of [
    { ...tail, leaderboard: { ...tail.leaderboard, latest_ledger: SNAPSHOT_LEDGER + 1 } },
    { ...tail, leaderboard: { ...tail.leaderboard, total_tracked: tail.leaderboard.total_tracked + 1 } },
    { ...tail, leaderboard: { ...tail.leaderboard, funded_accounts: tail.leaderboard.funded_accounts + 1 } },
    { ...tail, coverage: { complete: true } },
  ]) {
    const next = rich.parseRichListPage(changed);
    assert.throws(() => rich.validateRichListContinuation(first, next), /snapshot/i);
  }
});

test("snapshot coverage and funded totals cannot appear or disappear on later pages", () => {
  const { head, tail } = rankingPages();
  const first = rich.parseRichList(head);
  const next = rich.parseRichListPage(tail);
  const noFunded = (page: typeof head) => ({
    ...page, leaderboard: { ...page.leaderboard, funded_accounts: undefined },
  });
  for (const [start, continuation] of [
    [first, rich.parseRichListPage(noFunded(tail))],
    [rich.parseRichList(noFunded(head)), next],
    [first, rich.parseRichListPage({ ...tail, coverage: undefined })],
    [rich.parseRichList({ ...head, coverage: undefined }), next],
  ]) {
    assert.throws(() => rich.validateRichListContinuation(start, continuation), /snapshot/i);
  }
});

test("a Rich List continuation cannot overlap, repeat, skip or reorder admitted ranks", () => {
  const { head, tail } = rankingPages();
  const first = rich.parseRichList(head);
  const firstRow = head._embedded.records[0];
  for (const nextRow of [
    record(1, "20.0000002"),
    record(2, "20.0000002", firstRow.account_id),
    { ...record(2, "20.0000002"), paging_token: firstRow.paging_token },
    record(3, "20.0000002"),
    record(2, "55.0000002"),
  ]) {
    const next = rich.parseRichListPage({ ...tail, _embedded: { records: [nextRow] } });
    assert.throws(() => rich.validateRichListContinuation(first, next), /snapshot/i);
  }

  const invalid = rich.parseRichList(raw());
  assert.throws(() => rich.parseRichListPage({
    ...tail,
    _embedded: { records: [record(2, "20.0000002"), record(3, "20.0000001", invalid._embedded.records[1].account_id)] },
  }), /ranking could not be verified/);
  assert.throws(() => rich.parseRichListPage({
    ...tail, leaderboard: { ...tail.leaderboard, total_tracked: 2 },
  }), /ranking could not be verified/);
});

const ledger = (total_coins: unknown = "100.0000009") => ({
  sequence: SNAPSHOT_LEDGER,
  closed_at: "2026-11-29T10:00:00Z",
  paging_token: String(BigInt(SNAPSHOT_LEDGER) << BigInt(32)),
  total_coins,
});

test("the exact ranking ledger read admits total coins as unsigned stroops", () => {
  assert.equal(rich.parseRichListLedgerTotal(ledger(), SNAPSHOT_LEDGER), BigInt("1000000009"));
  assert.equal(
    rich.parseRichListLedgerTotal(ledger("105443902087.3472865"), SNAPSHOT_LEDGER),
    BigInt("1054439020873472865"),
  );
  assert.equal(
    rich.parseRichListLedgerTotal(ledger("922337203685.4775807"), SNAPSHOT_LEDGER),
    BigInt("9223372036854775807"),
  );
  for (const source of [
    ledger(null), ledger(100.0000009), ledger("0"), ledger("-100"), ledger("100.00000009"),
    ledger("1e2"), ledger("922337203685.4775808"),
    { ...ledger(), closed_at: "invalid" }, { ...ledger(), paging_token: "10" },
    { ...ledger(), sequence: SNAPSHOT_LEDGER + 1 },
  ]) {
    assert.throws(() => rich.parseRichListLedgerTotal(source, SNAPSHOT_LEDGER), /ledger total/i);
  }
});

test("a mismatched supply projection withholds shares without dropping exact balances", () => {
  const ranked = rich.parseRichList(raw());
  const units = rich.parseRichListLedgerTotal(ledger(), SNAPSHOT_LEDGER);
  const matched = rich.richListModel(ranked, { sequence: SNAPSHOT_LEDGER, units });
  assert.equal(matched.supplyUnits, BigInt("450000008"));
  assert.equal(rich.formatRichShare(matched.rows[0].share), "44.44%");

  const mismatched = rich.richListModel(ranked, { sequence: SNAPSHOT_LEDGER + 1, units });
  assert.equal(mismatched.supplyUnits, null);
  assert.equal(mismatched.rows[0].share, null);
  assert.equal(mismatched.rows[0].native_balance, "20.0000002");
});

test("top-level burn_account metadata reconciles burned supply when excluded from records", () => {
  const excludedPayload = {
    _embedded: {
      records: [
        record(1, "20.0000002"),
        record(2, "10.0000003"),
      ],
    },
    burn_account: {
      account_id: BURN,
      excluded_from_rankings: true,
      balance: "55.0000001",
      balance_stroops: "550000001",
    },
    leaderboard: {
      sort: "balance",
      order: "desc",
      total_tracked: 10000,
      funded_accounts: 9960820,
      latest_ledger: SNAPSHOT_LEDGER,
    },
    coverage: { complete: false },
  };
  const model = rich.richListModel(rich.parseRichList(excludedPayload), {
    sequence: SNAPSHOT_LEDGER,
    units: BigInt("1000000009"),
  });
  assert.equal(model.burn?.account_id, BURN);
  assert.equal(model.burnUnits, BigInt("550000001"));
  assert.equal(model.supplyUnits, BigInt("450000008"));
  assert.equal(model.rows[0].rank, 1);
});
