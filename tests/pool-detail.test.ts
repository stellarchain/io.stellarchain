import { test } from "node:test";
import assert from "node:assert/strict";
import {
  parsePoolDetail,
  poolShareAmounts,
  poolReserveValues,
  poolReferenceRate,
  poolReferenceWindow,
} from "../src/lib/pool-detail";
import { USDC, type Pool, type PriceDay } from "../src/lib/explorer-discovery";
import { NATIVE_USDC_POOL, NATIVE_USD_POOL } from "./fixtures/classic-pool";

const id = NATIVE_USDC_POOL;
const pool: Pool = {
  id,
  fee_bp: 30,
  total_trustlines: "834",
  total_shares: "10.0000000",
  reserves: [
    { asset: "native", amount: "30.0000000" },
    { asset: USDC, amount: "20.0000000" },
  ],
  last_modified_ledger: 123,
  last_modified_time: "2026-11-07T10:00:00Z",
};

test("pool detail binds the exact immutable reserve pair to its reported ID", () => {
  for (const reserves of [pool.reserves, [...pool.reserves].reverse()]) {
    const matched = { ...pool, reserves };
    assert.equal(parsePoolDetail(matched, id), matched);
    assert.throws(() => parsePoolDetail({ ...matched, id: NATIVE_USD_POOL }, NATIVE_USD_POOL), /valid record for this pool/);
  }
});

test("pool detail rejects contradictory explicit Classic parameters and keeps unreported ones unknown", () => {
  for (const parameters of [{ fee_bp: 100 }, { type: "different_type" }]) {
    assert.throws(() => parsePoolDetail({ ...pool, ...parameters }, id), /valid record for this pool/);
  }
  const partial = { ...pool, fee_bp: null, type: undefined };
  assert.equal(parsePoolDetail(partial, id), partial);
});

test("pool detail rejects a different pool or malformed reserve state without losing exact source balances", () => {
  assert.equal(parsePoolDetail(pool, id).reserves[0].amount, "30.0000000");
  assert.throws(() => parsePoolDetail({ ...pool, id: "b".repeat(64) }, id));
  assert.throws(() =>
    parsePoolDetail(
      {
        ...pool,
        reserves: [...pool.reserves, { asset: "native", amount: "1" }],
      },
      id,
    ),
  );
  assert.throws(() =>
    parsePoolDetail(
      {
        ...pool,
        reserves: [{ asset: "native", amount: "-1" }, pool.reserves[1]],
      },
      id,
    ),
  );
});

test("raw Classic reserves and LP shares stop at the signed int64 boundary", () => {
  const maximum = "922337203685.4775807", overflow = "922337203685.4775808";
  const atMaximum = { ...pool, total_shares: maximum, reserves: [{ ...pool.reserves[0], amount: maximum }, pool.reserves[1]] };
  assert.equal(parsePoolDetail(atMaximum, id), atMaximum);
  for (const supplied of [1.25, "1.00000000", "922337203685.47758080", overflow]) {
    assert.throws(() => parsePoolDetail({ ...pool, total_shares: supplied }, id), /valid record for this pool/);
  }
  for (const unreported of [null, undefined]) {
    const sparse = { ...pool, total_shares: unreported };
    assert.equal(parsePoolDetail(sparse, id), sparse);
  }
  const impossible = { ...pool, reserves: [{ ...pool.reserves[0], amount: overflow }, pool.reserves[1]] };
  assert.throws(() => parsePoolDetail(impossible, id), /valid record for this pool/);
  assert.deepEqual(poolShareAmounts(impossible), [null, "2.0000000"]);
  assert.deepEqual(poolShareAmounts({ ...pool, total_shares: overflow }), [null, null]);
  assert.deepEqual(poolReserveValues(impossible, null), { values: [null, 20], shares: [null, null] });
  assert.equal(poolShareAmounts({ ...atMaximum, total_shares: "0.0000001" })[0], "9223372036854775807.0000000");
});

test("classic pool reserves require an exact issued asset before trade or reference reads", () => {
  const reserve = pool.reserves[1];
  for (const asset of [reserve.asset + "::extra", reserve.asset.slice(0, -1) + "A"]) {
    assert.throws(() => parsePoolDetail({
      ...pool,
      reserves: [pool.reserves[0], { ...reserve, asset }],
    }, id), /valid record for this pool/);
  }
});
test("per-share reserves preserve seven-decimal precision above JS safe integers and stay unavailable with zero supply", () => {
  assert.deepEqual(poolShareAmounts(pool), ["3.0000000", "2.0000000"]);
  assert.equal(
    poolShareAmounts({
      ...pool,
      total_shares: "1.0000000",
      reserves: [
        { asset: "native", amount: "922337203685.4775806" },
        pool.reserves[1],
      ],
    })[0],
    "922337203685.4775806",
  );
  assert.deepEqual(poolShareAmounts({ ...pool, total_shares: "0" }), [
    null,
    null,
  ]);
});
test("value allocation compares quoted values rather than incompatible token units and does not fill an unpriced reserve", () => {
  const quote = {
    timestamp: "2026-11-07T00:00:00Z",
    breakdown: [{ base_asset: "native", counter_asset: USDC, value: "2" }],
  };
  const value = poolReserveValues(pool, quote);
  assert.deepEqual(value.values, [60, 20]);
  assert.deepEqual(value.shares, [75, 25]);
  assert.deepEqual(poolReserveValues(pool, null), {
    values: [null, 20],
    shares: [null, null],
  });
});
test("reference prices respect exact issuer, direction and available USDC bridges", () => {
  const pairs = [
    { base_asset: "native", counter_asset: USDC, value: "0.2" },
    { base_asset: "AQUA:issuer-a", counter_asset: USDC, value: "0.01" },
  ];
  assert.equal(poolReferenceRate("native", USDC, pairs), 0.2);
  assert.equal(poolReferenceRate(USDC, "native", pairs), 5);
  assert.equal(poolReferenceRate("native", "AQUA:issuer-a", pairs), 20);
  assert.equal(poolReferenceRate("native", "AQUA:issuer-b", pairs), null);
});
test("reference charts retain calendar gaps, provisional buckets and full UTC dates", () => {
  const day = (timestamp: string, value?: string): PriceDay => ({
    timestamp,
    complete: false,
    breakdown: value
      ? [{ base_asset: "native", counter_asset: USDC, value }]
      : [],
  });
  const window = poolReferenceWindow(
    "native",
    USDC,
    [
      day("2027-01-03T00:00:00Z"),
      day("2027-01-01T00:00:00Z", "0.2"),
      day("2026-12-20T00:00:00Z", "0.18"),
    ],
    7,
  );
  assert.equal(window.length, 7);
  assert.equal(window[0].date, "2026-12-28");
  assert.equal(window.at(-1)?.value, null);
  assert.equal(window.at(-1)?.provisional, true);
  assert.deepEqual(
    window.filter((p) => p.value !== null).map((p) => p.date),
    ["2027-01-01"],
  );
});
