import { expect, test } from "@playwright/test";
import { installScopedRowFixtures, scopedRowIds } from "./scoped-row-fixtures";

const { account, ledger, transaction, pool } = scopedRowIds;
const issuer = "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN";
const asset = `USDC:${issuer}`;
const accountPath = `/accounts/${account}`;
const accountApi = "/api/orion" + accountPath;
const createdAt = "2026-11-07T23:25:42Z";
const nativeBalance = { asset_type: "native", balance: "100000000000.0000001" };
const accountRecord = {
  account_id: account, sequence: "257698037760000000", subentry_count: 0,
  last_modified_ledger: ledger, last_modified_time: createdAt,
  balances: [nativeBalance],
  thresholds: { low_threshold: 1, med_threshold: 1, high_threshold: 1 },
  signers: [{ key: account, weight: 1, type: "ed25519_public_key" }],
};

test("a transfer counterparty opens the account by keyboard without reading it on focus", async ({ page }) => {
  const operationId = ((BigInt(ledger) << BigInt(32)) + BigInt(4097)).toString();
  await installScopedRowFixtures(page);
  await page.clock.install();
  await page.route("**/api/orion/assets?**", route => route.fulfill({ json: {
    _embedded: { records: [{ asset_type: "credit_alphanum4", asset_code: "USDC", asset_issuer: issuer }] },
  } }));
  await page.route("**/api/orion/assets/*/transfers?**", route => route.fulfill({ json: {
    asset, has_more: false, _embedded: { records: [{
      id: operationId, paging_token: operationId, operation_id: operationId, kind: "payment",
      asset, from: issuer, to: account, amount: "5.0000001",
      transaction_hash: transaction, created_at: createdAt, successful: true,
    }] },
  } }));
  await page.route("**" + accountApi, route => route.fulfill({ json: accountRecord }));
  const accountReads: string[] = [];
  page.on("request", request => {
    const pathname = new URL(request.url()).pathname;
    if (pathname === accountApi || pathname.startsWith(accountApi + "/")) accountReads.push(pathname);
  });

  await page.goto(`/assets/${encodeURIComponent(asset)}/transfers`);
  const transfers = page.getByRole("region", { name: "Recorded asset transfers", exact: true });
  const counterparty = transfers.getByRole("link", {
    name: account.slice(0, 4) + "…" + account.slice(-4), exact: true,
  }).filter({ visible: true });
  await expect(counterparty).toHaveAttribute("href", accountPath);
  await expect(counterparty).toHaveAttribute("title", account);
  await counterparty.focus();
  await expect(counterparty).toBeFocused();
  await page.clock.runFor(1000);
  await expect(page.locator('[data-slot="hover-card-content"]')).toHaveCount(0);
  expect(accountReads).toEqual([]);

  const detailRead = page.waitForRequest(request => new URL(request.url()).pathname === accountApi);
  await counterparty.press("Enter");
  await expect(page).toHaveURL(accountPath);
  await detailRead;
  const hero = page.getByRole("region", { name: "Account address", exact: true });
  await expect(hero.getByRole("heading", { name: `Account ${account}`, exact: true })).toBeVisible();
});

test("a pool position shows verified facts and keeps the pool keyboard link", async ({ page }) => {
  const poolPath = `/liquidity-pools/${pool}`;
  const poolApi = `/api/orion/liquidity_pools/${pool}`;
  await installScopedRowFixtures(page);
  await page.route("**" + accountApi, route => route.fulfill({ json: {
    ...accountRecord,
    subentry_count: 1,
    balances: [nativeBalance, { asset_type: "liquidity_pool_shares", liquidity_pool_id: pool, balance: "1.0000001" }],
  } }));
  await page.route("**" + poolApi, route => route.fulfill({ json: {
    id: pool, paging_token: pool, type: "constant_product", fee_bp: 30,
    reserves: [{ asset: "native", amount: "30.0000000" }, { asset, amount: "20.0000000" }],
    total_shares: "10.0000000", total_trustlines: "834",
    last_modified_ledger: ledger, last_modified_time: createdAt,
  } }));
  const poolReads: string[] = [];
  page.on("request", request => {
    const pathname = new URL(request.url()).pathname;
    if (pathname === poolApi || pathname.startsWith(poolApi + "/")) poolReads.push(pathname);
  });

  await page.goto(accountPath + "?tab=pools");
  const positions = page.getByRole("region", { name: "Liquidity pool positions", exact: true });
  const trigger = positions.getByRole("link", { name: new RegExp(`^${pool.slice(0, 6)}.*${pool.slice(-6)}$`) });
  await expect(trigger).toHaveAttribute("href", poolPath);
  expect(poolReads).toEqual([]);
  await trigger.focus();
  await expect(trigger).toBeFocused();

  const preview = page.locator('[data-slot="hover-card-content"]');
  // The issued reserve is named with its issuer: a code alone is not an asset.
  await expect(preview.getByText(`XLM / USDC (${issuer.slice(0, 4)}…${issuer.slice(-4)}) pool`, { exact: true })).toBeVisible();
  for (const fact of ["Pool ID", pool, "Trading fee", "0.30%", "Share trustlines", "834"]) {
    await expect(preview.getByText(fact, { exact: true })).toBeVisible();
  }
  await expect(preview.getByRole("link", { name: "Open record", exact: true })).toHaveAttribute("href", poolPath);
  expect(poolReads).toEqual([poolApi]);

  await trigger.press("Enter");
  await expect(page).toHaveURL(poolPath);
});
