import assert from "node:assert/strict";
import { test } from "node:test";
import {
  assetTransferHistoryPath,
  assetTransferHistoryWindow,
  holderDistributionPath,
  parseAssetHolderDistribution,
  parseAssetTransferHistory,
} from "../src/lib/asset-aggregates";
import { createOrionRelay } from "../src/lib/orion-relay";
import { formatStellarAmount } from "../src/lib/stellar-amount";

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

test("complete holder buckets reconcile counts and admit only feasible exact balances", () => {
  const zero = { min_atomic: "0", max_atomic: "0", label: "Zero", holders: "3", amount: "0", amount_atomic: "0" };
  const [positive] = holder.buckets;
  const valid = { ...holder, buckets: [zero, positive] };
  assert.deepEqual(parseAssetHolderDistribution(valid, asset).buckets, valid.buckets);
  assert.throws(() => parseAssetHolderDistribution({ ...valid, buckets: [zero, { ...positive, holders: "99" }] }, asset), /snapshot could not be verified/);
  assert.throws(() => parseAssetHolderDistribution({ ...valid, buckets: [zero, { ...positive, holders: "0" }] }, asset), /snapshot could not be verified/);
  assert.throws(() => parseAssetHolderDistribution({ ...holder, buckets: [{ ...positive, min_atomic: "0" }] }, asset), /snapshot could not be verified/);
  assert.throws(() => parseAssetHolderDistribution({ ...valid, buckets: [zero, { ...positive, max_atomic: "90071992547409930000000" }] }, asset), /snapshot could not be verified/);
  assert.throws(() => parseAssetHolderDistribution({ ...valid, buckets: [zero, { ...positive, min_atomic: "90071992547409930000002" }] }, asset), /snapshot could not be verified/);
  const incomplete = { ...valid, positive_holders: { ...holder.positive_holders, accounts: "99" }, coverage: { ...holder.coverage, complete: false } };
  const explicitGap = { ...incomplete, coverage: { ...holder.coverage, missing_ranges: [{ from_ledger: 65728061, to_ledger: 65728062 }] } };
  for (const partial of [incomplete, explicitGap]) {
    const parsed = parseAssetHolderDistribution(partial, asset);
    assert.deepEqual(parsed.buckets, valid.buckets);
    assert.equal(parsed.complete, false);
  }
});

const twoPositiveHolders = {
  ...holder,
  positive_holders: { ...holder.positive_holders, accounts: "2" },
  buckets: [{ ...holder.buckets[0], holders: "2" }],
};

test("a complete top row cannot measure more than the certified positive population", () => {
  const top = { ...amount, top_n: "10", measured_holders: "3", complete: true, pct_of_positive_balances: "100" };
  assert.throws(() => parseAssetHolderDistribution({ ...twoPositiveHolders, top: [top] }, asset), /snapshot could not be verified/);
});

test("a complete top row leaves positive atomic units for measured and remaining holders", () => {
  const top = { ...amount, top_n: "1", measured_holders: "1", complete: true, pct_of_positive_balances: "100" };
  assert.throws(() => parseAssetHolderDistribution({ ...twoPositiveHolders, top: [top] }, asset), /snapshot could not be verified/);
  const zero = { ...top, amount: "0", amount_atomic: "0", pct_of_positive_balances: "0" };
  assert.throws(() => parseAssetHolderDistribution({ ...twoPositiveHolders, top: [zero] }, asset), /snapshot could not be verified/);
  const observed = { ...top, top_n: "10", amount: "1.0000001", amount_atomic: "10000001", pct_of_positive_balances: null };
  assert.deepEqual(parseAssetHolderDistribution({ ...twoPositiveHolders, top: [observed] }, asset).top, [observed]);
});

const rankedHolders = {
  ...holder,
  positive_holders: { accounts: "3", contracts: "0", amount_atomic: "851", amount: "0.0000851" },
  buckets: [
    { label: "Small", min_atomic: "1", max_atomic: "299", holders: "1", amount_atomic: "100", amount: "0.0000100" },
    { label: "Large", min_atomic: "300", max_atomic: "500", holders: "2", amount_atomic: "751", amount: "0.0000751" },
    { label: "Empty", min_atomic: "501", max_atomic: null, holders: "0", amount_atomic: "0", amount: "0" },
  ],
};

function largestClaim(amount_atomic: string, pct_of_positive_balances: string | null = null) {
  return { top_n: "1", measured_holders: "1", complete: true,
    amount_atomic, amount: formatStellarAmount(BigInt(amount_atomic)), pct_of_positive_balances };
}

test("a largest-holder claim must fit the highest occupied bucket's ceiling average and remaining capacity", () => {
  for (const units of ["100", "375", "452"]) {
    assert.throws(() => parseAssetHolderDistribution({ ...rankedHolders, top: [largestClaim(units)] }, asset), /snapshot could not be verified/);
  }
  for (const units of ["376", "451"]) {
    const top = [largestClaim(units)];
    assert.deepEqual(parseAssetHolderDistribution({ ...rankedHolders, top }, asset).top, top);
  }
});

test("the highest occupied bucket's explicit maximum also binds the reported largest holder", () => {
  const [small, large, empty] = rankedHolders.buckets;
  const bounded = { ...rankedHolders, buckets: [small, { ...large, max_atomic: "410" }, empty] };
  assert.throws(() => parseAssetHolderDistribution({ ...bounded, top: [largestClaim("411")] }, asset), /snapshot could not be verified/);
  const top = [largestClaim("410")];
  assert.deepEqual(parseAssetHolderDistribution({ ...bounded, top }, asset).top, top);
});

test("a complete distribution cannot certify two different largest balances", () => {
  const top = [largestClaim("376"), largestClaim("377")];
  assert.throws(() => parseAssetHolderDistribution({ ...rankedHolders, top }, asset), /snapshot could not be verified/);
});

test("holder distribution relay keeps a contradictory snapshot retryable and leases verified bytes", async () => {
  const invalidCounts = { ...holder, buckets: [{ ...holder.buckets[0], holders: "99" }] };
  const invalidRank = { ...rankedHolders, top: [largestClaim("100")] };
  const path = holderDistributionPath(asset)!;
  let calls = 0;
  const relay = createOrionRelay(async input => {
    assert.equal(new URL(String(input)).pathname, path);
    return Response.json([invalidCounts, invalidRank][calls++] ?? holder);
  });
  const read = () => relay(new Request(`http://localhost/api/horizon${path}`), path.slice(1).split("/"));
  assert.deepEqual(await (await read()).json(), invalidCounts);
  assert.deepEqual(await (await read()).json(), invalidRank);
  assert.deepEqual(await (await read()).json(), holder);
  assert.deepEqual(await (await read()).json(), holder);
  assert.equal(calls, 3);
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
    assert.equal(parsed.largestHolderPercentage, pct_of_positive_balances);
  }
  const empty = { amount: "0", amount_atomic: "0" };
  for (const pct_of_positive_balances of [null, "0.0000"]) {
    const parsed = parseAssetHolderDistribution({
      ...holder, positive_holders: { ...empty, accounts: "0", contracts: "0" }, buckets: [],
      top: [{ ...top, ...empty, measured_holders: "0", pct_of_positive_balances }],
    }, asset);
    assert.equal(parsed.top[0].pct_of_positive_balances, pct_of_positive_balances);
    assert.equal(parsed.largestHolderPercentage, null);
  }
});

test("incomplete observations never project a largest-holder percentage", () => {
  const top = largestClaim("100", "11.7509");
  const incompleteRank = parseAssetHolderDistribution({ ...rankedHolders, top: [{ ...top, complete: false }] }, asset);
  assert.equal(incompleteRank.largestHolderPercentage, null);
  const incompleteCoverage = parseAssetHolderDistribution({
    ...rankedHolders, coverage: { ...holder.coverage, truncated: true }, top: [top],
  }, asset);
  assert.equal(incompleteCoverage.largestHolderPercentage, null);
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

const oneDayWindow = { from: "2026-11-27", end: "2026-11-28" };
const transferObservation = {
  network: "public", asset, snapshot, interval: "day",
  from: "2026-11-27T00:00:00Z", to: "2026-11-28T00:00:00Z",
  coverage: { complete: true, source: "asset_transfer_segment_archive" },
  _embedded: { records: [
    { start: "2026-11-27T00:00:00Z", complete: true, provisional: false,
      transfers: "9007199254740993", amount: "90.0000001", senders: null, recipients: null },
  ] },
};
const transferObservationPath = assetTransferHistoryPath(asset, oneDayWindow);

test("a covered asset day publishes only reconciled exact movement counts by kind", () => {
  const [record] = transferObservation._embedded.records;
  const kinds = { payment: { transfers: "9007199254740990" }, mint: { transfers: "3" }, burn: { transfers: "0" } };
  const observe = (row: unknown) => parseAssetTransferHistory(
    { ...transferObservation, _embedded: { records: [row] } }, asset, oneDayWindow).records[0];
  assert.deepEqual(observe({ ...record, by_kind: kinds }).kindCounts, {
    payment: "9007199254740990", mint: "3", burn: "0",
  });
  const withNoBurn = observe({ ...record, by_kind: { payment: kinds.payment, mint: kinds.mint } });
  assert.equal(withNoBurn.kindCounts?.burn, undefined);
  for (const row of [
    { ...record, by_kind: { ...kinds, mint: { transfers: "4" } } },
    { ...record, by_kind: { ...kinds, burn: { transfers: 0 } } },
  ]) {
    const day = observe(row);
    assert.equal(day.kindCounts, undefined);
    assert.equal(day.transfers, record.transfers);
    assert.equal(day.state, "covered");
  }
  assert.equal(observe({ ...record, by_kind: kinds, provisional: true }).kindCounts, undefined);
});

test("a daily range with explicit archive gaps keeps independently covered observations", () => {
  assert.equal(parseAssetTransferHistory(transferObservation, asset, oneDayWindow).records.length, 1);
  assert.equal(parseAssetTransferHistory(transferObservation, asset, oneDayWindow).complete, true);
  for (const flags of [{ truncated: true }, { missing_ranges: [{ from_ledger: 65728061, to_ledger: 65728062 }] }]) {
    const raw = { ...transferObservation, coverage: { ...transferObservation.coverage, ...flags } };
    const parsed = parseAssetTransferHistory(raw, asset, oneDayWindow);
    assert.deepEqual(parsed.coverage, raw.coverage);
    assert.equal(parsed.complete, false);
    assert.equal(parsed.records[0].state, "covered");
    assert.equal(parsed.records[0].transfers, "9007199254740993");
  }
  const emptyObservation = { ...transferObservation, _embedded: { records: [] } };
  const unmeasured = parseAssetTransferHistory(emptyObservation, asset, oneDayWindow);
  assert.equal(unmeasured.complete, false);
  assert.equal(unmeasured.records[0].state, "uncovered");
});

test("a reported daily transfer self link verifies the asset, exact range and Orion source", () => {
  const withSelf = (href: string) => ({ ...transferObservation, _links: { self: { href } } });
  assert.equal(parseAssetTransferHistory(withSelf(transferObservationPath), asset, oneDayWindow).records[0].state, "covered");
  for (const path of [
    transferObservationPath.replace(asset.replace(":", "-"), other.replace(":", "-")),
    transferObservationPath.replace("to=2026-11-27", "to=2026-11-28"),
    `https://example.com${transferObservationPath}`,
    `${transferObservationPath}&from=2026-11-27`,
  ]) {
    assert.throws(() => parseAssetTransferHistory(withSelf(path), asset, oneDayWindow), /window could not be verified/);
  }
});

test("the daily transfer relay leases only the response verified for its exact issuer and UTC bounds", async () => {
  const foreignIssuer = { ...transferObservation, asset: other };
  const foreignRange = { ...transferObservation, to: "2026-11-29T00:00:00Z" };
  let upstreamReads = 0;
  const relay = createOrionRelay(async input => {
    const expected = new URL(transferObservationPath, "https://pubnet.stellarchain.io");
    expected.searchParams.sort();
    assert.equal(String(input), expected.href);
    const reply = [foreignIssuer, foreignRange][upstreamReads++] ?? transferObservation;
    return new Response(JSON.stringify(reply, null, 2), { headers: { "content-type": "application/json" } });
  });
  const parts = transferObservationPath.split("?")[0].slice(1).split("/");
  const read = () => relay(new Request(`http://localhost/api/horizon${transferObservationPath}`), parts);
  for (const reply of [foreignIssuer, foreignRange, transferObservation, transferObservation]) {
    assert.equal(await (await read()).text(), JSON.stringify(reply, null, 2));
  }
  assert.equal(upstreamReads, 3);
});

test("daily transfer retention bounds must agree with each other and the snapshot", () => {
  const through = snapshot.through_ledger;
  const withBounds = (first: string, last: string) => ({
    ...transferObservation,
    coverage: { ...transferObservation.coverage, retained_from_ledger: first, retained_through_ledger: last },
  });
  assert.throws(() => parseAssetTransferHistory(withBounds("65728064", through), asset, oneDayWindow), /window could not be verified/);
  assert.throws(() => parseAssetTransferHistory(withBounds("0", "65728064"), asset, oneDayWindow), /window could not be verified/);
  assert.equal(parseAssetTransferHistory(withBounds("0", through), asset, oneDayWindow).complete, true);
});

test("daily transfer boundaries reject submillisecond shifts and accept exact fractional zero", () => {
  const [record] = transferObservation._embedded.records;
  const shifted = (time: string) => time.replace("Z", ".000001Z");
  for (const value of [
    { ...transferObservation, from: shifted(transferObservation.from) },
    { ...transferObservation, to: shifted(transferObservation.to) },
    { ...transferObservation, _embedded: { records: [{ ...record, start: shifted(record.start) }] } },
  ]) {
    assert.throws(() => parseAssetTransferHistory(value, asset, oneDayWindow), /window could not be verified/);
  }

  const exact = (time: string) => time.replace("Z", ".000000Z");
  const value = { ...transferObservation, from: exact(transferObservation.from), to: exact(transferObservation.to),
    _embedded: { records: [{ ...record, start: exact(record.start) }] } };
  assert.equal(parseAssetTransferHistory(value, asset, oneDayWindow).complete, true);
});
