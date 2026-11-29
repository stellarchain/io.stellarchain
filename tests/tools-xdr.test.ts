import assert from "node:assert/strict";
import { test } from "node:test";
import { Address, encodeMuxedContractAddress } from "@stellar/stellar-sdk/base";
import { MAX_XDR_CHARS, XDR_TYPES, decodeXdr, normalizeXdrInput, xdrAssetTarget, xdrLinkTarget, xdrNodeCount, type XdrJson } from "../src/lib/tools-xdr";

const ISSUER = "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN";
// A payment of 12.5 USDC with the memo "hi", unsigned. Built for these tests; it was never submitted.
const ENVELOPE = "AAAAAgAAAADqSmxj4pxSCr71UHsTLsX5lUd2rr6+e5JCHuppFEbSLAAAAGQAAAAAAAAAfAAAAAEAAAAAAAAAAAAAAAAAAAAAAAAAAQAAAAJoaQAAAAAAAQAAAAAAAAABAAAAADuZETgO/piLoKiQDrHP5E82b32+lGvtB3JA9/Yk3xXFAAAAAVVTREMAAAAAO5kROA7+mIugqJAOsc/kTzZvfb6Ua+0HckD39iTfFcUAAAAAB3NZQAAAAAAAAAAA";
const FEE_BUMP = "AAAABQAAAADqSmxj4pxSCr71UHsTLsX5lUd2rr6+e5JCHuppFEbSLAAAAAAAAAGQAAAAAgAAAADqSmxj4pxSCr71UHsTLsX5lUd2rr6+e5JCHuppFEbSLAAAAGQAAAAAAAAAfAAAAAEAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAEAAAAAAAAAAQAAAAA7mRE4Dv6Yi6CokA6xz+RPNm99vpRr7QdyQPf2JN8VxQAAAAAAAAAAAJiWgAAAAAAAAAABFEbSLAAAAEDXw8RSbPFOFe7uQcm+Ece0RlEnrXHLIuPeXTwF9ZCIp9z81W1DaHrCkQQU7LeROQn6gwOEzIkh1K3VVJtyApUPAAAAAAAAAAA=";
const RESULT = "AAAAAAAAAGQAAAAAAAAAAQAAAAAAAAABAAAAAAAAAAA=";
const RESULT_PAIR = "q6urq6urq6urq6urq6urq6urq6urq6urq6urq6urq6sAAAAAAAAAZAAAAAAAAAABAAAAAAAAAAEAAAAAAAAAAA==";
const SCVAL_I128 = "AAAACgAAAAAAAAAAAAAAAAAAAHs=";
const SCVAL_ADDRESS = "AAAAEgAAAAGt785ZruUpaPdgYdSUwlJbdWWfpClqZfSZ7ynlZHfklg==";

test("a decoded muxed contract address links to its full identity", () => {
  const address = encodeMuxedContractAddress("CCW67TSZV3SSS2HXMBQ5JFGCKJNXKZM7UQUWUZPUTHXSTZLEO7SJMI75", "18446744073709551615");
  const encoded = new Address(address).toScVal().toXDR("base64");
  const decoded = decodeXdr(encoded, "ScVal");
  assert.equal(decoded.ok, true);
  if (decoded.ok) assert.deepEqual(decoded.value, { address });
  assert.deepEqual(xdrLinkTarget("address", address), { kind: "muxed-contract", id: address });
  assert.equal(xdrLinkTarget("address", "W" + "A".repeat(68)), null);
});
const KEY_ACCOUNT = "AAAAAAAAAAA7mRE4Dv6Yi6CokA6xz+RPNm99vpRr7QdyQPf2JN8VxQ==";
const KEY_TRUSTLINE = "AAAAAQAAAAA7mRE4Dv6Yi6CokA6xz+RPNm99vpRr7QdyQPf2JN8VxQAAAAFVU0RDAAAAADuZETgO/piLoKiQDrHP5E82b32+lGvtB3JA9/Yk3xXF";
const KEY_POOL = "AAAABQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJ";
const KEY_BALANCE = "AAAABAAAAAAJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQ==";

const decoded = (text: string, type?: string) => {
  const result = decodeXdr(text, type);
  assert.equal(result.ok, true, result.ok ? "" : result.error);
  return result as Extract<typeof result, { ok: true }>;
};
const failed = (text: string, type?: string) => {
  const result = decodeXdr(text, type);
  assert.equal(result.ok, false);
  return (result as Extract<typeof result, { ok: false }>).error;
};
const at = (value: XdrJson, ...path: (string | number)[]): XdrJson => path.reduce<XdrJson>((node, key) => (node as Record<string, XdrJson>)[key as string], value);

test("a transaction envelope is detected and decoded with exact amounts and addresses", () => {
  const result = decoded(ENVELOPE);
  assert.equal(result.type, "TransactionEnvelope");
  assert.equal(result.bytes, 192);
  const tx = at(result.value, "tx", "tx");
  assert.equal(at(tx, "source_account"), "GDVEU3DD4KOFECV66VIHWEZOYX4ZKR3WV27L464SIIPOU2IUI3JCZA57");
  assert.equal(at(tx, "fee"), 100);
  // 64-bit integers stay strings: 12.5 with seven decimals.
  assert.equal(at(tx, "operations", 0, "body", "payment", "amount"), "125000000");
  assert.equal(at(tx, "seq_num"), "124");
  assert.deepEqual(at(tx, "memo"), { text: "hi" });
  assert.deepEqual(at(tx, "operations", 0, "body", "payment", "asset"), { credit_alphanum4: { asset_code: "USDC", issuer: ISSUER } });
});

test("an envelope reports its Mainnet hash; a fee bump reports the inner hash too", () => {
  assert.deepEqual(decoded(ENVELOPE).hashes, [{ label: "Transaction hash on Mainnet", hash: "847222410bbd1bc59e4e3d6c969225a195366ac0969735c4899bd3cd577f6747" }]);
  const bump = decoded(FEE_BUMP);
  assert.equal(bump.type, "TransactionEnvelope");
  assert.deepEqual(bump.hashes, [
    { label: "Transaction hash on Mainnet", hash: "54408f8685447da616e78ed91b922b641a371c0f6ac11d3413334b001d33714f" },
    { label: "Inner transaction hash on Mainnet", hash: "42e1ed67d4422531114b118ec1b055059228a9d97658f8884d2a84c34857c42a" },
  ]);
  assert.deepEqual(decoded(RESULT, "TransactionResult").hashes, []);
});

test("each offered type decodes its own value when chosen", () => {
  assert.deepEqual(decoded(RESULT, "TransactionResult").value, { fee_charged: "100", result: { tx_success: [{ op_inner: { payment: "success" } }] }, ext: "v0" });
  assert.equal(at(decoded(RESULT_PAIR, "TransactionResultPair").value, "transaction_hash"), "ab".repeat(32));
  assert.deepEqual(decoded(SCVAL_I128, "ScVal").value, { i128: "123" });
  assert.deepEqual(decoded(SCVAL_ADDRESS, "ScVal").value, { address: "CCW67TSZV3SSS2HXMBQ5JFGCKJNXKZM7UQUWUZPUTHXSTZLEO7SJMI75" });
  assert.deepEqual(decoded(KEY_ACCOUNT, "LedgerKey").value, { account: { account_id: ISSUER } });
});

test("detection names every offered type the bytes fit, in the offered order", () => {
  const result = decoded(SCVAL_I128);
  const order = XDR_TYPES.map((type) => type.name);
  assert.ok([result.type, ...result.alsoFits].includes("ScVal"), "ScVal is among the fits");
  assert.deepEqual([result.type, ...result.alsoFits], [...[result.type, ...result.alsoFits]].sort((a, b) => order.indexOf(a) - order.indexOf(b)));
  // Choosing a type is exact: no alternatives are listed.
  assert.deepEqual(decoded(SCVAL_I128, "ScVal").alsoFits, []);
});

test("every offered type exists in the SDK", () => {
  for (const { name } of XDR_TYPES) {
    const error = failed("AAAA", name);
    assert.match(error, new RegExp(`^This does not decode as ${name}: `), name);
    assert.doesNotMatch(error, /not a type this decoder knows/, name);
  }
});

test("input is normalised: whitespace, quotes, URL-safe alphabet and missing padding", () => {
  const wrapped = `"${ENVELOPE.replace(/(.{40})/g, "$1\n  ")}"`;
  assert.deepEqual(decoded(wrapped).value, decoded(ENVELOPE).value);
  const urlSafe = SCVAL_I128.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  assert.deepEqual(decoded(urlSafe, "ScVal").value, { i128: "123" });
  const input = normalizeXdrInput(urlSafe);
  assert.deepEqual(input, { ok: true, base64: SCVAL_I128, bytes: 20 });
});

test("invalid input is explained, not thrown", () => {
  assert.match(failed(""), /Paste a base64 XDR value/);
  assert.match(failed("   \n "), /Paste a base64 XDR value/);
  assert.match(failed("not base64!"), /This is not base64: it contains "!"/);
  assert.match(failed("AAAAA"), /not complete base64/);
  // Truncated: the decoder says where it stopped.
  assert.match(failed(ENVELOPE.slice(0, 40), "TransactionEnvelope"), /^This does not decode as TransactionEnvelope: .*incomplete XDR data/);
  // The wrong type is an error, and trailing bytes are never ignored.
  assert.match(failed(ENVELOPE, "ScVal"), /^This does not decode as ScVal: /);
  assert.match(failed(Buffer.concat([Buffer.from(ENVELOPE, "base64"), Buffer.alloc(4)]).toString("base64"), "TransactionEnvelope"), /trailing 4 byte/);
  assert.match(failed("AAAA", "NoSuchType"), /NoSuchType is not a type this decoder knows/);
  assert.match(failed("////////"), /^None of the \d+ offered types decode this value\./);
});

test("input beyond the size bound is refused before decoding", () => {
  assert.match(failed("A".repeat(MAX_XDR_CHARS + 4)), /longer than the decoder accepts/);
  assert.match(failed("A".repeat(MAX_XDR_CHARS * 2 + 1)), /longer than the decoder accepts/);
  assert.equal(normalizeXdrInput("A".repeat(MAX_XDR_CHARS)).ok, true);
});

test("decoded addresses link to their records; bare hashes link only under a telling key", () => {
  assert.deepEqual(xdrLinkTarget("source_account", ISSUER), { kind: "account", id: ISSUER });
  const muxed = "MA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4L7777777777776KKM";
  assert.deepEqual(xdrLinkTarget("destination", muxed), { kind: "account", id: muxed });
  assert.deepEqual(xdrLinkTarget("address", "CCW67TSZV3SSS2HXMBQ5JFGCKJNXKZM7UQUWUZPUTHXSTZLEO7SJMI75"), { kind: "contract", id: "CCW67TSZV3SSS2HXMBQ5JFGCKJNXKZM7UQUWUZPUTHXSTZLEO7SJMI75" });
  const hash = "ab".repeat(32);
  assert.deepEqual(xdrLinkTarget("transaction_hash", hash), { kind: "transaction", id: hash });
  assert.equal(xdrLinkTarget("previous_ledger_hash", hash), null);
  assert.equal(xdrLinkTarget(null, hash), null);
  assert.equal(xdrLinkTarget("memo", "hi"), null);
  // A 56-character M string is not a muxed address.
  assert.equal(xdrLinkTarget("x", "M" + ISSUER.slice(1)), null);
  // Pool and claimable balance ids decode to the ids their pages use.
  const pool = at(decoded(KEY_POOL, "LedgerKey").value, "liquidity_pool", "liquidity_pool_id") as string;
  assert.deepEqual(xdrLinkTarget("liquidity_pool_id", pool), { kind: "pool", id: "09".repeat(32) });
  const balance = at(decoded(KEY_BALANCE, "LedgerKey").value, "claimable_balance", "balance_id") as string;
  assert.deepEqual(xdrLinkTarget("balance_id", balance), { kind: "claimable", id: "00000000" + "09".repeat(32) });
});

test("a classic asset object links to the asset with its issuer", () => {
  const asset = at(decoded(KEY_TRUSTLINE, "LedgerKey").value, "trustline", "asset", "credit_alphanum4");
  assert.deepEqual(xdrAssetTarget(asset), { kind: "asset", id: `USDC:${ISSUER}` });
  assert.equal(xdrAssetTarget({ asset_code: "USDC" }), null);
  assert.equal(xdrAssetTarget({ asset_code: "USDC", issuer: "not-an-issuer" }), null);
  assert.equal(xdrAssetTarget("native"), null);
  assert.equal(xdrAssetTarget(null), null);
  assert.equal(xdrAssetTarget([{ asset_code: "USDC", issuer: ISSUER }]), null);
});

test("node counting is bounded", () => {
  assert.equal(xdrNodeCount({ a: [1, 2, { b: null }] }), 6);
  assert.equal(xdrNodeCount("leaf"), 1);
  assert.equal(xdrNodeCount(Array.from({ length: 100 }, () => 1), 10), 10);
});
