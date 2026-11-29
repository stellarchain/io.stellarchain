import { strict as assert } from "node:assert";
import { test } from "node:test";
import {
  classifySearch,
  decodeClaimableBalanceStrKey,
  decodeEntityId,
  decodeLiquidityPoolStrKey,
  entityHref,
  issuedAssetLookupPath,
  mergeRecords,
  parseIssuedAssetLookup,
  stroopsToXlm,
} from "../src/lib/stellar-model";
import { addressHref, isAddress } from "../src/components/explorer/address";
import { toTransaction } from "../src/lib/stellar";

test("asset collection lookup preserves exact code and checks the issuer", () => {
  const issuer = "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN";
  assert.equal(issuedAssetLookupPath(`uSdC:${issuer}`), `/assets?asset_code=uSdC&asset_issuer=${issuer}&limit=1`);
  for (const id of ["XLM", "native", `uSdC:${issuer}:extra`, `uSdC:${issuer.slice(0, -1)}A`])
    assert.equal(issuedAssetLookupPath(id), null);
});

test("asset lookup admits only the exact issued record or a complete empty result", () => {
  const issuer = "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN";
  const asset = { asset_code: "uSdC", asset_issuer: issuer, asset_type: "credit_alphanum4", version: 3 };
  const id = `uSdC:${issuer}`;
  const body = (...records: unknown[]) => ({ _embedded: { records } });
  assert.equal(parseIssuedAssetLookup(body(asset), id), asset);
  assert.equal(parseIssuedAssetLookup(body(), id), null);
  for (const invalid of [
    {}, body(null), body(asset, asset), { ...body(), has_more: true },
    body({ ...asset, asset_code: "USDC" }), body({ ...asset, asset_type: "native" }),
  ]) assert.throws(() => parseIssuedAssetLookup(invalid, id), /verified record/);
});

test("search and address links preserve a muxed contract as a distinct identity", () => {
  const address = "WABQGAYDAMBQGAYDAMBQGAYDAMBQGAYDAMBQGAYDAMBQGAYDAMBQH7777777777775EQK";
  const href = `/tools?tool=address#q=${address}`;
  const ref = classifySearch(` ${address} `);
  assert.deepEqual(ref, { kind: "muxed-contract", id: address });
  assert.equal(entityHref(ref!), href);
  assert.equal(isAddress(address), true);
  assert.equal(addressHref(address), href);

  const invalid = address.slice(0, -1) + "A";
  assert.equal(classifySearch(invalid), null);
  assert.equal(isAddress(invalid), false);
  assert.equal(addressHref(invalid), null);
});

test("stream replay is deduplicated, updates replace old records, and storage stays bounded", () => {
  const result = mergeRecords(
    [{ id: "a", paging_token: "9007199254740992", value: 1 }],
    [
      { id: "b", paging_token: "9007199254740993", value: 2 },
      { id: "a", paging_token: "9007199254740992", value: 3 },
      { id: "c", paging_token: "9007199254740994", value: 4 },
    ],
    2,
  );
  assert.deepEqual(
    result.map((record) => record.id),
    ["c", "b"],
  );
  assert.equal(
    mergeRecords([], [{ id: "a", paging_token: "1", value: 3 }], 10)[0].value,
    3,
  );
  assert.equal(
    mergeRecords(
      [{ id: "a", paging_token: "1", value: 1 }],
      [{ id: "a", paging_token: "1", value: 3 }],
      10,
    )[0].value,
    3,
  );
});

test("bounded live reconciliation enriches matching tokens and inserts valid late records", () => {
  const head = { id: "head", paging_token: "9007199254740994", amount: "123456789123456789", value: 1 as number | null | undefined };
  const tail = { ...head, id: "tail", paging_token: "9007199254740992" };
  const current = [head, tail];
  const late = { ...head, id: "late", paging_token: "9007199254740993" };
  const result = mergeRecords(current, [late, { id: head.id, paging_token: head.paging_token, value: 0 }], 2);
  assert.deepEqual(result, [{ ...head, value: 0 }, late]);
  assert.strictEqual(result[1], late);
  assert.equal(head.value, 1);
  assert.strictEqual(mergeRecords(result, [late, { ...result[0] }, tail], 2), result);
  const cleared = mergeRecords(result, [{ ...result[0], value: null }], 2);
  assert.equal(cleared[0].value, null);
  assert.strictEqual(mergeRecords(cleared, [{ ...cleared[0], value: undefined }], 2), cleared);
});

test("live reconciliation protects exact identities and treats repeats as no changes", () => {
  const current = [{ id: "a", paging_token: "9007199254740993", value: 1 }];
  assert.strictEqual(mergeRecords(current, [{ ...current[0], paging_token: "9007199254740994" }], 1), current);
  assert.strictEqual(mergeRecords(current, [{ id: "different-id", paging_token: current[0].paging_token, value: 2 }], 1), current);
  assert.strictEqual(mergeRecords(current, [{ ...current[0] }], 1), current);
});

test("sparse transaction projection preserves an already reported exact fee", () => {
  const identity = { id: "tx", paging_token: "9007199254740993" };
  const snapshot = toTransaction({ ...identity, fee_charged: "123456789123456789", ledger: 42 } as Parameters<typeof toTransaction>[0]);
  const replay = toTransaction({ ...identity, successful: false } as Parameters<typeof toTransaction>[0]);
  assert.equal(replay.fee_charged, undefined);
  const [merged] = mergeRecords([snapshot], [replay], 120);
  assert.equal(merged.fee_charged, "123456789123456789");
  assert.equal(merged.ledger, 42);
  assert.equal(merged.successful, false);
});

test("fee conversion preserves all seven decimal places without floating-point loss", () => {
  assert.equal(stroopsToXlm("100"), "0.00001");
  assert.equal(stroopsToXlm("19747"), "0.0019747");
  assert.equal(stroopsToXlm("123456789123456789"), "12345678912.3456789");
  assert.equal(stroopsToXlm("0"), "0");
});

test("each explorer record has its own shareable page", () => {
  assert.equal(
    entityHref({ kind: "ledger", id: "65281938" }),
    "/ledgers/65281938",
  );
  assert.equal(
    entityHref({ kind: "transaction", id: "a".repeat(64) }),
    `/transactions/${"a".repeat(64)}`,
  );
  assert.equal(
    entityHref({ kind: "asset", id: "USDC:GISSUER" }),
    "/assets/USDC%3AGISSUER",
  );
  assert.equal(
    entityHref({ kind: "account", id: "GACCOUNT" }),
    "/accounts/GACCOUNT",
  );
  assert.equal(
    entityHref({ kind: "contract", id: "CCONTRACT" }),
    "/contracts/CCONTRACT",
  );
  assert.equal(
    entityHref({ kind: "operation", id: "280383775845707777" }),
    "/operations/280383775845707777",
  );
});

test("asset page parameters round-trip code and issuer without double encoding", () => {
  const id = "ZZZZ:GA5BUT4SND34VRUJGFEVLG6LMEYOU5HSSYZLX673I2IJVRLLPATMH4RN";
  const path = entityHref({ kind: "asset", id });
  assert.equal(decodeEntityId(path.split("/").at(-1)!), id);
  assert.equal(decodeEntityId(id), id);
  assert.equal(decodeEntityId("%invalid"), null);
});
test("exact asset search never drops extra separators", () => {
  const id = "USDC:GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN";
  assert.deepEqual(classifySearch(id), { kind: "asset", id });
  for (const suffix of [":", "::extra"]) assert.equal(classifySearch(id + suffix), null, suffix);
});

test("search recognizes ledgers, transaction hashes, and valid Stellar addresses", () => {
  assert.deepEqual(classifySearch(" #65281938 "), {
    kind: "ledger",
    id: "65281938",
  });
  assert.deepEqual(classifySearch("A".repeat(64)), {
    kind: "transaction",
    id: "a".repeat(64),
  });
  const account = "GAAZI4TCR3TY5OJHCTJC2A4QSY6CJWJH5IAJTGKIN2ER7LBNVKOCCWN7";
  assert.deepEqual(classifySearch(account), { kind: "account", id: account });
  const contract = "CDL74RF5BLYR2YBLCCI7F5FB6TPSCLKEJUBSD2RSVWZ4YHF3VMFAIGWA";
  assert.deepEqual(classifySearch(contract), {
    kind: "contract",
    id: contract,
  });
  const poolStrKey = "LAQYWIODX55VFHZ5AYSEINTBPTJHBKDRKW2DFEKEZVITMKZJ6VX7I7WP";
  const poolHex = "218b21c3bf7b529f3d06244436617cd270a87155b4329144cd51362b29f56ff4";
  assert.equal(decodeLiquidityPoolStrKey(poolStrKey), poolHex);
  assert.deepEqual(classifySearch(poolStrKey), { kind: "pool", id: poolHex });
  assert.equal(isAddress(poolStrKey), true);
  assert.equal(addressHref(poolStrKey), `/liquidity-pools/${poolHex}`);

  const cbStrKey = "BAAKXK5LVOV2XK5LVOV2XK5LVOV2XK5LVOV2XK5LVOV2XK5LVOV2XK6UVM";
  const cbHex = "00000000" + "ab".repeat(32);
  assert.equal(decodeClaimableBalanceStrKey(cbStrKey), cbHex);
  assert.deepEqual(classifySearch(cbStrKey), { kind: "claimable", id: cbHex });
  assert.equal(isAddress(cbStrKey), true);
  assert.equal(addressHref(cbStrKey), `/claimable-balances/${cbHex}`);

  assert.equal(classifySearch("G".repeat(56)), null);
  assert.equal(classifySearch("0"), null);
  assert.deepEqual(classifySearch("4294967295"), { kind: "ledger", id: "4294967295" });
  assert.equal(classifySearch("4294967296"), null);
  assert.equal(classifySearch("065281938"), null);
  assert.equal(classifySearch("/../../secret"), null);
});

test("search routes operation IDs, claimable balances, and explicitly identified pools", () => {
  assert.deepEqual(classifySearch("280388186776526849"), {
    kind: "operation",
    id: "280388186776526849",
  });
  assert.deepEqual(classifySearch("00000000" + "a".repeat(64)), {
    kind: "claimable",
    id: "00000000" + "a".repeat(64),
  });
  assert.deepEqual(classifySearch("pool:" + "A".repeat(64)), {
    kind: "pool",
    id: "a".repeat(64),
  });
});
