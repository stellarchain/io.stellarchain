import { expect, test, type Page } from "@playwright/test";
import { installLiveWorker, ledger, LIVE_TRANSACTIONS_PATH, publish, transaction, workerMessages } from "./live-feed-fixtures";
import { emptyDirectory } from "./scoped-row-fixtures";

// Closed ledgers are the clock. A page that shows live transactions reads their newest page once,
// then once after each ledger that carried some; a page that shows none never reads them, and
// nothing streams every transaction on the network.

const head = ledger(65361580);
const tail = ledger(65361578);
// Cursors past 2^53: one apart, so a float would make them the same row.
const older = transaction("1", "9007199254740993", head.sequence);
const newer = transaction("2", "9007199254740994", head.sequence + 2);

async function open(page: Page, path: string) {
  const feed = {
    /** Reads of the newest-transactions page. */
    reads: 0,
    /** Every other request for transactions the page made: there should be none. */
    strays: [] as string[],
    transactions: [older],
    ledgers: [head, tail],
    failing: false,
  };
  await page.route("**/api/orion/**", (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === "/api/orion/transactions") {
      if (url.pathname + url.search !== LIVE_TRANSACTIONS_PATH) feed.strays.push(url.search);
      else if (++feed.reads && feed.failing) return route.fulfill({ status: 503, json: { detail: "Temporarily unavailable" } });
      return route.fulfill({ json: { _embedded: { records: feed.transactions } } });
    }
    const records = url.pathname === "/api/orion/ledgers" ? feed.ledgers : [];
    return route.fulfill({ json: { _embedded: { records }, _links: {} } });
  });
  await page.route("**/api/directory", route => route.fulfill({ json: emptyDirectory }));
  await installLiveWorker(page);
  await page.goto(path);
  await expect(page.locator("html")).toHaveAttribute("data-worker-subscriptions", "1");
  return feed;
}

const listed = (page: Page) =>
  page.getByRole("region", { name: "Latest transactions", exact: true }).locator("[data-transaction-hash]");
const hashes = (page: Page) => listed(page).evaluateAll(rows => rows.map(row => row.getAttribute("data-transaction-hash")));
const ledgerRows = (page: Page) =>
  page.getByRole("region", { name: "Latest ledgers", exact: true }).locator('[data-slot="ledger-activity-row"]');
/** Long enough for a read that was going to happen to have happened. */
const settle = (page: Page) => page.waitForTimeout(1500);

test("a page that shows no live transactions never reads them", async ({ page }) => {
  const feed = await open(page, "/assets");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await publish(page, [ledger(head.sequence + 1)]);
  await settle(page);
  expect(feed.reads).toBe(0);
  expect(feed.strays).toEqual([]);
  // The worker is asked for ledgers, and for nothing else.
  expect(await workerMessages(page)).toEqual([{ type: "subscribe", ledgersCursor: head.paging_token, visible: true }]);
});

test("the overview reads the newest transactions once, then once for each ledger that carried some", async ({ page }) => {
  const feed = await open(page, "/");
  await expect(listed(page)).toHaveCount(1);
  expect(await hashes(page)).toEqual([older.hash]);
  await settle(page);
  expect(feed.reads).toBe(1);

  // A ledger without transactions changes nothing to show.
  await publish(page, [ledger(head.sequence + 1, 0)]);
  await settle(page);
  expect(feed.reads).toBe(1);

  feed.transactions = [newer, older];
  await publish(page, [ledger(head.sequence + 2, 5)]);
  await expect(listed(page)).toHaveCount(2);
  expect(await hashes(page)).toEqual([newer.hash, older.hash]);
  await settle(page);
  expect(feed.reads).toBe(2);
  expect(feed.strays).toEqual([]);
});

test("a failed read of the newest transactions leaves the ledger feed alone, and its retry brings the rows", async ({ page }) => {
  const feed = await open(page, "/");
  await expect(listed(page)).toHaveCount(1);
  feed.failing = true;
  feed.transactions = [newer, older];
  const next = ledger(head.sequence + 2, 5);
  await publish(page, [next]);

  await expect(ledgerRows(page).first()).toHaveAttribute("data-ledger-sequence", next.paging_token);
  await expect.poll(() => feed.reads).toBeGreaterThanOrEqual(2);
  await expect(page.getByRole("alert").filter({ hasText: /Reconnecting|Connection unavailable/ })).toHaveCount(0);
  expect(await hashes(page)).toEqual([older.hash]);

  feed.failing = false;
  await expect(listed(page)).toHaveCount(2, { timeout: 15_000 });
  expect(await hashes(page)).toEqual([newer.hash, older.hash]);
});

test("the list waits for its first page instead of calling the network empty", async ({ page }) => {
  const feed = await open(page, "/assets");
  feed.failing = true;
  await page.goto("/");
  const region = page.getByRole("region", { name: "Latest transactions", exact: true });
  // Ledgers have arrived; the transactions have not.
  await expect(ledgerRows(page)).toHaveCount(2);
  await expect.poll(() => feed.reads).toBeGreaterThanOrEqual(1);
  await expect(region.getByText("No transactions returned")).toHaveCount(0);
  await expect(region.getByRole("status", { name: "Loading transactions" })).toBeVisible();

  // Read, and truly empty: now the list may say so.
  feed.failing = false;
  feed.transactions = [];
  await expect(region.getByText("No transactions returned")).toBeVisible({ timeout: 15_000 });
});

test("reading stops shortly after leaving a page that shows transactions, and a return fills the list again", async ({ page }) => {
  test.slow();
  const feed = await open(page, "/");
  await expect(listed(page)).toHaveCount(1);
  await ledgerRows(page).locator(`a[href="/ledgers/${head.sequence}"]`).first().click();
  await expect(page).toHaveURL(new RegExp(`/ledgers/${head.sequence}$`));
  // Past the few seconds for which a move between two such pages keeps the window.
  await page.waitForTimeout(6500);
  const before = feed.reads;

  feed.transactions = [newer, older];
  feed.ledgers = [ledger(head.sequence + 2, 5), head, tail];
  await publish(page, [ledger(head.sequence + 2, 5)]);
  await settle(page);
  expect(feed.reads).toBe(before);

  await page.goBack();
  await expect(listed(page)).toHaveCount(2);
  expect(await hashes(page)).toEqual([newer.hash, older.hash]);
  expect(feed.reads).toBe(before + 1);
  await expect(page.locator("html")).toHaveAttribute("data-worker-subscriptions", "1");
});

test("search reads the newest transaction while it is open, and only then", async ({ page }) => {
  test.slow();
  const feed = await open(page, "/assets");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await settle(page);
  expect(feed.reads).toBe(0);

  await page.locator("header").first().getByRole("button", { name: /Search Stellar/ }).filter({ visible: true }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await expect(dialog.getByTitle(older.hash)).toBeVisible();
  expect(feed.reads).toBe(1);

  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await page.waitForTimeout(6500);
  await publish(page, [ledger(head.sequence + 2, 5)]);
  await settle(page);
  expect(feed.reads).toBe(1);
});

test("pausing keeps the rows and reads nothing; resuming catches up", async ({ page }) => {
  const feed = await open(page, "/");
  await expect(listed(page)).toHaveCount(1);
  const toggle = page.getByRole("switch", { name: "Live updates", exact: true });
  await toggle.click();
  await expect(toggle).not.toBeChecked();
  const before = feed.reads;

  feed.transactions = [newer, older];
  feed.ledgers = [ledger(head.sequence + 2, 5), head, tail];
  await publish(page, [ledger(head.sequence + 2, 5)]);
  await settle(page);
  expect(feed.reads).toBe(before);
  expect(await hashes(page)).toEqual([older.hash]);

  await toggle.click();
  await expect(toggle).toBeChecked();
  await expect(listed(page)).toHaveCount(2);
  expect(await hashes(page)).toEqual([newer.hash, older.hash]);
});

test("a hidden tab reads nothing, and catches up when it returns", async ({ page }) => {
  const feed = await open(page, "/");
  await expect(listed(page)).toHaveCount(1);
  const setHidden = (hidden: boolean) => page.evaluate(value => {
    Object.defineProperty(document, "hidden", { configurable: true, value });
    document.dispatchEvent(new Event("visibilitychange"));
  }, hidden);
  await setHidden(true);
  const before = feed.reads;
  feed.transactions = [newer, older];
  await publish(page, [ledger(head.sequence + 2, 5)]);
  await settle(page);
  expect(feed.reads).toBe(before);

  await setHidden(false);
  // The worker sends what it holds to a tab that comes back.
  await publish(page, [ledger(head.sequence + 2, 5)]);
  await expect(listed(page)).toHaveCount(2);
  expect(feed.reads).toBe(before + 1);
});
