import { expect, test } from "@playwright/test";
import { createEvidenceBundle } from "../../src/lib/evidence-bundle.mjs";

const id = "a".repeat(64);

test("the browser verifies an evidence file offline and detects changes", async ({ page }) => {
  const history = `1.${"0".repeat(64)}`;
  const bundle = await createEvidenceBundle({ network: "testnet", history, kind: "transaction", subject: id, sections: [
    { name: "Transaction record", state: "recorded", path: `/transactions/${id}`, representation: "json", data: { feeChargedStroops: "100" } },
    { name: "Execution metadata XDR", state: "unavailable" },
  ] });
  await page.goto("/tools?tool=evidence");
  await page.locator("[data-tool-ready]").waitFor();
  await expect(page.getByRole("button", { name: "Choose evidence file" })).toBeEnabled();
  const input = page.getByLabel("Evidence file", { exact: true });
  const file = (source: string) => ({ name: "stellar-receipt.json", mimeType: "application/json", buffer: Buffer.from(source) });
  const writes: string[] = [];
  page.on("request", request => { if (!["GET", "HEAD"].includes(request.method())) writes.push(request.url()); });
  await input.setInputFiles(file(JSON.stringify(bundle)));
  await expect(page.getByRole("status").filter({ hasText: "File digest matches" })).toBeVisible();
  await expect(page.getByText("History identity recorded in file", { exact: true })).toBeVisible();
  await expect(page.getByText(history, { exact: true })).toBeVisible();
  await expect(page.getByText("Verified history at export", { exact: true })).toHaveCount(0);
  await expect(page.getByText("Core receipt ID", { exact: true })).toBeVisible();
  expect(bundle.receiptId).toBeTruthy();
  await expect(page.getByText(bundle.receiptId!, { exact: true })).toBeVisible();
  const coverage = page.getByRole("list", { name: "Evidence coverage" });
  await expect(coverage).toContainText("Execution metadata XDR");
  await expect(coverage).toContainText(bundle.attachments![0].sha256);
  await input.setInputFiles(file(JSON.stringify(bundle).replace("100", "101")));
  await expect(page.getByRole("alert").filter({ hasText: "File verification failed" })).toContainText("digest does not match");
  expect(writes).toEqual([]);
});
