import { expect, test } from "@playwright/test";
import { sorobanSettingsFixture } from "../fixtures/soroban-settings";
import { installScopedRowFixtures } from "./scoped-row-fixtures";

test("Soroban limits recover from an invalid snapshot and show exact partial observations", async ({ page }) => {
  await installScopedRowFixtures(page);
  let requests = 0;
  let corrected = false;
  await page.route("**/api/horizon/network/soroban_settings", route => {
    requests++;
    return route.fulfill({ json: corrected ? sorobanSettingsFixture : {
      ...sorobanSettingsFixture,
      snapshot: { ...sorobanSettingsFixture.snapshot, through_ledger: "65740987" },
    } });
  });
  await page.goto("/network");
  const widget = page.getByRole("article", { name: "Soroban limits" });
  await expect(widget.getByText("Soroban settings unavailable.")).toBeVisible();
  const error = page.getByRole("alert").filter({ hasText: "Orion returned inconsistent Soroban settings." });
  await expect(error).toBeVisible();
  corrected = true;
  await error.getByRole("button", { name: "Try again" }).click();
  const instructions = widget.getByRole("listitem").filter({ hasText: "CPU instructions" });
  await expect(instructions.getByTitle("400,000,000 instructions per transaction, 580,000,000 instructions per ledger. Last changed in ledger 65,080,525.")).toBeVisible();
  await expect(widget.getByText("Partial settings")).toBeVisible();
  await expect(widget.getByRole("link", { name: "Ledger 65,740,988" })).toHaveAttribute("href", "/ledgers/65740988");
  await expect(widget.getByText("Preview")).toHaveCount(0);
  expect(requests).toBe(2);
});
