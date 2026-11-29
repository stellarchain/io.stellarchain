import { strict as assert } from "node:assert";
import { test } from "node:test";
import {
  classifySearch,
  decodeClaimableBalanceStrKey,
  decodeEntityId,
  decodeLiquidityPoolStrKey,
  entityHref,
  ledgerMetrics,
  mergeRecords,
  stroopsToXlm,
  type Ledger,
} from "../src/lib/stellar-model";
import { addressHref, isAddress } from "../src/components/explorer/address";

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
  assert.equal(classifySearch("4294967296"), null);
  assert.equal(classifySearch("/../../secret"), null);
});

test("throughput measures the observed interval and includes failed transactions", () => {
  const ledger = (
    sequence: number,
    second: number,
    success: number,
    failed: number,
  ): Ledger => ({
    id: String(sequence),
    paging_token: String(sequence),
    sequence,
    hash: "a".repeat(64),
    closed_at: `2026-11-03T00:00:${String(second).padStart(2, "0")}Z`,
    successful_transaction_count: success,
    failed_transaction_count: failed,
    operation_count: success + failed,
    base_fee_in_stroops: 100,
    base_reserve_in_stroops: 5000000,
    protocol_version: 29,
  });
  const result = ledgerMetrics([
    ledger(3, 10, 25, 5),
    ledger(1, 0, 100, 0),
    ledger(2, 5, 18, 2),
  ]);
  assert.equal(result.tps, 5);
  assert.equal(result.closeTime, 5);
  assert.equal(ledgerMetrics([]).tps, 0);
  assert.equal(ledgerMetrics([ledger(1, 0, 0, 0)]).closeTime, 0);
  assert.ok(Number.isFinite(ledgerMetrics([]).successRate));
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
