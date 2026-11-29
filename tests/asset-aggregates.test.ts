import assert from "node:assert/strict";
import { test } from "node:test";
import {
  assetTransferHistoryPath,
  assetTransferHistoryWindow,
  holderDistributionPath,
  parseAssetHolderDistribution,
  parseAssetTransferHistory,
} from "../src/lib/asset-aggregates";

const asset = "USDC:GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN";
const other = "USDC:GDHU6WRG4IEQXM5NZ4BMPKOXHW76MZM4Y2IEMFDVXBSDP6SJY4ITNPP2";
const snapshot = { id: "65728063", through_ledger: "65728063", closed_at: "2026-11-29T08:00:00Z" };
const amount = { amount: "9007199254740993.0000001", amount_atomic: "90071992547409930000001" };
const holder = {
  network: "public", asset, snapshot, as_of_ledger: snapshot.through_ledger,
  coverage: { complete: true, source: "holder_checkpoint", through_ledger: snapshot.through_ledger },
  positive_holders: { accounts: "1", contracts: "0", ...amount },
  buckets: [{ label: "Positive", min_atomic: "1", max_atomic: null, holders: "1", ...amount }],
  top: [],
};

test("holder aggregates verify the issuer, same-ledger scope, and exact positive balance", () => {
  assert.equal(holderDistributionPath(asset), `/assets/${asset.replace(":", "-")}/holders/distribution`);
  assert.equal(holderDistributionPath("XLM"), null);
  assert.equal(parseAssetHolderDistribution(holder, asset).buckets[0].amount, amount.amount);
  assert.throws(() => parseAssetHolderDistribution(holder, other), /snapshot could not be verified/);
  assert.throws(() => parseAssetHolderDistribution({ ...holder, as_of_ledger: "65728064" }, asset), /snapshot could not be verified/);
  assert.throws(() => parseAssetHolderDistribution({ ...holder, buckets: [] }, asset), /snapshot could not be verified/);
});

test("a top-holder percentage must reconcile to the same snapshot's exact balances", () => {
  const top = { ...amount, top_n: "1", measured_holders: "1", complete: true, pct_of_positive_balances: "25" };
  assert.throws(() => parseAssetHolderDistribution({ ...holder, top: [top] }, asset), /snapshot could not be verified/);
});

test("holder percentages retain reported precision, consistent rounding, and missing values", () => {
  // Same-ledger atomic balances and percentage from Orion's Circle USDC snapshot at ledger 65732351.
  const total = { amount: "329833409.2406482", amount_atomic: "3298334092406482" };
  const top = { top_n: "1", measured_holders: "1", complete: true,
    amount: "60590897.1028455", amount_atomic: "605908971028455" };
  const sampled = {
    ...holder, positive_holders: { ...total, accounts: "20", contracts: "0" },
    buckets: [{ ...holder.buckets[0], ...total, holders: "20" }],
  };
  for (const pct_of_positive_balances of ["18.3702", "18.3701", null]) {
    const parsed = parseAssetHolderDistribution({ ...sampled, top: [{ ...top, pct_of_positive_balances }] }, asset);
    assert.equal(parsed.top[0].pct_of_positive_balances, pct_of_positive_balances);
  }
  const empty = { amount: "0", amount_atomic: "0" };
  for (const pct_of_positive_balances of [null, "0.0000"]) {
    const parsed = parseAssetHolderDistribution({
      ...holder, positive_holders: { ...empty, accounts: "0", contracts: "0" }, buckets: [],
      top: [{ ...top, ...empty, measured_holders: "0", pct_of_positive_balances }],
    }, asset);
    assert.equal(parsed.top[0].pct_of_positive_balances, pct_of_positive_balances);
  }
});

test("daily transfer aggregates align to the completed UTC window and retain unavailable values", () => {
  assert.equal(assetTransferHistoryWindow(0), null);
  const window = assetTransferHistoryWindow(Date.parse("2026-11-29T00:30:00+01:00"))!;
  assert.deepEqual(window, { from: "2026-10-29", end: "2026-11-28" });
  assert.equal(assetTransferHistoryPath("XLM", window), "/assets/native/statistics/transfers?interval=day&from=2026-10-29&to=2026-11-27");
  const day = {
    start: "2026-11-26T00:00:00Z", complete: true, provisional: false,
    transfers: "0", amount: null, senders: null, recipients: null,
  };
  const raw = {
    network: "public", asset, snapshot, interval: "day",
    from: "2026-10-29T00:00:00Z", to: "2026-11-28T00:00:00Z",
    coverage: { source: "asset_transfer_segment_archive", complete: false, retained_through_ledger: "65728062" },
    _embedded: { records: [day, { ...day, start: "2026-11-27T00:00:00Z", complete: false, provisional: true, transfers: "17" }] },
  };
  const parsed = parseAssetTransferHistory(raw, asset, window);
  assert.equal(parsed.records.length, 30);
  assert.deepEqual(parsed.records.slice(-3).map(row => [row.state, row.transfers, row.amount]), [
    ["uncovered", null, null], ["covered", "0", null], ["provisional", "17", null],
  ]);
  assert.throws(() => parseAssetTransferHistory(raw, other, window), /window could not be verified/);
  assert.throws(() => parseAssetTransferHistory({ ...raw, _embedded: { records: [day, day] } }, asset, window), /window could not be verified/);
});
