import { errors, expect, test, type Page } from "@playwright/test";
import { StrKey } from "@stellar/stellar-sdk/base";
import axe from "axe-core";
import { ORION_ORIGIN } from "../../src/lib/orion-origin.mjs";
import { installScopedRowFixtures } from "./scoped-row-fixtures";

// Synthetic issuer records, isolated from live search and product code.
const assets = Array.from({ length: 51 }, (_, index) => ({
  asset_code: "USDC",
  asset_issuer: StrKey.encodeEd25519PublicKey(Buffer.alloc(32, index + 1)),
  asset_type: "credit_alphanum4",
  paging_token: String(index + 1),
  accounts: index === 0 ? undefined : {
    authorized: index === 1 ? 0 : index === 2 ? 10 : 1,
    unauthorized: index === 2 ? 3 : 0,
    authorized_to_maintain_liabilities: index === 2 ? 2 : 0,
  },
  balances: { authorized: "10.0000001", unauthorized: "0", authorized_to_maintain_liabilities: "0" },
  claimable_balances_amount: "0", contracts_amount: "0", liquidity_pools_amount: "0",
  num_contracts: 0, num_liquidity_pools: 0, coverage: { complete: false },
}));

async function installSearch(page: Page, options: { partial?: boolean; paginated?: boolean } = {}) {
  await installScopedRowFixtures(page);
  const heads: string[] = [];
  await page.route("**/api/orion/assets?**", async route => {
    const url = new URL(route.request().url());
    const issuer = url.searchParams.get("asset_issuer");
    const cursor = Number(url.searchParams.get("cursor") ?? 0);
    if (!issuer && !cursor) heads.push(url.search);
    const records = issuer ? assets.filter(a => a.asset_issuer === issuer) : options.paginated ? assets : assets.slice(0, 3);
    const pageRows = records.slice(cursor, cursor + 50).map(a => options.partial ? { ...a, accounts: { authorized: 7 } } : a);
    const next = new URL("/assets" + url.search, ORION_ORIGIN);
    next.searchParams.set("cursor", String(cursor + 50));
    await route.fulfill({ json: {
      _embedded: { records: pageRows },
      _links: cursor + 50 < records.length ? { next: { href: next.toString() } } : {},
    } });
  });
  return heads;
}

test("issuer search distinguishes unknown statistics, zero and complete trustline totals", async ({ page }) => {
  await installSearch(page);
  await page.goto("/search?q=USDC");
  const rows = page.locator("main tbody tr");
  await expect(rows).toHaveCount(3);
  await expect(rows.nth(0).getByRole("cell").nth(2)).toHaveText("—");
  await expect(rows.nth(1).getByRole("cell").nth(2)).toHaveText("0");
  await expect(rows.nth(2).getByRole("cell").nth(2)).toHaveText("15");
  for (let index = 0; index < 3; index++) {
    expect((await rows.nth(index).boundingBox())!.height).toBeLessThanOrEqual(56);
    await expect(rows.nth(index).getByRole("link", { name: "Open asset", exact: true })).toBeInViewport();
    await expect(rows.nth(index).getByRole("link", { name: "Open asset", exact: true })).toHaveAttribute(
      "href", "/assets/" + encodeURIComponent("USDC:" + assets[index].asset_issuer),
    );
  }
  await page.addScriptTag({ content: axe.source });
  const violations = await page.evaluate(async () => {
    const engine = (window as unknown as { axe: typeof axe }).axe;
    return (await engine.run("main", { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21aa"] } })).violations.map(v => ({ id: v.id, targets: v.nodes.map(n => n.target) }));
  });
  expect(violations).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize()!.width);
});

test("asset details keep partial trustline statistics unavailable", async ({ page }) => {
  await installSearch(page, { partial: true });
  await page.goto("/assets/" + encodeURIComponent("USDC:" + assets[0].asset_issuer));
  const statistic = page.getByRole("region", { name: "Asset at a glance" })
    .locator("dl > div").filter({ hasText: "Trustline accounts" }).locator("dd > span").first();
  await expect(statistic).toHaveText("—");
});

test("issuer search refreshes on request and paginates beyond its first 50 matches", async ({ page }) => {
  const heads = await installSearch(page, { paginated: true });
  await page.clock.install();
  await page.goto("/search?q=USDC");
  const rows = page.locator("main tbody tr");
  await expect(rows).toHaveCount(50);
  expect(heads).toHaveLength(1);
  await page.clock.fastForward(60_001);
  await page.waitForTimeout(100);
  expect(heads).toHaveLength(1);
  await expect(page.getByText(/More issuers load as you scroll/)).toHaveCount(0);
  await expect(page.getByRole("main")).not.toContainText("Up to 50 matching issuers");
  await page.locator('main [data-slot="infinite-scroll"]').scrollIntoViewIfNeeded();
  await expect(rows).toHaveCount(51);
  await page.getByRole("main").getByRole("textbox", {
    name: "Address, hash, ledger number, asset code, directory label, or federation name", exact: true,
  }).press("Enter");
  await expect.poll(() => heads.length).toBe(2);
  await expect(rows).toHaveCount(50);
  await page.locator('main [data-slot="infinite-scroll"]').scrollIntoViewIfNeeded();
  await expect(rows).toHaveCount(51);
  await expect(rows.last().getByRole("link", { name: "Open asset", exact: true })).toHaveAttribute(
    "href", "/assets/" + encodeURIComponent("USDC:" + assets[50].asset_issuer),
  );
});

test("issuer search resumes automatic paging when the tab becomes visible", async ({ page }) => {
  await installSearch(page, { paginated: true });
  await page.addInitScript(() => {
    Object.defineProperty(document, "hidden", {
      get: () => document.documentElement.hasAttribute("data-test-hidden"),
    });
  });
  const setHidden = (hidden: boolean) => page.evaluate(value => {
    document.documentElement.toggleAttribute("data-test-hidden", value);
    document.dispatchEvent(new Event("visibilitychange"));
  }, hidden);
  const secondPage = Promise.withResolvers<void>();
  const cursors: string[] = [];
  const assetsEndpoint = "**/api/orion/assets?**";
  await page.route(assetsEndpoint, async route => {
    const url = new URL(route.request().url());
    const cursor = url.searchParams.get("cursor");
    if (cursor !== "50" && cursor !== "51") return route.fallback();
    cursors.push(cursor);
    if (cursor === "50") {
      await secondPage.promise;
      url.searchParams.set("cursor", "51");
      return route.fulfill({ json: {
        _embedded: { records: [assets[50]] },
        _links: { next: { href: new URL("/assets" + url.search, ORION_ORIGIN).toString() } },
      } });
    }
    return route.fulfill({ json: {
      _embedded: { records: [{
        ...assets[50],
        asset_issuer: StrKey.encodeEd25519PublicKey(Buffer.alloc(32, 52)),
        paging_token: "52",
      }] },
      _links: {},
    } });
  });

  await page.goto("/search?q=USDC");
  const rows = page.locator("main tbody tr");
  await expect(rows).toHaveCount(50);
  await page.locator('main [data-slot="infinite-scroll"]').scrollIntoViewIfNeeded();
  await expect.poll(() => cursors).toEqual(["50"]);
  await setHidden(true);
  const premature = page.waitForRequest(request => {
    const url = new URL(request.url());
    return url.pathname === "/api/orion/assets" && url.searchParams.get("cursor") === "51";
  }, { timeout: 1000 }).catch((error: unknown) => {
    if (error instanceof errors.TimeoutError) return null;
    throw error;
  });
  secondPage.resolve();
  expect(await premature).toBeNull();
  await expect(rows).toHaveCount(51);
  await expect(rows.first().getByRole("link", { name: "Open asset", exact: true })).toHaveAttribute(
    "href", "/assets/" + encodeURIComponent("USDC:" + assets[0].asset_issuer),
  );
  expect(cursors).toEqual(["50"]);

  await setHidden(false);
  await expect(rows).toHaveCount(52);
  expect(cursors).toEqual(["50", "51"]);
});

test("symbol-only asset URLs open the full issuer search and retain exact asset navigation", async ({ page }) => {
  await installSearch(page, { paginated: true });
  await page.goto("/assets/USDC");
  await expect(page).toHaveURL("/search?q=USDC");
  const rows = page.getByRole("table", { name: "Assets matching USDC", exact: true }).locator("tbody tr");
  await expect(rows).toHaveCount(50);
  const exact = "/assets/" + encodeURIComponent("USDC:" + assets[0].asset_issuer);
  const open = rows.first().getByRole("link", { name: "Open asset", exact: true });
  await expect(open).toHaveAttribute("href", exact);
  await open.focus();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(exact);
  await expect(page.getByRole("region", { name: "Asset at a glance", exact: true })).toBeVisible();
  await page.goto("/assets/XLM");
  await expect(page).toHaveURL("/assets/XLM");
  await expect(page.getByRole("heading", { name: "Stellar Lumens", exact: true })).toBeVisible();
});
