import { test } from "node:test";
import assert from "node:assert/strict";
import * as assets from "../src/lib/explorer-discovery";
import { assetDirectoryPath } from "../src/lib/issued-asset-collection-read";
import { directoryRows } from "../src/components/explorer/asset-market-model";
import { ORION_ORIGIN } from "../src/lib/orion-origin.mjs";

test("asset directory search and rankings run on Orion before cursor pagination", () => {
  const path = assetDirectoryPath(" USDC ", "trusted_accounts", "desc");
  const url = new URL(path, "https://example.invalid");
  assert.equal(url.pathname, "/assets");
  assert.equal(url.searchParams.get("search"), "USDC");
  assert.equal(url.searchParams.get("sort"), "trusted_accounts");
  const issuer = "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN";
  const exact = new URL(
    assetDirectoryPath("USDC:" + issuer, "liquidity_pools", "asc"),
    url,
  );
  assert.equal(exact.searchParams.get("asset_issuer"), issuer);
  assert.equal(exact.searchParams.get("asset_code"), "USDC");
  assert.equal(exact.searchParams.get("order"), "asc");
  assert.throws(() => assetDirectoryPath("x", "price" as never, "desc"));
});
for (const suffix of [":", "::extra"]) {
  test(`asset directory rejects an exact asset ending in ${suffix}`, () => {
    const query = assets.USDC + suffix;
    assert.throws(() => assetDirectoryPath(query, "trusted_accounts", "desc"), /exact asset/i);
  });
}
test("asset directory exact queries require an alphanumeric code and a valid issuer checksum", () => {
  const [, issuer] = assets.USDC.split(":");
  for (const query of [`US_C:${issuer}`, `USDC:${issuer.slice(0, -1)}A`]) {
    assert.throws(() => assetDirectoryPath(query, "trusted_accounts", "desc"), /exact asset/i);
  }
});
test("directory price charts keep calendar gaps and do not substitute an older quote for today's price", () => {
  assert.equal(typeof assets.assetDirectorySeries, "function");
  const quote = (timestamp: string, price?: string) => ({
    timestamp,
    complete: false,
    breakdown: price
      ? [{ base_asset: "native", counter_asset: assets.USDC, value: price }]
      : [],
  });
  const series = assets.assetDirectorySeries("native", [
    quote("2026-11-06T00:00:00Z"),
    quote("2026-11-04T00:00:00Z", "0.2"),
  ]);
  assert.deepEqual(
    series.map((p) => [p.date, p.value]),
    [
      ["2026-11-04", 0.2],
      ["2026-11-05", null],
      ["2026-11-06", null],
    ],
  );
  assert.equal(series.at(-1)?.provisional, true);
});
test("observed supply stays exact and missing supply remains unavailable", () => {
  assert.equal(typeof assets.directoryObservedSupply, "function");
  const record = {
    balances: {
      authorized: "9007199254740993.0000001",
      unauthorized: "0",
      authorized_to_maintain_liabilities: "0",
    },
    claimable_balances_amount: "0.0000001",
    contracts_amount: "0",
    liquidity_pools_amount: "0",
  } as assets.ChainAsset;
  assert.equal(
    assets.directoryObservedSupply(record),
    "9007199254740993.0000002",
  );
  assert.equal(
    assets.directoryObservedSupply({
      ...record,
      contracts_amount: undefined,
    } as unknown as assets.ChainAsset),
    null,
  );
});
test("ranked counts match authorized trustlines rather than mixing blocked lines into the ranking", () => {
  const record = {
    asset_code: "BTC",
    asset_issuer: "issuer",
    trusted_accounts: 1544,
    accounts: {
      authorized: 1544,
      unauthorized: 28931,
      authorized_to_maintain_liabilities: 925,
    },
    balances: {},
  } as unknown as Parameters<typeof directoryRows>[0][number];
  assert.equal(directoryRows([record], [], 7)[0].trustlines, 1544);
});

test("a directory row shows the logo Orion stored, never the issuer's own image", () => {
  const [, issuer] = assets.USDC.split(":");
  const sha = "7eca8490d58dc62f34c4a53eb1bb3c25a97ea7e2d8f2cabbbc129b121c7a1a26";
  const record = (code: string, extra: object) => ({
    asset_code: code, asset_issuer: issuer, asset_type: "credit_alphanum4",
    balances: { authorized: "1", unauthorized: "0", authorized_to_maintain_liabilities: "0" },
    claimable_balances_amount: "0", contracts_amount: "0", liquidity_pools_amount: "0", ...extra,
  }) as unknown as Parameters<typeof directoryRows>[0][number];
  const stored = `${ORION_ORIGIN}/assets/logos/${sha}`;
  const [kept, issuerHosted, none] = directoryRows([
    record("KEPT", { logo: { sha256: sha, url: stored, width: 64, height: 64 }, logo_url: stored, image: stored }),
    record("HOST", { logo_url: "https://issuer.example.invalid/logo.png", image: "https://issuer.example.invalid/logo.png" }),
    record("NONE", {}),
  ], [], 7);
  assert.equal(kept.image, `/api/asset-logos/${sha}`);
  assert.equal(issuerHosted.image, undefined);
  assert.equal(none.image, undefined);
});
test("directory rows keep exact evidence when optional display metadata is malformed", () => {
  const [, issuer] = assets.USDC.split(":");
  const record = {
    asset_code: "TEST",
    asset_issuer: issuer,
    asset_type: "credit_alphanum4",
    name: { text: "Unexpected object" },
    home_domain: ["example.invalid"],
    image: { url: "https://example.invalid/icon.svg" },
    trusted_accounts: 7,
    balances: { authorized: "9007199254740993.0000001", unauthorized: "0", authorized_to_maintain_liabilities: "0" },
    claimable_balances_amount: "0.0000001",
    contracts_amount: "0",
    liquidity_pools_amount: "0",
  } as unknown as Parameters<typeof directoryRows>[0][number];
  const row = directoryRows([record], [], 7)[0];
  assert.equal(row.id, `TEST:${issuer}`);
  assert.equal(row.name, "TEST");
  assert.equal(row.domain, undefined);
  assert.equal(row.image, undefined);
  assert.equal(row.trustlines, 7);
  assert.equal(row.supply, "9007199254740993.0000002");
});
