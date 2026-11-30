import { test } from "node:test";
import assert from "node:assert/strict";
import { encodeMuxedContractAddress } from "@stellar/stellar-sdk/base";
import { effectIdentity } from "../src/lib/operation-toid";
import { effectAsset, effectFields, effectGroup, effectPath, effectPresentation, loadEffect, matchesEffect, parseEffectPage, parseEffectRecord, parseTransactionEffectPage, validateTransactionEffectContinuation } from "../src/lib/effects";
import { classicPoolId } from "./fixtures/classic-pool";

const operation = "281289232260046849", id = "0281289232260046849-0000000002";
const issuer = "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN";
const row = { id, paging_token: operation + "-2", type: "account_credited", account: issuer, created_at: "2026-11-15T13:36:47Z", asset_type: "credit_alphanum4", asset_code: "USDC", asset_issuer: issuer, amount: "9007199254740993.0000001", _links: { operation: { href: "https://pubnet.stellarchain.io/operations/" + operation } } };

test("recorded pool fields project only committed reserve members and exact unsigned amounts", () => {
  const asset = `USDC:${issuer}`;
  const foreignAsset = "USDC:GAUA7XL5K54CC2DDGP77FJ2YBHRJLT36CPZDXWPM6MP7MANOGG77PNJU";
  const pool = classicPoolId("native", asset);
  const reserves = [{ asset, amount: "0012.0000001" }, { asset: "XLM", amount: "7.00000000" }];
  const field = (evidence: Record<string, unknown>) => {
    const effect = parseEffectRecord({ ...row, type: "liquidity_pool_trade", liquidity_pool: { id: pool, ...evidence } });
    assert.deepEqual(effect.liquidity_pool, { id: pool, ...evidence });
    return effectFields(effect).find(item => item.key === "liquidity_pool")?.pool;
  };
  assert.deepEqual(field({ reserves, fee_bp: 30, type: "constant_product" }), {
    id: pool, reserves: [{ asset, amount: "0012.0000001" }, { asset: "native", amount: null }],
  });
  const max = "922337203685.4775807";
  assert.deepEqual(field({ reserves: [{ asset, amount: max }, { asset: "native", amount: "922337203685.4775808" }] }), {
    id: pool, reserves: [{ asset, amount: max }, { asset: "native", amount: null }],
  });
  assert.deepEqual(field({ reserves: [
    { asset_type: "credit_alphanum4", asset_code: "USDC", asset_issuer: issuer, amount: "7" },
    { asset_type: "native", amount: "0" },
  ] }), { id: pool, reserves: [{ asset, amount: "7" }, { asset: "native", amount: "0" }] });
  for (const evidence of [
    {}, { reserves: reserves.slice(0, 1) }, { reserves: [reserves[0], reserves[0]] },
    { reserves: [{ asset: foreignAsset, amount: "7" }, reserves[1]] },
    { reserves: [{ ...reserves[0], asset_issuer: foreignAsset.split(":")[1] }, reserves[1]] },
    { reserves, fee_bp: 31 }, { reserves, type: "other" },
  ]) assert.deepEqual(field(evidence), { id: pool, reserves: [] });
});

test("a contract credit exposes a muxed destination only when all source identities agree", () => {
  const contract = "CCW67TSZV3SSS2HXMBQ5JFGCKJNXKZM7UQUWUZPUTHXSTZLEO7SJMI75";
  const muxedId = "18446744073709551615";
  const address = encodeMuxedContractAddress(contract, muxedId);
  const effect = parseEffectRecord({ ...row, type: "contract_credited", contract, contract_muxed: address, contract_muxed_id: muxedId });
  const fields = (value: typeof effect) => effectFields(value).filter(field => field.key.startsWith("contract_muxed"));
  assert.deepEqual(fields(effect), [
    { key: "contract_muxed", label: "Muxed contract destination", value: address },
    { key: "contract_muxed_id", label: "Muxed destination ID", value: muxedId },
  ]);
  for (const invalid of [
    { ...effect, contract_muxed_id: "0" },
    { ...effect, contract_muxed_id: undefined },
    { ...effect, contract_muxed_id: 9007199254740992 },
    { ...effect, contract: "CABQGAYDAMBQGAYDAMBQGAYDAMBQGAYDAMBQGAYDAMBQGAYDAMBQGCK3" },
    { ...effect, contract_muxed: address.slice(0, -1) + "A" },
    { ...effect, type: "contract_debited" },
  ]) assert.equal(fields(invalid).some(field => field.value === address), false);
});

test("effect IDs preserve the exact operation/index and resolve through a one-record cursor read", async () => {
  const identity = effectIdentity(id)!;
  assert.equal(identity.operation, operation); assert.equal(identity.ledger, 65492753); assert.equal(identity.index, "2");
  assert.equal(effectIdentity(operation + "-2")!.id, id);
  assert.equal(effectPath(id), `/operations/${operation}/effects?cursor=${operation}-1&limit=1&order=asc`);
  let calls = 0;
  const effect = await loadEffect(id, async path => { calls++; assert.equal(path, effectPath(id)); return { _embedded: { records: [row] } }; });
  assert.equal(effect.amount, row.amount); assert.equal(calls, 1);
  for (const invalid of ["bad", "0-1", operation + "-0", operation + "-2147483648", "9999999999999999999-1", "4294967296-1", operation + "-2/path"]) assert.equal(effectIdentity(invalid), null);
});
test("effect IDs allow bounded operation padding and reject non-operation TOIDs", () => {
  assert.deepEqual(effectIdentity("0000000004294967297-1"), {
    id: "0000000004294967297-0000000001",
    operation: "4294967297",
    index: "1",
    ledger: 1,
    cursor: "4294967297-1",
  });
  assert.equal(effectIdentity("9223372036854775807-2147483647")?.ledger, 2147483647);
  assert.equal(effectPath("4294967297-1"), "/operations/4294967297/effects?cursor=4294967297-0&limit=1&order=asc");

  for (const invalid of ["4294967295", "4294967296", "9223372036854775809", "09223372036854775807", "18446744073709551615"]) {
    assert.equal(effectIdentity(invalid + "-1"), null, invalid);
  }
});
test("effect lookup rejects a neighbouring record and inconsistent source identities", async () => {
  await assert.rejects(loadEffect(id, async () => ({ _embedded: { records: [{ ...row, id: id.replace(/2$/, "3"), paging_token: operation + "-3" }] } })), /requested effect/);
  await assert.rejects(loadEffect(id, async () => ({ _embedded: { records: [] } })), /requested effect/);
  assert.throws(() => parseEffectRecord({ ...row, paging_token: operation + "-3" }), /identifier/);
  assert.throws(() => parseEffectRecord({ ...row, _links: { operation: { href: "https://pubnet.stellarchain.io/operations/1" } } }), /operation/);
  assert.throws(() => parseEffectPage({ _embedded: { records: [row] } }, "/ledgers/1/effects?limit=50"), /scope/);
  assert.throws(() => parseEffectPage({ _embedded: { records: [row, row] } }, "/ledgers/65492753/effects"), /scope/);
});
test("transaction effects require witnesses to agree with the selected operation range", () => {
  const hash = "a".repeat(64), inner = "b".repeat(64);
  const parent = { hash, inner_transaction: { hash: inner }, ledger: 65492753, operation_count: 1,
    paging_token: (BigInt(operation) - BigInt(1)).toString() };
  const page = (record: unknown) => ({ _embedded: { records: [record] }, coverage: { complete: true } });
  assert.equal(parseTransactionEffectPage(page(row), parent).unverifiedMembership, false);
  const modern = (operation: string) => ({
    ...row, id: operation.padStart(19, "0") + "-0000000002", paging_token: operation + "-2",
    _links: { operation: { href: "/operations/" + operation } },
  });
  const outOfRange = modern(String(BigInt(operation) + BigInt(1)));
  const anotherTransaction = modern(String(BigInt(operation) + BigInt(4096)));
  for (const invalid of [outOfRange, anotherTransaction, { ...row, operation_id: "2" },
    { ...row, paging_token: operation + "-3" }, { ...row, transaction_hash: "c".repeat(64) }])
    assert.throws(() => parseTransactionEffectPage(page(invalid), parent), /outside this transaction/);

  const opaque = { ...parent, paging_token: "opaque" };
  const legacy = { id: "1", type: "account_credited", amount: "0.01", asset_type: "native" };
  const raw = parseTransactionEffectPage(page(legacy), opaque);
  assert.deepEqual(raw._embedded.records, [legacy]);
  assert.equal(raw.unverifiedMembership, true);
  assert.equal(parseTransactionEffectPage(page({ ...legacy, transaction_hash: inner }), opaque).unverifiedMembership, false);
  assert.equal(parseTransactionEffectPage(page({ ...legacy, operation_id: "7" }), opaque, [{ id: "7" }]).unverifiedMembership, false);
  assert.throws(() => parseTransactionEffectPage(page({ ...legacy, operation_id: "8" }), opaque, [{ id: "7" }]), /outside this transaction/);
});

test("transaction effects reject a proven out-of-range position even with an opaque parent token", () => {
  const hash = "a".repeat(64), op = (BigInt(operation) + BigInt(1)).toString();
  const record = { ...row, id: op.padStart(19, "0") + "-0000000002", paging_token: op + "-2",
    transaction_hash: hash, _links: { operation: { href: "/operations/" + op } } };
  assert.throws(() => parseTransactionEffectPage({ _embedded: { records: [record] } },
    { hash, ledger: 65492753, operation_count: 1, paging_token: "opaque" }), /outside this transaction/);
});

test("a legacy effect needs more than a foreign operation URL to prove membership", () => {
  const parent = { hash: "a".repeat(64), ledger: 65492753, operation_count: 1,
    paging_token: (BigInt(operation) - BigInt(1)).toString() };
  const legacy = { id: "1", type: "account_credited" };
  const inspect = (href: string) => parseTransactionEffectPage({ _embedded: { records: [
    { ...legacy, _links: { operation: { href } } },
  ] } }, parent);
  assert.equal(inspect("https://example.com/operations/" + operation).unverifiedMembership, true);
  assert.equal(inspect("/operations/" + operation).unverifiedMembership, false);
  assert.equal(inspect("https://pubnet.stellarchain.io/operations/" + operation).unverifiedMembership, false);
});

test("equivalent effect IDs cannot be added twice across transaction pages", () => {
  const parent = { hash: "a".repeat(64), ledger: 65492753, operation_count: 1,
    paging_token: (BigInt(operation) - BigInt(1)).toString() };
  const page = (record: unknown) => parseTransactionEffectPage({ _embedded: { records: [record] } }, parent);
  assert.throws(() => validateTransactionEffectContinuation(page(row), page({
    ...row, id: operation + "-00002", paging_token: undefined,
  })), /repeated effects/);
  assert.doesNotThrow(() => validateTransactionEffectContinuation(page(row), page({
    ...row, id: id.slice(0, -1) + "3", paging_token: operation + "-3",
  })));
});

test("effect presentation retains huge and tiny exact amounts, identity and actual balance direction", () => {
  const effect = parseEffectRecord(row);
  assert.deepEqual(effectPresentation(effect), [{ kind: "amount", value: row.amount, asset: "USDC:" + issuer, sign: "+" }]);
  assert.deepEqual(effectPresentation({ ...effect, type: "contract_debited", amount: "0.0000001", asset_type: "native", asset_code: undefined, asset_issuer: undefined }), [{ kind: "amount", value: "0.0000001", asset: "native", sign: "−" }]);
  assert.equal(effectAsset({ asset_code: "USDC" }), null);
  assert.equal(effectAsset({ asset: "USDC:" + issuer }), "USDC:" + issuer);
  assert.equal(effectAsset({ asset_type: "liquidity_pool_shares", liquidity_pool_id: "a".repeat(64) }), "pool:" + "a".repeat(64));
});

test("asset witnesses must agree and contradictory fields remain recorded evidence", () => {
  const effect = parseEffectRecord({ ...row, asset: "XLM" });
  assert.deepEqual(effectPresentation(effect), [{ kind: "amount", value: row.amount, asset: null, sign: "+" }]);
  assert.deepEqual(effectFields(effect).filter(field => field.key.startsWith("asset")).map(field => [field.key, field.value]), [
    ["asset_type", "credit_alphanum4"], ["asset_code", "USDC"], ["asset_issuer", issuer], ["asset", "XLM"],
  ]);
  assert.equal(effectAsset({ ...row, asset_type: "native" }), null);
  assert.equal(effectAsset({ ...row, asset_issuer: issuer.slice(0, -1) + "A" }), null);
  assert.equal(effectAsset({ asset: "XLM" }), "native");
  assert.equal(effectAsset({ asset: "XLM:" + issuer }), "XLM:" + issuer);
  assert.equal(effectAsset({ asset: "pool:" + "a".repeat(64) }), "pool:" + "a".repeat(64));
  assert.equal(effectAsset({ asset_type: "liquidity_pool_shares", liquidity_pool_id: "a".repeat(64), asset: "pool:" + "b".repeat(64) }), null);
});

test("a malformed explicit legacy asset is retained raw and cannot certify the structured asset", () => {
  const malformed = "USDC:damaged-issuer";
  const effect = parseEffectRecord({ ...row, asset: malformed });
  assert.equal(effectAsset(effect), null);
  assert.equal(effectFields(effect).find(field => field.key === "asset")?.value, malformed);
});

test("the issued code pool is distinct from an actual pool share", () => {
  const issued = "pool:" + issuer;
  const contextualPool = "a".repeat(64);
  assert.equal(effectAsset({ asset: issued }), issued);
  assert.equal(effectAsset({ asset_code: "pool", asset_issuer: issuer, asset_type: "credit_alphanum4", liquidity_pool_id: contextualPool }), issued);
  assert.equal(effectAsset({ asset: "pool:" + contextualPool }), "pool:" + contextualPool);
});

test("a disputed pool-share ID stays a raw field and cannot become a contextual pool link", () => {
  const pool = "a".repeat(64);
  const effect = { ...parseEffectRecord(row), type: "trustline_created", asset_code: undefined, asset_issuer: undefined, asset_type: "liquidity_pool_shares", liquidity_pool_id: pool, asset: "pool:" + "b".repeat(64) };
  for (const spelling of [effect, { ...effect, asset_type: undefined }]) {
    assert.equal(effectAsset(spelling), null);
    assert.deepEqual(effectPresentation(spelling), [{ kind: "text", value: "View recorded fields" }]);
    assert.deepEqual(effectFields(spelling).find(field => field.key === "liquidity_pool_id"), { key: "liquidity_pool_id", label: "Liquidity pool ID", value: pool, recordedOnly: true });
  }
});

test("issued asset type and code length must agree", () => {
  assert.equal(effectAsset({ ...row, asset_code: "LONGTOKEN" }), null);
  assert.equal(effectAsset({ asset: "USDC:" + issuer, asset_type: "credit_alphanum12" }), "USDC:" + issuer);
  assert.equal(effectAsset({ ...row, asset_code: "LONGTOKEN", asset_type: "credit_alphanum12" }), "LONGTOKEN:" + issuer);
});

test("order-book and pool trade effects keep the recorded bought and sold units", () => {
  const effect = parseEffectRecord(row), asset = "USDC:" + issuer;
  const book = effectPresentation({ ...effect, type: "trade", sold_amount: "1.0000001", sold_asset_type: "native", bought_amount: "7.0000001", bought_asset_type: "credit_alphanum4", bought_asset_code: "USDC", bought_asset_issuer: issuer });
  assert.deepEqual(book.filter(p => p.kind === "amount"), [{ kind: "amount", value: "1.0000001", asset: "native", sign: undefined }, { kind: "amount", value: "7.0000001", asset, sign: undefined }]);
  const pool = effectPresentation({ ...effect, type: "liquidity_pool_trade", sold: { amount: "1.0000001", asset: "native" }, bought: { amount: "7.0000001", asset }, liquidity_pool: { id: "a".repeat(64) } });
  assert.deepEqual(pool.filter(p => p.kind === "amount"), book.filter(p => p.kind === "amount"));
  assert.deepEqual(pool.at(-1), { kind: "pool", value: "a".repeat(64) });
});

test("flat and nested trade identities can corroborate or fill gaps but cannot override a conflict", () => {
  const effect = parseEffectRecord({ ...row, type: "liquidity_pool_trade" });
  const nested = { sold: { amount: "7.0000001", asset: "USDC:" + issuer } };
  const received = (extra: Record<string, unknown>) => effectPresentation({ ...effect, ...nested, ...extra })[1];
  assert.deepEqual(received({ sold_asset_code: "USDC" }), { kind: "amount", value: "7.0000001", asset: "USDC:" + issuer, sign: undefined });
  assert.deepEqual(received({ sold_asset_type: "native" }), { kind: "amount", value: "7.0000001", asset: null, sign: undefined });
  assert.deepEqual(received({ sold_asset_code: "EURC" }), { kind: "amount", value: "7.0000001", asset: null, sign: undefined });
  assert.deepEqual(received({ sold_asset: "XLM", sold_asset_code: "USDC", sold_asset_issuer: issuer }), { kind: "amount", value: "7.0000001", asset: null, sign: undefined });
});
test("loaded filtering respects effect roles and searches full identifiers and exact source fields", () => {
  const effect = parseEffectRecord(row);
  assert.equal(effectGroup("contract_credited"), "balances"); assert.equal(effectGroup("trustline_sponsorship_created"), "sponsorship"); assert.equal(effectGroup("liquidity_pool_trade"), "pools");
  assert.equal(matchesEffect(effect, "9007199254740993.0000001", "balances"), true);
  assert.equal(matchesEffect(effect, issuer, "trustlines"), false);
  assert.equal(matchesEffect(effect, "account credited", "all"), true);
});
test("detailed fields retain zero, false and unknown data without exposing transport metadata", () => {
  const effect = { ...parseEffectRecord(row), weight: 0, auth_required_flag: false, future_field: { exact: "9007199254740993" } };
  const fields = effectFields(effect);
  assert.deepEqual(fields.find(f => f.key === "weight")?.value, 0);
  assert.deepEqual(fields.find(f => f.key === "auth_required_flag")?.value, false);
  assert.deepEqual(fields.find(f => f.key === "future_field")?.value, effect.future_field);
  assert.equal(fields.filter(f => f.key === "asset").length, 1);
  assert.equal(fields.some(f => ["_links", "paging_token", "asset_code"].includes(f.key)), false);
  const signer = effectPresentation({ ...effect, type: "signer_removed", public_key: issuer });
  assert.deepEqual(signer.at(-1), { kind: "text", value: "Weight 0" });
});

test("cleared values remain recorded fields", () => {
  const home = parseEffectRecord({ id, paging_token: operation + "-2", created_at: row.created_at, type: "account_home_domain_updated", home_domain: "" });
  assert.equal(effectFields(home).find(field => field.key === "home_domain")?.value, "");
});
test("pool removal references are not share assets", () => {
  const pool = "a".repeat(64), removed = { ...parseEffectRecord(row), type: "liquidity_pool_removed", asset_type: undefined, asset_code: undefined, asset_issuer: undefined, liquidity_pool_id: pool };
  assert.equal(effectAsset(removed), null);
  assert.deepEqual(effectFields(removed).find(field => field.key === "liquidity_pool_id"), { key: "liquidity_pool_id", label: "Liquidity pool ID", value: pool });
});
