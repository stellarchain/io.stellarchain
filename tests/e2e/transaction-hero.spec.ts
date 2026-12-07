import { expect, test, type Page } from "@playwright/test";
import { emptyDirectory, installScopedRowFixtures, scopedRowIds } from "./scoped-row-fixtures";

// Requirements: a transaction page's first statement says what the transaction did.
// 1. An invocation names the function and the contract: by its Directory label when it has one, else its shortened address.
// 2. A payment names the exact amount, the asset with its issuer beside its code, and the destination.
// 3. A failed transaction says what it attempted, and the outcome after it says that it failed.
// 4. Several operations are counted by kind; the first one is not stated as the whole transaction.
// 5. While the operations are being read the header says so. When they cannot all be read it names the record, as it
//    did before, and the Action cell says why. Neither states anything else, and the record is named once.
// 6. The outcome follows the action: spelled out on a wide header, a tick on a phone, the result code on hover.
// 7. The statement is a heading, not a row of links: the header's keyboard stops are what they were.
// 8. The header and board fit a phone at 320 and 390 with the longest statements; the board links the ledger.

const { account, contract, ledger, transaction } = scopedRowIds;
const recipient = "GDUY7J7A33TQWOSOQGDO776GGLM3UQERL4J3SPT56F6YS4ID7MLDERI4";
const circle = "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN";
const short = (id: string) => `${id.slice(0, 4)}…${id.slice(-4)}`;
const created = "2026-11-07T23:25:42Z";

const hero = (page: Page) => page.locator('[data-slot="transaction-detail"] [data-slot="entity-hero"]');
const grouped = (value: number) => value.toLocaleString("en-US");
const heading = (page: Page) => hero(page).getByRole("heading", { level: 1 });

/** A transaction of this fixture's ledger, at its own position, with the operations given. */
function served(position: number, successful: boolean, operations: Record<string, unknown>[], count = operations.length) {
  const token = (BigInt(ledger) << BigInt(32)) + (BigInt(position) << BigInt(12));
  const hash = position.toString(16).padStart(4, "0") + "e".repeat(60);
  const tx = {
    id: hash, hash, paging_token: token.toString(), ledger, successful, source_account: account,
    fee_charged: "100", max_fee: "1000", operation_count: count, created_at: created, memo_type: "none", _links: {},
  };
  const records = operations.map((op, index) => {
    const id = (token + BigInt(index + 1)).toString();
    return { id, paging_token: id, source_account: account, created_at: created, ...op, transaction_hash: hash, transaction_successful: successful };
  });
  return { tx, records };
}

async function serve(page: Page, { tx, records }: ReturnType<typeof served>, hold?: Promise<void>) {
  await page.route(`**/api/orion/transactions/${tx.hash}`, route => route.fulfill({ json: tx }));
  await page.route(`**/api/orion/transactions/${tx.hash}/operations?**`, async route => {
    await hold;
    await route.fulfill({ json: { _embedded: { records }, has_more: false } });
  });
  return tx.hash;
}

const usdcPayment = { type: "payment", type_i: 1, from: account, to: recipient, amount: "1234.5678901", asset_type: "credit_alphanum4", asset_code: "USDC", asset_issuer: circle };

test.beforeEach(async ({ page }) => {
  await installScopedRowFixtures(page);
});

test("an invocation names the function and the contract by its shortened address", async ({ page }, testInfo) => {
  await page.goto(`/transactions/${transaction}`);
  await expect(heading(page)).toHaveText(`Invoked harvest() on ${short(contract)}`);
  // The whole identifiers read on hover.
  await expect(hero(page).locator("h1").locator("xpath=..")).toHaveAttribute("title", `Invoked harvest() on ${contract}`);
  await expect(hero(page)).toContainText("Transaction");
  const outcome = hero(page).locator('[data-slot="transaction-outcome"]');
  await expect(outcome).toHaveText("Successful");
  // Spelled out where the header has room; a tick, with the word for screen readers, where it has not.
  const word = (await outcome.getByText("Successful").boundingBox())!;
  const tick = await outcome.locator("span[aria-hidden]").boundingBox();
  if (testInfo.project.name === "desktop") {
    expect(word.width).toBeGreaterThan(20);
    expect(tick).toBeNull();
  } else {
    expect(word.width).toBeLessThanOrEqual(1);
    expect(tick!.width).toBeGreaterThan(10);
  }
  // A statement, not links: the header's first keyboard stop is still the hash's copy control.
  await expect(heading(page).locator("a, button")).toHaveCount(0);
  await expect(page.locator("h1")).toHaveCount(1);
  // The board leads with the action, which shows the same first operation with its parties.
  const action = page.getByRole("article", { name: "Action", exact: true });
  await expect(page.locator(".bento > *").first()).toHaveAccessibleName("Action");
  await expect(action).toContainText(`Invoked harvest() on ${short(contract)}`);
  // Success is stated once ahead of the action, and the board no longer opens with a result cell.
  await expect(page.getByRole("article", { name: "Transaction result", exact: true })).toHaveCount(0);
  await expect(page.getByRole("article", { name: "Transaction lifecycle", exact: true })).toContainText("Committed");
});

test("an invocation names a contract by its Directory label", async ({ page }) => {
  await page.route("**/api/directory", route => route.fulfill({ json: { ...emptyDirectory, addresses: [
    { network: "mainnet", address: contract, type: "contract", label: "Fixture Router", source: "stellar-expert", verification: "unverified" },
  ] } }));
  await page.goto(`/transactions/${transaction}`);
  await expect(heading(page)).toHaveText("Invoked harvest() on Fixture Router");
  await expect(hero(page).locator("h1").locator("xpath=..")).toHaveAttribute("title", `Invoked harvest() on ${contract}`);
});

test("a payment names its exact amount, the asset with its issuer, and the destination", async ({ page }) => {
  const hash = await serve(page, served(7, true, [usdcPayment]));
  await page.goto(`/transactions/${hash}`);
  await expect(heading(page)).toHaveText(`Sent 1,234.5678901 USDC (${short(circle)}) to ${short(recipient)}`);
  await expect(heading(page).getByText("USDC", { exact: true })).toHaveAttribute("title", `USDC:${circle}`);
  await expect(hero(page).locator("h1").locator("xpath=..")).toHaveAttribute("title", `Sent 1234.5678901 USDC:${circle} to ${recipient}`);
  await expect(hero(page).locator('[data-slot="transaction-outcome"]')).toHaveText("Successful");
});

test("a failed transaction says what it attempted, then that it failed", async ({ page }) => {
  const hash = await serve(page, served(8, false, [usdcPayment]));
  await page.goto(`/transactions/${hash}`);
  await expect(heading(page)).toHaveText(`Attempted to send 1,234.5678901 USDC (${short(circle)}) to ${short(recipient)}`);
  const outcome = hero(page).locator('[data-slot="transaction-outcome"]');
  await expect(outcome).toHaveText("Failed");
  // A failure is spelled out at every width.
  expect((await outcome.getByText("Failed").boundingBox())!.width).toBeGreaterThan(20);
  await expect(page.locator(".bento > *").first()).toHaveAccessibleName("Why it failed");
});

test("several operations are counted by kind, and the first is shown as the first", async ({ page }) => {
  const second = { ...usdcPayment, amount: "2.0000000", asset_type: "native", asset_code: undefined, asset_issuer: undefined };
  const hash = await serve(page, served(9, true, [usdcPayment, second]));
  await page.goto(`/transactions/${hash}`);
  await expect(heading(page)).toHaveText("2 Payment operations");
  const action = page.getByRole("article", { name: "Action", exact: true });
  await expect(action).toContainText(`Sent 1,234.5678901 USDC (${short(circle)}) to ${short(recipient)}`);
  await expect(action).toContainText("+1 more");
});

test("the header says the operations are loading until they are read, then what they did", async ({ page }) => {
  let release!: () => void;
  const hash = await serve(page, served(10, true, [usdcPayment]), new Promise<void>(resolve => (release = resolve)));
  await page.goto(`/transactions/${hash}`);
  await expect(heading(page)).toHaveText("Loading operation details…");
  await expect(hero(page).locator('[data-slot="transaction-outcome"]')).toHaveText("Successful");
  release();
  await expect(heading(page)).toHaveText(`Sent 1,234.5678901 USDC (${short(circle)}) to ${short(recipient)}`);
});

test("operations that cannot all be read leave the header naming the record, and the Action cell says why", async ({ page }) => {
  const action = page.getByRole("article", { name: "Action", exact: true });
  const unreadable = served(11, true, [usdcPayment]);
  const hash = await serve(page, { ...unreadable, records: [{ ...unreadable.records[0], transaction_hash: "f".repeat(64) }] });
  await page.goto(`/transactions/${hash}`);
  await expect(action).toContainText("Operation details unavailable");
  await expect(heading(page)).toHaveText("Transaction");
  // Named once: the kind is not repeated beside the hash. Nothing was decoded, and the cell does not say otherwise.
  await expect(hero(page).getByText("Transaction", { exact: true })).toHaveCount(1);
  await expect(action).toContainText("Not decoded");
  await expect(action).not.toContainText("Decoded from the first operation");

  const partial = await serve(page, served(12, true, [usdcPayment], 2));
  await page.goto(`/transactions/${partial}`);
  await expect(action).toContainText("Operation details incomplete");
  await expect(heading(page)).toHaveText("Transaction");
  await expect(hero(page).getByText("Transaction", { exact: true })).toHaveCount(1);
  // Nothing about the one that was read stands for the transaction.
  await expect(hero(page)).not.toContainText("Sent");
  await expect(action).not.toContainText("Sent");
});

test("the board links the ledger that included the transaction, and the header states it in words", async ({ page }) => {
  await page.goto(`/transactions/${transaction}`);
  const lifecycle = page.getByRole("article", { name: "Transaction lifecycle", exact: true });
  await expect(lifecycle.getByRole("link", { name: `#${grouped(ledger)}`, exact: true })).toHaveAttribute("href", `/ledgers/${ledger}`);
  // A header fact truncates on a phone, so it is never a keyboard stop that could be cut from view.
  await expect(hero(page)).toContainText(`Ledger ${grouped(ledger)}`);
  await expect(hero(page).getByRole("link", { name: /Ledger/ })).toHaveCount(0);
});

test("the page fits a phone at 320 and 390 with the longest statements", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "mobile", "Phone widths");
  test.setTimeout(90_000);
  const payment = await serve(page, served(13, true, [usdcPayment]));
  const failed = await serve(page, served(14, false, [usdcPayment, usdcPayment, usdcPayment]));
  const pages = [
    [transaction, `Invoked harvest() on ${short(contract)}`],
    [payment, `Sent 1,234.5678901 USDC (${short(circle)}) to ${short(recipient)}`],
    [failed, "Attempted 3 Payment operations"],
  ] as const;
  for (const width of [320, 390]) {
    await page.setViewportSize({ width, height: 844 });
    for (const [hash, statement] of pages) {
      await page.goto(`/transactions/${hash}`);
      await expect(heading(page)).toHaveText(statement);
      await page.evaluate(() => document.fonts.ready);
      expect(await page.evaluate(() => document.documentElement.scrollWidth), `${statement} at ${width}px`).toBeLessThanOrEqual(width);
      // The header keeps its two lines, however long the statement.
      expect((await heading(page).boundingBox())!.height, `${statement} at ${width}px`).toBeLessThanOrEqual(33);
    }
  }
});
