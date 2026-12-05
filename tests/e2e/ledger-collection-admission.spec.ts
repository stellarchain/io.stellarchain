import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";
import { installScopedRowFixtures, scopedRowIds } from "./scoped-row-fixtures";

const endpoint = (url: URL) => url.pathname === "/api/orion/ledgers" &&
  url.searchParams.get("limit") === "50" && url.searchParams.get("order") === "desc";
const pagePath = "/ledgers?limit=50&order=desc";
const closedAt = "2026-11-07T23:25:42Z";

function ledger(sequence: number, closed_at = closedAt) {
  const hash = sequence.toString(16).padStart(64, "0");
  return {
    id: hash, hash, sequence, paging_token: String(BigInt(sequence) << BigInt(32)), closed_at,
    successful_transaction_count: 99, failed_transaction_count: 1, operation_count: 100,
    base_fee_in_stroops: 100, base_reserve_in_stroops: 5000000, protocol_version: 23,
    tx_set_operation_count: null, max_tx_set_size: 1000,
  };
}

function collection(records: ReturnType<typeof ledger>[], next?: string) {
  return {
    _embedded: { records }, has_more: next !== undefined,
    ...(next === undefined ? {} : { _links: { next: { href: next } } }),
  };
}

test("Ledger Records retries invalid head evidence and preserves a focused accepted row", async ({ page }) => {
  await installScopedRowFixtures(page);
  await page.clock.install();
  const accepted = ledger(scopedRowIds.ledger);
  const newer = ledger(accepted.sequence + 1, "2026-11-07T23:25:47Z");
  const impossible = ledger(4294967296);
  const otherHash = "a".repeat(64);
  const contradiction = { ...accepted, id: otherHash, hash: otherHash };
  const reads: (string | null)[] = [];
  let records = [impossible];
  await page.route(endpoint, route => {
    reads.push(new URL(route.request().url()).searchParams.get("cursor"));
    return route.fulfill({ json: collection(records) });
  });

  await page.goto("/ledgers?view=records");
  const feed = page.getByRole("region", { name: "Finalized ledgers", exact: true });
  const rows = feed.locator('[data-slot="ledger-activity-row"]');
  const retry = feed.getByRole("button", { name: "Try again", exact: true });
  await expect(retry.or(rows.first())).toBeVisible();
  await expect(rows).toHaveCount(0);
  await expect(retry).toBeVisible();
  expect(reads).toEqual([null]);

  records = [accepted];
  await retry.press("Enter");
  await expect(rows).toHaveCount(1);
  const link = rows.getByRole("link", { name: "Open ledger 65,361,580", exact: true });
  await expect(link).toHaveAttribute("title", accepted.hash);
  await expect(rows.first()).toContainText("Unavailable");
  await expect(retry).toHaveCount(0);
  await page.clock.pauseAt(await page.evaluate(() => Date.now() + 1000));
  await link.focus();

  records = [newer, contradiction];
  await page.clock.fastForward(10_001);
  await expect.poll(() => reads).toEqual([null, null, null]);
  await expect(retry.or(rows.nth(1))).toBeVisible();
  await expect(rows).toHaveCount(1);
  await expect(link).toHaveAttribute("title", accepted.hash);
  await expect(link).toBeFocused();
  await expect(retry).toBeVisible();

  records = [newer, accepted];
  await retry.press("Enter");
  await expect(rows).toHaveCount(2);
  await expect(rows.first()).toHaveAttribute("data-ledger-sequence", String(newer.sequence));
  await expect(retry).toHaveCount(0);
  expect(reads).toEqual([null, null, null, null]);
});

test("Ledger History excludes a foreign continuation from export and retries the held cursor", async ({ page }) => {
  await installScopedRowFixtures(page);
  const pin = "ledger + archive / start?";
  const accepted = ledger(scopedRowIds.ledger);
  const older = ledger(accepted.sequence - 1, "2026-11-07T23:25:37Z");
  const heldCursor = accepted.paging_token;
  const reads: (string | null)[] = [];
  let corrected = false;
  const rejectOlder = Promise.withResolvers<void>();
  await page.route(endpoint, async route => {
    const cursor = new URL(route.request().url()).searchParams.get("cursor");
    reads.push(cursor);
    if (cursor === pin) return route.fulfill({ json: collection([accepted], pagePath + "&cursor=" + heldCursor) });
    if (cursor !== heldCursor) return route.fulfill({ json: collection([]) });
    if (!corrected) await rejectOlder.promise;
    return route.fulfill({ json: collection([older],
      corrected ? undefined : "/transactions?limit=50&order=desc&cursor=" + older.paging_token) });
  });

  try {
    await page.goto("/ledgers?history=1&cursor=" + encodeURIComponent(pin));
    const main = page.getByRole("main");
    const acceptedRow = main.locator(`a[href="/ledgers/${accepted.sequence}"]`);
    const olderRow = main.locator(`a[href="/ledgers/${older.sequence}"]`);
    const footer = main.locator('[data-slot="infinite-scroll"]');
    await expect(acceptedRow).toBeVisible();
    await footer.scrollIntoViewIfNeeded();
    await expect.poll(() => reads).toEqual([pin, heldCursor]);
    rejectOlder.resolve();
    const retry = footer.getByRole("button", { name: "Try again", exact: true });
    await expect(retry.or(olderRow)).toBeVisible();
    await expect(olderRow).toHaveCount(0);
    await expect(retry).toBeVisible();

    await main.getByRole("button", { name: "Export loaded ledgers as CSV", exact: true }).click();
    const exportDialog = page.getByRole("dialog", { name: "Export as CSV", exact: true });
    const [download] = await Promise.all([
      page.waitForEvent("download"), exportDialog.getByRole("button", { name: "Download CSV", exact: true }).click(),
    ]);
    const csv = await readFile(await download.path(), "utf8");
    expect(csv.charCodeAt(0)).toBe(0xfeff);
    expect(csv).toContain(`# Filters: from cursor ${pin}`);
    expect(csv).toContain("# Rows: 1 row. INCOMPLETE:");
    expect(csv.split("\r\n").filter(line => /^\d+,/.test(line))).toEqual([
      `${accepted.sequence},${closedAt},99,1,100,100,23,${accepted.hash}`,
    ]);

    await expect(exportDialog).toBeHidden();
    corrected = true;
    await retry.focus();
    await expect(retry).toBeFocused();
    await retry.press("Enter");
    await expect(olderRow).toBeVisible();
    await expect(acceptedRow).toHaveCount(1);
    await expect(retry).toHaveCount(0);
    expect(reads).toEqual([pin, heldCursor, heldCursor]);
  } finally {
    rejectOlder.resolve();
  }
});
