import { strict as assert } from "node:assert";
import { test } from "node:test";
import { StrKey } from "@stellar/stellar-sdk/base";
import { assetHoldersModel, parseAssetHolders, validateHolderContinuation } from "../src/lib/asset-holders";
import { mergeRecordPages } from "../src/lib/infinite-records";

const address = (i: number) =>
  StrKey.encodeEd25519PublicKey(Buffer.alloc(32, i));
const asset = "USDC:" + address(99);
const row = (i: number, balance: string | null) => ({
  account_id: address(i),
  balance,
  rank: i,
  paging_token: `${i}:${address(i)}`,
});
const page = (records: unknown[]) => ({
  asset_key: asset,
  _embedded: { records },
  coverage: { complete: false, source: "leaderboard_top_holders_fallback" },
  sampled_count: 60,
  total_holders: 2535959,
});

test("holder balances retain all seven decimals and shares use the loaded balance, not provider supply shares", () => {
  const model = assetHoldersModel(
    parseAssetHolders(
      page([
        { ...row(1, "9007199254740993.0000001"), share_pct: 1 },
        row(2, "0.0000001"),
      ]),
      asset,
    ),
  );
  assert.equal(model.total, "9007199254740993.0000002");
  assert.equal(model.largest, "9007199254740993.0000001");
  assert.equal(model.rows[0].share, 100);
  assert.equal(model.complete, false);
});

test("partial indexes never claim a full holder count or global concentration", () => {
  const parsed = parseAssetHolders(page([row(1, "70"), row(2, "30")]), asset);
  const model = assetHoldersModel(parsed);
  assert.equal(parsed.sampled_count, 60);
  assert.deepEqual(
    model.rows.map((r) => r.share),
    [70, 30],
  );
  assert.equal(model.complete, false);
  assert.equal(
    model.segments.reduce((sum, segment) => sum + segment.share, 0),
    100,
  );
});

test("missing balances and zero balances remain distinct and suppress unknown distribution", () => {
  const unknown = assetHoldersModel(
    parseAssetHolders(page([row(1, "10"), row(2, null)]), asset),
  );
  assert.equal(unknown.total, null);
  assert.equal(unknown.largest, null);
  assert.ok(unknown.rows.every((r) => r.share === null));
  assert.deepEqual(unknown.segments, []);
  const zero = assetHoldersModel(
    parseAssetHolders(page([row(1, "0.0000000")]), asset),
  );
  assert.equal(zero.total, "0.0000000");
  assert.equal(zero.rows[0].share, null);
});

test("malformed, conflicting or mismatched holder data cannot produce plausible balances", () => {
  for (const data of [
    { ...page([row(1, "1")]), asset_key: "USDC:" + address(98) },
    page([row(1, "-1")]),
    page([row(1, "1.00000001")]),
    page([row(1, "NaN")]),
    page([row(1, "1"), row(1, "2")]),
    page([row(1, "1"), { ...row(2, "2"), paging_token: row(1, "1").paging_token }]),
    page([{ ...row(1, "1"), account_id: "invalid" }]),
  ])
    assert.throws(() => parseAssetHolders(data, asset), /holder/i);
});

test("holder pages cannot reuse a loaded address or cursor", () => {
  const head = parseAssetHolders(page([row(1, "9.0000001"), row(2, "4")]), asset);
  for (const repeated of [
    { ...row(1, "7.0000002"), paging_token: row(3, "1").paging_token },
    { ...row(3, "1"), paging_token: row(2, "4").paging_token },
  ]) {
    assert.throws(
      () => validateHolderContinuation(head, parseAssetHolders(page([repeated]), asset)),
      /holder pages overlap/,
    );
  }
  assert.doesNotThrow(() => validateHolderContinuation(head, parseAssetHolders(page([row(3, "1")]), asset)));
});

test("holders with no cursor still have distinct balances in the merged list", () => {
  const parsed = parseAssetHolders(page([
    { ...row(1, "7.0000002"), paging_token: "" },
    { ...row(2, "9.0000001"), paging_token: "" },
  ]), asset);
  const merged = mergeRecordPages([parsed._embedded.records]);
  assert.deepEqual(merged.map(holder => holder.address), [address(1), address(2)]);
  assert.equal(assetHoldersModel({ ...parsed, _embedded: { records: merged } }).total, "16.0000003");
});

test("distribution groups the remaining loaded holders without losing the exact balance", () => {
  const model = assetHoldersModel(
    parseAssetHolders(
      page(Array.from({ length: 8 }, (_, i) => row(i + 1, String(8 - i)))),
      asset,
    ),
  );
  assert.equal(model.segments.length, 6);
  assert.equal(model.segments.at(-1)?.address, null);
  assert.equal(model.segments.at(-1)?.balance, "6.0000000");
  assert.equal(model.total, "36.0000000");
});
