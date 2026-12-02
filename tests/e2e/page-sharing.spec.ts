import { expect, test } from "@playwright/test";
import { installScopedRowFixtures, scopedRowIds } from "./scoped-row-fixtures";

test.use({ serviceWorkers: "block" });
test.beforeEach(async ({ page }) => {
  await installScopedRowFixtures(page);
});

const shareButton = { name: "Share page", exact: true };
const baseOrigin = (baseURL?: string) =>
  new URL(process.env.NEXT_PUBLIC_EXPLORER_MAINNET_URL || baseURL || "http://localhost:3000").origin;

test("the share menu copies and shares the public tool URL without its input", async ({ page, baseURL, isMobile }) => {
  if (isMobile) await page.setViewportSize({ width: 320, height: 700 });
  await page.addInitScript(() => {
    Object.defineProperties(navigator, {
      canShare: { value: () => true },
      share: { value: async ({ url }: ShareData) => { document.documentElement.dataset.sharedUrl = url; } },
      clipboard: { value: { writeText: async (url: string) => { document.documentElement.dataset.copiedUrl = url; } } },
    });
  });
  const socialRequests: string[] = [];
  await page.route(url => ["x.com", "twitter.com", "www.linkedin.com", "t.me"].includes(url.hostname), route => {
    socialRequests.push(route.request().url());
    return route.abort();
  });
  await page.goto("/tools?tool=address&token=fixture-query#q=fixture-local-input");
  const button = page.getByRole("button", shareButton);
  await button.press("Enter");

  const menu = page.getByRole("dialog", shareButton);
  const url = baseOrigin(baseURL) + "/tools?tool=address";
  await expect(menu.getByRole("textbox", { name: "Share link", exact: true })).toHaveValue(url);
  const bounds = await menu.boundingBox();
  expect(bounds!.x).toBeGreaterThanOrEqual(0);
  expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(page.viewportSize()!.width);
  for (const name of ["X", "LinkedIn", "Telegram"]) {
    const link = menu.getByRole("link", { name: "Share on " + name, exact: true });
    await expect(link).toBeVisible();
    const href = new URL((await link.getAttribute("href"))!);
    expect(href.protocol).toBe("https:");
    expect(href.searchParams.get("url")).toBe(url);
  }
  await menu.getByRole("button", { name: "Copy link", exact: true }).click();
  await expect(page.locator("html")).toHaveAttribute("data-copied-url", url);
  await menu.getByRole("button", { name: "Share via device", exact: true }).click();
  await expect(page.locator("html")).toHaveAttribute("data-shared-url", url);
  expect(socialRequests).toEqual([]);
});

test("the share menu retains an execution frame and selects the link when clipboard access fails", async ({ page, baseURL }) => {
  await page.addInitScript(() => {
    Object.defineProperties(navigator, {
      share: { value: undefined },
      clipboard: { value: { writeText: async () => { throw new DOMException("Test denied clipboard access.", "NotAllowedError"); } } },
    });
  });
  const path = "/transactions/" + scopedRowIds.transaction;
  await page.goto(path + "?tab=execution&frame=1.2&token=fixture-query#fixture-fragment");
  const button = page.getByRole("button", shareButton);
  await button.click();

  const menu = page.getByRole("dialog", shareButton);
  const link = menu.getByRole("textbox", { name: "Share link", exact: true });
  const expected = new URL(path + "?tab=execution&frame=1.2", baseOrigin(baseURL));
  await expect(link).toBeVisible();
  const shown = new URL(await link.inputValue());
  shown.searchParams.sort();
  expected.searchParams.sort();
  expect(shown.href).toBe(expected.href);
  await expect(menu.getByRole("button", { name: "Share via device", exact: true })).toHaveCount(0);

  await menu.getByRole("button", { name: "Copy link", exact: true }).click();
  await expect(link).toBeFocused();
  const selected = await link.evaluate((input: HTMLInputElement) =>
    input.value.slice(input.selectionStart ?? 0, input.selectionEnd ?? 0));
  expect(selected).toBe(await link.inputValue());
  await expect(menu.getByRole("status")).toContainText(/copy/i);
  await page.keyboard.press("Escape");
  await expect(menu).toBeHidden();
  await expect(button).toBeFocused();
});

test("sharing is available on public pages and absent from personal or unknown destinations", async ({ page }) => {
  for (const path of ["/accounts", "/accounts/" + scopedRowIds.account, "/analytics/metrics"]) {
    await page.goto(path);
    await expect(page.getByRole("button", shareButton)).toBeVisible();
  }
  for (const path of ["/watchlist", "/search?q=fixture-query", "/missing-sharing-fixture"]) {
    await page.goto(path);
    await expect(page.getByRole("link", { name: "StellarChain overview", exact: true })).toBeVisible();
    await expect(page.getByRole("button", shareButton)).toHaveCount(0);
  }
});
