import { expect, test } from "@playwright/test";
import { installScopedRowFixtures, scopedRowIds } from "./scoped-row-fixtures";

function joinedOperation(order: number) {
  const ledger = scopedRowIds.ledger;
  const parent = (BigInt(ledger) << BigInt(32)) + (BigInt(order) << BigInt(12));
  const id = (parent + BigInt(1)).toString(), hash = order.toString(16).padStart(64, "0");
  const source_account = scopedRowIds.account, created_at = "2026-11-07T23:25:42Z";
  return {
    id, paging_token: id, type: "bump_sequence", bump_to: "100001", source_account, created_at,
    transaction_hash: hash, transaction_successful: true,
    transaction: {
      id: hash, hash, ledger, paging_token: parent.toString(), source_account, created_at,
      operation_count: 1, successful: true,
    },
  };
}

const records = (first: number) => Array.from({ length: 25 }, (_, offset) => joinedOperation(first - offset));
const initial = records(100), older = records(75), latest = records(130), subsequent = records(160);

test("transaction Records keeps its paged snapshot until Show latest", async ({ page, baseURL }) => {
  await installScopedRowFixtures(page, { activityOrigin: new URL(baseURL!).origin });
  await page.clock.install();
  let head = initial;
  const requests: (string | null)[] = [], cursor = initial.at(-1)!.paging_token;
  const releaseOlder = Promise.withResolvers<void>();
  await page.route(url => url.pathname === "/api/horizon/operations" && url.searchParams.get("join") === "transactions", async route => {
    const position = new URL(route.request().url()).searchParams.get("cursor");
    requests.push(position);
    if (position) {
      expect(position).toBe(cursor);
      await releaseOlder.promise;
    }
    return route.fulfill({ json: { _embedded: { records: position ? older : head }, has_more: !position && head === initial } });
  });
  await page.goto("/transactions?view=records");
  const feed = page.getByRole("region", { name: "Transaction records", exact: true });
  const rows = feed.locator('[data-slot="transaction-activity-row"]');
  const row = (hash: string) => rows.filter({ has: page.locator(`a[href="/transactions/${hash}"]`) });
  const showLatest = feed.getByRole("button", { name: "Show latest", exact: true });
  await expect(rows).toHaveCount(25);
  await expect(row(initial[0].transaction_hash)).toHaveCount(1);
  await feed.locator('[data-slot="infinite-scroll"]').scrollIntoViewIfNeeded();
  await expect(showLatest).toBeVisible();
  await expect.poll(() => requests).toEqual([null, cursor]);
  head = latest;
  try {
    await page.clock.runFor(11_000);
    expect(requests).toEqual([null, cursor]);
    await expect(row(initial[0].transaction_hash)).toHaveCount(1);
  } finally {
    releaseOlder.resolve();
  }
  await expect(rows).toHaveCount(50);
  await expect(row(older.at(-1)!.transaction_hash)).toHaveCount(1);
  await expect(feed.getByText("Browsing a snapshot.", { exact: false })).toBeVisible();
  await page.clock.runFor(11_000);
  expect(requests).toEqual([null, cursor]);
  await expect(rows).toHaveCount(50);

  await showLatest.focus();
  await page.keyboard.press("Enter");
  await expect(row(latest[0].transaction_hash)).toHaveCount(1);
  await expect(rows).toHaveCount(25);
  expect(requests).toEqual([null, cursor, null]);
  await expect(showLatest).toHaveCount(0);

  head = subsequent;
  await page.clock.runFor(11_000);
  await expect(row(subsequent[0].transaction_hash)).toHaveCount(1);
  expect(requests).toEqual([null, cursor, null, null]);
});

test("transaction Records rejects a foreign application position and retries the head", async ({ page, baseURL }) => {
  await installScopedRowFixtures(page, { activityOrigin: new URL(baseURL!).origin });
  await page.clock.install();
  const own = { ...joinedOperation(100), type: "payment", asset_type: "native", amount: "12.5000001" };
  const other = joinedOperation(99);
  const disputed = { ...own, id: other.id, paging_token: other.paging_token, amount: "765.4321000" };
  const requests: (string | null)[] = [];
  let corrected = false;
  await page.route(url => url.pathname === "/api/horizon/operations" && url.searchParams.get("join") === "transactions", route => {
    requests.push(new URL(route.request().url()).searchParams.get("cursor"));
    return route.fulfill({ json: { _embedded: { records: [corrected ? own : disputed] }, has_more: false } });
  });
  await page.goto("/transactions?view=records");
  const feed = page.getByRole("region", { name: "Transaction records", exact: true });
  const row = feed.locator('[data-slot="transaction-activity-row"]').filter({ has: page.locator(`a[href="/transactions/${own.transaction_hash}"]`) });
  const retry = feed.getByRole("button", { name: "Try again", exact: true });
  await expect(retry.or(row)).toBeVisible();
  // Let the streamed page hydrate before pausing the browser clock.
  await page.clock.pauseAt(await page.evaluate(() => Date.now() + 1000));
  await expect(row).toHaveCount(0, { timeout: 1000 });
  expect(requests).toEqual([null]);
  corrected = true;
  await retry.click();
  await expect(row).toContainText("12.5000001");
  await expect(retry).toHaveCount(0);
  expect(requests).toEqual([null, null]);
});

test("transaction Records rejects newer operations on an older continuation and retries the same cursor", async ({ page, baseURL }) => {
  await installScopedRowFixtures(page, { activityOrigin: new URL(baseURL!).origin });
  await page.clock.install();
  const requests: (string | null)[] = [], cursor = initial.at(-1)!.paging_token;
  let corrected = false;
  await page.route(url => url.pathname === "/api/horizon/operations" && url.searchParams.get("join") === "transactions", route => {
    const position = new URL(route.request().url()).searchParams.get("cursor");
    requests.push(position);
    const rows = position === null ? initial : corrected ? older : latest;
    return route.fulfill({ json: { _embedded: { records: rows }, has_more: position === null } });
  });

  await page.goto("/transactions?view=records");
  const feed = page.getByRole("region", { name: "Transaction records", exact: true });
  const rows = feed.locator('[data-slot="transaction-activity-row"]');
  const row = (hash: string) => rows.filter({ has: page.locator(`a[href="/transactions/${hash}"]`) });
  const disputed = row(latest[0].transaction_hash);
  const retry = feed.getByRole("button", { name: "Try again", exact: true });
  await expect(rows).toHaveCount(25);
  await page.clock.pauseAt(await page.evaluate(() => Date.now() + 1000));
  await feed.locator('[data-slot="infinite-scroll"]').scrollIntoViewIfNeeded();
  await expect(retry.or(disputed).first()).toBeVisible();
  await expect(disputed).toHaveCount(0, { timeout: 1000 });
  await expect(retry).toBeVisible();
  await expect(rows).toHaveCount(25);
  await expect(row(initial[0].transaction_hash)).toHaveCount(1);
  expect(requests).toEqual([null, cursor]);

  corrected = true;
  await retry.click();
  await expect(rows).toHaveCount(50);
  await expect(row(initial[0].transaction_hash)).toHaveCount(1);
  await expect(row(older.at(-1)!.transaction_hash)).toHaveCount(1);
  await expect(disputed).toHaveCount(0);
  await expect(retry).toHaveCount(0);
  expect(requests).toEqual([null, cursor, cursor]);
});

test("transaction Records retries conflicting parent metadata across a page boundary", async ({ page, baseURL }) => {
  await installScopedRowFixtures(page, { activityOrigin: new URL(baseURL!).origin });
  await page.clock.install();
  const base = initial.at(-1)!;
  const edge = { ...base, transaction: { ...base.transaction, operation_count: 2 } };
  const cursor = (BigInt(edge.id) + BigInt(1)).toString();
  const head = [...initial.slice(0, -1), { ...edge, id: cursor, paging_token: cursor }];
  const disputed = { ...edge, transaction: { ...edge.transaction, created_at: "2026-11-07T23:25:43Z" } };
  const requests: (string | null)[] = [];
  let corrected = false;
  await page.route(url => url.pathname === "/api/horizon/operations" && url.searchParams.get("join") === "transactions", route => {
    const position = new URL(route.request().url()).searchParams.get("cursor");
    requests.push(position);
    const rows = position === null ? head : [corrected ? edge : disputed, older[0]];
    return route.fulfill({ json: { _embedded: { records: rows }, has_more: position === null } });
  });

  await page.goto("/transactions?view=records");
  const feed = page.getByRole("region", { name: "Transaction records", exact: true });
  const rows = feed.locator('[data-slot="transaction-activity-row"]');
  const row = (hash: string) => rows.filter({ has: page.locator(`a[href="/transactions/${hash}"]`) });
  const retry = feed.getByRole("button", { name: "Try again", exact: true });
  const boundary = feed.getByText("1 boundary transaction awaits remaining operations.", { exact: false });
  await expect(rows).toHaveCount(24);
  await expect(boundary).toBeVisible();
  await page.clock.pauseAt(await page.evaluate(() => Date.now() + 1000));
  await feed.locator('[data-slot="infinite-scroll"]').scrollIntoViewIfNeeded();
  await expect(retry.or(row(older[0].transaction_hash))).toBeVisible();
  await expect(retry).toBeVisible({ timeout: 1000 });
  await expect(rows).toHaveCount(24);
  await expect(row(head[0].transaction_hash)).toHaveCount(1);
  await expect(row(edge.transaction_hash)).toHaveCount(0);
  expect(requests).toEqual([null, cursor]);

  corrected = true;
  await retry.click();
  await expect(rows).toHaveCount(26);
  await expect(row(edge.transaction_hash)).toHaveCount(1);
  await expect(row(older[0].transaction_hash)).toHaveCount(1);
  await expect(boundary).toHaveCount(0);
  await expect(retry).toHaveCount(0);
  expect(requests).toEqual([null, cursor, cursor]);
});

for (const contradiction of ["a contradictory outcome", "a foreign explicit parent ID"] as const) {
  test(`transaction Records retries a head with ${contradiction}`, async ({ page, baseURL }) => {
    await installScopedRowFixtures(page, { activityOrigin: new URL(baseURL!).origin });
    await page.clock.install();
    const own = { ...joinedOperation(100), type: "payment", asset_type: "native", amount: "12.5000001" };
    const disputed = contradiction === "a contradictory outcome"
      ? { ...own, transaction_successful: false }
      : { ...own, transaction: { ...own.transaction, id: "f".repeat(64) } };
    const requests: (string | null)[] = [];
    let corrected = false;
    await page.route(url => url.pathname === "/api/horizon/operations" && url.searchParams.get("join") === "transactions", route => {
      requests.push(new URL(route.request().url()).searchParams.get("cursor"));
      return route.fulfill({ json: { _embedded: { records: [corrected ? own : disputed] }, has_more: false } });
    });

    await page.goto("/transactions?view=records");
    const feed = page.getByRole("region", { name: "Transaction records", exact: true });
    const row = feed.locator('[data-slot="transaction-activity-row"]').filter({ has: page.locator(`a[href="/transactions/${own.transaction_hash}"]`) });
    const retry = feed.getByRole("button", { name: "Try again", exact: true });
    const boundary = feed.getByText("Transaction details are incomplete", { exact: true });
    await expect(retry.or(row).or(boundary).first()).toBeVisible();
    await page.clock.pauseAt(await page.evaluate(() => Date.now() + 1000));
    await expect(retry).toBeVisible({ timeout: 1000 });
    await expect(row).toHaveCount(0);
    await expect(boundary).toHaveCount(0);
    expect(requests).toEqual([null]);

    corrected = true;
    await retry.click();
    await expect(row).toContainText("12.5000001");
    await expect(retry).toHaveCount(0);
    expect(requests).toEqual([null, null]);
  });
}
