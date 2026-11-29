import { test, expect } from "@playwright/test";
import { mkdir } from "node:fs/promises";
import { emptyDirectory, installScopedRowFixtures } from "./scoped-row-fixtures";

const account = "GB3FQB7JYQ37PVYL3DE7ZWYMQCDXZFQBLA23HHJOYA3MIOHCSLT3BCYY";
const accountRecord = {
  id: account, account_id: account, sequence: "1", subentry_count: 0,
  thresholds: { low_threshold: 0, med_threshold: 0, high_threshold: 0 },
  flags: {}, signers: [], data: {}, num_sponsoring: 0, num_sponsored: 0,
  balances: [{ asset_type: "native", balance: "100.0000000", buying_liabilities: "0.0000000", selling_liabilities: "0.0000000" }],
};

const snapshotRequest = (url: URL) =>
  url.pathname === "/api/horizon/ledgers" &&
  url.searchParams.get("limit") === "60" &&
  url.searchParams.get("order") === "desc";

test("concurrent rate limits share one dismissible notice and one coordinated retry", async ({ page }, info) => {
  const requests = new Map<string, number>();
  let snapshotRequests = 0;
  const errors: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.route("**/api/directory", route => route.fulfill({ json: emptyDirectory }));
  await page.route("**/api/horizon/**", route => {
    const url = new URL(route.request().url());
    if (snapshotRequest(url)) snapshotRequests++;
    const path = url.pathname;
    if (path === `/api/horizon/accounts/${account}`)
      return route.fulfill({ json: accountRecord });
    requests.set(path, (requests.get(path) ?? 0) + 1);
    return route.fulfill({ status: 429, headers: { "retry-after": "2" }, json: { title: "Too many requests" } });
  });
  await page.goto(`/accounts/${account}?activity_chart=bars&activity_range=30`);
  const dialog = page.getByRole("dialog", { name: "Updates temporarily paused" });
  await expect(dialog).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(1);
  await expect(page.getByText("Data unavailable", { exact: true })).toHaveCount(0);
  await expect(page.getByText("Activity unavailable", { exact: true })).toHaveCount(0);
  await expect(page.getByText("Value unavailable", { exact: true })).toHaveCount(0);
  await expect(dialog.getByRole("button", { name: /^Retry in/ })).toBeDisabled();
  await mkdir("docs/screenshots", { recursive: true });
  await page.screenshot({ path: `docs/screenshots/rate-limit-modal-${info.project.name}.png` });

  await dialog.getByRole("button", { name: "Keep browsing" }).click();
  await expect(dialog).not.toBeVisible();
  const notice = page.locator('[data-slot="rate-limit-notice"]');
  await expect(notice).toHaveCount(1);
  await expect(page.getByRole("heading", { name: `Account ${account}`, exact: true })).toBeVisible();
  const payments = page.getByRole("tab", { name: "Payments", exact: true });
  if (await payments.count()) await payments.click();
  else {
    await page.getByRole("button", { name: "More account sections" }).click();
    await page.getByRole("menuitem", { name: "Payments", exact: true }).click();
  }
  await expect.poll(() => requests.get(`/api/horizon/accounts/${account}/payments`) ?? 0).toBeGreaterThan(0);
  await expect(dialog).not.toBeVisible();
  await notice.getByRole("button", { name: "View notice" }).click();
  await expect(dialog).toBeVisible();
  const paths = ["activity", "value-history", "payments"].map(resource => `/api/horizon/accounts/${account}/${resource}`);
  const before = paths.map(path => requests.get(path) ?? 0);
  await expect(dialog.getByRole("button", { name: "Try again", exact: true })).toBeEnabled();
  expect(snapshotRequests).toBe(1);
  await dialog.getByRole("button", { name: "Try again", exact: true }).click();
  await expect.poll(() => snapshotRequests).toBe(2);
  await expect.poll(() => requests.get(paths[2]) ?? 0).toBeGreaterThan(before[2]);
  // Inactive Activity readers remain stopped while Payments owns the workspace.
  expect(paths.slice(0, 2).map(path => requests.get(path) ?? 0)).toEqual(before.slice(0, 2));
  await expect(dialog).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(1);
  await dialog.getByRole("button", { name: "Keep browsing" }).click();
  await page.getByRole("tab", { name: "Activity", exact: true }).click();
  for (const [index, path] of paths.slice(0, 2).entries())
    await expect.poll(() => requests.get(path) ?? 0).toBeGreaterThan(before[index]);
  expect(errors).toEqual([]);
});

test("SDK-only rate limits use the relay cooldown without a duplicate inline warning", async ({ page }) => {
  await installScopedRowFixtures(page);
  await page.route(snapshotRequest, (route) => route.fulfill({
    status: 429,
    headers: { "Retry-After": "17" },
    json: { detail: "The response cache is cooling down." },
  }));
  await page.goto("/network");
  const dialog = page.getByRole("dialog", { name: "Updates temporarily paused" });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole("button", { name: /^Retry in 1[4-8]s$/ })).toBeDisabled();
  await expect(page.getByText("Connection unavailable", { exact: true })).toHaveCount(0);
  await Promise.all([
    expect(page.waitForRequest((request) => snapshotRequest(new URL(request.url())), { timeout: 1000 }))
      .rejects.toThrow("Timeout"),
    page.evaluate(() => {
      document.dispatchEvent(new Event("visibilitychange"));
      window.dispatchEvent(new Event("online"));
      window.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true }));
    }),
  ]);
});

test("an unavailable optional SDK fee sample leaves successful network records visible", async ({ page }) => {
  await installScopedRowFixtures(page);
  await page.route((url) => url.pathname === "/api/horizon/fee_stats", (route) => route.fulfill({
    status: 429,
    headers: { "Retry-After": "17" },
    json: { detail: "The optional fee sample is cooling down." },
  }));
  await page.goto("/");
  const ledgers = page.getByRole("region", { name: "Latest ledgers", exact: true });
  await expect(ledgers.getByRole("link", { name: /^Open ledger / }).first()).toBeVisible();
  await expect(page.getByRole("dialog", { name: "Updates temporarily paused" })).toHaveCount(0);
});

test("unrelated request failures remain inline", async ({ page }) => {
  await page.route("**/api/horizon/**", route => route.fulfill({ status: 503, json: { title: "Service unavailable" } }));
  await page.goto(`/accounts/${account}`);
  await expect(page.getByText("Data unavailable", { exact: true })).toBeVisible();
  await expect(page.getByRole("dialog", { name: "Updates temporarily paused" })).toHaveCount(0);
});
