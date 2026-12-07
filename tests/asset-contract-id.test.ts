import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "node:test";
import { Asset, StrKey } from "@stellar/stellar-sdk/base";
import { assetXdr } from "../src/lib/asset-xdr";
import { assetContractId } from "../src/lib/contract-token";
import { EXPLORER_NETWORK } from "../src/lib/orion-origin.mjs";

// Every classic asset has one reserved contract address per network: a hash over the network
// and the asset as the ledger writes it. The explorer derives it without the SDK; the SDK
// says what each address and each encoding must be.

const issuer = (seed: string) => StrKey.encodeEd25519PublicKey(createHash("sha256").update(seed).digest());
const passphrase = EXPLORER_NETWORK.networkPassphrase;
const codes = ["A", "AB", "ABC", "USDC", "usdc", "0", "9999", "XLM", "ABCDE", "yUSDC1", "AQUAAQUAAQU", "AQUAAQUAAQUA", "a1B2c3D4e5F6"];

test("an asset is written byte for byte as the SDK writes it", () => {
  assert.deepEqual(assetXdr("native"), Asset.native().toXdrObject().toXdr());
  for (const code of codes) for (const seed of ["a", "b", "c"]) {
    const account = issuer(seed);
    assert.deepEqual(assetXdr({ code, issuer: account }), new Asset(code, account).toXdrObject().toXdr(), `${code}:${seed}`);
  }
});

test("each asset's contract address is the one the SDK derives for this network", () => {
  assert.equal(assetContractId("XLM"), Asset.native().contractId(passphrase));
  for (const code of codes) for (const seed of ["a", "b", "c"]) {
    const account = issuer(seed);
    assert.equal(assetContractId(`${code}:${account}`), new Asset(code, account).contractId(passphrase), `${code}:${seed}`);
  }
});

test("the published Mainnet addresses of XLM and USDC", { skip: EXPLORER_NETWORK.id !== "mainnet" }, () => {
  assert.equal(assetContractId("XLM"), "CAS3J7GYLGXMF6TDJBBYYSE3HQ6BBSMLNUQ34T6TZMYMW2EVH34XOWMA");
  assert.equal(assetContractId("USDC:GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN"), "CCW67TSZV3SSS2HXMBQ5JFGCKJNXKZM7UQUWUZPUTHXSTZLEO7SJMI75");
});

test("what is not one canonical asset has no contract address", () => {
  const account = issuer("a");
  for (const id of ["", "native", "xlm", "USDC", `USDC:${account}:x`, `USDC:${account.slice(0, -1)}`, `US-DC:${account}`, `TOOLONGASSETCODE:${account}`, `:${account}`, `USDC:${account.toLowerCase()}`]) {
    assert.equal(assetContractId(id), null, JSON.stringify(id));
  }
});
