import { expect, test } from "@playwright/test";
import { installScopedRowFixtures } from "./scoped-row-fixtures";

// Requirements:
// 1. Transactions and Operations open on their records, and their tab row lists Records first.
// 2. The records' address carries no view unless an overview setting stays in it; the overview's
//    always names it.
// 3. Links written before keep their meaning: `view=records` and the filter shorthands open the
//    records; `view=overview`, and an overview link written while it was the default (its
//    settings, no view), open the overview.
// 4. Changing views keeps the page's other state, so each view finds its own again.

const pages = [
  { section: "transactions", title: "Transactions", list: "Transaction records", overview: "Transaction analytics overview" },
  { section: "operations", title: "Operations", list: "Operations", overview: "Operation analytics overview" },
] as const;

for (const { section, title, list, overview } of pages) {
  test(`/${section} opens on its records, listed first, and names only its overview`, async ({ page }) => {
    await installScopedRowFixtures(page);
    await page.goto(`/${section}`);
    const tabs = page.getByRole("tablist", { name: `${title} view`, exact: true });
    await expect(tabs.getByRole("tab")).toHaveText(["Records", "Overview"]);
    await expect(tabs.getByRole("tab", { name: "Records", exact: true })).toHaveAttribute("aria-selected", "true");
    await expect(page.getByRole("region", { name: list, exact: true })).toBeVisible();
    await expect(page).toHaveURL(`/${section}`);

    await tabs.getByRole("tab", { name: "Overview", exact: true }).click();
    await expect(page).toHaveURL(`/${section}?view=overview`);
    await expect(page.getByRole("region", { name: overview, exact: true })).toBeVisible();

    // A period chosen on the overview stays with the page and is there again on return.
    await page.getByRole("radio", { name: "90D", exact: true }).click();
    await expect(page).toHaveURL(`/${section}?view=overview&range=90d`);
    await tabs.getByRole("tab", { name: "Records", exact: true }).click();
    // The kept period would open the overview, so the records are named.
    await expect(page).toHaveURL(`/${section}?view=records&range=90d`);
    await expect(page.getByRole("region", { name: list, exact: true })).toBeVisible();
    await tabs.getByRole("tab", { name: "Overview", exact: true }).click();
    await expect(page).toHaveURL(`/${section}?view=overview&range=90d`);
    await expect(page.getByRole("radio", { name: "90D", exact: true })).toHaveAttribute("aria-checked", "true");
  });
}

for (const [path, selected] of [
  ["/transactions?view=records", "Records"],
  ["/transactions?result=failed", "Records"],
  ["/transactions?view=overview", "Overview"],
  ["/transactions?range=90d", "Overview"],
  ["/operations?family=payments", "Records"],
  ["/operations?view=overview", "Overview"],
  ["/operations?range=90d", "Overview"],
] as const) {
  test(`${path} keeps its meaning`, async ({ page }) => {
    await installScopedRowFixtures(page);
    await page.goto(path);
    await expect(page.getByRole("tab", { name: selected, exact: true })).toHaveAttribute("aria-selected", "true");
    if (path.includes("result=failed"))
      await expect(page.getByRole("radio", { name: /^Failed/ })).toHaveAttribute("aria-checked", "true");
    if (path.includes("range=90d"))
      await expect(page.getByRole("radio", { name: "90D", exact: true })).toHaveAttribute("aria-checked", "true");
    // Opening a link does not rewrite it.
    await expect(page).toHaveURL(path);
  });
}
