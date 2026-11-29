import { expect, test } from "@playwright/test";
import record from "../fixtures/transaction-work-fee-bump.json";
import { installScopedRowFixtures } from "./scoped-row-fixtures";

test("transaction inspection surfaces recorded Soroban evidence from its result metadata", async ({ page }) => {
  await installScopedRowFixtures(page);
  const operation = { id: (BigInt(record.paging_token) + BigInt(1)).toString(),
    type: "invoke_host_function", source_account: record.source_account, transaction_hash: record.hash,
    transaction_successful: true, created_at: record.created_at };
  await page.route(`**/api/horizon/transactions/${record.hash}`, route => route.fulfill({ json: record }));
  await page.route(`**/api/horizon/transactions/${record.hash}/operations?**`, route => route.fulfill({
    json: { _embedded: { records: [operation] }, has_more: false, _links: {} },
  }));
  await page.goto(`/transactions/${record.hash}`);

  const sheet = page.locator("#execution");
  await expect(sheet.getByRole("heading", { name: "Soroban execution" })).toBeVisible({ timeout: 5000 });
  await expect(sheet.getByText("Metadata return value", { exact: true })).toHaveCount(0);
  await sheet.getByRole("button", { name: "Inspect execution" }).click();
  await expect(sheet.getByText("Transaction metadata v4", { exact: true })).toBeVisible();
  await expect(sheet.getByText("Metadata return value", { exact: true })).toBeVisible();
  await expect(sheet.getByText("1013924", { exact: true })).toBeVisible();
  await sheet.getByText("Recorded calls", { exact: true }).click();
  await expect(sheet.getByText("work()", { exact: true })).toBeVisible();
  await sheet.getByText("Diagnostic events (21)", { exact: true }).click();
  await expect(sheet.getByText("Diagnostic 1", { exact: true })).toBeVisible();
  await sheet.getByText("Transaction events (2)", { exact: true }).click();
  await expect(sheet.getByText("Before all transaction operations")).toBeVisible();
  await expect(page.getByTitle("txFeeBumpInnerSuccess")).toHaveText("Operations committed");
  const technical = page.locator("#technical");
  await technical.getByRole("tab", { name: "Result", exact: true }).click();
  await expect(technical.getByLabel("result raw XDR")).toHaveText(record.result_xdr);
  await expect(technical.getByLabel("result decoded XDR")).toHaveCount(0);
  await technical.getByRole("radio", { name: "Decoded", exact: true }).click();
  await expect(technical.getByLabel("result decoded XDR")).toContainText("innerResultPair");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
});
