import { expect, test, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { verifyEvidenceBundle } from "../../src/lib/evidence-bundle.mjs";
import record from "../fixtures/transaction-work-fee-bump.json";
import { installScopedRowFixtures } from "./scoped-row-fixtures";

async function serveExecution(page: Page, offset: number) {
  await installScopedRowFixtures(page);
  const idAt = (position: number) => (BigInt(record.paging_token) + BigInt(position)).toString();
  let operationId = idAt(offset);
  const reads: string[] = [];
  await page.route(`**/api/orion/transactions/${record.hash}`, route => route.fulfill({ json: record }));
  await page.route(`**/api/orion/transactions/${record.hash}/operations?**`, route => {
    const { pathname, search } = new URL(route.request().url());
    reads.push(pathname + search);
    const operation = { id: operationId, type: "invoke_host_function", source_account: record.source_account,
      transaction_hash: record.hash, transaction_successful: true, created_at: record.created_at };
    return route.fulfill({ json: { _embedded: { records: [operation] }, has_more: false, _links: {} } });
  });
  return { operationId, reads, serveMatchingOperation: () => { operationId = idAt(1); return operationId; } };
}

test("transaction inspection surfaces recorded Soroban evidence from its result metadata", async ({ page }) => {
  const { operationId } = await serveExecution(page, 1);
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
  await sheet.getByRole("link", { name: /work\(\)/ }).press("Enter");
  await expect(page).toHaveURL(`/transactions/${record.hash}?tab=execution&frame=1`);
  await expect(sheet.getByRole("region", { name: "Call frame 1" })).toBeVisible();
  await sheet.getByText("Diagnostic events (21)", { exact: true }).click();
  await expect(sheet.getByText("Diagnostic 1", { exact: true })).toBeVisible();
  await sheet.getByText("Transaction events (2)", { exact: true }).click();
  await expect(sheet.getByText("Before all transaction operations")).toBeVisible();
  await sheet.getByText("Recorded storage and TTL changes (3)", { exact: true }).click();
  const operationLinks = sheet.getByRole("link", { name: "Operation 1", exact: true });
  await expect(operationLinks).toHaveCount(3);
  await expect(operationLinks.first()).toHaveAttribute("href", `/operations/${operationId}`);
  // The header's outcome carries the result code; the lifecycle says what that meant for the operation.
  await expect(page.getByTitle("txFeeBumpInnerSuccess")).toHaveText("Successful");
  await expect(page.getByRole("article", { name: "Transaction lifecycle", exact: true })).toContainText("1 op committed");
  const technical = page.locator("#technical");
  await technical.getByRole("tab", { name: "Result", exact: true }).click();
  await expect(technical.getByLabel("result raw XDR")).toHaveText(record.result_xdr);
  await expect(technical.getByLabel("result decoded XDR")).toHaveCount(0);
  await technical.getByRole("radio", { name: "Decoded", exact: true }).click();
  await expect(technical.getByLabel("result decoded XDR")).toContainText("innerResultPair");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
});

test("a shared frame opens directly and exposes the recorded arguments and envelope evidence separately", async ({ page }) => {
  await serveExecution(page, 1);
  await page.route(`**/api/orion/transactions/${record.hash}/invocations`, route => route.fulfill({ status: 404, json: { detail: "No indexed trace" } }));
  await page.goto(`/transactions/${record.hash}?tab=execution&frame=1`);
  const sheet = page.locator("#execution");
  const selection = sheet.getByRole("region", { name: "Call frame 1" });
  await expect(selection.getByText("work()", { exact: true })).toBeVisible();
  await expect(selection.getByText("Argument 3", { exact: true })).toBeVisible();
  await expect(selection.getByText("1497216", { exact: true })).toBeVisible();
  await expect(selection.getByText("Frame return value", { exact: true })).toBeVisible();
  await expect(selection.getByText("40", { exact: true })).toBeVisible();
  await expect(sheet.getByText("Authorization in the transaction envelope", { exact: true })).toBeVisible();
  await expect(sheet.getByText("The matching envelope contains no Soroban authorization entries.", { exact: true })).toBeVisible();
  await expect(sheet.getByRole("link", { name: /work\(\)/ }).first()).toHaveAttribute("aria-current", "true");
  await expect(sheet.getByRole("link", { name: /work\(\)/ }).first()).toHaveAttribute("href", `/transactions/${record.hash}?tab=execution&frame=1`);
  await expect(page.locator("#operations [data-operation-id]").first()).toBeAttached();
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download evidence" }).click();
  const bundle = await verifyEvidenceBundle(await readFile(await (await download).path(), "utf8"));
  expect(bundle.payload.subject).toBe(record.hash);
  expect(bundle.payload.sections.find(section => section.name === "Execution metadata XDR")).toMatchObject({
    state: "recorded", representation: "xdr", data: record.result_meta_xdr,
  });
});

test("Soroban metadata keeps an operation label when the returned TOID belongs to another transaction", async ({ page }) => {
  const { operationId: wrongParentOperationId, reads, serveMatchingOperation } = await serveExecution(page, 4097);
  await page.goto(`/transactions/${record.hash}`);
  const sheet = page.locator("#execution");
  await sheet.getByRole("button", { name: "Inspect execution" }).click();
  await sheet.getByText("Recorded storage and TTL changes (3)", { exact: true }).click();
  await expect(sheet.getByText("Operation 1", { exact: true })).toHaveCount(3);
  const links = sheet.getByRole("link", { name: "Operation 1", exact: true });
  await expect(links).toHaveCount(0, { timeout: 3000 });

  const operations = page.locator("#operations");
  const retry = operations.getByRole("button", { name: "Try again", exact: true });
  await expect(operations.getByText("The source returned inconsistent transaction operations. Please try again.", { exact: true })).toBeVisible();
  await expect(retry).toBeVisible();
  await expect(operations.locator(`[data-operation-id="${wrongParentOperationId}"]`)).toHaveCount(0);
  const path = `/api/orion/transactions/${record.hash}/operations?limit=200&order=asc&include_failed=true`;
  expect(reads).toEqual([path]);

  const matchingOperationId = serveMatchingOperation();
  await retry.click();
  await expect(operations.locator(`[data-operation-id="${matchingOperationId}"]`)).toHaveCount(1);
  await expect(retry).toHaveCount(0);
  await expect(links).toHaveCount(3);
  for (const link of await links.all()) await expect(link).toHaveAttribute("href", `/operations/${matchingOperationId}`);
  expect(reads).toEqual([path, path]);
});
