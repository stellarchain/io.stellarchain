import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "node:test";
import { Asset, getLiquidityPoolId, LiquidityPoolFeeV18, StrKey } from "@stellar/stellar-sdk/base";
import { classifyClassicPoolReserves, hasInvalidClassicPoolAmounts } from "../src/lib/pool-reserves";

// A pool's id is the hash of its two assets, in the ledger's order, and its fee. The explorer
// derives it without the SDK; here the SDK says what each id and each order must be.

const issuer = (seed: string) => StrKey.encodeEd25519PublicKey(createHash("sha256").update(seed).digest());
const hex = (bytes: Uint8Array) => Buffer.from(bytes).toString("hex");
const asset = (id: string) => {
  if (id === "native") return Asset.native();
  const [code, account] = id.split(":");
  return new Asset(code, account);
};
/** The SDK's id for a pair given in either order. */
function sdkPoolId(first: string, second: string) {
  const pair = [asset(first), asset(second)];
  const [assetA, assetB] = Asset.compare(pair[0], pair[1]) < 0 ? pair : [pair[1], pair[0]];
  return hex(getLiquidityPoolId("constant_product", { assetA, assetB, fee: LiquidityPoolFeeV18 }));
}
const pool = (first: string, second: string, extra: object = {}) => ({ reserves: [{ asset: first }, { asset: second }], ...extra });

const a = issuer("a"), b = issuer("b");
const assets = [
  "native",
  `USD:${a}`, `USD:${b}`, `USDC:${a}`, `US:${a}`, `U:${a}`, `usd:${a}`, `Usd:${a}`, `0:${a}`, `9ZZZ:${a}`, `XLM:${a}`, `zzzz:${b}`,
  `USDCX:${a}`, `USDCX:${b}`, `AQUAAQUAAQUA:${a}`, `AQUAAQUAAQU:${a}`, `a2345:${a}`, `ZZZZZ:${a}`, `00000:${b}`, `yXLM1:${b}`,
  ...Array.from({ length: 24 }, (_, index) => `${"TKNabc019XYZ".slice(0, 1 + (index % 12))}:${issuer(`issuer-${index % 7}`)}`),
];

test("every pair of assets, in either order, derives the id the SDK derives", () => {
  let pairs = 0;
  for (const first of assets) for (const second of assets) {
    if (first === second) continue;
    const id = sdkPoolId(first, second);
    assert.equal(classifyClassicPoolReserves(id, pool(first, second)), "matched", `${first} / ${second}`);
    pairs++;
  }
  assert.ok(pairs > 1800);
});

test("a known Mainnet pool binds to its recorded id", () => {
  // XLM / USDC (centre.io), as Horizon documents the pool.
  const usdc = "USDC:GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN";
  const id = sdkPoolId("native", usdc);
  assert.equal(classifyClassicPoolReserves(id, pool("native", usdc, { fee_bp: 30, type: "constant_product" })), "matched");
  assert.equal(classifyClassicPoolReserves(id, pool(usdc, "native")), "matched");
});

test("any other id, asset or issuer contradicts the pair", () => {
  const id = sdkPoolId(`USD:${a}`, `EUR:${a}`);
  assert.equal(classifyClassicPoolReserves(id, pool(`USD:${a}`, `EUR:${b}`)), "contradictory");
  assert.equal(classifyClassicPoolReserves(id, pool(`USD:${a}`, `EURO:${a}`)), "contradictory");
  assert.equal(classifyClassicPoolReserves(id, pool(`usd:${a}`, `EUR:${a}`)), "contradictory");
  assert.equal(classifyClassicPoolReserves(id, pool("native", `EUR:${a}`)), "contradictory");
  assert.equal(classifyClassicPoolReserves(id.toUpperCase(), pool(`USD:${a}`, `EUR:${a}`)), "contradictory");
  assert.equal(classifyClassicPoolReserves(`${id.slice(0, -1)}${id.endsWith("0") ? "1" : "0"}`, pool(`USD:${a}`, `EUR:${a}`)), "contradictory");
  assert.equal(classifyClassicPoolReserves("", pool(`USD:${a}`, `EUR:${a}`)), "contradictory");
});

test("a reported fee or pool type that a classic pool cannot have contradicts it, whatever the pair", () => {
  const id = sdkPoolId("native", `USD:${a}`);
  for (const extra of [{ fee_bp: 31 }, { fee_bp: "30" }, { fee_bp: 0 }, { type: "stable" }, { type: "" }]) {
    assert.equal(classifyClassicPoolReserves(id, pool("native", `USD:${a}`, extra)), "contradictory", JSON.stringify(extra));
  }
  for (const extra of [{ fee_bp: 30 }, { fee_bp: null }, { type: "constant_product" }, { type: undefined }]) {
    assert.equal(classifyClassicPoolReserves(id, pool("native", `USD:${a}`, extra)), "matched", JSON.stringify(extra));
  }
});

test("a pair that cannot be read is incomplete, never matched and never an error", () => {
  const id = sdkPoolId("native", `USD:${a}`);
  const unreadable: unknown[] = [
    null, undefined, "pool", 7, [], [pool("native", `USD:${a}`)],
    {}, { reserves: null }, { reserves: [] }, { reserves: [{ asset: "native" }] },
    { reserves: [{ asset: "native" }, { asset: `USD:${a}` }, { asset: `EUR:${a}` }] },
    pool("native", "native"), pool(`USD:${a}`, `USD:${a}`),
    pool("native", "USD"), pool("native", `USD:${a.slice(0, -1)}`), pool("native", `USD:${a}:extra`),
    pool("native", `TOOLONGASSETCODE:${a}`), pool("native", `US-D:${a}`), pool("native", `:${a}`),
    pool("native", `USD:${a.toLowerCase()}`), pool("XLM", `USD:${a}`),
    { reserves: [{ asset: 1 }, { asset: `USD:${a}` }] }, { reserves: [null, { asset: `USD:${a}` }] },
  ];
  for (const value of unreadable) assert.equal(classifyClassicPoolReserves(id, value), "incomplete", JSON.stringify(value));
});

test("XLM names the native asset only where the caller allows the alias", () => {
  const id = sdkPoolId("native", `USD:${a}`);
  assert.equal(classifyClassicPoolReserves(id, pool("XLM", `USD:${a}`), true), "matched");
  assert.equal(classifyClassicPoolReserves(id, pool("XLM", `USD:${a}`)), "incomplete");
  // An issued asset that calls itself XLM is not the native asset.
  assert.equal(classifyClassicPoolReserves(id, pool(`XLM:${b}`, `USD:${a}`), true), "contradictory");
  assert.equal(classifyClassicPoolReserves(sdkPoolId(`XLM:${b}`, `USD:${a}`), pool(`XLM:${b}`, `USD:${a}`), true), "matched");
});

test("amounts are judged apart from identities", () => {
  assert.equal(hasInvalidClassicPoolAmounts({ reserves: [{ amount: "1.0000000" }, { amount: "922337203685.4775807" }], total_shares: "5.0000000" }), false);
  assert.equal(hasInvalidClassicPoolAmounts({ reserves: [{ amount: "922337203685.4775808" }] }), true);
  assert.equal(hasInvalidClassicPoolAmounts({ total_shares: "-1.0000000" }), true);
  assert.equal(hasInvalidClassicPoolAmounts({}), false);
});
