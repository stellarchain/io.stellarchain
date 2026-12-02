import assert from "node:assert/strict";
import { test } from "node:test";
import { StrKey } from "@stellar/stellar-sdk/base";
import { analyticsMetadata, analyticsMetricMetadata } from "../src/lib/analytics-metadata";
import { entityMetadata } from "../src/lib/entity-metadata";
import { sectionCardKeys, sectionCardText } from "../src/lib/section-share-card";
import { cardText } from "../src/lib/share-card-text";
import { SITE_URL, SITE_URL_FALLBACK, absoluteUrl, pageMetadata, resolveSiteUrl } from "../src/lib/site";
import { EXPLORER_NETWORK, EXPLORER_SITES, IS_MAINNET } from "../src/lib/orion-origin.mjs";

const ACCOUNT = "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN";
const CONTRACT = "CCW67TSZV3SSS2HXMBQ5JFGCKJNXKZM7UQUWUZPUTHXSTZLEO7SJMI75";
const HASH = "847222410bbd1bc59e4e3d6c969225a195366ac0969735c4899bd3cd577f6747";

test("site metadata uses the configured HTTP(S) origin or the local default for blank settings", () => {
  assert.equal(resolveSiteUrl("https://explorer.example.org"), "https://explorer.example.org");
  assert.equal(resolveSiteUrl(" https://explorer.example.org/some/path?x=1 "), "https://explorer.example.org");
  assert.equal(resolveSiteUrl("http://localhost:3001/"), "http://localhost:3001");
  for (const value of [undefined, "", "  "]) assert.equal(resolveSiteUrl(value), SITE_URL_FALLBACK);
  const configuredSite = process.env.SITE_URL?.trim() || EXPLORER_SITES[EXPLORER_NETWORK.id];
  assert.equal(SITE_URL, configuredSite ? new URL(configuredSite).origin : SITE_URL_FALLBACK);
  assert.equal(absoluteUrl("/tools"), SITE_URL + "/tools");
  assert.equal(absoluteUrl(), SITE_URL + "/");
});

test("an invalid explicit site URL fails without including its value", () => {
  for (const value of ["explorer.example.org", "javascript:alert(1)", "ftp://name:secret@example.org", "not a url"]) {
    assert.throws(() => resolveSiteUrl(value), { message: "SITE_URL must be an HTTP or HTTPS URL." });
  }
});

test("page metadata carries a canonical link, share copy and an explicit share image", () => {
  const meta = pageMetadata({ path: "/assets", title: "Assets", description: "All assets." });
  assert.equal(meta.title, "Assets");
  assert.equal(meta.description, "All assets.");
  assert.deepEqual(meta.alternates, { canonical: SITE_URL + "/assets" });
  assert.deepEqual(meta.robots, IS_MAINNET ? undefined : { index: false, follow: false });
  const openGraph = meta.openGraph as { title: string; url: string; images: { url: string; width: number; height: number }[] };
  assert.equal(openGraph.title, "Assets");
  assert.equal(openGraph.url, SITE_URL + "/assets");
  assert.deepEqual(openGraph.images.map((image) => [image.url, image.width, image.height]), [[SITE_URL + "/share-image/assets", 1200, 630]]);
  assert.equal((meta.twitter as { card: string }).card, "summary_large_image");
  assert.deepEqual(pageMetadata({ path: "/watchlist", title: "W", description: "D", index: false }).robots, { index: false, follow: IS_MAINNET });
});

test("the analytics overview and dedicated views share stable public metadata", () => {
  assert.equal(analyticsMetadata.alternates?.canonical, absoluteUrl("/analytics"));
  const alias = analyticsMetricMetadata("transactions/types", "single-operation-type-v1");
  assert.deepEqual(alias, analyticsMetricMetadata("transactions/operation-types"));
  assert.equal(alias?.alternates?.canonical, absoluteUrl("/analytics/transactions/operation-types"));
  assert.match(JSON.stringify(alias?.openGraph?.images), /share-image\/analytics-transactions-operation-types/);
  assert.equal(analyticsMetricMetadata("payments/filtered?value=1"), undefined);
  assert.equal(analyticsMetricMetadata("unknown/made-up"), undefined);
  assert.equal(sectionCardText("constructor"), undefined);
  assert.equal(sectionCardText("transactions")?.title, "Transactions");
  assert.equal(sectionCardText("analytics-fees-distribution")?.title, "Fee distribution");
  assert.equal(new Set(sectionCardKeys()).size, sectionCardKeys().length);
});

test("record metadata is built from the route alone: title, description, canonical and the record's card", async () => {
  const account = await entityMetadata("Account")({ params: Promise.resolve({ id: ACCOUNT }) });
  assert.equal(account.title, "Account GA5ZSEJY…K4KZVN — StellarChain");
  assert.match(account.description ?? "", /this Stellar account/);
  assert.deepEqual(account.alternates, { canonical: `${SITE_URL}/accounts/${ACCOUNT}` });
  assert.equal((account.openGraph as { images: { url: string }[] }).images[0].url, `${SITE_URL}/accounts/${ACCOUNT}/opengraph-image`);

  // A section keeps its own address and shares the record's card; the asset id is encoded.
  const holders = await entityMetadata("Asset")({ params: Promise.resolve({ id: `USDC%3A${ACCOUNT}`, view: "holders" }) });
  assert.equal(holders.title, "Asset USDC:GA5ZSEJY…K4KZVN · Holders — StellarChain");
  assert.deepEqual(holders.alternates, { canonical: `${SITE_URL}/assets/USDC%3A${ACCOUNT}/holders` });
  assert.equal((holders.openGraph as { images: { url: string }[] }).images[0].url, `${SITE_URL}/assets/USDC%3A${ACCOUNT}/opengraph-image`);

  // An unknown section is not written into the canonical address.
  const odd = await entityMetadata("Contract")({ params: Promise.resolve({ id: CONTRACT, view: "../../admin" }) });
  assert.deepEqual(odd.alternates, { canonical: `${SITE_URL}/contracts/${CONTRACT}` });

  const ledger = await entityMetadata("Ledger")({ params: Promise.resolve({ id: "65686271" }) });
  assert.equal(ledger.title, "Ledger 65,686,271 — StellarChain");
  // Effects have no card of their own: they show the site's.
  const effect = await entityMetadata("Effect")({ params: Promise.resolve({ id: "282115871812132865-1" }) });
  assert.equal((effect.openGraph as { images: { url: string }[] }).images[0].url, SITE_URL + "/opengraph-image");
});

test("record metadata and cards do not identify impossible records", async () => {
  const invalid = [
    ["Account", "account", ACCOUNT.slice(0, -1) + "A"],
    ["Account", "account", "%E0%A4%A"],
    ["Asset", "asset", "USDC:" + ACCOUNT.slice(0, -1) + "A"],
    ["Contract", "contract", CONTRACT.slice(0, -1) + "A"],
    ["Transaction", "transaction", "not-a-transaction"],
    ["Ledger", "ledger", "4294967296"],
    ["Operation", "operation", "18446744073709551616"],
    ["Effect", null, "123-1"],
    ["Liquidity pool", "pool", "a".repeat(63)],
    ["Claimable balance", "claimable", "a".repeat(72)],
  ] as const;
  for (const [label, card, id] of invalid) {
    const metadata = await entityMetadata(label)({ params: Promise.resolve({ id }) });
    assert.equal(metadata.title, label + " not found — StellarChain", label);
    assert.deepEqual(metadata.robots, { index: false, follow: IS_MAINNET }, label);
    assert.equal(metadata.alternates, undefined, label);
    assert.equal(metadata.openGraph, undefined, label);
    if (card) assert.deepEqual(cardText(card, { id }), cardText(card, {}), label);
  }
});

test("record metadata preserves accepted raw aliases and their share cards", async () => {
  const muxed = StrKey.encodeMed25519PublicKey(Buffer.concat([StrKey.decodeEd25519PublicKey(ACCOUNT), Buffer.alloc(8, 1)]));
  const pool = StrKey.encodeLiquidityPool(Buffer.alloc(32, 2));
  const claimable = StrKey.encodeClaimableBalance(Buffer.concat([Buffer.alloc(1), Buffer.alloc(32, 3)]));
  const aliases = [
    ["Account", "account", "/accounts", muxed],
    ["Ledger", "ledger", "/ledgers", "0000000123"],
    ["Transaction", "transaction", "/transactions", HASH.toUpperCase()],
    ["Operation", "operation", "/operations", "000282115871812132865"],
    ["Effect", null, "/effects", "282115871812132865-1"],
    ["Liquidity pool", "pool", "/liquidity-pools", pool],
    ["Claimable balance", "claimable", "/claimable-balances", claimable],
  ] as const;
  for (const [label, card, path, id] of aliases) {
    const metadata = await entityMetadata(label)({ params: Promise.resolve({ id }) });
    assert.deepEqual(metadata.alternates, { canonical: SITE_URL + path + "/" + id }, label);
    assert.deepEqual(metadata.robots, IS_MAINNET ? undefined : { index: false, follow: false }, label);
    if (card) assert.notEqual(cardText(card, { id }).title, cardText(card, {}).title, label);
  }
  assert.equal(cardText("ledger", { id: "0000000123" }).title, "123");
  assert.equal(cardText("asset", { id: "xLm" }).title, "XLM");
});

test("valid records keep aligned canonical and preview URLs with network-specific indexing", async () => {
  for (const [family, id] of [["Account", ACCOUNT], ["Ledger", "65686271"], ["Asset", "XLM"], ["Asset", `USDC:${ACCOUNT}`]] as const) {
    const metadata = await entityMetadata(family)({ params: Promise.resolve({ id }) });
    assert.deepEqual(metadata.robots, IS_MAINNET ? undefined : { index: false, follow: false }, family);
    assert.equal(metadata.openGraph?.url, metadata.alternates?.canonical);
  }
});

test("a share card names a record only when the id has that record's exact shape", () => {
  assert.deepEqual(cardText("account", { id: ACCOUNT }), { eyebrow: "Account", title: "GA5ZSEJY…K4KZVN", detail: "Balances, activity and counterparties" });
  assert.equal(cardText("contract", { id: CONTRACT }).title, "CCW67TSZ…SJMI75");
  assert.deepEqual(cardText("asset", { id: `USDC%3A${ACCOUNT}` }), { eyebrow: "Asset", title: "USDC", detail: "Issued by GA5ZSEJY…K4KZVN" });
  assert.equal(cardText("asset", { id: `USDC-${ACCOUNT}` }).title, "USDC");
  assert.deepEqual(cardText("asset", { id: "XLM" }), { eyebrow: "Asset", title: "XLM", detail: "The native asset of Stellar" });
  assert.equal(cardText("transaction", { id: HASH.toUpperCase() }).title, "847222410b…577f6747");
  assert.equal(cardText("ledger", { id: "65686271" }).title, "65,686,271");
  assert.equal(cardText("operation", { id: "282115871812132865" }).title, "282115871…2132865");
  assert.equal(cardText("pool", { id: "09".repeat(32) }).title, "0909090909…09090909");
  assert.equal(cardText("claimable", { id: "00000000" + "09".repeat(32) }).title, "0000000009…09090909");
  assert.equal(cardText("market", { base: "XLM", counter: `USDC:${ACCOUNT}` }).title, "XLM / USDC");
  const otherIssuer = "GC7OR3GHBTAAWFNLBH52RPLSVKARSH24CAG2XON3H6YPGYLVAP64BUQ4";
  assert.equal(cardText("market", { base: `USDC:${ACCOUNT}`, counter: "native" }).title, "USDC / XLM");
  assert.equal(cardText("market", { base: `USDC:${ACCOUNT}`, counter: `USDC:${otherIssuer}` }).title, "USDC / USDC");
});

test("asset metadata shares matching canonical pages and sections across native aliases", async () => {
  for (const id of ["XLM", "xLm", "%58LM", "native", "NATIVE"]) {
    const landing = await entityMetadata("Asset")({ params: Promise.resolve({ id }) });
    assert.equal(landing.title, "Asset XLM — StellarChain");
    assert.deepEqual(landing.alternates, { canonical: `${SITE_URL}/assets/XLM` });
    const holders = await entityMetadata("Asset")({ params: Promise.resolve({ id, view: "holders" }) });
    assert.equal(holders.title, "Asset XLM · Holders — StellarChain");
    assert.deepEqual(holders.alternates, { canonical: `${SITE_URL}/assets/XLM/holders` });
    assert.deepEqual((holders.openGraph as { images: { url: string }[] }).images.map(image => image.url), [`${SITE_URL}/assets/XLM/opengraph-image`]);
  }
  const invalid = await entityMetadata("Asset")({ params: Promise.resolve({ id: `USDC:${CONTRACT}` }) });
  assert.deepEqual(invalid.robots, { index: false, follow: IS_MAINNET });
  assert.equal(invalid.alternates, undefined);
  const symbol = await entityMetadata("Asset")({ params: Promise.resolve({ id: "USDC" }) });
  assert.equal(symbol.alternates, undefined);
});

test("only a section served by the record family extends its metadata address", async () => {
  for (const view of ["overview", "storage", "constructor"]) {
    const metadata = await entityMetadata("Asset")({ params: Promise.resolve({ id: "XLM", view }) });
    assert.equal(metadata.title, "Asset XLM — StellarChain");
    assert.deepEqual(metadata.alternates, { canonical: `${SITE_URL}/assets/XLM` });
  }
  for (const view of ["overview", "holders"]) {
    const metadata = await entityMetadata("Contract")({ params: Promise.resolve({ id: CONTRACT, view }) });
    assert.equal(metadata.title, "Contract CCW67TSZ…SJMI75 — StellarChain");
    assert.deepEqual(metadata.alternates, { canonical: `${SITE_URL}/contracts/${CONTRACT}` });
  }
});

test("anything else gets the family's generic card: no text from the link is drawn", () => {
  const hostile = ["<script>alert(1)</script>", "BUY NOW at example.com", "%3Cb%3Ehi%3C%2Fb%3E", "", "%E0%A4%A", ACCOUNT.toLowerCase(), ACCOUNT + "X", "0", "-5", "1e9", "12345678901234567890123"];
  for (const kind of ["account", "contract", "asset", "transaction", "ledger", "operation", "pool", "claimable"] as const) {
    const generic = cardText(kind, { id: undefined });
    for (const id of hostile) assert.deepEqual(cardText(kind, { id }), generic, `${kind} ${id}`);
  }
  // A contract id is not an account, and an account id is not a contract.
  assert.equal(cardText("account", { id: CONTRACT }).title, "Stellar account");
  assert.equal(cardText("contract", { id: ACCOUNT }).title, "Soroban contract");
  // An asset code with words, or an issuer that is not an account.
  assert.equal(cardText("asset", { id: `FREE MONEY:${ACCOUNT}` }).title, "Stellar asset");
  assert.equal(cardText("asset", { id: `USDC:${CONTRACT}` }).title, "Stellar asset");
  // A market needs two valid, different assets.
  const market = cardText("market", {});
  assert.equal(market.title, "Stellar market");
  assert.deepEqual(cardText("market", { base: "XLM", counter: "XLM" }), market);
  assert.deepEqual(cardText("market", { base: "XLM", counter: "native" }), market);
  assert.deepEqual(cardText("market", { base: "%E0%A4%A", counter: "XLM" }), market);
  assert.deepEqual(cardText("market", { base: "USDC", counter: "XLM" }), market);
  assert.deepEqual(cardText("market", { base: "<b>", counter: `USDC:${ACCOUNT}` }), market);
  assert.deepEqual(cardText("market", { base: `USDC%3A${ACCOUNT}`, counter: "XLM" }), market);
});
