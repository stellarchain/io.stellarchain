import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";
import { installScopedRowFixtures } from "./scoped-row-fixtures";

test("a short ledger history page keeps the provider's partial coverage in the view and CSV", async ({ page }) => {
  await installScopedRowFixtures(page);
  await page.route("**/api/horizon/ledgers?**", route => {
    if (new URL(route.request().url()).searchParams.get("limit") !== "50") return route.fallback();
    return route.fulfill({ json: {
      _embedded: { records: [{ id: "f".repeat(64), hash: "f".repeat(64), sequence: 65361580,
        paging_token: "65361580", closed_at: "2026-11-07T23:25:42Z", successful_transaction_count: 99,
        failed_transaction_count: 1, operation_count: 100, base_fee_in_stroops: 100, protocol_version: 23 }] },
      has_more: false,
      as_of: "2026-11-07T23:26:00Z",
      coverage: { complete: false, minimum_ledger: 65361570, valid_through: 65361580,
        source: "hash_verified_archive_and_horizon", missing_ranges: [{ from_ledger: 65361573, to_ledger: 65361574 }] },
    } });
  });
  await page.goto("/ledgers?history=1");
  const summary = page.getByText("Orion reports partial archive coverage", { exact: true });
  await expect(summary).toBeVisible({ timeout: 3000 });
  await summary.click();
  await expect(page.getByText("Reported missing ledgers 65361573–65361574", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Export loaded ledgers as CSV" }).click();
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Download CSV", exact: true }).click(),
  ]);
  const path = await download.path();
  expect(path).not.toBeNull();
  const csv = await readFile(path!, "utf8");
  expect(csv).toContain("# Rows: 1 row. INCOMPLETE: Orion reports partial archive coverage");
  expect(csv).toContain("# Reported missing ledgers 65361573–65361574");
  expect(csv).toContain("# Provider observation 2026-11-07T23:26:00.000Z");
});
