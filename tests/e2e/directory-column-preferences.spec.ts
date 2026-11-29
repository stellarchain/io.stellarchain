import { expect, test, type Page } from "@playwright/test";

const assetKey = "stellarchain:asset-columns:v1";
const contractKey = "stellarchain:contract-columns:v1";
const wide = { width: 1440, height: 1000 };
const compact = { width: 390, height: 844 };
const readPreferences = (page: Page, key: string) =>
  page.evaluate(key => JSON.parse(localStorage.getItem(key) ?? "{}"), key);
const chooseColumns = (page: Page) =>
  page.getByRole("button", { name: "Choose table columns", exact: true }).click();
const column = (page: Page, name: string) =>
  page.getByRole("menuitemcheckbox", { name, exact: true });

test.beforeEach(async ({ page }) => {
  await page.route("**/api/**", route => route.fulfill({ json: {
    _embedded: { records: [] }, has_more: false,
  } }));
  await page.setViewportSize(wide);
});

test("changing a compact asset column keeps the explicit desktop choice", async ({ page }) => {
  await page.goto("/assets?view=all");
  await chooseColumns(page);
  await expect(column(page, "#")).toHaveAttribute("aria-checked", "true");
  await column(page, "#").click();
  await expect.poll(() => readPreferences(page, assetKey)).toEqual({ rank: false });

  await page.setViewportSize(compact);
  await chooseColumns(page);
  await expect(column(page, "1D change")).toHaveAttribute("aria-checked", "false");
  await column(page, "1D change").press("Enter");
  await expect.poll(() => readPreferences(page, assetKey)).toEqual({ rank: false, daily: true });

  await page.setViewportSize(wide);
  await chooseColumns(page);
  await expect(column(page, "#")).toHaveAttribute("aria-checked", "false");
});

for (const directory of [
  {
    label: "Asset", path: "/assets?view=all", key: assetKey, pending: "rank", control: "1D change", changed: "daily",
    optional: ["rank", "daily", "change", "trustlines", "supply", "pools", "trend"],
  },
  {
    label: "Contract", path: "/contracts?view=recent", key: contractKey, pending: "type", control: "Deployed ledger", changed: "ledger",
    optional: ["type", "callers", "success", "ledger"],
  },
] as const) {
  test(`${directory.label} column toggles preserve a stored change whose notification is pending`, async ({ page }) => {
    await page.goto(directory.path);
    await chooseColumns(page);
    const toggle = column(page, directory.control);
    await expect(toggle).toHaveAttribute("aria-checked", "true");
    await toggle.evaluate((element, { key, pending }) => {
      // A different tab has written its change before this tab receives the event.
      element.addEventListener("click", () => localStorage.setItem(key, JSON.stringify({ [pending]: false })), {
        capture: true, once: true,
      });
    }, directory);
    await toggle.click();
    await expect.poll(() => readPreferences(page, directory.key)).toEqual({
      [directory.pending]: false, [directory.changed]: false,
    });

    await chooseColumns(page);
    await page.getByRole("button", { name: "Reset", exact: true }).click();
    await expect.poll(() => readPreferences(page, directory.key)).toEqual({});
  });

  test(`${directory.label} columns can reset when all optional columns are explicitly visible`, async ({ page }) => {
    await page.setViewportSize(compact);
    await page.addInitScript(({ key, optional }) => {
      localStorage.setItem(key, JSON.stringify(Object.fromEntries(optional.map(id => [id, true]))));
    }, directory);
    await page.goto(directory.path);
    await chooseColumns(page);
    await expect(page.getByRole("menuitemcheckbox", { checked: true })).toHaveCount(directory.optional.length);

    const reset = page.getByRole("button", { name: "Reset", exact: true });
    await expect(reset).toBeVisible();
    await reset.click();
    await expect.poll(() => readPreferences(page, directory.key)).toEqual({});
    await expect(column(page, directory.control)).toHaveAttribute("aria-checked", "false");
    await expect(reset).toBeVisible();
  });
}
