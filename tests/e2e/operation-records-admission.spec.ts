import { readFile } from "node:fs/promises";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { installScopedRowFixtures, scopedRowIds } from "./scoped-row-fixtures";

const { account, ledger } = scopedRowIds;
const path = "/api/horizon/operations";
const recordsRoute = "/operations?view=records&spam=show";
const heldCursor = "held + opaque / operations";

function operation(index: number) {
  const id = String((BigInt(ledger + 1) << BigInt(32)) + (BigInt(index) << BigInt(12)) + BigInt(1));
  return {
    id, paging_token: id, type: "bump_sequence", bump_to: "100001",
    source_account: account, transaction_hash: String(index).repeat(64),
    transaction_successful: true, created_at: "2026-11-07T23:25:47Z",
  };
}

const newest = operation(5);
const held = { ...operation(4), paging_token: heldCursor };
const older = operation(3);
const invalid = operation(2);
const pinnedCursor = operation(6).id;
const isPage = (url: URL) => url.pathname === path &&
  url.searchParams.get("limit") === "50" && url.searchParams.get("order") === "desc";
const rowSelector = '[data-slot="operation-activity-row"]';
const ids = (feed: Locator) =>
  feed.locator(rowSelector).evaluateAll(list => list.map(row => row.getAttribute("data-operation-id")));
const pageData = (records: ReturnType<typeof operation>[], more = false) =>
  ({ _embedded: { records }, has_more: more });

async function installOperations(page: Page, baseURL: string) {
  await installScopedRowFixtures(page, { activityOrigin: new URL(baseURL).origin });
  await page.clock.install();
}

test("live Operations rejects a duplicate head before counting its records", async ({ page, baseURL }) => {
  await installOperations(page, baseURL!);
  let corrected = false;
  const requests: (string | null)[] = [];
  await page.route(isPage, route => {
    const url = new URL(route.request().url());
    expect(url.searchParams.get("include_failed")).toBe("true");
    requests.push(url.searchParams.get("cursor"));
    const records = corrected ? [newest] : [newest, { ...newest, paging_token: "another cursor" }];
    return route.fulfill({ json: pageData(records) });
  });
  await page.goto(recordsRoute);
  const feed = page.getByRole("region", { name: "Operations", exact: true });
  const retry = feed.getByRole("button", { name: "Try again", exact: true });
  await expect(retry.or(feed.locator(rowSelector).first())).toBeVisible();
  await expect(feed.locator(rowSelector)).toHaveCount(0, { timeout: 2000 });
  await expect(retry).toBeVisible();
  expect(requests).toEqual([null]);

  corrected = true;
  await retry.click();
  await expect.poll(() => ids(feed)).toEqual([newest.id]);
  await expect(retry).toHaveCount(0);
  expect(requests).toEqual([null, null]);
});

test("live Operations uses the Records head without a separate sixty-row read", async ({ page, baseURL }) => {
  await installOperations(page, baseURL!);
  const limits: (string | null)[] = [];
  page.on("request", request => {
    const url = new URL(request.url());
    if (url.pathname === path) limits.push(url.searchParams.get("limit"));
  });
  await page.route(isPage, route => route.fulfill({ json: pageData([newest]) }));
  await page.goto(recordsRoute);
  const feed = page.getByRole("region", { name: "Operations", exact: true });
  await expect.poll(() => ids(feed)).toEqual([newest.id]);
  await page.clock.runFor(2500);
  expect(limits).toContain("50");
  expect(limits.filter(limit => limit === "60")).toHaveLength(0);
});

test("live Operations retries the held continuation while preserving the rows and keyboard position", async ({ page, baseURL }) => {
  await installOperations(page, baseURL!);
  const requests: (string | null)[] = [];
  const rejectedGate = Promise.withResolvers<void>();
  const responseGate = Promise.withResolvers<void>();
  let corrected = false;
  await page.route(isPage, async route => {
    const cursor = new URL(route.request().url()).searchParams.get("cursor");
    requests.push(cursor);
    if (cursor === null) return route.fulfill({ json: pageData([newest, held], true) });
    expect(cursor).toBe(heldCursor);
    if (corrected) {
      await responseGate.promise;
      return route.fulfill({ json: pageData([older]) });
    }
    // The repeated operation has a different cursor from the held row.
    await rejectedGate.promise;
    return route.fulfill({ json: pageData([{ ...held, paging_token: "repeated operation cursor" }, invalid]) });
  });
  try {
    await page.goto(recordsRoute);
    const feed = page.getByRole("region", { name: "Operations", exact: true });
    const retry = feed.getByRole("button", { name: "Try again", exact: true });
    const sentinel = feed.locator('[data-slot="infinite-scroll"]');
    await sentinel.scrollIntoViewIfNeeded();
    await expect.poll(() => requests).toEqual([null, heldCursor]);
    rejectedGate.resolve();
    await expect(retry.or(feed.locator(`[data-operation-id="${invalid.id}"]`))).toBeVisible();
    expect(await ids(feed)).toEqual([newest.id, held.id]);
    await expect(retry).toBeVisible();

    corrected = true;
    await retry.focus();
    const retryNode = await retry.elementHandle();
    await page.keyboard.press("Enter");
    await expect.poll(() => requests).toEqual([null, heldCursor, heldCursor]);
    expect(await ids(feed)).toEqual([newest.id, held.id]);
    await expect.poll(() => retryNode!.evaluate(node => node === document.activeElement)).toBe(true);
    responseGate.resolve();
    await expect.poll(() => ids(feed)).toEqual([newest.id, held.id, older.id]);
    await expect(retry).toHaveCount(0);
    await expect(feed).toBeFocused();
    expect(requests).toEqual([null, heldCursor, heldCursor]);
  } finally {
    rejectedGate.resolve();
    responseGate.resolve();
  }
});

test("a disjoint live Operations head waits while a rejected continuation is still in use", async ({ page, baseURL }) => {
  await installOperations(page, baseURL!);
  const latest = [operation(8), operation(7)];
  const requests: (string | null)[] = [];
  let rotated = false;
  let corrected = false;
  await page.route(isPage, route => {
    const cursor = new URL(route.request().url()).searchParams.get("cursor");
    requests.push(cursor);
    if (cursor === null) {
      return route.fulfill({ json: rotated ? pageData(latest) : pageData([newest, held], true) });
    }
    expect(cursor).toBe(heldCursor);
    return route.fulfill({ json: pageData(corrected ? [older] : [{ ...held, paging_token: "repeated operation cursor" }]) });
  });

  await page.goto(recordsRoute);
  const feed = page.getByRole("region", { name: "Operations", exact: true });
  await feed.locator('[data-slot="infinite-scroll"]').scrollIntoViewIfNeeded();
  const retry = feed.getByRole("button", { name: "Try again", exact: true });
  await expect(retry).toBeVisible();
  await retry.focus();
  const retryNode = await retry.elementHandle();
  expect(requests).toEqual([null, heldCursor]);

  rotated = true;
  await page.clock.fastForward(10_001);
  await expect.poll(() => requests).toEqual([null, heldCursor, null]);
  const showLatest = page.getByRole("button", { name: /^Show latest/ });
  await expect(showLatest.or(feed.locator(`[data-operation-id="${latest[0].id}"]`))).toBeVisible();
  expect(await ids(feed)).toEqual([newest.id, held.id]);
  await expect.poll(() => retryNode!.evaluate(node => node === document.activeElement)).toBe(true);

  corrected = true;
  await page.keyboard.press("Enter");
  await expect.poll(() => ids(feed)).toEqual([newest.id, held.id, older.id]);
  expect(requests).toEqual([null, heldCursor, null, heldCursor]);
  await showLatest.click();
  await expect.poll(() => ids(feed)).toEqual(latest.map(row => row.id));
  await expect(showLatest).toHaveCount(0);
});

test("live Operations keeps a loaded operation's parent when a head refresh contradicts it", async ({ page, baseURL }) => {
  await installOperations(page, baseURL!);
  const sibling = operation(8);
  const alternateHash = "a".repeat(64);
  const observed = { ...newest, _links: { transaction: { href: `/transactions/${newest.transaction_hash}` } } };
  const inconsistent = {
    ...newest, transaction_hash: alternateHash, _links: { transaction: { href: `/transactions/${alternateHash}` } },
  };
  let reads = 0;
  await page.route(isPage, route => {
    const records = reads++ === 0 ? [observed, held] : [sibling, inconsistent, held];
    return route.fulfill({ json: pageData(records) });
  });

  await page.goto(recordsRoute);
  const feed = page.getByRole("region", { name: "Operations", exact: true });
  const row = feed.locator(`[data-operation-id="${newest.id}"]`);
  await row.getByRole("button", { name: `Bump sequence · operation ${newest.id}`, exact: true }).click();
  const parent = row.locator(`a[href="/transactions/${newest.transaction_hash}"]`);
  const alternateParent = row.locator(`a[href="/transactions/${alternateHash}"]`);
  await expect(parent).toBeVisible();

  await page.clock.fastForward(10_001);
  await expect.poll(() => reads).toBe(2);
  const error = feed.getByText("The operation page contradicts a loaded operation. Please try again.", { exact: true });
  await expect(error.or(alternateParent)).toBeVisible();
  await expect(parent).toBeVisible({ timeout: 2000 });
  await expect(alternateParent).toHaveCount(0);
  expect(await ids(feed)).toEqual([newest.id, held.id]);
  await expect(error).toBeVisible();
});

test("pinned operation history exports accepted rows and coverage when its continuation is rejected", async ({ page, baseURL }) => {
  await installOperations(page, baseURL!);
  const requests: (string | null)[] = [];
  const rejectedGate = Promise.withResolvers<void>();
  const coverage = {
    complete: false, minimum_ledger: ledger - 10, valid_through: ledger + 1,
    missing_ranges: [{ from_ledger: ledger - 9, to_ledger: ledger - 8 }],
  };
  const rejectedCoverage = {
    ...coverage, missing_ranges: [{ from_ledger: ledger - 7, to_ledger: ledger - 6 }],
  };
  await page.route(isPage, async route => {
    const cursor = new URL(route.request().url()).searchParams.get("cursor");
    requests.push(cursor);
    const initial = cursor === pinnedCursor;
    if (!initial) await rejectedGate.promise;
    return route.fulfill({ json: {
      ...pageData(initial ? [held] : [{ ...held, paging_token: "repeated operation cursor" }, invalid], initial),
      coverage: initial ? coverage : rejectedCoverage,
    } });
  });

  try {
    await page.goto(`/operations?history=1&cursor=${pinnedCursor}`);
    const main = page.getByRole("main");
    await main.locator('[data-slot="infinite-scroll"]').scrollIntoViewIfNeeded();
    await expect.poll(() => requests).toEqual([pinnedCursor, heldCursor]);
    rejectedGate.resolve();
    const retry = main.getByRole("button", { name: "Try again", exact: true });
    await expect(retry.or(main.locator(`[data-operation-id="${invalid.id}"]`))).toBeVisible();
    expect.soft(await ids(main)).toEqual([held.id]);
    await expect.soft(retry).toBeVisible({ timeout: 2000 });
    await expect(main.getByText("Orion reports partial archive coverage", { exact: true })).toBeVisible();
    await main.getByRole("button", { name: "Export loaded operations as CSV", exact: true }).click();
    const dialog = page.getByRole("dialog", { name: "Export as CSV", exact: true });
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      dialog.getByRole("button", { name: "Download CSV", exact: true }).click(),
    ]);
    const csv = await readFile(await download.path(), "utf8");
    const rows = csv.replace(/^\uFEFF/, "").split(/\r?\n/).filter(line => line && !line.startsWith("#")).slice(1);
    expect(rows.map(row => row.split(",")[0])).toEqual([held.id]);
    expect(csv).toContain(`from cursor ${pinnedCursor}`);
    expect(csv).toContain(`Reported missing ledgers ${ledger - 9}–${ledger - 8}`);
    expect(csv).not.toContain(`Reported missing ledgers ${ledger - 7}–${ledger - 6}`);
    expect(requests).toEqual([pinnedCursor, heldCursor]);
  } finally {
    rejectedGate.resolve();
  }
});
