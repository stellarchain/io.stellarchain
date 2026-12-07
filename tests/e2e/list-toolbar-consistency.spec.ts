import { expect, test, type Page } from "@playwright/test";
import { installScopedRowFixtures } from "./scoped-row-fixtures";

// One layout for every list: a tab row (tabs left; search, period, filters and
// the ⋯ page menu right) sits above the content it switches, and cards hold
// only data. Search is always that row's inline field, never inside a card,
// and page actions never get a row of their own beneath the breadcrumb.
const LIST_ROUTES = [
  "/assets",
  "/contracts",
  "/accounts",
  "/accounts?view=recent",
  "/markets",
  "/liquidity-pools",
  "/analytics",
  "/analytics/metrics",
  "/transactions",
  "/transactions?view=records",
  "/transactions?view=overview",
  "/operations",
  "/operations?view=overview",
  "/ledgers",
  "/ledgers?history=1",
  "/operations?history=1",
  "/transactions?history=1",
  "/claimable-balances",
  "/claimable-balances?view=records",
  "/watchlist",
  "/ledgers/65361580",
];
// The view each page opens on: Transactions and Operations open on their records, Ledgers and claims on their overview.
const OPENS_ON: Record<string, "Records" | "Overview"> = {
  "/transactions": "Records",
  "/transactions?view=records": "Records",
  "/transactions?view=overview": "Overview",
  "/operations": "Records",
  "/operations?view=overview": "Overview",
  "/ledgers": "Overview",
  "/claimable-balances": "Overview",
};

async function settled(page: Page) {
  await expect(page.locator("#explorer-main h1")).toBeAttached();
  // Section tabs measure their labels after fonts load; wait for that layout.
  await expect
    .poll(() =>
      page
        .locator('[data-slot="section-tabs"]')
        .evaluateAll((tabs) => tabs.every((tab) => tab.getAttribute("data-measured") === "true")),
    )
    .toBe(true);
}

/**
 * A "band" is a wide, short row whose visible content hugs the right edge
 * while its left half stays empty: the shape of a stranded actions row.
 */
function measureLayout(page: Page) {
  return page.evaluate(() => {
    const main = document.querySelector("#explorer-main")!;
    const width = main.getBoundingClientRect().width;
    const visible = (el: Element) => {
      const rect = el.getBoundingClientRect(),
        style = getComputedStyle(el);
      return rect.width > 0 && rect.height > 0 && style.visibility !== "hidden" && !el.classList.contains("sr-only");
    };
    const bands: string[] = [];
    for (const el of main.querySelectorAll("*")) {
      // A band is a layout container; full-row triggers and links are controls.
      if (el.matches("button, a, summary, label, [role=button]")) continue;
      const rect = el.getBoundingClientRect();
      if (!visible(el) || rect.height < 20 || rect.height > 64 || rect.width < width * 0.7) continue;
      const kids = [...el.children].filter(visible).map((kid) => kid.getBoundingClientRect());
      if (!kids.length) continue;
      const left = Math.min(...kids.map((kid) => kid.left)) - rect.left,
        right = rect.right - Math.max(...kids.map((kid) => kid.right));
      if (left > rect.width * 0.45 && right < rect.width * 0.1)
        bands.push((el as HTMLElement).innerText.replace(/\s+/g, " ").slice(0, 60));
    }
    const heights = [...document.querySelectorAll('[data-slot="list-toolbar"]')]
      .filter(visible)
      .flatMap((toolbar) =>
        // A segmented control is one control: its 32px track holds 26px segments, as the tab row does.
        [...toolbar.querySelectorAll('button, [data-slot=input-group], [data-slot=toggle-group][data-variant=segmented]')]
          .filter(visible)
          .filter((control) => !control.closest("[data-slot=input-group]") || control.matches("[data-slot=input-group]"))
          .filter((control) => !control.closest("[data-variant=segmented]") || control.matches("[data-slot=toggle-group]"))
          .map((control) => ({
            name: control.getAttribute("aria-label") ?? (control as HTMLElement).innerText ?? "control",
            height: Math.round(control.getBoundingClientRect().height),
          })),
      );
    // Search fields must live in a tab-row toolbar, never inside a card.
    const misplacedSearch = [...main.querySelectorAll<HTMLInputElement>('input[type="search"]')]
      .filter(visible)
      .filter((input) => !input.closest('[data-slot="list-toolbar"]') || input.closest('[data-slot="card"]'))
      .map((input) => input.getAttribute("aria-label") ?? "search");
    return { bands, heights, misplacedSearch, overflow: document.documentElement.scrollWidth > window.innerWidth + 1 };
  });
}

for (const route of LIST_ROUTES) {
  test(`${route} opens with content and one toolbar height`, async ({ page }) => {
    await installScopedRowFixtures(page);
    await page.goto(route);
    await settled(page);
    if (OPENS_ON[route])
      await expect(page.getByRole("tab", { name: OPENS_ON[route], exact: true })).toHaveAttribute("aria-selected", "true");
    const layout = await measureLayout(page);
    expect(layout.bands, "stranded right-aligned rows").toEqual([]);
    expect(layout.heights.filter((control) => control.height !== 32), "tab-row controls off the 32px role").toEqual([]);
    expect(layout.misplacedSearch, "search outside the tab row or inside a card").toEqual([]);
    expect(layout.overflow, "page-wide horizontal overflow").toBe(false);
  });
}

for (const [route, query] of [["/ledgers", "65737175"], ["/claimable-balances", "native"]] as const) {
  test(`${route} stays on Overview with a blank search`, async ({ page }) => {
    await installScopedRowFixtures(page);
    const overview = page.getByRole("tab", { name: "Overview", exact: true });
    const records = page.getByRole("tab", { name: "Records", exact: true });

    for (const search of ["", "%20%20"]) {
      await page.goto(`${route}?q=${search}`);
      await expect(overview).toHaveAttribute("aria-selected", "true", { timeout: 5000 });
    }

    await page.goto(`${route}?q=${query}`);
    await expect(records).toHaveAttribute("aria-selected", "true");
    await page.goto(`${route}?view=records&q=%20`);
    await expect(records).toHaveAttribute("aria-selected", "true");
  });
}

test("directory search is one field: URL-backed, Escape and clear reset it", async ({ page }) => {
  await installScopedRowFixtures(page);
  await page.goto("/assets?view=all");
  await settled(page);
  const search = page.getByRole("searchbox", { name: "Search assets", exact: true });
  await search.fill("usdc");
  await expect(page).toHaveURL(/[?&]q=usdc/);
  await search.press("Escape");
  await expect(search).toHaveValue("");
  await expect(page).not.toHaveURL(/[?&]q=/);
  await search.fill("eurc");
  await expect(page).toHaveURL(/[?&]q=eurc/);
  await page.getByRole("button", { name: "Clear search text", exact: true }).click();
  await expect(search).toHaveValue("");
  await expect(search).toBeFocused();
  await expect(page).not.toHaveURL(/[?&]q=/);
});

test("collections are tabs and period controls appear only where they apply", async ({ page }) => {
  await installScopedRowFixtures(page);
  await page.goto("/contracts");
  await settled(page);
  const collections = page.getByRole("tablist", { name: "Contract collections", exact: true });
  await expect(collections.getByRole("tab", { name: "Most used", exact: true })).toHaveAttribute("aria-selected", "true");
  await expect(page.getByRole("radiogroup", { name: "Contract ranking period", exact: true })).toBeVisible();
  await collections.getByRole("tab", { name: "Newest", exact: true }).click();
  await expect(page).toHaveURL(/[?&]view=recent/);
  await expect(page.getByRole("radiogroup", { name: "Contract ranking period", exact: true })).toHaveCount(0);
  // The type filter moved into the shared filter popover.
  await page.getByRole("button", { name: "Filter contracts", exact: true }).click();
  await expect(page.getByRole("dialog", { name: "Contract filters" }).getByRole("combobox", { name: "Contract type" })).toBeVisible();
});

test("account views are links that keep their URL and current state", async ({ page }) => {
  await installScopedRowFixtures(page);
  await page.goto("/accounts");
  await settled(page);
  const views = page.getByRole("navigation", { name: "Accounts view", exact: true });
  await expect(views.getByRole("link", { name: "Rich list", exact: true })).toHaveAttribute("aria-current", "page");
  await expect(views.getByRole("link", { name: "Recent activity", exact: true })).toHaveAttribute("href", "/accounts?view=recent");
  await views.getByRole("link", { name: "Recent activity", exact: true }).click();
  await expect(page).toHaveURL(/\/accounts\?view=recent$/);
  await expect(views.getByRole("link", { name: "Recent activity", exact: true })).toHaveAttribute("aria-current", "page");
});

test("pool directory view, search and sort survive reloads and reject unknown values", async ({ page }) => {
  await installScopedRowFixtures(page);
  await page.goto("/liquidity-pools?pool_view=all&pool_q=AQUA&pool_sort=nonsense");
  await settled(page);
  await expect(page.getByRole("tab", { name: "All pools", exact: true })).toHaveAttribute("aria-selected", "true");
  await expect(page.getByRole("searchbox", { name: "Filter pools", exact: true })).toHaveValue("AQUA");
  const sort = page.getByRole("combobox", { name: "Sort pools", exact: true });
  await expect(sort).toContainText("Most liquidity");
  await sort.click();
  await page.getByRole("option", { name: "Pair A–Z", exact: true }).click();
  await expect(page).toHaveURL(/[?&]pool_sort=pair/);
  await page.reload();
  await settled(page);
  await expect(page.getByRole("combobox", { name: "Sort pools", exact: true })).toContainText("Pair A–Z");
  await expect(page.getByRole("searchbox", { name: "Filter pools", exact: true })).toHaveValue("AQUA");
  await page.getByRole("tab", { name: "Major pairs", exact: true }).click();
  await expect(page).not.toHaveURL(/pool_view=|pool_q=/);
});

test("record loading reserves the page layout instead of a blank spinner", async ({ page }) => {
  await installScopedRowFixtures(page);
  let release!: () => void;
  const gate = new Promise<void>((resolve) => { release = resolve; });
  await page.route("**/api/orion/accounts/GBFJ5TMQINXXKN2CO3NFT2ESI4RZONHHBQ65CFWSWYUWUDSIPU6HWET2", async (route) => {
    await gate;
    await route.fallback();
  });
  await page.goto("/accounts/GBFJ5TMQINXXKN2CO3NFT2ESI4RZONHHBQ65CFWSWYUWUDSIPU6HWET2");
  const loading = page.getByRole("status", { name: "Loading account", exact: true });
  await expect(loading).toBeVisible();
  const footer = await page.getByRole("contentinfo", { name: "Site footer" }).boundingBox();
  expect(footer!.y).toBeGreaterThanOrEqual(page.viewportSize()!.height);
  release();
});
