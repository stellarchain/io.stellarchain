import { expect, test } from "@playwright/test";
import { installScopedRowFixtures, scopedRowIds } from "./scoped-row-fixtures";

const { pool, account, transaction } = scopedRowIds;
const otherPool = "b".repeat(64);
const apiPath = `/liquidity_pools/${pool}/operations`;
const activity = `/liquidity-pools/${pool}?tab=activity`;

function operation(id: string) {
  return {
    id, paging_token: id, type: "path_payment_strict_send", type_i: 13,
    source_account: account, from: account, transaction_hash: transaction,
    transaction_successful: true, created_at: "2026-11-07T23:25:42Z",
  };
}

test("Pool Activity retains its verified rows and retries a contradictory pool continuation", async ({ page, baseURL }) => {
  await installScopedRowFixtures(page, { activityOrigin: new URL(baseURL!).origin });
  await page.clock.install();
  const head = operation("281277472639975427");
  const older = { ...operation("281277472639975425"), type: "liquidity_pool_deposit", type_i: 22, liquidity_pool_id: pool };
  const cursors: (string | null)[] = [];
  let corrected = false;
  await page.route(`**/api/horizon${apiPath}?**`, route => {
    const url = new URL(route.request().url());
    const cursor = url.searchParams.get("cursor");
    cursors.push(cursor);
    return route.fulfill({ json: cursor === null ? {
      _embedded: { records: [head] }, has_more: true,
      _links: { next: { href: `${apiPath}?limit=10&order=desc&cursor=${head.id}` } },
    } : {
      _embedded: { records: [corrected ? older : { ...older, liquidity_pool_id: otherPool }] }, has_more: false,
    } });
  });
  await page.goto(activity);
  const view = page.getByRole("region", { name: "Pool operations", exact: true });
  const rows = view.locator('[data-slot="operation-activity-row"]');
  await expect(rows.first()).toHaveAttribute("data-operation-id", head.id);
  await view.locator('[data-slot="infinite-scroll"]').scrollIntoViewIfNeeded();
  await expect(view.getByText(/pool activity page could not be verified/i)).toBeVisible({ timeout: 5000 });
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toHaveAttribute("data-operation-id", head.id);
  expect(cursors).toEqual([null, head.id]);
  corrected = true;
  const retry = view.getByRole("button", { name: "Try again", exact: true });
  await retry.focus();
  await page.keyboard.press("Enter");
  await expect(rows).toHaveCount(2);
  await expect(rows.last()).toHaveAttribute("data-operation-id", older.id);
  expect(cursors).toEqual([null, head.id, head.id]);
});

test("Pool Activity reports a malformed record without losing its route", async ({ page, baseURL }) => {
  await installScopedRowFixtures(page, { activityOrigin: new URL(baseURL!).origin });
  let corrected = false;
  const errors: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.route(`**/api/horizon${apiPath}?**`, route => route.fulfill({
    json: { _embedded: { records: [corrected ? operation("281277472639975425") : null] }, has_more: false },
  }));
  await page.goto(activity);
  const view = page.getByRole("region", { name: "Pool operations", exact: true });
  await expect(view.getByText(/pool activity page could not be verified/i)).toBeVisible({ timeout: 5000 });
  await expect(page.getByRole("tab", { name: "Activity", exact: true })).toHaveAttribute("aria-selected", "true");
  corrected = true;
  await view.getByRole("button", { name: "Try again", exact: true }).click();
  await expect(view.locator('[data-operation-id="281277472639975425"]')).toBeVisible();
  expect(errors).toEqual([]);
});
