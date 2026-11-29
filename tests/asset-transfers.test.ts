import { test } from "node:test";
import assert from "node:assert/strict";
import { assetTransfersPath, parseAssetTransfers } from "../src/lib/asset-transfers";
import { nextRecordPath } from "../src/lib/infinite-records";

const issuer = "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN";
const asset = `USDC:${issuer}`;
const transfer = {
  id: "281245784371527681:2",
  paging_token: "281245784371527681:2",
  operation_id: "281245784371527681",
  kind: "sac_transfer",
  asset,
  from: issuer,
  to: "CAJJZSGMMM3PD7N33TAPHGBUGTB43OC73HVIK2L2G6BNGGGYOSSYBXBD",
  amount: "9007199254740993.0000001",
  transaction_hash: "f".repeat(64),
  successful: true,
  created_at: "2026-11-14T23:33:47Z",
};
const page = (records: unknown[] = [transfer]) => ({
  asset,
  _embedded: { records },
  has_more: true,
  coverage: { complete: false, retained_from_ledger: 65482609 },
});

test("asset transfers use the asset index, including native assets and exact cursors", () => {
  assert.equal(assetTransfersPath(asset), `/assets/USDC-${issuer}/transfers?limit=50&order=desc`);
  assert.equal(assetTransfersPath("XLM"), "/assets/native/transfers?limit=50&order=desc");
  assert.equal(assetTransfersPath("native", "281245784371527681:2"),
    "/assets/native/transfers?limit=50&order=desc&cursor=281245784371527681%3A2");
});

test("indexed transfers preserve decimal strings, movement identity, evidence and coverage", () => {
  const parsed = parseAssetTransfers(page(), asset);
  const row = parsed._embedded.records[0];
  assert.equal(row.amount, transfer.amount);
  assert.equal(row.id, transfer.id);
  assert.equal(row.operationId, transfer.operation_id);
  assert.equal(row.kind, "Soroban transfer");
  assert.equal(row.hash, transfer.transaction_hash);
  assert.equal(row.successful, true);
  assert.deepEqual(parsed.coverage, page().coverage);
  assert.equal(nextRecordPath(assetTransfersPath(asset), parsed),
    assetTransfersPath(asset, transfer.paging_token));
  const native = parseAssetTransfers({
    asset: "native", _embedded: { records: [{ ...transfer, kind: "payment", asset: "native" }] },
  }, "XLM");
  assert.equal(native._embedded.records[0].kind, "Payment");
});

test("asset transfer pages reject contradictory continuation witnesses", () => {
  const valid = `https://pubnet.stellarchain.io${assetTransfersPath(asset, transfer.paging_token)}`;
  for (const href of [
    valid.replace("pubnet.stellarchain.io", "foreign.invalid"),
    `https://pubnet.stellarchain.io${assetTransfersPath("native", transfer.paging_token)}`,
    valid.replace("order=desc", "order=asc"),
    valid.replace("limit=50", "limit=100"),
    valid.replace("681%3A2", "680%3A2"),
    valid + "&cursor=duplicate",
    valid + "&kind=payment",
  ]) {
    assert.throws(() => parseAssetTransfers({ ...page(), _links: { next: { href } } }, asset), /could not be verified/);
  }
});

test("an asset transfer page cannot declare more records without an admitted tail", () => {
  assert.throws(() => parseAssetTransfers(page([]), asset), /could not be verified/);
  const terminal = parseAssetTransfers({ ...page([]), has_more: false }, asset);
  assert.equal(nextRecordPath(assetTransfersPath(asset), terminal), null);
});

test("asset transfer cursors stay opaque and cannot repeat the requested boundary", () => {
  const cursor = "opaque/continuation+1:?";
  const path = assetTransfersPath(asset, cursor);
  assert.throws(() => parseAssetTransfers(page([{ ...transfer, paging_token: cursor }]), asset, path), /could not be verified/);
  const raw = {
    ...page([{ ...transfer, paging_token: cursor }]),
    _links: { next: { href: `?cursor=${encodeURIComponent(cursor)}` } },
  };
  const parsed = parseAssetTransfers(raw, asset);
  assert.equal(nextRecordPath(assetTransfersPath(asset), parsed), path.replace(/%20/g, "+"));
});

test("asset transfer pages retain explicit gaps alongside a complete flag", () => {
  const gaps = {
    truncated: true,
    missing_ranges: [{ from_ledger: 65482609, to_ledger: 65482612 }],
  };
  for (const coverage of [gaps, { ...gaps, complete: true }]) {
    assert.deepEqual(parseAssetTransfers({ ...page(), coverage }, asset).coverage, coverage);
  }
});

test("an invalid optional retained ledger does not invalidate asset transfer rows", () => {
  const data = parseAssetTransfers({
    ...page(),
    coverage: { complete: false, retained_from_ledger: "65482609", retained_through_ledger: 0x100000000 },
  }, asset);
  assert.equal(data._embedded.records[0].id, transfer.id);
  assert.equal(data.coverage?.retained_from_ledger, undefined);
  assert.equal(data.coverage?.retained_through_ledger, undefined);
});

test("failed or conflicting outcomes never claim committed asset transfers", () => {
  for (const outcome of [
    { successful: false },
    { successful: true, transaction_successful: false },
  ]) {
    const parsed = parseAssetTransfers(page([{ ...transfer, ...outcome }]), asset);
    assert.equal(parsed._embedded.records[0].successful, false);
  }
  const parsed = parseAssetTransfers(page([{ ...transfer, successful: undefined, transaction_successful: true }]), asset);
  assert.equal(parsed._embedded.records[0].successful, true);
});
test("missing transfer outcomes remain unavailable rather than an empty successful list", () => {
  assert.throws(() => parseAssetTransfers(page([{ ...transfer, successful: undefined }]), asset), /could not be verified/);
  assert.throws(() => parseAssetTransfers({ ...page([{ ...transfer, successful: undefined }]), coverage: { complete: true } }, asset), /could not be verified/);
  assert.equal(parseAssetTransfers(page([{ ...transfer, successful: false }]), asset)._embedded.records[0].successful, false);
});

test("asset transfer index rejects different issuers, rounded numbers and unsupported evidence", () => {
  for (const changes of [
    { asset: `USDC:${transfer.to}` },
    { amount: 9007199254740992 },
    { amount: "1e7" },
    { amount: "1.00000001" },
    { from: null },
    { operation_id: "" },
    { kind: "invoke_host_function", function: "transfer" },
  ]) {
    assert.throws(() => parseAssetTransfers(page([{ ...transfer, ...changes }]), asset), /could not be verified/);
  }
  assert.throws(() => parseAssetTransfers({ ...page(), asset: "native" }, asset), /could not be verified/);
});

test("multiple movements in one operation retain their distinct index identities", () => {
  const parsed = parseAssetTransfers(page([
    transfer,
    { ...transfer, id: "281245784371527681:3", paging_token: "281245784371527681:3" },
  ]), asset);
  assert.equal(parsed._embedded.records.length, 2);
  assert.equal(parsed._embedded.records[0].operationId, parsed._embedded.records[1].operationId);
  assert.notEqual(parsed._embedded.records[0].id, parsed._embedded.records[1].id);
});

test("liquidity pool (L...) and claimable balance (B...) movements verify cleanly across all 12 kinds", () => {
  const pool = "LAQYWIODX55VFHZ5AYSEINTBPTJHBKDRKW2DFEKEZVITMKZJ6VX7I7WP";
  const claimable = "BAAKXK5LVOV2XK5LVOV2XK5LVOV2XK5LVOV2XK5LVOV2XK5LVOV2XK6UVM";
  const parsed = parseAssetTransfers(page([
    { ...transfer, id: "1:0", kind: "path_payment", from: pool, to: issuer },
    { ...transfer, id: "1:1", kind: "liquidity_pool_deposit", from: issuer, to: pool },
    { ...transfer, id: "1:2", kind: "liquidity_pool_withdraw", from: pool, to: issuer },
    { ...transfer, id: "1:3", kind: "claimable_create", from: issuer, to: claimable },
    { ...transfer, id: "1:4", kind: "claimable_claim", from: claimable, to: issuer },
    { ...transfer, id: "1:5", kind: "mint", from: null, to: issuer },
    { ...transfer, id: "1:6", kind: "burn", from: issuer, to: null },
    { ...transfer, id: "1:7", kind: "clawback", from: issuer, to: null },
  ]), asset);
  assert.deepEqual(
    parsed._embedded.records.map((r) => r.kind),
    [
      "Path payment",
      "Pool deposit",
      "Pool withdrawal",
      "Claimable balance create",
      "Claimable balance claim",
      "Mint",
      "Burn",
      "Clawback",
    ],
  );
  assert.throws(
    () => parseAssetTransfers(page([{ ...transfer, from: "L" + "A".repeat(55) }]), asset),
    /could not be verified/,
  );
  assert.throws(
    () => parseAssetTransfers(page([{ ...transfer, to: "B" + "A".repeat(57) }]), asset),
    /could not be verified/,
  );
});
