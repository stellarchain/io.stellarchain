import { expect, test, type Page } from "@playwright/test";
import { NOTABLE_POOLS, USDC } from "../../src/lib/explorer-discovery";
import { installScopedRowFixtures } from "./scoped-row-fixtures";

const observedAt = "2026-11-29T12:00:00Z";
const observed = new Date(observedAt).getTime();
const issuer = USDC.split(":")[1];
const assets = NOTABLE_POOLS.map((_, index) => `POOL${index + 1}:${issuer}`);

async function fixture(page: Page, firstStatus = 200) {
  await installScopedRowFixtures(page);
  await page.clock.install({ time: observed + 60000 });
  const reads = NOTABLE_POOLS.map(() => 0);
  let status = firstStatus;
  await page.route("**/api/horizon/liquidity_pools/*", route => {
    const id = new URL(route.request().url()).pathname.split("/").at(-1)!;
    const index = NOTABLE_POOLS.indexOf(id);
    if (index < 0) return route.fallback();
    reads[index]++;
    if (index === 0 && status !== 200) return route.fulfill({
      status,
      headers: status === 429 ? { "Retry-After": "120" } : undefined,
      json: { detail: "Pool unavailable in fixture" },
    });
    return route.fulfill({ json: {
      id, paging_token: id, type: "constant_product", fee_bp: 30, total_shares: "10.0000000", total_trustlines: String(7 + index),
      reserves: [{ asset: assets[index], amount: `${80 + index * 10}.0000000` }, { asset: "native", amount: "5.0000000" }],
      last_modified_ledger: 65226408, last_modified_time: observedAt,
    } });
  });
  await page.route("**/api/horizon/statistics/markets/vwap?**", route => route.fulfill({ json: { _embedded: { records: [{
    timestamp: "2026-11-29T00:00:00Z",
    breakdown: assets.map(counter_asset => ({ base_asset: "native", counter_asset, value: "0.2" })),
  }] } } }));
  await page.route("**/api/horizon/prices/cex/latest", route => route.fulfill({ json: {
    asset: { stellar_asset: "native", symbol: "XLM" },
    quote: { usd: { price: 0.2, last_updated_at: observedAt }, btc: { price: 0.00000208, last_updated_at: observedAt } },
    sync: { stale: false },
  } }));
  return { reads, respondWith: (next: number) => { status = next; } };
}

test("a failed Major pairs refresh keeps the pool rows, focused link and last verified estimate", async ({ page }) => {
  const pools = await fixture(page);
  await page.goto("/liquidity-pools");
  const results = page.getByRole("tabpanel", {name: "Pool directory", exact: true});
  const link = results.getByRole("link", {name: "POOL1 / XLM", exact: true});
  const estimate = page.getByRole("article", {name: "Estimated liquidity in this view", exact: true});
  const stale = page.getByText("1 of 4 selected pool records could not be refreshed. Showing their last loaded values.", {exact: true});
  await expect(estimate).toContainText("4 of 4 pools priced");
  await expect(estimate).toContainText("$384");
  await link.focus();
  await expect(link).toBeFocused();
  const position = (await results.boundingBox())!.y;

  pools.respondWith(503);
  await page.clock.fastForward(61000);
  await expect.poll(() => pools.reads).toEqual([2, 2, 2, 2]);
  // Wait for the completed refresh to be rendered before inspecting focus.
  await expect(stale.or(page.getByText("3 of 4 selected pool records loaded. Some records are unavailable.", {exact: true}))).toBeVisible();
  await expect(link).toBeFocused({timeout: 1000});
  await expect(stale).toBeVisible();
  await expect(estimate).toContainText("$384");
  expect((await results.boundingBox())!.y).toBeCloseTo(position, 0);

  pools.respondWith(200);
  await page.getByRole("button", {name: "Try again", exact: true}).click();
  await expect.poll(() => pools.reads).toEqual([3, 3, 3, 3]);
  await expect(stale).toHaveCount(0);
  await expect(estimate).toContainText("4 of 4 pools priced");

  pools.respondWith(404);
  await page.clock.fastForward(61000);
  await expect.poll(() => pools.reads).toEqual([4, 4, 4, 4]);
  await expect(link).toHaveCount(0);
  await expect(page.getByText("3 of 4 selected pool records loaded. Some records are unavailable.", {exact: true})).toBeVisible();
  await expect(estimate).toContainText("3 of 3 pools priced");
});

test("Major pairs shows explicit partial coverage if a pool is unavailable on first load", async ({ page }) => {
  await fixture(page, 503);
  await page.goto("/liquidity-pools");
  await expect(page.getByText("3 of 4 selected pool records loaded. Some records are unavailable.", {exact: true})).toBeVisible();
  await expect(page.getByRole("article", {name: "Estimated liquidity in this view", exact: true})).toContainText("3 of 3 pools priced");
  await expect(page.getByRole("tabpanel", {name: "Pool directory", exact: true}).getByRole("link", {name: "POOL2 / XLM", exact: true})).toBeVisible();
});


test("a limited Major pairs member pauses the whole refresh until shared retry", async ({ page }) => {
  const pools = await fixture(page);
  await page.goto("/liquidity-pools");
  const estimate = page.getByRole("article", { name: "Estimated liquidity in this view", exact: true });
  await expect(estimate).toContainText("4 of 4 pools priced");
  pools.respondWith(429);
  await page.clock.fastForward(61000);
  await expect.poll(() => pools.reads).toEqual([2, 2, 2, 2]);
  const dialog = page.getByRole("dialog", { name: "Updates temporarily paused", exact: true });
  await expect(dialog.getByRole("button", { name: /^Retry in/ })).toBeDisabled({ timeout: 2000 });
  await dialog.getByRole("button", { name: "Keep browsing", exact: true }).click();

  const notice = page.locator('[data-slot="rate-limit-notice"]');
  await Promise.all([
    expect(page.waitForRequest(request => new URL(request.url()).pathname === `/api/horizon/liquidity_pools/${NOTABLE_POOLS[0]}`, {
      timeout: 1500,
    })).rejects.toThrow("Timeout"),
    page.clock.fastForward(61000),
  ]);
  expect(pools.reads).toEqual([2, 2, 2, 2]);
  await expect(notice.getByRole("button", { name: /^Retry in/ })).toBeDisabled();
  await expect(estimate).toContainText("$384");
  await expect(page.getByRole("tabpanel", { name: "Pool directory", exact: true })
    .getByRole("link", { name: "POOL1 / XLM", exact: true })).toBeVisible();

  pools.respondWith(200);
  await page.clock.fastForward(61000);
  expect(pools.reads).toEqual([2, 2, 2, 2]);
  await notice.getByRole("button", { name: "Try again", exact: true }).click();
  await expect.poll(() => pools.reads).toEqual([3, 3, 3, 3]);
  await expect(notice).toHaveCount(0);
  await expect(estimate).toContainText("4 of 4 pools priced");
});
