import { test, expect } from "@playwright/test";
import { installScopedRowFixtures } from "./scoped-row-fixtures";

test("raw source records expose keyboard scrolling without moving the page", async ({ page }) => {
  await installScopedRowFixtures(page);
  await page.route("**/api/horizon/ledgers/65361580", route => route.fulfill({ json: {
    id: "f".repeat(64), hash: "f".repeat(64), paging_token: "65361580", sequence: 65361580,
    closed_at: "2026-11-07T23:25:42Z", successful_transaction_count: 99,
    failed_transaction_count: 1, operation_count: 100, base_fee_in_stroops: 100,
    base_reserve_in_stroops: 5000000, protocol_version: 23, max_tx_set_size: 1000,
    total_coins: "100000000000.0000000", fee_pool: "1.0000000", _links: {},
    // UI-only payload forces a realistic long raw source record to overflow.
    audit_details: Array.from({ length: 80 }, (_, index) => ({ index, exact: "9007199254740993.0000001" })),
  } }));
  await page.goto("/ledgers/65361580?tab=technical");
  const json = page.getByRole("region", { name: "Ledger source record JSON", exact: true });
  await expect(json).toBeVisible();
  await json.focus();
  await expect(json).toBeFocused();
  const pageScroll = await page.evaluate(() => window.scrollY);
  await page.keyboard.press("PageDown");
  await expect.poll(() => json.evaluate(element => element.scrollTop)).toBeGreaterThan(0);
  expect(await page.evaluate(() => window.scrollY)).toBe(pageScroll);
  await expect(json).toContainText("9007199254740993.0000001");
});

test("shared tables offer a keyboard scroll region only while content overflows", async ({ page }) => {
  await installScopedRowFixtures(page);
  await page.setViewportSize({ width: 1920, height: 1000 });
  await page.goto("/ledgers?view=records");
  const table = page.getByRole("table").first();
  await expect(table).toBeVisible();
  const container = table.locator("..");
  await expect(container).not.toHaveAttribute("tabindex", "0");
  // Model wide source fields without a fixture API or another rendering route.
  await table.evaluate(element => { element.style.minWidth = "2400px"; });
  await expect(container).toHaveAttribute("role", "region");
  await expect(container).toHaveAccessibleName(/scroll area$/);
  await container.focus();
  await expect(container).toBeFocused();
  await page.keyboard.press("ArrowRight");
  await expect.poll(() => container.evaluate(element => element.scrollLeft)).toBeGreaterThan(0);
  expect(await page.evaluate(() => window.scrollX)).toBe(0);
  await table.evaluate(element => { element.style.minWidth = ""; });
  await expect(container).not.toHaveAttribute("tabindex", "0");
});
