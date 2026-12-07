import { expect, test, type Page } from "@playwright/test";
import { installScopedRowFixtures, scopedRowIds } from "./scoped-row-fixtures";

// Phone behaviour: the desktop project covers the same pages at its own width.
test.skip(({ isMobile }) => !isMobile, "Phone behaviour");

const source = "GBFJ5TMQINXXKN2CO3NFT2ESI4RZONHHBQ65CFWSWYUWUDSIPU6HWET2", contract = "CBGSBKYMYO6OMGHQXXNOBRGVUDFUDVC2XLC3SXON5R2SNXILR7XCKKY3";
const account = {
  id: source, account_id: source, sequence: "1", subentry_count: 0,
  last_modified_ledger: scopedRowIds.ledger,
  thresholds: { low_threshold: 0, med_threshold: 0, high_threshold: 0 },
  flags: {}, signers: [], data: {}, num_sponsoring: 0, num_sponsored: 0,
  balances: [{ asset_type: "native", balance: "100.0000000", buying_liabilities: "0.0000000", selling_liabilities: "0.0000000" }],
};
// Forty ledgers, newest first, so the overview draws its bar chart.
const ledgers = Array.from({ length: 40 }, (_, index) => ({
  id: (index + 1).toString(16).padStart(64, "f"), hash: (index + 1).toString(16).padStart(64, "f"),
  sequence: 65361580 - index, paging_token: String(65361580 - index), closed_at: new Date(Date.UTC(2026, 10, 7, 23, 25, 42) - index * 5000).toISOString(),
  successful_transaction_count: 99 + index, failed_transaction_count: index % 3, operation_count: 100 + index,
  base_fee_in_stroops: 100, base_reserve_in_stroops: 5000000, protocol_version: 23, max_tx_set_size: 1000,
  total_coins: "100000000000.0000000", fee_pool: "1.0000000", _links: {},
}));

async function fixtures(page: Page) {
  await installScopedRowFixtures(page);
  await page.route(url => url.pathname === `/api/orion/accounts/${source}`, route => route.fulfill({ json: account }));
  await page.route("**/api/orion/ledgers?**", route => route.request().headers().accept?.includes("text/event-stream")
    ? route.fallback() : route.fulfill({ json: { _embedded: { records: ledgers }, _links: {}, has_more: false } }));
}

/**
 * WCAG 2.5.8: a target under 24px passes only when a 24px circle on its centre
 * meets no other target. Inline links in sentences are exempt; the ledger bars
 * are exempt because touch scrubs them and the selected ledger's link is the
 * equivalent control. A control whose centre lies under fixed chrome (the top
 * bar, the phone tab bar) is not on screen: scrolling brings it clear, so it is
 * not measured against the chrome that covers it.
 */
function targetFailures(page: Page) {
  return page.evaluate(() => {
    const selector = "a[href], button, input:not([type=hidden]), select, textarea, [role=button], [role=tab], [role=radio], [role=checkbox], [role=switch], [role=menuitem], [role=combobox], [tabindex='0']";
    const shown = (el: Element) => { const r = el.getBoundingClientRect(), s = getComputedStyle(el); return r.width > 0 && r.height > 0 && s.visibility !== "hidden" && !el.closest("[aria-hidden=true], .sr-only"); };
    const covered = (el: Element) => {
      const r = el.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
      if (x < 0 || y < 0 || x > innerWidth || y > innerHeight) return false;
      const top = document.elementFromPoint(x, y)?.closest("header, [data-slot='tab-bar']");
      return !!top && getComputedStyle(top).position !== "static" && !top.contains(el);
    };
    const targets = [...document.querySelectorAll(selector)].filter(el => shown(el) && !covered(el) && !(el.tagName === "A" && el.closest("p")) && !el.closest("[data-touch-scrub]"))
      .filter(el => ![...document.querySelectorAll(selector)].some(other => other !== el && other.contains(el)))
      .map(el => ({ el, r: el.getBoundingClientRect() }));
    const small = (t: { r: DOMRect }) => t.r.width < 23.5 || t.r.height < 23.5;
    const centre = (r: DOMRect) => ({ x: r.left + r.width / 2, y: r.top + r.height / 2 });
    const gap = (p: { x: number; y: number }, r: DOMRect) => Math.hypot(Math.max(r.left - p.x, 0, p.x - r.right), Math.max(r.top - p.y, 0, p.y - r.bottom));
    return targets.filter(small).filter(t => targets.some(other => other !== t && (small(other)
      ? Math.hypot(centre(other.r).x - centre(t.r).x, centre(other.r).y - centre(t.r).y) < 24
      : gap(centre(t.r), other.r) < 12))).map(t => `${t.el.tagName.toLowerCase()} "${(t.el.getAttribute("aria-label") ?? t.el.textContent ?? "").trim().slice(0, 40)}" ${Math.round(t.r.width)}×${Math.round(t.r.height)}`);
  });
}

test("phone pages never scroll sideways and meet the 24px target rule", async ({ page }) => {
  test.setTimeout(120000);
  await fixtures(page);
  const paths = ["/", "/ledgers/65361580", "/transactions", "/transactions?view=overview", `/accounts/${source}`, `/contracts/${contract}`, "/markets", "/assets", "/accounts", "/search?q=GBFJ"];
  for (const width of [320, 390]) {
    await page.setViewportSize({ width, height: 844 });
    for (const path of paths) {
      await page.goto(path);
      await expect(page.locator("main h1, main [role=heading]").first()).toBeAttached();
      await page.evaluate(() => document.fonts.ready);
      expect(await page.evaluate(() => document.documentElement.scrollWidth), `${path} at ${width}px`).toBeLessThanOrEqual(width);
      expect(await targetFailures(page), `${path} at ${width}px`).toEqual([]);
    }
  }
});

test("info tooltips open on tap and close on a tap elsewhere", async ({ page }) => {
  await fixtures(page);
  await page.goto(`/accounts/${source}`);
  const info = page.getByRole("button", { name: "About Account value", exact: true });
  await info.tap();
  await expect(page.getByRole("tooltip")).toContainText("Estimated USD value");
  // Somewhere that is no control: the top bar's corner. The foot of the screen is the tab bar now.
  await page.locator("header").first().tap({ position: { x: 2, y: 2 } });
  await expect(page.getByRole("tooltip")).toHaveCount(0);
  // A second tap on an open tip closes it.
  await info.tap();
  await expect(page.getByRole("tooltip")).toBeVisible();
  await info.tap();
  await expect(page.getByRole("tooltip")).toHaveCount(0);
});

test("the ledger chart scrubs on touch, and the selected ledger opens from its number", async ({ page }) => {
  await fixtures(page);
  await page.goto("/");
  const bars = page.getByRole("list", { name: "Last 40 ledgers by transaction count", exact: true });
  await expect(bars).toBeVisible();
  await expect(page.getByText("Tap or drag across the bars to inspect a ledger", { exact: false })).toBeVisible();
  const older = bars.getByRole("link", { name: /^Ledger 65,361,551:/ });
  await expect(older).toHaveAttribute("href", "/ledgers/65361551");
  await older.tap();
  await expect(page).toHaveURL(/\/$/);
  const selected = page.getByRole("link", { name: "#65,361,551", exact: true });
  await expect(selected).toBeVisible();
  expect((await selected.boundingBox())!.height).toBeGreaterThanOrEqual(24);
  await selected.tap();
  await expect(page).toHaveURL(/\/ledgers\/65361551$/);
});

test("the search palette opens at the top, clear of the on-screen keyboard", async ({ page }) => {
  await fixtures(page);
  await page.goto("/ledgers/65361580");
  await page.locator("header").first().getByRole("button", { name: /Search Stellar/ }).filter({ visible: true }).tap();
  const dialog = page.getByRole("dialog", { name: "Search Stellar", exact: true });
  await expect(dialog).toBeVisible();
  expect((await dialog.boundingBox())!.y).toBeLessThanOrEqual(24);
});

test("phones can install the explorer, and the browser bar follows the chosen theme", async ({ page, request }) => {
  const manifest = await (await request.get("/manifest.webmanifest")).json();
  expect(manifest).toMatchObject({ name: "StellarChain Explorer", short_name: "StellarChain", display: "standalone", start_url: "/" });
  for (const icon of manifest.icons as { src: string; sizes: string }[]) {
    const response = await request.get(icon.src);
    expect(response.headers()["content-type"]).toBe("image/png");
  }
  await fixtures(page);
  await page.goto("/ledgers/65361580");
  await expect(page.locator('link[rel="manifest"]')).toHaveAttribute("href", "/manifest.webmanifest");
  await expect(page.locator('link[rel="apple-touch-icon"]')).toHaveAttribute("sizes", "180x180");
  const colours = () => page.locator('meta[name="theme-color"]').evaluateAll(metas => [...new Set(metas.map(meta => meta.getAttribute("content")))]);
  await page.getByRole("button", { name: "Footer appearance", exact: true }).tap();
  await page.getByRole("menuitemradio", { name: "Light", exact: true }).tap();
  await expect.poll(colours).toEqual(["#f2f2f7"]);
  await page.getByRole("button", { name: "Footer appearance", exact: true }).tap();
  await page.getByRole("menuitemradio", { name: "Dark", exact: true }).tap();
  await expect.poll(colours).toEqual(["#000000"]);
});
