import { expect, test, type Page } from "@playwright/test";
import { STELLAR_BURN_ACCOUNT } from "../../src/lib/rich-list";
import { installScopedRowFixtures, scopedRowIds } from "./scoped-row-fixtures";

const sequence = scopedRowIds.ledger;
const closed_at = "2026-11-07T23:25:42Z";
const accountsPath = "/accounts?sort=balance&order=desc&limit=200";
const first = {
  account_id: scopedRowIds.account, paging_token: "1", rank: 1, native_balance: "400.0000001",
};
const burn = {
  account_id: STELLAR_BURN_ACCOUNT, paging_token: "2", rank: 2, native_balance: "100.0000001",
};
const older = {
  account_id: "GDUY7J7A33TQWOSOQGDO776GGLM3UQERL4J3SPT56F6YS4ID7MLDERI4",
  paging_token: "3", rank: 3, native_balance: "40.0000001",
};
const board = (latest_ledger = sequence, records = [first, burn], next = false) => ({
  leaderboard: { sort: "balance", order: "desc", latest_ledger, total_tracked: 10000, funded_accounts: 9960820 },
  coverage: { complete: false },
  _embedded: { records },
  _links: next ? { next: { href: accountsPath + "&cursor=2" } } : {},
});
const detail = (ledger = sequence, total_coins = "1000.0000001") => ({
  sequence: ledger,
  paging_token: String(BigInt(ledger) << BigInt(32)),
  closed_at, total_coins,
});

async function installRanking(page: Page) {
  await installScopedRowFixtures(page);
  await page.route("**/api/horizon/ledgers?**", route =>
    route.request().headers().accept?.includes("text/event-stream")
      ? route.fallback()
      : route.fulfill({ json: { _embedded: { records: [detail(sequence + 1, "1100.0000001")] } } }),
  );
  const row = page.locator("[data-account-rank='1']");
  return { row, ranking: page.getByRole("region", { name: "Ranked accounts", exact: true }) };
}

test("the rich list uses exact supply from its ranking ledger and reports partial account coverage", async ({ page }) => {
  const { row, ranking } = await installRanking(page);
  const ledgerReads: string[] = [];
  await page.route("**/api/horizon" + accountsPath, route => route.fulfill({ json: board() }));
  await page.route("**/api/horizon/ledgers/*", route => {
    ledgerReads.push(new URL(route.request().url()).pathname);
    return route.fulfill({ json: detail() });
  });

  await page.goto("/accounts");
  await expect(row).toContainText("400.0000001");
  await expect(row).toContainText("44.44%", { timeout: 3000 });
  await expect(row).not.toContainText("40.00%");
  await expect(ranking.getByRole("link", { name: "#65,361,580", exact: true })).toHaveAttribute("href", "/ledgers/" + sequence);
  const status = ranking.locator('[data-slot="list-status"]');
  await expect(status.getByText("Partial ranking", { exact: true })).toBeVisible();
  await expect(status).toContainText("of 10,000 tracked");
  await expect(ranking.getByText(/funded accounts tracked/i)).toHaveCount(0);
  await expect(page.getByText(/Every funded account ranked/i)).toHaveCount(0);
  expect(ledgerReads).toEqual(["/api/horizon/ledgers/" + sequence]);
});

test("a foreign rich-list supply response keeps balances visible and allows an exact retry", async ({ page }) => {
  const { row } = await installRanking(page);
  let retries = 0;
  await page.route("**/api/horizon" + accountsPath, route => route.fulfill({ json: board() }));
  await page.route("**/api/horizon/ledgers/" + sequence, route => {
    retries++;
    return route.fulfill({ json: retries === 1 ? detail(sequence + 1) : detail() });
  });

  await page.goto("/accounts");
  await expect(row).toContainText("400.0000001");
  const alert = page.getByRole("alert").filter({ hasText: "Supply shares unavailable" });
  await expect(alert).toBeVisible({ timeout: 3000 });
  await expect(row).not.toContainText("%");
  await alert.getByRole("button", { name: "Try again", exact: true }).focus();
  await page.keyboard.press("Enter");
  await expect(row).toContainText("44.44%");
  await expect(alert).toHaveCount(0);
  expect(retries).toBe(2);
});

test("a rich-list continuation cannot mix ledgers and can recover without losing the first page", async ({ page }) => {
  const { row, ranking } = await installRanking(page);
  let continuations = 0;
  await page.route("**/api/horizon/accounts?**", route => {
    const url = new URL(route.request().url());
    if (url.searchParams.get("sort") !== "balance") return route.fallback();
    if (!url.searchParams.has("cursor")) return route.fulfill({ json: board(sequence, [first, burn], true) });
    continuations++;
    return route.fulfill({ json: board(continuations === 1 ? sequence + 1 : sequence, [older]) });
  });
  await page.route("**/api/horizon/ledgers/" + sequence, route => route.fulfill({ json: detail() }));

  await page.goto("/accounts");
  await expect(row).toContainText("400.0000001");
  await ranking.locator("[data-slot='infinite-scroll']").scrollIntoViewIfNeeded();
  const retry = ranking.getByRole("button", { name: "Try again", exact: true });
  await expect(retry).toBeVisible({ timeout: 3000 });
  await expect(ranking.locator("[data-account-rank='2']")).toHaveCount(0);
  await expect(row).toContainText("44.44%");
  await retry.click();
  await expect(ranking.locator("[data-account-rank='2']")).toContainText("40.0000001");
  await expect(retry).toHaveCount(0);
  expect(continuations).toBe(2);
});

test("a paged rich-list snapshot stays stable until the user refreshes it", async ({ page }) => {
  const { ranking } = await installRanking(page);
  let headReads = 0;
  await page.route("**/api/horizon/accounts?**", route => {
    const url = new URL(route.request().url());
    if (url.searchParams.get("sort") !== "balance") return route.fallback();
    if (url.searchParams.has("cursor")) return route.fulfill({ json: board(sequence, [older]) });
    headReads++;
    return route.fulfill({ json: headReads === 1 ? board(sequence, [first, burn], true) : board(sequence + 1) });
  });
  await page.route("**/api/horizon/ledgers/*", route => {
    const ledger = Number(new URL(route.request().url()).pathname.split("/").at(-1));
    return route.fulfill({ json: detail(ledger) });
  });
  await page.clock.install();
  await page.goto("/accounts");
  await ranking.locator("[data-account-rank='1']").scrollIntoViewIfNeeded();
  const tail = ranking.locator("[data-account-rank='2']");
  await expect(tail).toContainText("40.0000001");
  await page.clock.fastForward(10_001);
  await expect(ranking.getByRole("link", { name: "#65,361,580", exact: true })).toBeVisible({ timeout: 3000 });
  await expect(tail).toContainText("40.0000001");
  expect(headReads).toBe(1);

  await ranking.getByRole("button", { name: "Refresh account ranking", exact: true }).click();
  await expect(ranking.getByRole("link", { name: "#65,361,581", exact: true })).toBeVisible();
  await expect(tail).toHaveCount(0);
  expect(headReads).toBe(2);
});
