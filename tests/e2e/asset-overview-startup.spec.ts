import { expect, test, type Page } from "@playwright/test";
import { installScopedRowFixtures } from "./scoped-row-fixtures";

const issuer = "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN";
const assetPath = `/assets/${encodeURIComponent(`USDC:${issuer}`)}`;
const marketsPath = `${assetPath}/pairs`;
const assetRecord = {
  asset_code: "USDC", asset_issuer: issuer, home_domain: "circle.com",
  accounts: { authorized: 2548614, unauthorized: 0, authorized_to_maintain_liabilities: 0 },
  balances: { authorized: "339810000.0000000", unauthorized: "0", authorized_to_maintain_liabilities: "0" },
  contracts_amount: "0", liquidity_pools_amount: "0", claimable_balances_amount: "0",
  coverage: { complete: false }, num_liquidity_pools: 935, num_contracts: 47376,
};

function marketsLink(page: Page) {
  return page.getByRole("link", { name: "View all markets", exact: true });
}

test("asset overview sends its own board and Markets link without a generic record placeholder", async ({ page }) => {
  await installScopedRowFixtures(page);
  // Inspect the streamed document without letting client code replace its markup.
  await page.route("**/_next/static/**/*.js", route => route.abort());
  const response = await page.goto(assetPath);
  expect(response?.ok()).toBe(true);
  const html = await response!.text();
  const structure = await page.evaluate(source => {
    const document = new DOMParser().parseFromString(source, "text/html");
    const link = Array.from(document.querySelectorAll("a[href]")).find(anchor => anchor.textContent?.trim() === "View all markets");
    return {
      board: document.querySelector('[role="region"][aria-label="Asset at a glance"]') !== null,
      href: link?.getAttribute("href"),
      genericPlaceholders: document.querySelectorAll('[role="status"][aria-label="Loading record"]').length,
    };
  }, html);
  expect(structure).toEqual({ board: true, href: marketsPath, genericPlaceholders: 0 });
});

for (const input of ["pointer", "keyboard"] as const) {
  test(`asset overview retains the Markets link for ${input} activation while the asset lookup settles`, async ({ page }) => {
    await installScopedRowFixtures(page);
    const lookupStarted = Promise.withResolvers<void>();
    const respond = Promise.withResolvers<void>();
    await page.route(url => url.pathname === "/api/horizon/assets" &&
      url.searchParams.get("asset_code") === assetRecord.asset_code && url.searchParams.get("asset_issuer") === issuer,
    async route => {
      lookupStarted.resolve();
      await respond.promise;
      return route.fulfill({ json: { _embedded: { records: [assetRecord] } } });
    });

    try {
      await page.goto(assetPath);
      await lookupStarted.promise;
      const link = marketsLink(page);
      await expect(link).toHaveAttribute("href", marketsPath);
      await page.evaluate(() => document.fonts.ready.then(() => undefined));
      const supply = page.getByRole("heading", { name: "Where the supply lives", exact: true });
      await expect(supply).toHaveCount(0);

      if (input === "pointer") {
        await link.evaluate(element => element.scrollIntoView({ block: "center" }));
        const before = await link.boundingBox();
        expect(before).not.toBeNull();
        const point = { x: before!.x + before!.width / 2, y: before!.y + before!.height / 2 };
        await page.mouse.move(point.x, point.y);
        await page.mouse.down();
        respond.resolve();
        await expect(supply).toBeVisible();
        const after = await link.boundingBox();
        expect(after).not.toBeNull();
        // The pressed button scales around its centre. Keep the original pointer target through the read.
        expect(Math.abs(after!.x + after!.width / 2 - point.x)).toBeLessThanOrEqual(1);
        expect(Math.abs(after!.y + after!.height / 2 - point.y)).toBeLessThanOrEqual(1);
        expect(await link.evaluate((element, { x, y }) => element.contains(document.elementFromPoint(x, y)), point)).toBe(true);
        await page.mouse.up();
      } else {
        await link.focus();
        respond.resolve();
        await expect(supply).toBeVisible();
        await expect(link).toBeFocused();
        await page.keyboard.press("Enter");
      }

      await expect(page).toHaveURL(url => url.pathname === marketsPath);
      await expect(page.getByRole("region", { name: "Asset markets", exact: true })).toBeVisible();
    } finally {
      respond.resolve();
    }
  });
}
