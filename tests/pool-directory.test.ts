import { test } from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { PoolRecords } from "../src/components/explorer/pool-directory-ui";
import { TooltipProvider } from "../src/components/ui/tooltip";
import {
  poolDirectoryRows,
  poolSummary,
  poolQuote,
  verifiedPools,
  visiblePools,
} from "../src/lib/pool-directory";
import { USDC, type Pool } from "../src/lib/explorer-discovery";

const pool = (
  id: string,
  asset = USDC,
  amount = "20.0000000",
  trustlines = "5",
): Pool => ({
  id,
  fee_bp: 30,
  total_trustlines: trustlines,
  total_shares: "10.0000000",
  reserves: [
    { asset: "native", amount: "100.0000000" },
    { asset, amount },
  ],
  last_modified_ledger: 123,
  last_modified_time: "2026-11-07T12:00:00Z",
});
const quote = {
  timestamp: "2026-11-07T00:00:00Z",
  complete: false,
  breakdown: [{ base_asset: "native", counter_asset: USDC, value: "0.2" }],
};

test("pool totals distinguish missing quotes from zero, and describe only fully valued pools", () => {
  const rows = poolDirectoryRows(
    [pool("known"), pool("unknown", "USDC:another-issuer")],
    quote,
  );
  assert.equal(rows[0].liquidity, 40);
  assert.equal(rows[1].liquidity, null);
  assert.deepEqual(poolSummary(rows), {
    liquidity: 40,
    priced: 1,
    trustlines: BigInt(10),
  });
  assert.equal(poolSummary([rows[1]]).liquidity, null);
  assert.equal(poolSummary([]).trustlines, null);
  const zero = pool("zero");
  zero.reserves.forEach((r) => (r.amount = "0"));
  assert.equal(poolSummary(poolDirectoryRows([zero], null)).liquidity, 0);
});

test("malformed or depleted reserves never produce Infinity, a negative value, or a tradable price", () => {
  const invalid = pool("bad");
  invalid.reserves[0].amount = "-1";
  const zero = pool("zero");
  zero.reserves[0].amount = "0";
  const huge = pool("huge");
  huge.reserves[0].amount = "Infinity";
  const rows = poolDirectoryRows([invalid, zero, huge], quote);
  assert.equal(rows[0].liquidity, null);
  assert.equal(rows[0].ratio, null);
  assert.equal(rows[1].ratio, null);
  assert.equal(rows[2].liquidity, null);
});

test("pool share trustline sums retain integer precision and stay unavailable if a count is missing", () => {
  const rows = poolDirectoryRows(
    [pool("a", USDC, "20", "9007199254740993"), pool("b")],
    quote,
  );
  assert.equal(poolSummary(rows).trustlines, BigInt("9007199254740998"));
  rows[1].trustlines = null;
  assert.equal(poolSummary(rows).trustlines, null);
});

test("search includes exact pool and issuer identities; unavailable liquidity sorts last in either direction", () => {
  const rows = poolDirectoryRows(
    [
      pool("pool-identifier"),
      pool("missing", "USDC:another-issuer"),
      pool("large", USDC, "80"),
    ],
    quote,
  );
  assert.equal(visiblePools(rows, "another-issuer", "pair")[0].id, "missing");
  assert.equal(
    visiblePools(rows, "pool-identifier", "pair")[0].id,
    "pool-identifier",
  );
  assert.deepEqual(
    visiblePools(rows, "", "liquidity-desc").map((r) => r.id),
    ["large", "pool-identifier", "missing"],
  );
  assert.deepEqual(
    visiblePools(rows, "", "liquidity-asc").map((r) => r.id),
    ["pool-identifier", "large", "missing"],
  );
});

test("reference date is explicit and a missing latest-day quote is never replaced by an earlier day", () => {
  const older = { ...quote, timestamp: "2026-11-06T00:00:00Z" };
  const latest = { ...quote, breakdown: [] };
  assert.equal(poolQuote([older, latest])?.timestamp, latest.timestamp);
  assert.equal(
    poolDirectoryRows([pool("a")], poolQuote([older, latest]))[0].liquidity,
    null,
  );
  assert.equal(poolQuote([latest, latest]), null);
});

test("verified pools keep only reads that returned the requested identity", () => {
  const ids = ["a".repeat(64), "b".repeat(64), "c".repeat(64), "d".repeat(64)];
  const results: PromiseSettledResult<unknown>[] = [
    { status: "fulfilled", value: pool(ids[0]) },
    // An unrelated record or an empty collection is not the requested pool.
    { status: "fulfilled", value: pool("e".repeat(64)) },
    { status: "fulfilled", value: { _embedded: { records: [] } } },
    { status: "rejected", reason: new Error("404") },
  ];
  assert.deepEqual(
    verifiedPools(results, ids).map((record) => record.id),
    [ids[0]],
  );
});

test("verified pools reject non-object values and out-of-range indexes", () => {
  const ids = ["a".repeat(64)];
  assert.deepEqual(
    verifiedPools(
      [
        { status: "fulfilled", value: null },
        { status: "fulfilled", value: pool("a".repeat(64)) },
      ],
      ids,
    ),
    [],
  );
  assert.deepEqual(verifiedPools([], ids), []);
});

test("directory values require two distinct exact Classic reserve identities", () => {
  const id = "a".repeat(64);
  for (const asset of ["XLM", USDC + ":extra", USDC.slice(0, -1) + "A"]) {
    const original = pool(id, asset, "20.0000000");
    const source = verifiedPools([{ status: "fulfilled", value: original }], [id]);
    const [row] = poolDirectoryRows(source, null, 0.2);
    assert.equal(row.id, id);
    assert.equal(row.pair, "Unknown pair");
    assert.equal(row.liquidity, null);
    assert.equal(row.ratio, null);
    assert.deepEqual(row.reserves, original.reserves);
    assert.equal(visiblePools([row], asset, "pair")[0]?.id, id);
  }
});

test("directory valuation keeps one legacy native alias paired with an exact issued reserve", () => {
  const original = pool("a".repeat(64));
  original.reserves[0].asset = "XLM";
  const [row] = poolDirectoryRows([original], quote);
  assert.equal(row.pair, "XLM / USDC");
  assert.equal(row.liquidity, 40);
  assert.equal(row.ratio, 0.2);
  assert.deepEqual(row.reserves, original.reserves);
  assert.equal(row.reserves[0].asset, "XLM");
});

test("a malformed reserve child keeps the identified directory row unpriced", () => {
  const id = "a".repeat(64);
  const valid = { asset: "native", amount: "100.0000000" };
  const original = { ...pool(id), reserves: [valid, null] };
  const source = verifiedPools([{ status: "fulfilled", value: original }], [id]);
  const [row] = poolDirectoryRows(source, null, 0.2);
  assert.equal(row.id, id);
  assert.equal(row.pair, "Unknown pair");
  assert.equal(row.liquidity, null);
  assert.equal(row.ratio, null);
  assert.deepEqual(row.reserves, [valid]);
  assert.deepEqual(original.reserves, [valid, null]);
  const html = renderToStaticMarkup(createElement(TooltipProvider, null, createElement(PoolRecords, {
    rows: [row], total: null, loading: false, query: "", sort: "pair", onClear: () => {}, onSort: () => {},
    columns: { reserves: true, ratio: true, trustlines: true },
  })));
  assert.match(html, /Unknown pair/);
  assert.ok(html.includes("/liquidity-pools/" + id));
});
