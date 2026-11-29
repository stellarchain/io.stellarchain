import { readFile } from "node:fs/promises";
import { expect, test, type Locator } from "@playwright/test";
import { installScopedRowFixtures, scopedRowIds } from "./scoped-row-fixtures";

const account = scopedRowIds.account;
const otherAccount = "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN";
const ledger = scopedRowIds.ledger + 1;
const createdAt = "2026-11-07T23:25:47Z";
const collectionPath = "/transactions?limit=50&order=desc&include_failed=true";
const endpoint = (url: URL) => url.pathname === "/api/horizon/transactions" &&
  url.searchParams.get("limit") === "50" && url.searchParams.get("include_failed") === "true";
const cursorQuery = (cursor: string) => `&cursor=${encodeURIComponent(cursor)}`;
const transactionHashes = (feed: Locator) => feed.locator('[data-slot="transaction-activity-row"]')
  .evaluateAll(items => items.map(item => item.getAttribute("data-transaction-hash")));

function transaction(index: number) {
  const hash = index.toString(16).repeat(64);
  return {
    id: hash, hash, paging_token: String((BigInt(ledger) << BigInt(32)) + (BigInt(index) << BigInt(12))),
    ledger, successful: true, source_account: account, operation_count: 1,
    fee_charged: "9223372036854775807", created_at: createdAt,
    memo_type: "text", memo: "exact, memo",
  };
}

function collection(records: ReturnType<typeof transaction>[], next?: string) {
  return {
    _embedded: { records },
    has_more: next !== undefined,
    ...(next === undefined ? {} : { _links: { next: { href: collectionPath + cursorQuery(next) } } }),
  };
}

test("transaction history only sends a ledger-scoped read for a canonical ledger query", async ({ page }) => {
  await installScopedRowFixtures(page);
  const tx = transaction(5);
  const scopedReads: string[] = [];
  await page.route(endpoint, route => route.fulfill({ json: collection([tx]) }));
  await page.route(/\/api\/horizon\/ledgers\/\d+\/transactions\?/, route => {
    const sequence = new URL(route.request().url()).pathname.split("/").at(-2)!;
    scopedReads.push(sequence);
    return route.fulfill({ json: collection([{ ...tx, ledger: Number(sequence), paging_token: `ledger:${sequence}` }]) });
  });

  for (const [requested, expected] of [["4294967296", null], [`0${ledger}`, null], [String(ledger), ledger], ["4294967295", 4294967295]] as const) {
    await page.goto(`/transactions?history=1&ledger=${requested}`);
    const title = expected === null ? "Transaction history" : `Transactions in ledger ${expected}`;
    const feed = page.getByRole("region", { name: title, exact: true });
    await expect(feed.locator(`[data-transaction-hash="${tx.hash}"]`)).toBeVisible({ timeout: 5000 });
    const breadcrumb = page.getByRole("navigation", { name: "Breadcrumb", exact: true });
    await expect(breadcrumb).toContainText(expected === null ? "History" : `Ledger #${expected.toLocaleString("en-US")}`);
    expect(scopedReads.splice(0)).toEqual(expected === null ? [] : [requested]);
  }
});

test("transaction history rejects a replay across an opaque cursor and exports only accepted bytes", async ({ page }) => {
  await installScopedRowFixtures(page);
  const pin = "starting + archive / cursor";
  const heldCursor = "older + transactions / cursor";
  const held = { ...transaction(5), paging_token: heldCursor };
  const older = transaction(4);
  const replay = { ...held, paging_token: "other token for the same transaction", source_account: otherAccount };
  const reads: (string | null)[] = [];
  const rejected = Promise.withResolvers<void>();
  let corrected = false;
  await page.route(endpoint, async route => {
    const cursor = new URL(route.request().url()).searchParams.get("cursor");
    reads.push(cursor);
    if (cursor === heldCursor && !corrected) await rejected.promise;
    return route.fulfill({ json: cursor === pin ? collection([held], heldCursor) : collection(corrected ? [older] : [replay, older]) });
  });

  try {
    await page.goto(`/transactions?history=1&cursor=${encodeURIComponent(pin)}`);
    const feed = page.getByRole("region", { name: "Transaction history", exact: true });
    const row = (hash: string) => feed.locator(`[data-transaction-hash="${hash}"]`);
    const footer = feed.locator('[data-slot="infinite-scroll"]');
    await expect(row(held.hash)).toHaveCount(1);
    await footer.scrollIntoViewIfNeeded();
    await expect.poll(() => reads).toEqual([pin, heldCursor]);
    rejected.resolve();
    const retry = footer.getByRole("button", { name: "Try again", exact: true });
    await expect(retry.or(row(older.hash))).toBeVisible();
    await expect(retry).toBeVisible({ timeout: 2000 });
    await expect(row(held.hash)).toHaveCount(1);
    await expect(row(older.hash)).toHaveCount(0);

    await feed.getByRole("button", { name: "Export loaded transactions as CSV", exact: true }).click();
    const exportDialog = page.getByRole("dialog", { name: "Export as CSV", exact: true });
    const [download] = await Promise.all([
      page.waitForEvent("download"), exportDialog.getByRole("button", { name: "Download CSV", exact: true }).click(),
    ]);
    const csv = await readFile(await download.path(), "utf8");
    expect(csv.charCodeAt(0)).toBe(0xfeff);
    expect(csv).toContain("# Rows: 1 row. INCOMPLETE:");
    expect(csv.split("\r\n").filter(line => /^[a-f0-9]{64},/.test(line))).toEqual([
      `${held.hash},${ledger},${createdAt},${account},true,1,9223372036854775807,text,"exact, memo"`,
    ]);

    corrected = true;
    await retry.focus();
    await retry.press("Enter");
    await expect(row(older.hash)).toBeVisible();
    await expect(row(held.hash)).toHaveCount(1);
    await expect(feed).toBeFocused();
    expect(reads).toEqual([pin, heldCursor, heldCursor]);
  } finally {
    rejected.resolve();
  }
});

test("active accounts keeps paged counts and focus when an idle head repeats a transaction", async ({ page }) => {
  await installScopedRowFixtures(page);
  await page.clock.install();
  const newest = transaction(5);
  const older = transaction(4);
  const foreign = { ...newest, paging_token: older.paging_token, source_account: otherAccount };
  const reads: (string | null)[] = [];
  const settleOlder = Promise.withResolvers<void>();
  const pendingRetry = Promise.withResolvers<void>();
  let phase = "initial";
  await page.route(endpoint, async route => {
    const cursor = new URL(route.request().url()).searchParams.get("cursor");
    reads.push(cursor);
    if (cursor === newest.paging_token) {
      await settleOlder.promise;
      return route.fulfill({ json: collection([older]) });
    }
    if (phase === "recovered") await pendingRetry.promise;
    return route.fulfill({ json: phase === "rejected" ? collection([newest, foreign]) : collection([newest], newest.paging_token) });
  });

  try {
    await page.goto("/accounts?view=recent");
    const feed = page.getByRole("region", { name: "Recently active accounts", exact: true });
    const source = feed.locator(`a[data-slot="activity-account"][href="/accounts/${account}"]`);
    const wrongSource = feed.locator(`a[data-slot="activity-account"][href="/accounts/${otherAccount}"]`);
    const retry = feed.getByRole("button", { name: "Try again", exact: true });
    const marker = feed.locator('[data-slot="infinite-scroll"]');
    await expect(source).toBeVisible();
    await marker.scrollIntoViewIfNeeded();
    await expect.poll(() => reads).toEqual([null, newest.paging_token]);
    settleOlder.resolve();
    await expect(feed).toContainText("Counts cover 2 loaded transactions.");
    await source.focus();

    phase = "rejected";
    await page.clock.fastForward(11_000);
    await expect.poll(() => reads).toEqual([null, newest.paging_token, null]);
    await expect(retry.or(wrongSource)).toBeVisible();
    await expect(wrongSource).toHaveCount(0, { timeout: 2000 });
    await expect(source).toBeFocused();
    await expect(feed).toContainText("Counts cover 2 loaded transactions.");

    phase = "recovered";
    await retry.focus();
    await retry.press("Enter");
    await expect.poll(() => reads).toEqual([null, newest.paging_token, null, null]);
    await expect(feed).toContainText("Counts cover 2 loaded transactions.");
    pendingRetry.resolve();
    await expect(retry).toHaveCount(0);
    await expect(feed).toContainText("Counts cover 2 loaded transactions.");
    await expect(feed).toBeFocused();
    expect(reads).toEqual([null, newest.paging_token, null, null]);
  } finally {
    settleOlder.resolve();
    pendingRetry.resolve();
  }
});

test("active accounts keeps the accepted source when a live head reassigns a known TOID", async ({ page }) => {
  await installScopedRowFixtures(page);
  await page.clock.install();
  const first = transaction(5);
  const contradiction = { ...transaction(6), paging_token: first.paging_token, source_account: otherAccount };
  let reads = 0;
  await page.route(endpoint, route =>
    route.fulfill({ json: collection([++reads === 2 ? contradiction : first]) }));

  await page.goto("/accounts?view=recent");
  const feed = page.getByRole("region", { name: "Recently active accounts", exact: true });
  const original = feed.locator(`a[data-slot="activity-account"][href="/accounts/${account}"]`);
  const replaced = feed.locator(`a[data-slot="activity-account"][href="/accounts/${otherAccount}"]`);
  await expect(original).toBeVisible();
  await original.focus();
  await page.clock.fastForward(11_000);
  await expect.poll(() => reads).toBe(2);
  const error = feed.getByText("The transaction page contradicts a loaded transaction. Please try again.", { exact: true });
  await expect(error.or(replaced)).toBeVisible();
  await expect(replaced).toHaveCount(0, { timeout: 2000 });
  await expect(error).toBeVisible();
  await expect(original).toBeFocused();

  const retry = feed.getByRole("button", { name: "Try again", exact: true });
  await retry.focus();
  await retry.press("Enter");
  await expect(error).toHaveCount(0);
  await expect(original).toBeVisible();
  await expect(feed).toBeFocused();
  expect(reads).toBe(3);
});

test("transaction history validates a pending continuation against the head that committed while it was in flight", async ({ page }) => {
  await installScopedRowFixtures(page);
  await page.clock.install();
  const first = transaction(5), tail = transaction(4), added = transaction(6), older = transaction(2);
  const replay = { ...added, paging_token: transaction(3).paging_token };
  const settleOlder = Promise.withResolvers<void>();
  const reads: (string | null)[] = [];
  let rotated = false, corrected = false;
  await page.route(endpoint, async route => {
    const cursor = new URL(route.request().url()).searchParams.get("cursor");
    reads.push(cursor);
    if (!cursor) return route.fulfill({ json: collection(rotated ? [added, first, tail] : [first, tail], tail.paging_token) });
    if (!corrected) await settleOlder.promise;
    return route.fulfill({ json: collection(corrected ? [older] : [replay, older]) });
  });

  try {
    await page.goto("/transactions?history=1");
    const feed = page.getByRole("region", { name: "Transaction history", exact: true });
    const rows = () => transactionHashes(feed);
    const marker = feed.locator('[data-slot="infinite-scroll"]');
    await marker.scrollIntoViewIfNeeded();
    await expect.poll(() => reads).toEqual([null, tail.paging_token]);
    await expect.poll(rows).toEqual([first.hash, tail.hash]);

    rotated = true;
    await page.clock.fastForward(11_000);
    await expect.poll(rows).toEqual([added.hash, first.hash, tail.hash]);
    expect(reads).toEqual([null, tail.paging_token, null]);
    settleOlder.resolve();

    const retry = marker.getByRole("button", { name: "Try again", exact: true });
    await expect(retry.or(feed.locator(`[data-transaction-hash="${older.hash}"]`))).toBeVisible();
    await expect(retry).toBeVisible({ timeout: 2000 });
    await expect.poll(rows).toEqual([added.hash, first.hash, tail.hash]);

    corrected = true;
    await retry.focus();
    await retry.press("Enter");
    await expect.poll(rows).toEqual([added.hash, first.hash, tail.hash, older.hash]);
    await expect(feed).toBeFocused();
    expect(reads).toEqual([null, tail.paging_token, null, tail.paging_token]);
  } finally {
    settleOlder.resolve();
  }
});

test("transaction history cannot admit conflicting head and continuation responses released together", async ({ page }) => {
  await installScopedRowFixtures(page);
  await page.clock.install();
  const first = transaction(5), tail = transaction(4), added = transaction(6), older = transaction(2);
  const replay = { ...added, paging_token: transaction(3).paging_token };
  const settle = Promise.withResolvers<void>();
  const reads: (string | null)[] = [];
  await page.route(endpoint, async route => {
    const cursor = new URL(route.request().url()).searchParams.get("cursor");
    reads.push(cursor);
    if (reads.length === 1) return route.fulfill({ json: collection([first, tail], tail.paging_token) });
    await settle.promise;
    return route.fulfill({ json: cursor ? collection([replay, older]) : collection([added, first, tail], tail.paging_token) });
  });

  try {
    await page.goto("/transactions?history=1");
    const feed = page.getByRole("region", { name: "Transaction history", exact: true });
    await feed.locator('[data-slot="infinite-scroll"]').scrollIntoViewIfNeeded();
    await expect.poll(() => reads).toEqual([null, tail.paging_token]);
    await page.clock.fastForward(11_000);
    await expect.poll(() => reads).toEqual([null, tail.paging_token, null]);
    settle.resolve();

    const retry = feed.getByRole("button", { name: "Try again", exact: true });
    const companion = feed.locator(`[data-transaction-hash="${older.hash}"]`);
    await expect(retry.or(companion).first()).toBeVisible();
    await expect(retry).toBeVisible({ timeout: 2000 });
    // Either independently accepted response can arrive first, but they cannot be merged.
    expect([
      [added.hash, first.hash, tail.hash],
      [first.hash, tail.hash, added.hash, older.hash],
    ]).toContainEqual(await transactionHashes(feed));
  } finally {
    settle.resolve();
  }
});

test("transaction history follows the new boundary when a complete refresh widens a short head", async ({ page }) => {
  await installScopedRowFixtures(page);
  await page.clock.install();
  const first = transaction(5), tail = transaction(4), extension = transaction(3), older = transaction(2);
  const stalePage = Promise.withResolvers<void>(), nextPage = Promise.withResolvers<void>();
  const reads: (string | null)[] = [];
  let widened = false;
  await page.route(endpoint, async route => {
    const cursor = new URL(route.request().url()).searchParams.get("cursor");
    reads.push(cursor);
    if (!cursor) return route.fulfill({ json: collection(widened ? [first, tail, extension] : [first, tail], widened ? extension.paging_token : tail.paging_token) });
    if (cursor === tail.paging_token) {
      await stalePage.promise;
      return route.fulfill({ json: collection([extension, older]) });
    }
    await nextPage.promise;
    return route.fulfill({ json: collection([older]) });
  });

  try {
    await page.goto("/transactions?history=1");
    const feed = page.getByRole("region", { name: "Transaction history", exact: true });
    const marker = feed.locator('[data-slot="infinite-scroll"]');
    await marker.scrollIntoViewIfNeeded();
    await expect.poll(() => reads).toEqual([null, tail.paging_token]);
    widened = true;
    await page.clock.fastForward(11_000);
    await expect.poll(() => transactionHashes(feed)).toEqual([first.hash, tail.hash, extension.hash]);

    const retry = feed.getByRole("button", { name: "Try again", exact: true });
    await marker.scrollIntoViewIfNeeded();
    stalePage.resolve();
    await expect.poll(async () => reads.includes(extension.paging_token) || await retry.isVisible()).toBe(true);
    expect(reads).toEqual([null, tail.paging_token, null, extension.paging_token]);
    nextPage.resolve();
    await expect.poll(() => transactionHashes(feed)).toEqual([first.hash, tail.hash, extension.hash, older.hash]);
    await expect(retry).toHaveCount(0);
  } finally {
    stalePage.resolve();
    nextPage.resolve();
  }
});
