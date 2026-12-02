import assert from "node:assert/strict";
import { test } from "node:test";
import robots from "../src/app/robots";
import sitemap from "../src/app/sitemap";
import { entityMetadata } from "../src/lib/entity-metadata";
import { IS_MAINNET } from "../src/lib/orion-origin.mjs";
import { SITE_URL } from "../src/lib/site";
import { entityHref, type SearchReference } from "../src/lib/stellar-model";

const absolute = (path: string) => new URL(path, SITE_URL).toString();

test("the sitemap preserves its ordered public pages, frequencies and omissions", () => {
  const entries = [
    ["/", "always", 1],
    ["/transactions", "always", 0.8],
    ["/ledgers", "always", 0.8],
    ["/operations", "always", 0.8],
    ["/payments", "always", 0.8],
    ["/effects", "always", 0.8],
    ["/accounts", "always", 0.8],
    ["/assets", "always", 0.8],
    ["/contracts", "always", 0.8],
    ["/markets", "always", 0.8],
    ["/convert", "always", 0.8],
    ["/liquidity-pools", "always", 0.8],
    ["/claimable-balances", "always", 0.8],
    ["/network", "always", 0.8],
    ["/validators", "always", 0.8],
    ["/analytics", "daily", 0.7],
    ["/analytics/metrics", "daily", 0.7],
    ["/directory", "daily", 0.7],
    ["/tools", "daily", 0.7],
    ["/analytics/network/activity-hours", "daily", 0.5],
    ["/analytics/fees/distribution", "daily", 0.5],
    ["/analytics/ledgers/history-size", "daily", 0.5],
    ["/analytics/transactions/types", "daily", 0.5],
    ["/analytics/transactions/operation-types", "daily", 0.5],
    ["/analytics?section=prices", "daily", 0.5],
  ] as const;
  assert.deepEqual(sitemap(), IS_MAINNET ? entries.map(([path, changeFrequency, priority]) => ({
    url: absolute(path), changeFrequency, priority,
  })) : []);
  assert.deepEqual(robots(), {
    rules: { userAgent: "*", allow: "/", disallow: ["/api/"] },
    ...(IS_MAINNET && { sitemap: absolute("/sitemap.xml") }),
  });
});

test("entity links preserve every record collection and muxed-contract tool URL", () => {
  const id = "record:ID/1?value=+";
  const entries: [SearchReference["kind"], string][] = [
    ["ledger", "/ledgers/"],
    ["transaction", "/transactions/"],
    ["operation", "/operations/"],
    ["account", "/accounts/"],
    ["asset", "/assets/"],
    ["contract", "/contracts/"],
    ["pool", "/liquidity-pools/"],
    ["claimable", "/claimable-balances/"],
    ["muxed-contract", "/tools?tool=address#q="],
  ];
  for (const [kind, prefix] of entries)
    assert.equal(entityHref({ kind, id }), prefix + "record%3AID%2F1%3Fvalue%3D%2B");
});

test("record metadata keeps every canonical root and its record share image", async () => {
  const account = "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN";
  const contractId = "CCW67TSZV3SSS2HXMBQ5JFGCKJNXKZM7UQUWUZPUTHXSTZLEO7SJMI75";
  const operation = "282115871812132865";
  const families = [
    ["Account", "/accounts", account],
    ["Asset", "/assets", "uSdC%3A" + account],
    ["Contract", "/contracts", contractId],
    ["Transaction", "/transactions", "a".repeat(64)],
    ["Ledger", "/ledgers", "65686271"],
    ["Operation", "/operations", operation],
    ["Effect", "/effects", operation + "-1"],
    ["Liquidity pool", "/liquidity-pools", "b".repeat(64)],
    ["Claimable balance", "/claimable-balances", "00000000" + "c".repeat(64)],
  ] as const;
  for (const [family, path, id] of families) {
    const data = await entityMetadata(family)({ params: Promise.resolve({ id }) });
    const record = path + "/" + id;
    assert.equal(data.alternates?.canonical, absolute(record), family);
    assert.equal(data.openGraph?.url, absolute(record), family);
    const image = family === "Effect" ? "/opengraph-image" : record + "/opengraph-image";
    assert.ok(JSON.stringify(data.openGraph?.images).includes(absolute(image)), family);
  }

  const contractSections = {
    code: "Code", activity: "Activity", transactions: "Transactions",
    events: "Events", insights: "Insights", functions: "Functions", read: "Read",
    storage: "Storage", compare: "Compare",
  };
  const overview = await entityMetadata("Contract")({ params: Promise.resolve({ id: contractId, view: "overview" }) });
  assert.equal(overview.title, "Contract CCW67TSZ…SJMI75 — StellarChain");
  assert.equal(overview.alternates?.canonical, absolute(`/contracts/${contractId}`));
  for (const [view, label] of Object.entries(contractSections)) {
    const contract = await entityMetadata("Contract")({ params: Promise.resolve({ id: contractId, view }) });
    assert.equal(contract.title, `Contract CCW67TSZ…SJMI75 · ${label} — StellarChain`);
    assert.equal(contract.alternates?.canonical, absolute(`/contracts/${contractId}/${view}`));
    assert.equal(JSON.stringify(contract.openGraph?.images).includes(absolute(`/contracts/${contractId}/opengraph-image`)), true);
  }
});
