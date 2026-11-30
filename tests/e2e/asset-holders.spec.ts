import { test, expect } from "@playwright/test";
import axe from "axe-core";
import { StrKey } from "@stellar/stellar-sdk/base";
import { installScopedRowFixtures } from "./scoped-row-fixtures";

const issuer = "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN";
const id = "USDC:" + issuer;
const url = "/assets/" + encodeURIComponent(id) + "/holders";
const records = Array.from({ length: 60 }, (_, index) => ({
  account_id: StrKey.encodeEd25519PublicKey(Buffer.alloc(32, index + 1)),
  balance: `${1000000 - index * 15000}.0000001`,
  rank: index + 1,
  paging_token: String(index + 1),
  share_pct: 99, // Deliberately incompatible supply share; UI must ignore it.
}));

test.beforeEach(async ({ page }) => {
  await installScopedRowFixtures(page);
  await page.route("**/api/horizon/assets**", async (route) => {
    const request = new URL(route.request().url());
    if (request.pathname.endsWith("/holders")) {
      const start = Number(request.searchParams.get("cursor") ?? 0);
      const rows = records.slice(start, start + 50);
      await route.fulfill({
        json: {
          asset_key: id,
          _embedded: { records: rows },
          coverage: {
            complete: false,
            source: "leaderboard_top_holders_fallback",
          },
          sampled_count: 60,
          total_holders: 2535959,
          has_more: start === 0,
        },
      });
    } else
      await route.fulfill({
        json: {
          _embedded: {
            records: [
              {
                asset_code: "USDC",
                asset_issuer: issuer,
                asset_type: "credit_alphanum4",
                name: "USD Coin",
                home_domain: "circle.com",
                accounts: {
                  authorized: 2535959,
                  unauthorized: 0,
                  authorized_to_maintain_liabilities: 0,
                },
                balances: {
                  authorized: "216123053.7666249",
                  unauthorized: "0",
                  authorized_to_maintain_liabilities: "0",
                },
                contracts_amount: "0",
                liquidity_pools_amount: "0",
                claimable_balances_amount: "0",
                coverage: { complete: false },
                num_contracts: 0,
                num_liquidity_pools: 0,
              },
            ],
          },
        },
      });
  });
});

test("holders explain partial coverage, preserve exact amounts, and search loaded addresses", async ({
  page,
}, info) => {
  const errors: string[] = [];
  const unusedPriceReads: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("request", (request) => {
    if (request.url().includes("/statistics/markets/vwap"))
      unusedPriceReads.push(request.url());
  });
  await page.goto(url);
  const summary = page.getByRole("region", { name: "Asset at a glance", exact: true });
  await expect(summary).toBeVisible();
  for (const label of ["Observed supply", "Trustline accounts", "Liquidity pools", "Smart contracts"])
    await expect(summary.getByText(label, { exact: true })).toBeVisible();
  await expect(summary).toContainText("2,535,959");
  const overview = page.getByRole("region", {
    name: "Holder overview",
    exact: true,
  });
  await expect(overview).toBeVisible();
  await page.addScriptTag({ content: axe.source });
  const semantics = await page.evaluate(async () => {
    const engine = (window as unknown as { axe: typeof axe }).axe;
    return engine.run('[aria-label="Holder overview"]', { runOnly: ["definition-list", "dlitem"] });
  });
  expect(semantics.violations).toEqual([]);
  await expect(
    overview.getByText("Partial index", { exact: true }),
  ).toBeVisible();
  await expect(overview.getByText("50", { exact: true })).toBeVisible();
  const rows = page.locator('[data-slot="asset-holder-row"]');
  await expect(rows).toHaveCount(50);
  await expect(rows.first()).toContainText("1,000,000.0000001");
  await expect(rows.first().getByRole("link")).toHaveAttribute(
    "href",
    "/accounts/" + records[0].account_id,
  );
  await page
    .getByRole("searchbox", { name: "Search holders", exact: true })
    .fill(records[0].account_id);
  await expect(rows).toHaveCount(1);
  await expect(overview.getByText("50", { exact: true })).toBeVisible();
  await page
    .getByRole("searchbox", { name: "Search holders", exact: true })
    .fill("no-match");
  await expect(
    page.getByText("No matching holders", { exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Clear search", exact: true }).click();
  await expect(rows).toHaveCount(50);
  await page
    .getByRole("button", { name: /Sort loaded holders by balance/ })
    .click();
  await expect(rows.first()).toContainText("265,000.0000001");
  await page
    .getByRole("button", { name: /Sort loaded holders by balance/ })
    .click();
  await expect(rows.first()).toContainText("1,000,000.0000001");
  const width = page.viewportSize()!.width;
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(width + 1);
  await page.screenshot({
    path: `docs/screenshots/asset-holders-${info.project.name}-light.png`,
    animations: "disabled",
  });
  await page.emulateMedia({ colorScheme: "dark" });
  await page.screenshot({
    path: `docs/screenshots/asset-holders-${info.project.name}-dark.png`,
    animations: "disabled",
  });
  await page.emulateMedia({ colorScheme: "light" });
  await page.locator('[data-slot="infinite-scroll"]').scrollIntoViewIfNeeded();
  await expect(rows).toHaveCount(60);
  await expect(overview.getByText("60", { exact: true })).toBeVisible();
  expect(errors).toEqual([]);
  expect(unusedPriceReads).toEqual([]);
});

test("searching holders retires pending observer notifications and keeps manual continuation", async ({ page }) => {
  await page.addInitScript(() => {
    let deliver: (() => void) | undefined;
    class HolderObserver extends IntersectionObserver {
      private holderMarker = false;
      constructor(private readonly notify: IntersectionObserverCallback, options?: IntersectionObserverInit) {
        super(notify, options);
      }
      observe(target: Element) {
        if (!target.matches('[data-slot="infinite-scroll"]')) {
          super.observe(target);
          return;
        }
        this.holderMarker = true;
        document.documentElement.dataset.holderObserver = "observing";
        deliver = () => this.notify([{ target, isIntersecting: true } as IntersectionObserverEntry], this);
      }
      disconnect() {
        if (this.holderMarker) document.documentElement.dataset.holderObserver = "retired";
        super.disconnect();
      }
    }
    window.IntersectionObserver = HolderObserver;
    window.addEventListener("fixture-holder-intersection", () => deliver?.());
  });
  const isContinuation = (url: URL) => url.pathname.startsWith("/api/horizon/assets/") && url.pathname.endsWith("/holders") && url.searchParams.get("cursor") === "50";
  const release = Promise.withResolvers<void>();
  let continuationReads = 0;
  await page.route(isContinuation, async route => {
    continuationReads++;
    await release.promise;
    await route.fallback();
  });
  try {
    await page.goto(url);
    const rows = page.locator('[data-slot="asset-holder-row"]');
    const search = page.getByRole("searchbox", { name: "Search holders", exact: true });
    const loadMore = page.getByRole("button", { name: "Load more holders", exact: true });
    await expect(rows).toHaveCount(50);
    await expect(page.locator("html")).toHaveAttribute("data-holder-observer", "observing");

    await search.fill(records[0].account_id);
    await expect(rows).toHaveCount(1);
    await expect(loadMore).toBeVisible();
    await expect(page.locator("html")).toHaveAttribute("data-holder-observer", "retired");
    await Promise.all([
      expect(page.waitForRequest(request => isContinuation(new URL(request.url())), { timeout: 1000 })).rejects.toThrow("Timeout"),
      page.evaluate(() => window.dispatchEvent(new Event("fixture-holder-intersection"))),
    ]);
    expect(continuationReads).toBe(0);

    await loadMore.click();
    await expect.poll(() => continuationReads).toBe(1);
    await search.fill(records[59].account_id);
    await expect(page.getByText("No matching holders", { exact: true })).toBeVisible();
    release.resolve();
    await expect(rows.getByRole("link")).toHaveAttribute("href", "/accounts/" + records[59].account_id);
    await expect(page.getByRole("region", { name: "Holder overview" }).getByText("60", { exact: true })).toBeVisible();
    expect(continuationReads).toBe(1);
  } finally {
    release.resolve();
  }
});

test("unavailable holder index offers recovery instead of an empty ranking", async ({
  page,
}) => {
  await page.route("**/api/horizon/assets/*/holders?**", (route) =>
    route.fulfill({
      status: 409,
      json: { detail: "Holder index unavailable" },
    }),
  );
  await page.goto(url);
  await expect(
    page.getByText("Holder index unavailable", { exact: true }).first(),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Try again", exact: true }),
  ).toBeVisible();
  await expect(page.locator('[data-slot="asset-holder-row"]')).toHaveCount(0);
  await expect(
    page.getByRole("region", {
      name: "Loaded balance distribution",
      exact: true,
    }),
  ).toHaveCount(0);
});

test("holder continuation rejects an address repeated with a new cursor", async ({ page }) => {
  let attempts = 0;
  await page.route("**/api/horizon/assets/*/holders?**", route => {
    const cursor = new URL(route.request().url()).searchParams.get("cursor");
    const continuation = cursor && ++attempts === 1
      ? [{ ...records[0], rank: 3, paging_token: "3", balance: "7.0000002" }]
      : [records[2]];
    return route.fulfill({ json: {
      asset_key: id,
      _embedded: { records: cursor ? continuation : records.slice(0, 2) },
      has_more: !cursor,
    } });
  });
  await page.goto(url + "?holders_sort=asc");
  const rows = page.locator('[data-slot="asset-holder-row"]');
  await expect(rows).toHaveCount(2);
  const continuation = page.locator('[data-slot="infinite-scroll"]');
  await continuation.getByRole("button", { name: "Load more holders", exact: true }).click();
  await expect(continuation).toContainText("The holder pages overlap. Refresh holders to request a consistent ranking.", { timeout: 5000 });
  await expect(rows).toHaveCount(2);
  const overview = page.getByRole("region", { name: "Holder overview" });
  await expect(overview.locator('[title="1,985,000.0000002 USDC"]')).toHaveCount(1);
  await continuation.getByRole("button", { name: "Try again", exact: true }).click();
  await expect(rows).toHaveCount(3);
  await expect(overview.locator('[title="2,955,000.0000003 USDC"]')).toHaveCount(1);
  expect(attempts).toBe(2);
});

test("a conflicting holder continuation keeps the verified rows and retries the same cursor", async ({ page }) => {
  const cursors: string[] = [];
  await page.route("**/api/horizon/assets/*/holders?**", route => {
    const cursor = new URL(route.request().url()).searchParams.get("cursor");
    if (cursor === null) return route.fulfill({ json: {
      asset_key: id, _embedded: { records: records.slice(0, 2) }, has_more: true,
    } });
    cursors.push(cursor);
    const invalid = cursors.length === 1;
    return route.fulfill({ json: {
      asset_key: id, _embedded: { records: [records[2]] }, has_more: invalid,
      ...(invalid ? { _links: { next: { href: `/assets/USDC-${issuer}/holders?limit=50&order=desc&cursor=90` } } } : {}),
    } });
  });
  await page.goto(url + "?holders_sort=asc");
  const rows = page.locator('[data-slot="asset-holder-row"]');
  const footer = page.locator('[data-slot="infinite-scroll"]');
  await expect(rows).toHaveCount(2);
  await footer.getByRole("button", { name: "Load more holders", exact: true }).click();
  await expect(footer).toContainText("The holder index could not be verified.");
  await expect(rows).toHaveCount(2);
  expect(cursors).toEqual(["2"]);

  await footer.getByRole("button", { name: "Try again", exact: true }).click();
  await expect(rows).toHaveCount(3);
  expect(cursors).toEqual(["2", "2"]);
});

test("holder refresh retains the loaded window until a changed head arrives", async ({ page }) => {
  await page.clock.install();
  const gate = Promise.withResolvers<void>();
  let heads = 0;
  await page.route("**/api/horizon/assets/*/holders?**", async route => {
    const cursor = new URL(route.request().url()).searchParams.get("cursor");
    const refreshed = !cursor && ++heads > 1;
    if (refreshed) await gate.promise;
    return route.fulfill({ json: {
      asset_key: id,
      _embedded: { records: refreshed
        ? [records[0], { ...records[2], rank: 2, paging_token: "2", balance: "990000.0000001" }]
        : cursor ? [records[2]] : records.slice(0, 2) },
      has_more: !cursor && !refreshed,
    } });
  });
  await page.goto(url + "?holders_sort=asc");
  const rows = page.locator('[data-slot="asset-holder-row"]');
  await expect(rows).toHaveCount(2);
  await page.getByRole("button", { name: "Load more holders", exact: true }).click();
  await expect(rows).toHaveCount(3);
  const refresh = page.getByRole("button", { name: "Refresh holders", exact: true });
  try {
    await page.clock.fastForward(60_001);
    await expect.poll(() => heads).toBe(2);
    await expect(refresh).toBeDisabled();
    await expect(rows).toHaveCount(3, { timeout: 5000 });
  } finally {
    gate.resolve();
  }
  await expect(rows).toHaveCount(2, { timeout: 5000 });
  await expect(rows.first()).toContainText("990,000.0000001");
});

test("asset supply distribution retains valid definition-list semantics", async ({ page }) => {
  await page.goto("/assets/" + encodeURIComponent(id));
  await expect(page.getByText("Where the supply lives", { exact: true })).toBeVisible();
  await page.addScriptTag({ content: axe.source });
  const result = await page.evaluate(async () => {
    const engine = (window as unknown as { axe: typeof axe }).axe;
    return engine.run("main", { runOnly: ["definition-list", "dlitem"] });
  });
  expect(result.violations).toEqual([]);
});
