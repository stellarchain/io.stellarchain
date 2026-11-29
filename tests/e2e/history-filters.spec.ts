import { expect, test, type Page } from "@playwright/test";
import { emptyDirectory, installScopedRowFixtures } from "./scoped-row-fixtures";

// Requirements:
// 1. An account's activity hides likely spam by default and says how many it hid and why.
// 2. "By this account" keeps only what the account did; "By others" what others did; the choice is kept in the URL.
// 3. Turning the switch off shows every action, each likely-spam row marked with its rule, and the URL keeps it.
// 4. A claimable balance in an asset the Directory verifies, and a real deposit, are never hidden; a flagged sender always is.
// 5. The Transactions tab filters by who made the transaction and hides spam judged from the account's own actions.
// 6. The Payments tab hides dust, and its board counts only what is left.
// 7. Network-wide operations hide dust and unverified airdrops the same way.
// 8. When everything that matches is likely spam, the list says so and offers to show it.

const ME = "GDUY7J7A33TQWOSOQGDO776GGLM3UQERL4J3SPT56F6YS4ID7MLDERI4";
const FRIEND = "GAKGC35HMNB7A3Q2V5SQU6VJC2JFTZB6I7ZW77SJSMRCOX2ZFBGJOCHH";
const DUSTER = "GCEQUY45QRSYUYHHFM5IAXLINJQ2PCWQ7CRMRO4RCOLTOGHUIRVDDSJG";
const DEPOSITOR = "GDTAOBZRKNGWN7X2EFHCAVPW2TBE6RVZJX3GCH7LRXC7Z3UE27BNPPQB";
const AIRDROPPER = "GCHQT2ROEDVHH6DB3SVWJGHGH2KVD7HW7XTZNHIBSUBSHTVT43O3AVLX";
const SCAMMER = "GDKHHVS4SBVOLDGZNF2CVYW3TM7LRHK3NCVZE22MUEOYMQSMDQD2AVLX";
const USDC_ISSUER = "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN";

const hash = (n: number) => n.toString(16).padStart(4, "0") + "e".repeat(60);
const at = (n: number) => new Date(Date.UTC(2026, 10, 20, 12, 0, 0) - n * 3600000).toISOString().replace(".000", "");
const base = (n: number, source: string, type: string) => ({ id: String(900000 + 100 - n), paging_token: String(900000 + 100 - n), type, source_account: source, transaction_hash: hash(n), transaction_successful: true, created_at: at(n), _links: {} });
const payment = (n: number, from: string, to: string, amount: string) => ({ ...base(n, from, "payment"), from, to, asset_type: "native", amount });
const airdrop = (n: number, source: string, asset: string, amount: string) => ({ ...base(n, source, "create_claimable_balance"), asset, amount, claimants: [{ destination: ME }], sponsor: source });

// Newest first: two actions of the account, four kinds of spam, and two things others did that are real.
const operations = [
  payment(1, ME, FRIEND, "25.0000000"),
  payment(2, DUSTER, ME, "0.0000001"),
  payment(3, DUSTER, ME, "0.0010000"),
  airdrop(4, AIRDROPPER, "AVLX:" + SCAMMER, "0.0091000"),
  airdrop(5, DEPOSITOR, "USDC:" + USDC_ISSUER, "50.0000000"),
  payment(6, DEPOSITOR, ME, "42049.2719926"),
  payment(7, SCAMMER, ME, "500.0000000"),
  { ...base(8, ME, "set_options") },
];
const transactions = operations.map((op, index) => ({
  id: op.transaction_hash, hash: op.transaction_hash, paging_token: op.paging_token, ledger: 65361580 - index, successful: true,
  source_account: op.source_account, fee_charged: "100", operation_count: 1, created_at: op.created_at, memo_type: "none", _links: {},
}));
const collection = (records: unknown[]) => ({ _links: {}, _embedded: { records } });
const directory = {
  ...emptyDirectory,
  addresses: [{ network: "mainnet", address: SCAMMER, type: "account", label: "Scam", source: "stellarchain", verification: "stellarchain_verified" }],
  assets: [{ network: "mainnet", id: `USDC-${USDC_ISSUER}`, type: "asset", asset_code: "USDC", issuer: USDC_ISSUER, label: "USD Coin", source: "stellarchain", verification: "stellarchain_verified" }],
};

async function setup(page: Page) {
  await installScopedRowFixtures(page);
  await page.route("**/api/directory", route => route.fulfill({ json: directory }));
  await page.route(url => url.pathname === `/api/horizon/accounts/${ME}`, route => route.fulfill({ json: {
    id: ME, account_id: ME, sequence: "1", subentry_count: 0, last_modified_ledger: 65361580, thresholds: { low_threshold: 0, med_threshold: 0, high_threshold: 0 },
    flags: {}, signers: [], data: {}, num_sponsoring: 0, num_sponsored: 0, balances: [{ asset_type: "native", balance: "100.0000000" }],
  } }));
  // Streams fall through to the shared fixture, which answers them as event streams.
  const json = (path: string, body: unknown) => page.route(url => url.pathname === path, route =>
    route.request().headers().accept?.includes("text/event-stream") ? route.fallback() : route.fulfill({ json: body }));
  await json(`/api/horizon/accounts/${ME}/operations`, collection(operations));
  await json(`/api/horizon/accounts/${ME}/transactions`, collection(transactions));
  await json(`/api/horizon/accounts/${ME}/payments`, collection(operations.filter(op => op.type === "payment")));
}

const rows = (page: Page) => page.locator('[data-slot="operation-activity-row"]');
const bar = (page: Page) => page.locator('[data-slot="history-filters"]');
const origin = (page: Page, value: string) => bar(page).locator(`[data-origin="${value}"]`);

test("an account's activity hides likely spam by default, and says how much and why", async ({ page }) => {
  await setup(page);
  await page.goto(`/accounts/${ME}`);
  await expect(rows(page)).toHaveCount(4);
  await expect(page.locator(`[data-operation-id="${operations[5].id}"]`)).toBeVisible();
  await expect(page.locator(`[data-operation-id="${operations[4].id}"]`)).toBeVisible();
  await expect(bar(page).getByRole("switch")).toBeChecked();
  await expect(bar(page).locator('[data-slot="spam-count"]')).toHaveAttribute("data-count", "4");
  await expect(page.getByText(/· 4 likely spam hidden ·/)).toBeVisible();
  await bar(page).locator('[data-slot="spam-count"]').click();
  const rules = page.getByRole("dialog");
  await expect(rules.locator('[data-reason="dust"]')).toContainText("2");
  await expect(rules.locator('[data-reason="airdrop"]')).toContainText("1");
  await expect(rules.locator('[data-reason="flagged"]')).toContainText("1");
  await expect(rules).toContainText("own actions are never hidden");
});

test("whose actions: by this account, by others, kept in the URL", async ({ page }) => {
  await setup(page);
  await page.goto(`/accounts/${ME}`);
  await expect(origin(page, "self")).toContainText("2");
  await expect(origin(page, "others")).toContainText("2");
  await origin(page, "self").click();
  await expect(page).toHaveURL(/op_origin=self/);
  await expect(rows(page)).toHaveCount(2);
  for (const row of await rows(page).all()) await expect(row).toContainText(/sent|Set account options/);
  await origin(page, "others").click();
  await expect(page).toHaveURL(/op_origin=others/);
  await expect(rows(page)).toHaveCount(2);
  await page.reload();
  await expect(origin(page, "others")).toHaveAttribute("data-state", "on");
  await expect(rows(page)).toHaveCount(2);
});

test("with the switch off every action shows, and likely spam is marked with its rule", async ({ page }) => {
  await setup(page);
  await page.goto(`/accounts/${ME}`);
  await bar(page).getByRole("switch").click();
  await expect(page).toHaveURL(/spam=show/);
  await expect(rows(page)).toHaveCount(8);
  const marked = page.locator('[data-slot="operation-activity-row"][data-spam]');
  await expect(marked).toHaveCount(4);
  expect(await marked.evaluateAll(list => list.map(row => row.getAttribute("data-spam")))).toEqual(["dust", "dust", "airdrop", "flagged"]);
  await expect(marked.first()).toContainText("Spam");
  await page.reload();
  await expect(rows(page)).toHaveCount(8);
});

test("the Transactions tab filters by who made each transaction and hides spam judged from the account's actions", async ({ page }) => {
  await setup(page);
  await page.goto(`/accounts/${ME}?tab=transactions`);
  const txRows = page.locator('[data-slot="transaction-activity-row"]');
  await expect(txRows).toHaveCount(4);
  await expect(page.locator(`[data-transaction-hash="${hash(6)}"]`)).toBeVisible();
  await expect(page.locator(`[data-transaction-hash="${hash(2)}"]`)).toHaveCount(0);
  await origin(page, "self").click();
  await expect(page).toHaveURL(/tx_origin=self/);
  await expect(txRows).toHaveCount(2);
  await bar(page).getByRole("switch").click();
  await origin(page, "others").click();
  await expect(txRows).toHaveCount(6);
  await expect(page.locator('[data-slot="transaction-activity-row"][data-spam]')).toHaveCount(4);
});

test("the Payments tab hides dust and flagged senders, and its board counts what is left", async ({ page }) => {
  await setup(page);
  await page.goto(`/accounts/${ME}?tab=payments`);
  await expect(rows(page)).toHaveCount(2);
  await expect(bar(page).locator('[data-slot="spam-count"]')).toHaveAttribute("data-count", "3");
  await expect(page.getByText(DUSTER.slice(0, 4) + "…" + DUSTER.slice(-4))).toHaveCount(0);
  await bar(page).getByRole("switch").click();
  await expect(rows(page)).toHaveCount(5);
});

test("network-wide operations hide dust and unverified airdrops the same way", async ({ page }) => {
  await setup(page);
  await page.route(url => url.pathname === "/api/horizon/operations", route =>
    route.request().headers().accept?.includes("text/event-stream") ? route.fallback() : route.fulfill({ json: collection(operations) }));
  await page.goto("/operations?view=records");
  // Without an account nobody's actions are exempt: the friend payment, set options, verified airdrop and deposit stay.
  await expect(rows(page)).toHaveCount(4);
  await expect(bar(page).locator('[data-slot="spam-count"]')).toHaveAttribute("data-count", "4");
  await bar(page).getByRole("switch").click();
  await expect(page).toHaveURL(/spam=show/);
  await expect(rows(page)).toHaveCount(8);
});

test("when everything that matches is likely spam, the list says so and offers to show it", async ({ page }) => {
  await setup(page);
  await page.goto(`/accounts/${ME}?op_query=${DUSTER}`);
  await expect(page.getByText("Only likely spam so far", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Show spam", exact: true }).click();
  await expect(rows(page)).toHaveCount(2);
});
