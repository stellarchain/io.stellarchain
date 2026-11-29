import assert from "node:assert/strict";
import { test } from "node:test";
import robots from "../src/app/robots";
import sitemap from "../src/app/sitemap";
import { entityMetadata } from "../src/lib/entity-metadata";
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
  ] as const;
  assert.deepEqual(sitemap(), entries.map(([path, changeFrequency, priority]) => ({
    url: absolute(path), changeFrequency, priority,
  })));
  assert.deepEqual(robots(), {
    rules: { userAgent: "*", allow: "/", disallow: ["/api/", "/search"] },
    sitemap: absolute("/sitemap.xml"),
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
  const families = [
    ["Account", "/accounts"],
    ["Asset", "/assets"],
    ["Contract", "/contracts"],
    ["Transaction", "/transactions"],
    ["Ledger", "/ledgers"],
    ["Operation", "/operations"],
    ["Effect", "/effects"],
    ["Liquidity pool", "/liquidity-pools"],
    ["Claimable balance", "/claimable-balances"],
  ] as const;
  for (const [family, path] of families) {
    const id = family === "Asset"
      ? "uSdC%3AGA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN"
      : "test%2Fid%3Aissue";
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
  const overview = await entityMetadata("Contract")({ params: Promise.resolve({ id: "ABC", view: "overview" }) });
  assert.equal(overview.title, "Contract ABC — StellarChain");
  assert.equal(overview.alternates?.canonical, absolute("/contracts/ABC"));
  for (const [view, label] of Object.entries(contractSections)) {
    const contract = await entityMetadata("Contract")({ params: Promise.resolve({ id: "ABC", view }) });
    assert.equal(contract.title, `Contract ABC · ${label} — StellarChain`);
    assert.equal(contract.alternates?.canonical, absolute(`/contracts/ABC/${view}`));
    assert.equal(JSON.stringify(contract.openGraph?.images).includes(absolute("/contracts/ABC/opengraph-image")), true);
  }
});
