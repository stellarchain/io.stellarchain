import { test } from "node:test";
import assert from "node:assert/strict";
import * as rich from "../src/lib/rich-list";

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
    latest_ledger: 65340394,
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
  const model = rich.richListModel(rich.parseRichList(raw()), "100.0000009");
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
  const model = rich.richListModel(rich.parseRichList(raw()), "100.0000009");
  assert.equal(model.concentration(10), null);
  assert.ok(model.concentration(2)! > 66.66 && model.concentration(2)! < 66.67);
  assert.equal(
    rich.richListModel(rich.parseRichList(raw()), "1").supplyUnits,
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
