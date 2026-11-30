import assert from "node:assert/strict";
import test from "node:test";
import { contractToken, SEP41_FUNCTIONS, tokenAssetHref, tokenIdentity, tokenInterface, verifiedContractAsset } from "../src/lib/contract-token";

const fn = (name: string, args: number, type = "Address") => ({ name, args: Array.from({ length: args }, (_, at) => ({ name: "a" + at, type })), return_type: "void" });
// The interface a Stellar Asset Contract exposes on mainnet.
const SAC = [fn("balance", 1), fn("transfer", 3, "MuxedAddress"), fn("transfer_from", 4), fn("approve", 4), fn("allowance", 2), fn("burn", 2), fn("burn_from", 3), fn("decimals", 0), fn("name", 0), fn("symbol", 0), fn("mint", 2), fn("admin", 0)];
const ISSUER = "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN";

test("a full SEP-41 interface is recognised whatever the argument types are called", () => {
  const found = tokenInterface(SAC);
  assert.equal(found.complete, true);
  assert.deepEqual(found.missing, []);
  assert.deepEqual([...found.matched].sort(), [...SEP41_FUNCTIONS].sort());
});

test("a missing function or a different argument count is not a match", () => {
  const withoutBurn = tokenInterface(SAC.filter((item) => item.name !== "burn"));
  assert.equal(withoutBurn.complete, false);
  assert.deepEqual(withoutBurn.missing, ["burn"]);
  const oddTransfer = tokenInterface(SAC.map((item) => (item.name === "transfer" ? fn("transfer", 2) : item)));
  assert.deepEqual(oddTransfer.missing, ["transfer"]);
});

test("no interface, an empty one and malformed entries match nothing", () => {
  for (const value of [undefined, null, []]) assert.deepEqual(tokenInterface(value).matched, []);
  const malformed = tokenInterface([{ name: "decimals" }, { args: [] }, null] as never);
  assert.deepEqual(malformed.matched, ["decimals"]);
  assert.equal(malformed.complete, false);
});

test("reads the token record field by field", () => {
  const token = contractToken({ standard: "SAC", name: "USD Coin", symbol: "USDC", decimals: 7, total_supply: null, holders: null, as_of_ledger: 65704131, asset_code: "USDC", asset_issuer: ISSUER, asset_type: "credit_alphanum4" });
  assert.deepEqual(token, { standard: "sac", name: "USD Coin", symbol: "USDC", decimals: 7, totalSupply: null, holders: null, asOfLedger: 65704131, asset: { code: "USDC", issuer: ISSUER } });
  assert.equal(tokenAssetHref(token!.asset!), "/assets/USDC%3A" + ISSUER);
});

test("keeps an exact supply string and a holder count when provided", () => {
  const token = contractToken({ symbol: "TKN", total_supply: "123456789012345678901234567890.1234567", holders: 42 });
  assert.equal(token?.totalSupply, "123456789012345678901234567890.1234567");
  assert.equal(token?.holders, 42);
});

test("the native asset contract links to XLM", () => {
  const token = contractToken({ standard: "sac", symbol: "native", asset_type: "native" });
  assert.deepEqual(token?.asset, { code: "XLM", issuer: null });
  assert.equal(tokenAssetHref(token!.asset!), "/assets/XLM");
});

test("contract-written text is bounded and stripped of control and direction characters", () => {
  const token = contractToken({ name: "  Evil‮niaC\u0000\n" + "x".repeat(200), symbol: "​" });
  assert.equal(token?.name?.length, 64);
  assert.ok(!/[\u0000-\u001f‮]/.test(token!.name!));
  assert.equal(token?.symbol, null);
});

test("wrong types and impossible values are dropped, not shown", () => {
  const token = contractToken({ name: 12, symbol: "OK", decimals: 99, total_supply: 5, holders: -1, as_of_ledger: "x", asset_code: "TOO-LONG-CODE!", asset_issuer: "nope" });
  assert.deepEqual(token, { standard: null, name: null, symbol: "OK", decimals: null, totalSupply: null, holders: null, asOfLedger: null, asset: null });
  for (const value of [null, undefined, "token", 5, [], {}]) assert.equal(contractToken(value), null);
});

test("a contract presents as a token through its record, its interface or its executable type", () => {
  assert.equal(tokenIdentity({ token: null, functions: [fn("plant", 2)], executable_type: "wasm" }), null);
  assert.equal(tokenIdentity({ token: null, functions: SAC, executable_type: "wasm" })?.kind, "sep41");
  assert.equal(tokenIdentity({ token: { standard: "sac", symbol: "USDC" }, functions: SAC, executable_type: "stellar_asset" })?.kind, "sac");
  assert.equal(tokenIdentity({ functions: [], executable_type: "stellar_asset" })?.kind, "sac");
  const recorded = tokenIdentity({ token: { name: "Wrapped", symbol: "WRP", decimals: 9 }, functions: [], executable_type: "wasm" });
  assert.equal(recorded?.kind, "sep41");
  assert.equal(recorded?.interface.complete, false);
});

test("live asset evidence requires the requested Mainnet SAC for the reported code and issuer", () => {
  const id = "CCW67TSZV3SSS2HXMBQ5JFGCKJNXKZM7UQUWUZPUTHXSTZLEO7SJMI75";
  const issuerQualified = "USDC:" + ISSUER;
  const record = {
    contract_id: id, executable_type: "stellar_asset", asset: issuerQualified,
    token: { standard: "sac", asset: issuerQualified, asset_type: "credit_alphanum4", asset_code: "USDC", asset_issuer: ISSUER },
  };
  assert.deepEqual(verifiedContractAsset(id, record), { id: issuerQualified, code: "USDC", issuer: ISSUER });
  for (const value of [
    { ...record, executable_type: "wasm" },
    { ...record, contract_id: "CAS3J7GYLGXMF6TDJBBYYSE3HQ6BBSMLNUQ34T6TZMYMW2EVH34XOWMA" },
    { ...record, asset: "USDT:" + ISSUER },
    { ...record, token: { ...record.token, asset_issuer: ISSUER.slice(0, -1) + "A" } },
    { ...record, token: { ...record.token, asset_code: "USDT" } },
    { ...record, token: { ...record.token, asset_type: "credit_alphanum12" } },
    { ...record, token: { ...record.token, asset: "USDT:" + ISSUER } },
  ]) {
    assert.equal(verifiedContractAsset(id, value), null);
  }
});

test("a native SAC requires the Mainnet native identifier", () => {
  const id = "CAS3J7GYLGXMF6TDJBBYYSE3HQ6BBSMLNUQ34T6TZMYMW2EVH34XOWMA";
  const record = { contract_id: id, executable_type: "stellar_asset", token: { asset_type: "native", asset: "native" } };
  assert.deepEqual(verifiedContractAsset(id, record), { id: "XLM", code: "XLM", issuer: null });
  assert.equal(verifiedContractAsset(id, { ...record, token: { ...record.token, asset_issuer: ISSUER } }), null);
  assert.equal(verifiedContractAsset("CCW67TSZV3SSS2HXMBQ5JFGCKJNXKZM7UQUWUZPUTHXSTZLEO7SJMI75", record), null);
});
