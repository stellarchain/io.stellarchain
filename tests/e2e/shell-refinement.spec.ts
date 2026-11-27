import { test, expect } from "@playwright/test";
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
