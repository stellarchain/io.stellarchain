import { expect, test, type Page } from "@playwright/test";
import { installScopedRowFixtures, scopedRowIds } from "./scoped-row-fixtures";

async function ledgerFixtures(page: Page) {
  await installScopedRowFixtures(page);
  const ledgers = [831, 0, null, 1200].map((used, index) => ({
    id: String(index + 1).padStart(64, "a"), hash: String(index + 1).padStart(64, "a"),
    sequence: 65361580 - index, paging_token: String(65361580 - index),
    closed_at: new Date(Date.parse("2026-11-14T12:00:20Z") - index * 5000).toISOString(),
    successful_transaction_count: 135, failed_transaction_count: 349,
    operation_count: 265, tx_set_operation_count: used, max_tx_set_size: 1000,
    protocol_version: 29, base_fee_in_stroops: 100, base_reserve_in_stroops: 5000000,
    _links: {},
  }));
  await page.route("**/api/orion/ledgers?**", async route => {
    if (route.request().headers().accept?.includes("text/event-stream")) return route.fallback();
    return route.fulfill({ json: { _embedded: { records: ledgers }, has_more: false, _links: {} } });
  });
  return ledgers;
}

test("ledgers open on Overview and preserve explicit record links", async ({ page }) => {
  await ledgerFixtures(page);
  await page.goto("/ledgers");
  const overview = page.getByRole("tab", { name: "Overview", exact: true });
  const records = page.getByRole("tab", { name: "Records", exact: true });
  await expect(overview).toHaveAttribute("aria-selected", "true", { timeout: 3000 });
  await expect(page.getByRole("heading", { name: "Fees", exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "Open ledgers", exact: true })).toHaveAttribute("href", "/ledgers?view=records");

  await records.click();
  await expect(page).toHaveURL("/ledgers?view=records");
  await page.reload();
  await expect(records).toHaveAttribute("aria-selected", "true");
  await expect(page.locator('[data-slot="ledger-activity-row"]')).toHaveCount(4);

  await overview.click();
  await expect(page).toHaveURL("/ledgers");
  await expect(overview).toHaveAttribute("aria-selected", "true");
});

test("reported transaction-set capacity stays distinct from applied operations", async ({ page }) => {
  await ledgerFixtures(page);
  await page.goto("/ledgers?view=records");
  const bar = page.getByRole("progressbar", { name: "Capacity for ledger 65,361,580", exact: true });
  await expect(bar).toHaveAttribute("aria-valuenow", "83.1");
  await expect(bar).toHaveAttribute("aria-valuetext", /831 of 1,000 operations/);
  await expect(page.getByRole("progressbar", { name: "Latest ledger capacity", exact: true })).toHaveAttribute("aria-valuenow", "83.1");
  await expect(page.getByRole("progressbar", { name: "Capacity for ledger 65,361,579", exact: true })).toHaveAttribute("aria-valuenow", "0");
  const rows = page.locator('[data-slot="ledger-activity-row"]');
  await expect(rows).toHaveCount(4);
  await expect(rows.nth(2).getByRole("progressbar")).toHaveCount(0);
  await expect(rows.nth(2)).toContainText("Unavailable");
  await expect(rows.nth(3).getByRole("progressbar")).toHaveAttribute("aria-valuenow", "100");
  await expect(rows.nth(3)).toContainText("120.0%");
  const preview = rows.first().getByRole("button", { name: "Preview ledger 65,361,580" });
  await preview.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("region", { name: "Ledger details", exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "Full ledger", exact: true })).toHaveAttribute("href", "/ledgers/65361580");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize()!.width);
});

test("ledger transactions and fees reject foreign membership and recover with verified failed rows", async ({ page }) => {
  const [ledger] = await ledgerFixtures(page);
  await page.clock.install({ time: new Date("2026-11-14T12:01:00Z") });
  const path = `/api/orion/ledgers/${ledger.sequence}`;
  const transaction = (sequence: number, hash: string, successful: boolean, fee_charged: string) => ({
    id: hash, hash, ledger: sequence, successful, fee_charged, operation_count: 1,
    paging_token: String((BigInt(sequence) << BigInt(32)) + BigInt(4096)),
    source_account: scopedRowIds.account, created_at: ledger.closed_at, _links: {},
  });
  const included = transaction(ledger.sequence, "a".repeat(64), true, "100");
  const foreign = transaction(ledger.sequence - 1, "b".repeat(64), false, "900");
  const retained = transaction(ledger.sequence, "c".repeat(64), false, "900");
  let corrected = false;
  const scopes: (string | null)[] = [];
  await page.route(url => url.pathname === path, route => route.fulfill({ json: {
    ...ledger, successful_transaction_count: 1, failed_transaction_count: 1, operation_count: 2,
  } }));
  await page.route(url => url.pathname === path + "/transactions", route => {
    scopes.push(new URL(route.request().url()).searchParams.get("limit"));
    return route.fulfill({ json: { _embedded: { records: corrected ? [retained] : [included, foreign] }, has_more: false } });
  });

  await page.goto(`/ledgers/${ledger.sequence}`);
  const feed = page.getByRole("region", { name: "Included transactions", exact: true });
  const fees = page.getByRole("article", { name: "Fees paid", exact: true });
  const row = (hash: string) => feed.locator(`[data-transaction-hash="${hash}"]`);
  const failure = feed.getByText("The ledger transaction page could not be verified. Please try again.", { exact: true });
  await expect(failure).toBeVisible({ timeout: 3000 });
  await expect(row(foreign.hash)).toHaveCount(0);
  await expect(fees).toContainText("Unavailable from transaction records");
  await expect(fees).not.toContainText("Reconciled");
  // The list and the fee figures read the same pages, 200 to a page: nothing is asked for at another size.
  expect(scopes.length).toBeGreaterThan(0);
  expect([...new Set(scopes)]).toEqual(["200"]);

  corrected = true;
  await feed.getByRole("button", { name: "Try again", exact: true }).press("Enter");
  await expect(row(retained.hash)).toHaveAttribute("data-failed", "true");
  await page.clock.fastForward(61000);
  await expect(fees).toContainText("0.00009");
  await expect(fees).toContainText("1 of 2 transactions");
  await expect(fees).toContainText("Partial");
  await expect(fees).not.toContainText("Reconciled");
});

for (const pageState of ["already loaded", "in flight"] as const) {
test(`a live ledger head keeps rolled-off records above a cursor page that is ${pageState}`, async ({ page }) => {
  const [template] = await ledgerFixtures(page);
  await page.clock.install();
  let newest = template.sequence;
  let emptyHead = false;
  const firstCursor = String(newest - 49);
  const olderRequested = Promise.withResolvers<void>();
  const releaseOlder = Promise.withResolvers<void>();
  if (pageState === "already loaded") releaseOlder.resolve();
  const recordsFrom = (first: number, count: number) => Array.from({ length: count }, (_, index) => {
    const sequence = first - index;
    const hash = sequence.toString(16).padStart(64, "0");
    return { ...template, id: hash, hash, sequence, paging_token: String(sequence),
      closed_at: new Date(Date.parse(template.closed_at) + (sequence - template.sequence) * 5000).toISOString() };
  });
  await page.route(url => url.pathname === "/api/orion/ledgers" && url.searchParams.get("limit") === "50", async route => {
    const cursor = new URL(route.request().url()).searchParams.get("cursor");
    if (cursor) {
      expect(cursor).toBe(firstCursor);
      olderRequested.resolve();
      await releaseOlder.promise;
    }
    const records = cursor ? recordsFrom(Number(cursor) - 1, 5) : emptyHead ? [] : recordsFrom(newest, 50);
    return route.fulfill({ json: { _embedded: { records }, has_more: !cursor } });
  });
  await page.goto("/ledgers?view=records");
  const rows = page.locator('[data-slot="ledger-activity-row"]');
  await expect(rows).toHaveCount(50);
  emptyHead = true;
  await page.clock.fastForward(10_001);
  await expect(page.getByText("Showing the last ledgers loaded. Refresh failed.", { exact: true })).toBeVisible();
  await expect(rows).toHaveCount(50);
  emptyHead = false;
  try {
    await page.locator('[data-slot="infinite-scroll"]').scrollIntoViewIfNeeded();
    await olderRequested.promise;
    if (pageState === "already loaded") await expect(rows).toHaveCount(55);

    newest++;
    await page.clock.fastForward(10_001);
    await expect(rows.first()).toHaveAttribute("data-ledger-sequence", String(newest));
    await expect(rows.nth(50)).toHaveAttribute("data-ledger-sequence", firstCursor, { timeout: 3000 });
  } finally {
    releaseOlder.resolve();
  }
  await expect(rows).toHaveCount(56);
});
}

test("ledger search keeps the observation window and valid zero capacity", async ({ page }) => {
  await ledgerFixtures(page);
  await page.goto("/ledgers?q=65361579");
  await expect(page.locator('[data-slot="ledger-activity-row"]')).toHaveCount(1);
  await expect(page.getByRole("progressbar", { name: "Capacity for ledger 65,361,579", exact: true })).toHaveAttribute("aria-valuenow", "0");
  const snapshot = page.getByRole("region", { name: "Ledger snapshot", exact: true });
  await expect(snapshot).toContainText("65,361,580");
  await expect(snapshot).toContainText("4 loaded ledgers");
  await expect(snapshot).toContainText("5.00s");

  const search = page.getByRole("searchbox", { name: "Search ledgers", exact: true });
  await search.press("Escape");
  await expect(page).toHaveURL("/ledgers?view=records");
  await expect(search).toBeFocused();
  await expect(page.locator('[data-slot="ledger-activity-row"]')).toHaveCount(4);
});

test("invalid fee capacity is unavailable in the ledger overview", async ({ page }) => {
  await ledgerFixtures(page);
  await page.route("**/api/orion/fee_stats", async route => {
    const fees = Object.fromEntries(["min", "max", "mode", "p10", "p20", "p30", "p40", "p50", "p60", "p70", "p80", "p90", "p95", "p99"].map(key => [key, "100"]));
    fees.max = "9007199254740993";
    return route.fulfill({ json: { last_ledger: "65361580", last_ledger_base_fee: "100", ledger_capacity_usage: "invalid", fee_charged: fees, max_fee: fees } });
  });
  await page.goto("/ledgers?view=overview");
  await expect(page.getByRole("heading", { name: "Fees", exact: true })).toBeVisible();
  await expect(page.getByRole("progressbar", { name: "Ledger capacity used", exact: true })).toHaveCount(0);
  await expect(page.getByText("Capacity unavailable", { exact: true })).toBeVisible();
  await expect(page.getByText("9,007,199,254,740,993", { exact: true })).toBeVisible();
  await expect(page.getByRole("main")).not.toContainText("NaN");
});
