import { strict as assert } from "node:assert";
import { test } from "node:test";
import { StrKey } from "@stellar/stellar-sdk/base";
import { assetHoldersModel, assetHoldersPath, parseAssetHolders, validateHolderContinuation } from "../src/lib/asset-holders";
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

test("a holder cannot supply conflicting or bad-checksum identity witnesses", () => {
  const holder = row(1, "7.0000001");
  const contract = StrKey.encodeContract(Buffer.alloc(32, 1));
  const checksumFailure = (value: string) => value.slice(0, -1) + (value.endsWith("A") ? "B" : "A");
  for (const record of [
    { ...holder, id: address(2) },
    { ...holder, account: address(2) },
    { ...holder, contract_id: contract },
    { contract_id: holder.account_id, balance: holder.balance },
    { account_id: checksumFailure(holder.account_id), balance: holder.balance },
    { contract_id: checksumFailure(contract), balance: holder.balance },
  ]) {
    assert.throws(() => parseAssetHolders(page([record]), asset), /holder index could not be verified/);
  }
});

test("every reported asset identity field must match the requested holder index", () => {
  const withoutKey = { ...page([row(1, "7.0000001")]), asset_key: undefined };
  for (const fields of [
    { asset_code: "WRONG" },
    { asset_issuer: address(2) },
    { asset_key: asset, asset_code: "WRONG" },
    { asset_key: asset, asset_issuer: address(2) },
    { asset_key: "" },
  ]) {
    assert.throws(() => parseAssetHolders({ ...withoutKey, ...fields }, asset), /holder index could not be verified/);
  }
});

test("compatible holder aliases and matching asset witnesses retain exact balances", () => {
  const account = address(1);
  const contract = StrKey.encodeContract(Buffer.alloc(32, 1));
  const parsed = parseAssetHolders({ ...page([
    { account_id: account, account, id: account, balance: "7.0000001" },
    { account: address(2), balance: "8.0000001" },
    { contract_id: contract, id: contract, balance: "0.0000001" },
  ]), asset_code: "USDC", asset_issuer: address(99) }, asset);
  assert.deepEqual(parsed._embedded.records.map(({ address, balance }) => [address, balance]), [
    [account, "7.0000001"], [address(2), "8.0000001"], [contract, "0.0000001"],
  ]);
  const withoutKey = { _embedded: { records: [row(1, "7.0000001")] } };
  for (const fields of [{}, { asset_code: "USDC" }, { asset_issuer: address(99) }]) {
    assert.equal(parseAssetHolders({ ...withoutKey, ...fields }, asset)._embedded.records[0].address, account);
  }
});

test("an issued holder index request keeps its issuer and can require an explicit response witness", () => {
  const issuer = address(99);
  assert.equal(assetHoldersPath(asset, "1:" + address(1)), `/assets/USDC-${issuer}/holders?limit=50&order=desc&cursor=1%3A${address(1)}`);
  assert.equal(assetHoldersPath("XLM"), null);
  const options = { requireAssetIdentity: true };
  const withoutKey = { _embedded: { records: [row(1, "7.0000001")] } };
  assert.throws(() => parseAssetHolders({ ...withoutKey, asset_code: "USDC" }, asset, options), /holder index could not be verified/);
  for (const witness of [{ asset_key: asset }, { asset_code: "USDC", asset_issuer: issuer }]) {
    assert.equal(parseAssetHolders({ ...withoutKey, ...witness }, asset, options)._embedded.records[0].balance, "7.0000001");
  }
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

test("running shares and concentration use exact balance order independently of index position", () => {
  const model = assetHoldersModel(parseAssetHolders(page([row(1, "30"), row(2, "70")]), asset));
  assert.deepEqual(model.rows.map(({ position, runningShare }) => [position, runningShare]), [[2, 70], [1, 100]]);
  assert.deepEqual(model.tiers, [{ top: 1, share: 70 }]);
  assert.equal(model.largest, "70");

  const exact = assetHoldersModel(parseAssetHolders(page([
    row(1, "9007199254740993.0000001"), row(2, "9007199254740993.0000002"),
  ]), asset));
  assert.deepEqual(exact.rows.map(({ position }) => position), [2, 1]);
  assert.equal(exact.largest, "9007199254740993.0000002");
});
