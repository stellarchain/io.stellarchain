import { expect, test, type Page } from "@playwright/test";
import { StrKey } from "@stellar/stellar-sdk/base";
import { NATIVE_USDC_POOL } from "../fixtures/classic-pool";
import { installScopedRowFixtures } from "./scoped-row-fixtures";

const account = "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN";
const poolId = NATIVE_USDC_POOL;
const poolKey = StrKey.encodeLiquidityPool(Buffer.from(poolId, "hex"));
const claimableId = "00000000" + "cd".repeat(32);
const pool = {
  id: poolId, type: "constant_product", fee_bp: 30,
  total_trustlines: "2", total_shares: "100.0000000",
  reserves: [{ asset: "native", amount: "100.0000000" }, { asset: `USDC:${account}`, amount: "200.0000000" }],
  last_modified_ledger: 65361580, last_modified_time: "2026-11-07T23:25:42Z",
};
const claimable = {
  id: claimableId, asset: "native", amount: "12.0000001", sponsor: account,
  last_modified_ledger: 65361580, last_modified_time: "2026-11-07T23:25:42Z",
  claimants: [{ destination: account, predicate: { unconditional: true } }],
};
const sources = [
  {
    path: "/liquidity-pools/", query: "?tab=trades", api: "/api/horizon/liquidity_pools/",
    record: pool, region: "Pool snapshot",
    aliases: [poolKey, poolId.toUpperCase()],
    invalid: poolKey.slice(0, -1) + (poolKey.endsWith("A") ? "B" : "A"),
  },
  {
    path: "/claimable-balances/", query: "?evidence=recorded", api: "/api/horizon/claimable_balances/",
    record: claimable, region: "Claimants",
    aliases: [StrKey.encodeClaimableBalance(Buffer.from("00" + claimableId.slice(8), "hex")), claimableId.toUpperCase()],
    invalid: "ff" + claimableId.slice(2),
  },
];

async function serveRecord(page: Page, api: string, record: typeof pool | typeof claimable) {
  await installScopedRowFixtures(page);
  const requests: string[] = [];
  await page.route(url => url.pathname.startsWith(api) && !url.pathname.slice(api.length).includes("/"), route => {
    const url = new URL(route.request().url());
    requests.push(url.pathname + url.search);
    return url.pathname + url.search === api + record.id
      ? route.fulfill({ json: record })
      : route.fulfill({ status: 404, json: { detail: "No fixture at this record address" } });
  });
  return requests;
}

for (const source of sources) {
  for (const [index, alias] of source.aliases.entries()) {
    test(`${source.region} loads from the exact record behind its ${index === 0 ? "StrKey" : "uppercase hex"} alias`, async ({ page }) => {
      const requests = await serveRecord(page, source.api, source.record);
      const detail = page.waitForRequest(url => new URL(url.url()).pathname.startsWith(source.api));
      const path = source.path + alias + source.query;
      await page.goto(path);
      expect(new URL((await detail).url()).pathname).toBe(source.api + source.record.id);
      await expect(page.getByRole("region", { name: source.region, exact: true })).toBeVisible();
      await expect(page).toHaveURL(path);
      expect(requests).toEqual([source.api + source.record.id]);
    });
  }

  test(`malformed ${source.region} ID shows a local 404 before sending a record request`, async ({ page }) => {
    const requests = await serveRecord(page, source.api, source.record);
    const path = source.path + source.invalid + source.query;
    await page.goto(path);
    const missing = page.getByRole("heading", { name: "Page not found", exact: true });
    const unavailable = page.getByRole("alert").filter({ hasText: /record not found/i });
    await expect(missing.or(unavailable).first()).toBeVisible();
    expect(requests).toEqual([]);
    await expect(missing).toBeVisible();
    await expect(page).toHaveURL(path);
  });
}
