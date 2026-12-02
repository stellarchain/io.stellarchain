import { strict as assert } from "node:assert";
import { test } from "node:test";
import { StrKey } from "@stellar/stellar-sdk/base";
import { assetHoldersModel, assetHoldersPath, parseAssetHolders, validateHolderContinuation } from "../src/lib/asset-holders";
import { mergeRecordPages, nextRecordPath } from "../src/lib/infinite-records";
import { ORION_ORIGIN } from "../src/lib/orion-origin.mjs";
import { createOrionRelay } from "../src/lib/orion-relay";

const address = (i: number) =>
  StrKey.encodeEd25519PublicKey(Buffer.alloc(32, i));
const asset = "USDC:" + address(99);
const holdersPath = `/assets/USDC-${address(99)}/holders?limit=50&order=desc`;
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
  const options = { path: holdersPath, requireAssetIdentity: true };
  const withoutKey = { _embedded: { records: [row(1, "7.0000001")] }, _links: { self: { href: holdersPath } } };
  assert.throws(() => parseAssetHolders({ ...withoutKey, asset_code: "USDC" }, asset, options), /holder index could not be verified/);
  for (const witness of [{ asset_key: asset }, { asset_code: "USDC", asset_issuer: issuer }]) {
    assert.equal(parseAssetHolders({ ...withoutKey, ...witness }, asset, options)._embedded.records[0].balance, "7.0000001");
  }
});

test("scoped holder pages reconcile the exact request and the active tail link", () => {
  const records = [row(1, "8.0000001"), row(2, "7.0000001")];
  const tail = encodeURIComponent(records[1].paging_token);
  const links = {
    self: { href: `${ORION_ORIGIN}${holdersPath}&cursor=` },
    next: { href: `${ORION_ORIGIN}${holdersPath}&cursor=${tail}` },
  };
  const data = { ...page(records), has_more: true, _links: links };
  const parsed = parseAssetHolders(data, asset, { path: holdersPath });
  assert.equal(decodeURIComponent(nextRecordPath(holdersPath, parsed) ?? ""), `${holdersPath}&cursor=${records[1].paging_token}`);
  assert.deepEqual(parsed._links, { next: links.next });

  for (const _links of [
    { ...links, self: { href: `${ORION_ORIGIN}${holdersPath}&cursor=wrong` } },
    { ...links, self: { href: links.self.href.replace(address(99), address(98)) } },
    { ...links, next: { href: links.next.href.replace(address(99), address(98)) } },
    { ...links, next: { href: links.next.href.replace(`USDC-${address(99)}`, asset) } },
    { ...links, next: { href: links.next.href.replace("limit=50", "limit=20") } },
    { ...links, next: { href: links.next.href.replace("order=desc", "order=asc") } },
    { ...links, next: { href: links.next.href.replace(ORION_ORIGIN, "https://outside.invalid") } },
    { ...links, next: { href: `${ORION_ORIGIN}${holdersPath}&cursor=90` } },
  ]) {
    assert.throws(() => parseAssetHolders({ ...data, _links }, asset, { path: holdersPath }), /holder index could not be verified/);
  }
  const terminal = { ...data, has_more: false, _links: { ...links, next: { href: "opaque legacy terminal" } } };
  assert.equal(nextRecordPath(holdersPath, parseAssetHolders(terminal, asset, { path: holdersPath })), null);
});

test("scoped holders accept older rows and valid opaque cursor evidence", () => {
  const opaque = "legacy + holder/next?";
  const request = `${holdersPath}&cursor=older`;
  const self = { href: request };
  const next = { href: `?cursor=${encodeURIComponent(opaque)}&order=desc&limit=50` };
  for (const record of [
    { ...row(5, "0.0000001"), paging_token: opaque },
    { account: address(5), balance: "0.0000001" },
  ]) {
    const data = { _embedded: { records: [record] }, _links: { self, next }, has_more: true };
    assert.equal(new URL(nextRecordPath(request, parseAssetHolders(data, asset, { path: request }))!, ORION_ORIGIN).searchParams.get("cursor"), opaque);
  }
  const sameCursor = { href: request };
  assert.throws(() => parseAssetHolders({
    _embedded: { records: [{ account: address(5), balance: "0.0000001" }] },
    _links: { self, next: sameCursor }, has_more: true,
  }, asset, { path: request }), /holder index could not be verified/);
});

function holderRelay(responses: unknown[]) {
  const body = responses.map(value => JSON.stringify(value, null, 2) + "\n");
  const requests: string[] = [];
  const relay = createOrionRelay(async input => {
    requests.push(String(input));
    return new Response(body[requests.length - 1] ?? "{}", { headers: { "content-type": "application/json" } });
  }, () => 1000);
  const read = (path: string) => relay(new Request(`http://local.invalid/api/orion${path}`), ["assets", `USDC-${address(99)}`, "holders"]);
  return { body, requests, read };
}

test("the relay leaves bad scoped holder heads open for immediate correction", async () => {
  const good = page([row(1, "5.0000001")]);
  for (const invalid of [
    { ...good, asset_key: `USDC:${address(98)}` },
    { ...good, _links: { self: { href: `${holdersPath}&cursor=from-a-different-page` } } },
    { ...good, has_more: true, _links: { next: { href: `${holdersPath}&cursor=90` } } },
  ]) {
    const { body, read, requests } = holderRelay([invalid, good]);
    const first = await read(holdersPath);
    assert.equal(first.status, 200);
    assert.equal(await first.text(), body[0]);
    assert.equal(await (await read(holdersPath)).text(), body[1]);
    assert.equal(await (await read(holdersPath)).text(), body[1]);
    assert.equal(requests.length, 2);
  }
});

test("the relay lets the mounted holder window admit a continuation before retaining it", async () => {
  const head = parseAssetHolders(page([row(1, "7"), row(2, "5")]), asset);
  const overlapping = { ...page([{ ...row(1, "7"), paging_token: "overlap" }]), has_more: false };
  const corrected = { ...page([row(3, "3.0000001")]), has_more: false };
  const requested = `${holdersPath}&cursor=${encodeURIComponent(row(2, "5").paging_token)}`;
  const { read, requests } = holderRelay([overlapping, corrected]);

  const first = parseAssetHolders(await (await read(requested)).json(), asset, { path: requested });
  assert.throws(() => validateHolderContinuation(head, first), /holder pages overlap/);
  const second = parseAssetHolders(await (await read(requested)).json(), asset, { path: requested });
  assert.doesNotThrow(() => validateHolderContinuation(head, second));
  assert.equal(second._embedded.records[0].balance, "3.0000001");
  assert.deepEqual(requests, [requests[0], requests[0]]);
});

test("a manually pinned opaque holder cursor uses the same unleased read", async () => {
  const path = `${holdersPath}&cursor=${"legacy".repeat(30)}`;
  const { body, read, requests } = holderRelay([page([row(3, "3")]), page([row(3, "3.0000001")])]);
  assert.equal(await (await read(path)).text(), body[0]);
  const next = await (await read(path)).text();
  assert.equal(next, body[1]);
  assert.equal(parseAssetHolders(JSON.parse(next), asset, { path })._embedded.records[0].balance, "3.0000001");
  assert.equal(requests.length, 2);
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
