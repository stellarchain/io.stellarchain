// A code alone is not an asset. Hover previews and the Directory's risk list
// name an issued asset by its code and shortened issuer.
import assert from "node:assert/strict";
import { test } from "node:test";
import { DIRECTORY_ORIGIN, directoryIndex, parseDirectorySnapshot } from "../src/lib/directory";
import { loadEntityPreview } from "../src/lib/entity-preview";
import { assetWithIssuer, shortIssuer } from "../src/lib/explorer-discovery";
import { directoryRiskRows } from "../src/lib/risk-signals";
import { shorten } from "../src/lib/stellar-model";
import { classicPoolId } from "./fixtures/classic-pool";

const CIRCLE = "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN";
const OTHER = "GC33QUM35DONISNWLDPALVMIKGPT3MNDU3NJVNKR7K4NG3RWTKKBUQZA";
const SPONSOR = "GBFJ5TMQINXXKN2CO3NFT2ESI4RZONHHBQ65CFWSWYUWUDSIPU6HWET2";

test("an issued asset is named with its shortened issuer, and XLM has none", () => {
  assert.equal(assetWithIssuer(`USDC:${CIRCLE}`), "USDC (GA5Z…KZVN)");
  assert.equal(assetWithIssuer(`ABCDEFGHIJKL:${OTHER}`), "ABCDEFGHIJKL (GC33…UQZA)");
  assert.equal(assetWithIssuer("native"), "XLM");
  assert.equal(assetWithIssuer("XLM"), "XLM");
  assert.equal(shortIssuer(CIRCLE), "GA5Z…KZVN");
});

test("the short issuer is the explorer's ordinary four-character shortening, and a short value is left whole", () => {
  for (const value of [CIRCLE, OTHER, "", "GABC", "12345678901", "123456789012"]) assert.equal(shortIssuer(value), shorten(value, 4), value);
  assert.equal(shortIssuer("12345678901"), "12345678901");
  assert.equal(shortIssuer("123456789012"), "1234…9012");
});

test("two issuers of one code never share a name", () => {
  assert.notEqual(assetWithIssuer(`USDC:${CIRCLE}`), assetWithIssuer(`USDC:${OTHER}`));
});

const serve = (context: { mock: { method: typeof import("node:test").mock.method } }, body: unknown) =>
  context.mock.method(globalThis, "fetch", async () => Response.json(body));

test("a pool preview names each issued reserve with its issuer", async (context) => {
  const pair = [`USDC:${CIRCLE}`, `USDC:${OTHER}`];
  const id = classicPoolId(pair[0], pair[1]);
  serve(context, { id, fee_bp: 30, total_trustlines: "7", reserves: pair.map(asset => ({ asset, amount: "10.0000000" })) });
  const detail = await loadEntityPreview({ kind: "pool", id });
  // Named by code alone this pool would read "USDC / USDC pool".
  assert.equal(detail.title, "USDC (GA5Z…KZVN) / USDC (GC33…UQZA) pool");
});

const claimable = (id: string, asset: string) => ({
  paging_token: "1", id, asset, amount: "25.0000000", sponsor: SPONSOR,
  claimants: [{ destination: SPONSOR, predicate: { unconditional: true } }],
  last_modified_ledger: 65361580, last_modified_time: "2026-11-07T23:25:42Z",
});

test("a claimable balance preview names an issued asset with its issuer", async (context) => {
  const id = "00000000" + "cd".repeat(32);
  serve(context, claimable(id, `USDC:${OTHER}`));
  const detail = await loadEntityPreview({ kind: "claimable", id });
  assert.deepEqual(detail.fields, [
    { label: "Balance ID", value: id },
    { label: "Amount", value: "25.0000000" },
    { label: "Asset", value: "USDC (GC33…UQZA)" },
  ]);
});

test("a claimable balance of XLM is named XLM", async (context) => {
  const id = "00000000" + "ef".repeat(32);
  serve(context, claimable(id, "native"));
  const detail = await loadEntityPreview({ kind: "claimable", id });
  assert.deepEqual(detail.fields[2], { label: "Asset", value: "XLM" });
});

const flag = (type: string, severity = "high") =>
  ({ type, severity, evidence: "https://directory.stellarchain.io/issues/1", source: "stellarchain", reviewed_at: "2026-12-04" });
const digest = "0".repeat(64);
const assetRow = (code: string, issuer: string, label: string | undefined, flags: unknown[]) =>
  ({ network: "mainnet", id: `${code}-${issuer}`, type: "asset", asset_code: code, issuer, ...(label && { label }), source: "stellar", verification: "unverified", risk_flags: flags });
const addressRow = (address: string, label: string | undefined, flags?: unknown[]) =>
  ({ network: "mainnet", address, type: address.startsWith("C") ? "contract" : "account", ...(label && { label }), source: "stellarchain", verification: "unverified", ...(flags && { risk_flags: flags }) });
const CONTRACT = "CA242XKXANKC46P53M355OPYWMHWPPTKQM5T5DNMOBWJMHOWDLNPJTN4";

test("the risk list names every flagged asset by code and issuer, with its whole identity kept", () => {
  const index = directoryIndex(parseDirectorySnapshot({
    source: DIRECTORY_ORIGIN, fetched_at: "2026-12-01T00:00:00.000Z", stale: false, digests: { addresses: digest, assets: digest },
    addresses: [
      addressRow(SPONSOR, "Harbour Bridge", [flag("phishing")]),
      addressRow(CONTRACT, undefined, [flag("hack", "critical"), flag("scam")]),
      addressRow(OTHER, "Exchange"),
    ],
    assets: [
      assetRow("USDC", OTHER, undefined, [flag("impersonation")]),
      assetRow("USDC", SPONSOR, "Fake USD Coin", [flag("scam")]),
      assetRow("USDC", CIRCLE, "USD Coin", []),
      // The legacy form: the label is the warning word, which names nothing.
      assetRow("FREE", CIRCLE, "Scam", [flag("scam")]),
    ],
  }));
  const { rows, types } = directoryRiskRows(index);
  assert.deepEqual(rows.map(row => [row.kind, row.name, row.asset]), [
    ["account", "Harbour Bridge", undefined],
    // An unlabelled address has no name; the list prints its shortened address.
    ["contract", null, undefined],
    // The same code twice: each is told apart by its issuer, and a label that is a name follows it.
    ["asset", "USDC (GC33…UQZA)", `USDC:${OTHER}`],
    ["asset", "USDC (GBFJ…WET2) · Fake USD Coin", `USDC:${SPONSOR}`],
    ["asset", "FREE (GA5Z…KZVN)", `FREE:${CIRCLE}`],
  ]);
  // The unflagged records are not listed.
  assert.equal(rows.some(row => row.id === `USDC-${CIRCLE}` || row.id === OTHER), false);
  // Each row prints its first flag; every flag is counted.
  assert.equal(rows[1].flag.type, "hack");
  assert.deepEqual(types, [["scam", 3], ["phishing", 1], ["hack", 1], ["impersonation", 1]]);
});

test("no flagged record gives an empty list", () => {
  const index = directoryIndex(parseDirectorySnapshot({
    source: DIRECTORY_ORIGIN, fetched_at: "2026-12-01T00:00:00.000Z", stale: false, digests: { addresses: digest, assets: digest },
    addresses: [addressRow(OTHER, "Exchange")], assets: [],
  }));
  assert.deepEqual(directoryRiskRows(index), { rows: [], types: [] });
});
