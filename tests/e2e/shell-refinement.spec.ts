import { test, expect, type Page } from "@playwright/test";
import { EXPLORER_NETWORK, IS_MAINNET } from "../../src/lib/orion-origin.mjs";
import { installScopedRowFixtures } from "./scoped-row-fixtures";

test("hydration keeps a saved theme when the system theme differs", async ({ page }) => {
  await installScopedRowFixtures(page);
  await page.emulateMedia({ colorScheme: "light" });
  await page.addInitScript(() => {
    localStorage.setItem("stellarchain-theme", "dark");
    new MutationObserver(records => {
      const root = document.documentElement;
      if (root && (root.classList.contains("light") || records.some(record =>
        record.target === root && record.oldValue?.split(/\s+/).includes("light"),
      ))) root.dataset.sawLightTheme = "true";
    }).observe(document, { subtree: true, attributes: true, attributeFilter: ["class"], attributeOldValue: true });
  });
  await page.goto("/ledgers/65361580");
  await expect.poll(() => page.locator('meta[name="theme-color"]').evaluateAll(metas =>
    [...new Set(metas.map(meta => meta.getAttribute("content")))],
  )).toEqual(["#000000"]);
  const root = page.locator("html");
  await expect(root).toHaveClass(/\bdark\b/);
  await expect(root).not.toHaveAttribute("data-saw-light-theme", "true");
});

const themeColors = { light: "#f2f2f7", dark: "#000000" } as const;
async function expectTheme(page: Page, scheme: keyof typeof themeColors) {
  const root = page.locator("html");
  await expect(root).toHaveClass(new RegExp("\\b" + scheme + "\\b"));
  await expect(root).toHaveCSS("color-scheme", scheme);
  await expect.poll(() => page.locator('meta[name="theme-color"]').evaluateAll(metas =>
    [...new Set(metas.map(meta => meta.getAttribute("content")))],
  )).toEqual([themeColors[scheme]]);
}

async function chooseTheme(page: Page, name: "Dark" | "System") {
  await page.getByRole("button", { name: "Footer appearance", exact: true }).click();
  const choice = page.getByRole("menuitemradio", { name, exact: true });
  await choice.focus();
  await expect(choice).toBeFocused();
  await page.keyboard.press("Enter");
}

for (const state of ["empty", "invalid", "unavailable"] as const) {
  test(`a theme preference that is ${state} follows the system before and after hydration`, async ({ page }) => {
    await installScopedRowFixtures(page);
    await page.emulateMedia({ colorScheme: "dark" });
    await page.addInitScript((mode) => {
      const key = "stellarchain-theme";
      if (mode !== "unavailable") {
        localStorage.setItem(key, mode === "empty" ? "" : "invalid-theme");
        return;
      }
      const get = Storage.prototype.getItem;
      Storage.prototype.getItem = function (name) {
        if (name === key) throw new DOMException("Storage denied", "SecurityError");
        return get.call(this, name);
      };
    }, state);

    const hydrate = Promise.withResolvers<void>();
    await page.route("**/_next/static/**/*.js", async route => {
      await hydrate.promise;
      await route.continue();
    });
    try {
      await page.goto("/ledgers/65361580", { waitUntil: "commit" });
      await page.locator("body").waitFor({ state: "attached" });
      const root = page.locator("html");
      await expect(root).toHaveClass(/\bdark\b/, { timeout: 3000 });
      await expectTheme(page, "dark");
    } finally {
      hydrate.resolve();
    }
    await expect(page.locator('[data-slot="transaction-activity-row"]').first()).toBeVisible();
    await expectTheme(page, "dark");
    await page.getByRole("button", { name: "Footer appearance", exact: true }).click();
    await expect(page.getByRole("menuitemradio", { name: "System", exact: true })).toHaveAttribute("aria-checked", "true");
  });
}

test("when system theme querying fails, valid appearance choices still work", async ({ page }) => {
  await installScopedRowFixtures(page);
  await page.addInitScript(() => {
    const query = window.matchMedia.bind(window);
    window.matchMedia = (value: string) => {
      if (value === "(prefers-color-scheme: dark)") throw new Error("System theme unavailable");
      return query(value);
    };
  });
  await page.goto("/ledgers/65361580");
  await expectTheme(page, "light");
  const appearance = page.getByRole("button", { name: "Footer appearance", exact: true });
  await chooseTheme(page, "Dark");
  await expectTheme(page, "dark");
  await appearance.click();
  await expect(page.getByRole("menuitemradio", { name: "Dark", exact: true })).toHaveAttribute("aria-checked", "true");
});

test("appearance choices synchronize across tabs while System follows each browser signal", async ({ page, context }) => {
  const other = await context.newPage();
  for (const tab of [page, other]) await installScopedRowFixtures(tab);
  await page.emulateMedia({ colorScheme: "light" });
  await other.emulateMedia({ colorScheme: "dark" });
  await Promise.all([page.goto("/ledgers/65361580"), other.goto("/ledgers/65361580")]);
  await expectTheme(page, "light");
  await expectTheme(other, "dark");

  await chooseTheme(page, "Dark");
  await expectTheme(page, "dark");
  await other.emulateMedia({ colorScheme: "light" });
  await expectTheme(other, "dark");
  await chooseTheme(page, "System");
  await expectTheme(page, "light");
  await expectTheme(other, "light");
  await other.emulateMedia({ colorScheme: "dark" });
  await expectTheme(other, "dark");
  expect(await page.evaluate(() => localStorage.getItem("stellarchain-theme"))).toBe("system");
});

test("the footer appearance menu stays in reach as ledger records load above it", async ({ page }, testInfo) => {
  const touch = testInfo.project.use.hasTouch;
  // A ledger's transactions are asked for 200 at a time; here they arrive 50 at a time, so an older page exists.
  await installScopedRowFixtures(page, { ledgerTransactionsPerPage: 50 });
  await page.emulateMedia({ colorScheme: "light" });
  const tail = Promise.withResolvers<void>();
  const isOlderPage = (url: URL) => url.pathname === "/api/orion/ledgers/65361580/transactions" &&
    url.searchParams.get("limit") === "200" && url.searchParams.has("cursor");
  await page.route(isOlderPage, async route => {
    await tail.promise;
    return route.fallback();
  });
  await page.goto("/ledgers/65361580");
  const rows = page.locator('[data-slot="transaction-activity-row"]');
  const continuation = page.locator('[data-slot="infinite-scroll"]');
  const appearance = page.locator('button[aria-label="Footer appearance"]');
  const dark = page.getByRole("menuitemradio", { name: "Dark", exact: true });
  try {
    await expect(rows).toHaveCount(50);
    await continuation.scrollIntoViewIfNeeded();
    await expect(continuation.getByText("Loading more transactions…", { exact: true })).toBeVisible();
    await appearance.scrollIntoViewIfNeeded();
    await expect(appearance).toBeInViewport({ ratio: 1 });
    if (touch) await appearance.tap();
    else await appearance.click();
    await expect(dark).toBeInViewport({ ratio: 1 });
    const older = page.waitForResponse(response => isOlderPage(new URL(response.url())), { timeout: 25000 });
    tail.resolve();
    expect((await older).ok()).toBe(true);
  } finally {
    tail.resolve();
  }

  await expect(rows).toHaveCount(100);
  await expect(appearance).not.toBeInViewport();
  await expect(dark).toBeInViewport({ ratio: 1, timeout: 3000 });
  if (touch) await dark.tap();
  else await dark.click();
  await expectTheme(page, "dark");
});

test("global search restores its opening control and keeps keyboard navigation", async ({ page }) => {
  await installScopedRowFixtures(page);
  await page.goto("/ledgers/65361580");
  const trigger = page.locator("header").first().getByRole("button", { name: /Search Stellar/ }).filter({ visible: true });
  await trigger.click();
  const dialog = page.getByRole("dialog", { name: "Search Stellar", exact: true });
  await expect(dialog).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).not.toBeVisible();
  await expect(trigger).toBeFocused();
  await page.keyboard.press("Control+k");
  await expect(dialog).toBeVisible();
  await dialog.getByRole("combobox").fill("XLM");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL("/assets/XLM");
  await expect(dialog).not.toBeVisible();
});

test("mobile navigation identifies the current destination and closes on navigation", async ({ page }) => {
  await installScopedRowFixtures(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/ledgers");
  await page.getByRole("button", { name: "Open navigation", exact: true }).click();
  const navigation = page.getByRole("navigation", { name: "Mobile navigation", exact: true });
  await expect(navigation.getByRole("link", { name: "Ledgers", exact: true })).toHaveAttribute("aria-current", "page");
  await navigation.getByRole("link", { name: "Assets", exact: true }).click();
  await expect(page).toHaveURL("/assets");
  await expect(navigation).not.toBeVisible();
});

test("header switchers share the top bar's 32px tinted surface at every width", async ({ page }) => {
  await installScopedRowFixtures(page);
  await page.goto("/ledgers/65361580");
  const header = page.getByRole("banner");
  const live = header.locator('[data-slot="network-context"]');
  const controls = {
    search: header.getByRole("button", { name: "Search Stellar", exact: true }).filter({ visible: true }),
    network: header.getByRole("button", { name: `Network: Stellar ${EXPLORER_NETWORK.label}`, exact: true }),
    ...(IS_MAINNET ? { currency: header.getByRole("button", { name: "Display currency · USD", exact: true }) } : {}),
  };
  const middle = (box: { y: number; height: number }) => box.y + box.height / 2;
  for (const width of [1440, 1024, 768, 390, 320]) {
    await page.setViewportSize({ width, height: 844 });
    const surface = await live.evaluate(element => getComputedStyle(element).backgroundColor);
    const pill = (await live.boundingBox())!;
    const boxes: Record<string, { x: number; y: number; width: number; height: number }> = {};
    for (const [name, control] of Object.entries(controls)) {
      boxes[name] = (await control.boundingBox())!;
      expect(boxes[name].height, `${name} height at ${width}px`).toBeCloseTo(32, 0);
      expect(await control.evaluate(element => getComputedStyle(element).backgroundColor), `${name} surface at ${width}px`).toBe(surface);
      if (width >= 768) expect(Math.abs(middle(boxes[name]) - middle(pill)), `${name} row at ${width}px`).toBeLessThanOrEqual(1);
    }
    if (width < 768) {
      // Phones: the network stays beside search; the Live pill fills the row below up to the currency menu.
      expect(Math.abs(middle(boxes.network) - middle(boxes.search))).toBeLessThanOrEqual(1);
      expect(middle(boxes.network)).toBeLessThan(pill.y);
      if (boxes.currency) expect(Math.abs(middle(boxes.currency) - middle(pill)), `currency row at ${width}px`).toBeLessThanOrEqual(1);
      const end = boxes.currency ? boxes.currency.x - 8 : width - 16;
      expect(Math.abs(pill.x + pill.width - end), `Live pill reach at ${width}px`).toBeLessThanOrEqual(0.5);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), `overflow at ${width}px`).toBe(0);
  }
});
