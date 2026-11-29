import { strict as assert } from "node:assert";
import { test } from "node:test";
import {
  assetDirectoryPath, issuedAssetCollectionIdentity, issuedAssetCollectionPath, issuedAssetCollectionRequest,
  parseIssuedAssetCollectionPage, validateIssuedAssetCollectionContinuation,
} from "../src/lib/issued-asset-collection-read";
import { ORION_ORIGIN } from "../src/lib/orion-origin.mjs";

const issuer = "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN";
const other = "GDUY7J7A33TQWOSOQGDO776GGLM3UQERL4J3SPT56F6YS4ID7MLDERI4";
const search = issuedAssetCollectionPath({ limit: 50, order: "desc", code: "USDC" });
const address = (path: string) => new URL(path, ORION_ORIGIN);
const decode = (raw: unknown, path = search) => parseIssuedAssetCollectionPage(raw, address(path));

const row = (asset_code = "USDC", asset_issuer = issuer) => ({
  asset_code, asset_issuer, asset_type: "credit_alphanum4",
  paging_token: `${asset_code}_${asset_issuer}_credit_alphanum4`,
});
const page = (records: unknown[], has_more?: boolean, next?: string, self?: string) => ({
  _embedded: { records, source: "fixture" },
  _links: { ...(next ? {next: {href: next}} : {}), ...(self ? {self: {href: self}} : {}) },
  coverage: { complete: false },
  ...(has_more === undefined ? {} : { has_more }),
});

test("the issued collection recognizes only implemented browse scopes and exact query spelling", () => {
  const text = "Bank + USD / fixed?";
  const directory = assetDirectoryPath(" " + text + " ", "liquidity_pools", "asc");
  assert.deepEqual(issuedAssetCollectionRequest(address(directory)), {
    limit: 30, order: "asc", sort: "liquidity_pools", search: text, issuer: null, code: null, cursor: null,
  });
  assert.equal(issuedAssetCollectionRequest(address(assetDirectoryPath(issuer, "trusted_accounts", "desc")))?.issuer, issuer);
  assert.equal(issuedAssetCollectionRequest(address(assetDirectoryPath("UsDC:" + issuer, "trusted_accounts", "desc")))?.code, "UsDC");
  const cursor = "bookmark + before / code";
  const issuerPath = issuedAssetCollectionPath({ limit: 50, order: "desc", issuer, cursor });
  assert.equal(issuedAssetCollectionRequest(address(issuerPath))?.cursor, cursor);
  for (const unsupported of [
    search + "&asset_code=USDC", search + "&asset_issuer=" + issuer, search + "&view=established",
    search.replace("order=desc", "order=asc"), search.replace("limit=50", "limit=1"),
    search.replace("limit=50", "limit=30"), directory + "&asset_issuer=" + issuer,
    directory.replace("sort=liquidity_pools", "sort=market_quality"), "https://foreign.invalid" + search,
  ]) assert.equal(issuedAssetCollectionRequest(address(unsupported)), null, unsupported);
  assert.throws(() => assetDirectoryPath(issuer.slice(0, -1) + "A", "trusted_accounts", "desc"), /Search by an asset code, name or issuer/);
  assert.throws(() => assetDirectoryPath("BAD:" + issuer + ":", "trusted_accounts", "desc"), /Use CODE:ISSUER for an exact asset/);
});

test("issued asset scopes retain case, exact issuer membership and truthful sparse statistics", () => {
  const sparse = { ...row("UsDC"), accounts: { authorized: 7 }, balances: { authorized: "9007199254740993.0000001" }, extra: "wire" };
  const byCode = issuedAssetCollectionPath({ limit: 50, order: "desc", code: "UsDC" });
  const decoded = decode({ ...page([sparse], false), observed_assets: 11, as_of_ledger: 65361580 }, byCode);
  assert.deepEqual(decoded._embedded, { records: [sparse], source: "fixture" });
  assert.deepEqual(decoded.coverage, { complete: false });
  assert.equal(decoded.observed_assets, 11);
  assert.equal(decoded.as_of_ledger, 65361580);
  assert.equal(issuedAssetCollectionIdentity(decoded._embedded.records[0]), "UsDC:" + issuer);
  assert.throws(() => decode(page([sparse]), search), /could not be verified/);
  assert.throws(() => decode(page([row()]), issuedAssetCollectionPath({ limit: 50, order: "desc", issuer: other })), /could not be verified/);
  const freeText = assetDirectoryPath("issuer label", "liquidity_pools", "asc");
  assert.deepEqual(decode(page([sparse]), freeText)._embedded.records, [sparse]);
  assert.throws(() => decode(page([null])), /could not be verified/);
  assert.throws(() => decode(page([{ ...row(), asset_type: "native" }])), /could not be verified/);
});

test("active issued asset next links prove the original filter and exact observed tail cursor", () => {
  const first = { ...row(), paging_token: "3" };
  const tail = { ...row("USDC", other), paging_token: "old + split / next?" };
  const next = search + "&cursor=" + encodeURIComponent(tail.paging_token);
  const admitted = decode(page([first, tail], true, address(next).href, search + "&cursor="));
  assert.deepEqual(admitted._embedded.records, [first, tail]);
  assert.equal(admitted._links?.next?.href, address(next).href);
  for (const foreign of [
    next.replace("asset_code=USDC", "asset_code=Usdc"), next.replace("limit=50", "limit=30"),
    next.replace("/assets", "/accounts"), next.replace("order=desc", "order=asc"),
    search + "&cursor=unknown", "https://foreign.invalid" + next,
  ]) assert.throws(() => decode(page([first, tail], true, foreign)), /could not be verified/);
  assert.throws(() => decode(page([first], false, undefined, search.replace("asset_code=USDC", "asset_code=Usdc"))), /could not be verified/);
});

test("recognized provider tokens prove their asset without inferring provider order", () => {
  const first = row(), second = row("USDC", other);
  assert.deepEqual(decode(page([first, second]))._embedded.records, [first, second]);
  assert.deepEqual(decode(page([second, first]))._embedded.records, [second, first]);
  assert.throws(() => decode(page([{ ...first, paging_token: second.paging_token }])), /could not be verified/);
  assert.throws(() => decode(page([{ ...first, paging_token: first.paging_token.replace("alphanum4", "alphanum12") }])), /could not be verified/);
  assert.throws(() => decode(page([first]), search + "&cursor=" + encodeURIComponent(first.paging_token)), /could not be verified/);
});

test("issued collections reject repeated issuer-qualified identities and reused opaque tokens", () => {
  const first = { ...row(), paging_token: "cursor one" }, second = { ...row("USDC", other), paging_token: "cursor two" };
  assert.throws(() => decode(page([first, { ...first, paging_token: "different bookmark" }])), /could not be verified/);
  assert.throws(() => decode(page([first, { ...second, paging_token: first.paging_token }])), /could not be verified/);
  const prior = decode(page([first]));
  for (const repeat of [{ ...first, paging_token: "different bookmark" }, { ...second, paging_token: first.paging_token }]) {
    const incoming = decode(page([repeat]), search + "&cursor=opaqueArchive");
    assert.throws(() => validateIssuedAssetCollectionContinuation(prior, incoming), /could not be verified/);
  }
  assert.doesNotThrow(() => validateIssuedAssetCollectionContinuation(prior, decode(page([second]))));
});

test("issued pages preserve conventional terminal echoes and verified legacy next tokens", () => {
  const initial = row();
  const emptyEcho = decode(page([], undefined, search + "&cursor=", search + "&cursor="));
  assert.deepEqual(emptyEcho._embedded.records, []);
  assert.throws(() => decode(page([], true)), /could not be verified/);
  assert.deepEqual(decode(page([initial], false, "/accounts?cursor=ignored"))._embedded.records, [initial]);
  const legacy = { ...initial, paging_token: undefined };
  assert.deepEqual(decode(page([legacy], false))._embedded.records, [legacy]);
  const legacyNext = search + "&cursor=" + encodeURIComponent(initial.paging_token);
  assert.equal(decode(page([legacy], true, legacyNext))._links?.next?.href, legacyNext);
  assert.throws(() => decode(page([legacy], true)), /could not be verified/);
});
