import { expect, test, type Page } from "@playwright/test";
import { xdr } from "@stellar/stellar-sdk/base";
import axe from "axe-core";
import { installScopedRowFixtures } from "./scoped-row-fixtures";

const account = "GBFJ5TMQINXXKN2CO3NFT2ESI4RZONHHBQ65CFWSWYUWUDSIPU6HWET2";
const recipient = "GDUY7J7A33TQWOSOQGDO776GGLM3UQERL4J3SPT56F6YS4ID7MLDERI4";
const transactions = [undefined, true, false].map((successful, index) => ({
  id: (index + 1).toString(16).padStart(64, "0"),
  hash: (index + 1).toString(16).padStart(64, "0"),
  paging_token: String(100 - index), ledger: 65361580, successful,
  source_account: account, fee_charged: "100", operation_count: 1,
  created_at: "2026-11-07T23:25:42Z", memo_type: "none", _links: {},
}));
const operations = transactions.map((tx, index) => ({
  id: ((BigInt(65361580) << BigInt(32)) + (BigInt(3 - index) << BigInt(12)) + BigInt(1)).toString(),
  paging_token: String(100 - index), type: "payment", type_i: 1,
  source_account: account, from: account, to: recipient,
  transaction_hash: tx.hash, transaction_successful: tx.successful,
  created_at: tx.created_at, asset_type: "native", amount: "5.0000000", _links: {},
}));

async function installResults(page: Page, liveTransactions?: typeof transactions) {
  await installScopedRowFixtures(page);
  await page.route("**/api/orion/**", async route => {
    const path = new URL(route.request().url()).pathname.replace(/^\/api\/orion/, "");
    const operation = operations.find(op => path === `/operations/${op.id}`);
    if (route.request().headers().accept?.includes("text/event-stream")) {
      await route.fulfill({ contentType: "text/event-stream", body: ": heartbeat\n\n" });
      return;
    }
    let body: unknown;
    if (path === `/accounts/${account}`) body = {
      account_id: account, sequence: "1", subentry_count: 0,
      last_modified_ledger: 65361580, last_modified_time: transactions[0].created_at,
      balances: [{ asset_type: "native", balance: "100.0000000", buying_liabilities: "0", selling_liabilities: "0" }],
      thresholds: { low_threshold: 1, med_threshold: 1, high_threshold: 1 },
      flags: {}, signers: [], data: {},
    };
    else if (path === `/accounts/${account}/operations` || path === "/ledgers/65361580/operations")
      body = { _embedded: { records: operations }, has_more: false };
    else if (path === `/accounts/${account}/transactions`)
      body = { _embedded: { records: transactions }, has_more: false };
    else if (path === "/transactions" && liveTransactions)
      body = { _embedded: { records: liveTransactions }, has_more: false };
    else if (operation) body = { ...operation, paging_token: operation.id };
    else if (transactions.some(tx => path === `/transactions/${tx.hash}`))
      body = transactions.find(tx => path === `/transactions/${tx.hash}`);
    else { await route.fallback(); return; }
    await route.fulfill({ json: body });
  });
}

async function openOperationRawJson(page: Page) {
  const sectionList = page.getByRole("tablist", { name: "Operation sections", exact: true });
  await expect(page.locator('[data-slot="section-tabs"][data-measured="true"]').filter({ has: sectionList })).toBeVisible();
  const raw = sectionList.getByRole("tab", { name: "Raw JSON", exact: true });
  if (await raw.isVisible()) await raw.click();
  else {
    await page.getByRole("button", { name: "More operation sections", exact: true }).click();
    await page.getByRole("menuitem", { name: "Raw JSON", exact: true }).click();
  }
}

test("home rejects the live transaction window when a result is missing", async ({ page }) => {
  await installResults(page, transactions);
  await page.goto("/");
  const notice = page.getByRole("alert").filter({ hasText: "Connection unavailable" });
  await expect(notice).toContainText("The live transaction feed returned an invalid response. Please try again.");
  const region = page.getByRole("region", { name: "Latest transactions", exact: true });
  await expect(region.locator('[data-slot="transaction-activity-row"]')).toHaveCount(0);
});

test("an open home transaction with a successful result respects a changed Failed filter", async ({ page }) => {
  await installResults(page, transactions.slice(1));
  await page.goto("/");
  const region = page.getByRole("region", { name: "Latest transactions", exact: true });
  const rows = region.locator('[data-slot="transaction-activity-row"]');
  await expect(rows).toHaveCount(2);
  const openRow = rows.filter({ has: page.locator(`a[href="/transactions/${transactions[1].hash}"]`) });
  const trigger = openRow.getByRole("button", { name: /^Preview transaction/ });
  await trigger.click();
  await expect(trigger).toHaveAttribute("aria-expanded", "true");
  await page.evaluate(() => history.replaceState(null, "", "/?result=failed"));
  await expect(rows).toHaveCount(1);
  await expect(rows.first().locator(`a[href="/transactions/${transactions[2].hash}"]`).first()).toBeVisible();
  await page.evaluate(() => history.replaceState(null, "", "/?result=all"));
  await expect(rows).toHaveCount(2);
});

for (const scope of ["ledger", "account"] as const) {
  test(`${scope} operation filters require an explicit failure`, async ({ page }) => {
    await installResults(page);
    const base = scope === "ledger" ? "/ledgers/65361580?tab=operations" : `/accounts/${account}?tab=activity`;
    await page.goto(base + "&op_result=failed");
    const rows = page.locator('[data-slot="operation-activity-row"]');
    await expect(rows).toHaveCount(1);
    await expect(rows.first()).toHaveAttribute("data-operation-id", operations[2].id);
    await page.evaluate(url => history.replaceState(null, "", url), base + "&op_result=success");
    await expect(rows).toHaveCount(1);
    await expect(rows.first()).toHaveAttribute("data-operation-id", operations[1].id);
    await page.evaluate(url => history.replaceState(null, "", url), base + "&op_result=all");
    await expect(rows).toHaveCount(3);
    await expect(rows.filter({ hasText: "Result unavailable" })).toHaveCount(1);
  });
}

test("account transaction filters keep an unknown result out of Failed", async ({ page }) => {
  await installResults(page);
  const base = `/accounts/${account}?tab=transactions`;
  await page.goto(base + "&result=failed");
  const rows = page.locator('[data-slot="transaction-activity-row"]');
  await expect(rows).toHaveCount(1);
  await expect(rows.first().locator(`a[href="/transactions/${transactions[2].hash}"]`).first()).toBeVisible();
  await page.evaluate(url => history.replaceState(null, "", url), base + "&result=all");
  await expect(rows).toHaveCount(3);
  await expect(rows.filter({ hasText: "Result unavailable" })).toHaveCount(1);
});

test("an incomplete transaction operation page shows the result for the proved TOID position", async ({ page }) => {
  await installScopedRowFixtures(page);
  const token = (BigInt(65361580) << BigInt(32)) + (BigInt(3) << BigInt(12));
  const tx = { ...transactions[2], paging_token: token.toString(), operation_count: 2,
    result_xdr: xdr.TransactionResult.fromXdrObject({
      feeCharged: BigInt(100), result: { code: -1, results: [{ code: -1 }, { code: -2 }] }, ext: { v: 0 },
    }).toXdr("base64"),
  };
  const second = { ...operations[2], id: (token + BigInt(2)).toString(), transaction_hash: tx.hash };
  await page.route(`**/api/orion/transactions/${tx.hash}`, route => route.fulfill({ json: tx }));
  await page.route(`**/api/orion/transactions/${tx.hash}/operations?**`, route => route.fulfill({
    json: { _embedded: { records: [second] }, has_more: false },
  }));

  await page.goto(`/transactions/${tx.hash}?tab=operations`);
  const sheet = page.locator("#operations");
  await expect(sheet.getByText("1 of 2 operations returned.", { exact: false })).toBeVisible();
  const row = sheet.locator(`[data-operation-id="${second.id}"]`);
  await row.getByRole("button", { name: `Payment · operation ${second.id}`, exact: true }).click();
  await expect(row).toContainText("#2", { timeout: 3000 });
  await expect(row.getByText("opNoAccount", { exact: true })).toBeVisible();
  await expect(row.getByText("opBadAuth", { exact: true })).toHaveCount(0);
});

async function serveReserveFailure(page: Page, resultCount = 3, operationCount = 3) {
  await installScopedRowFixtures(page);
  const token = (BigInt(transactions[2].ledger) << BigInt(32)) + (BigInt(3) << BigInt(12));
  const fee = "300";
  const results: xdr.OperationResultWire[] = [
    { code: 0, tr: { type: 1, paymentResult: { code: 0 } } },
    { code: 0, tr: { type: 0, createAccountResult: { code: -3 } } },
    { code: -2 },
  ];
  const tx = {
    ...transactions[2], paging_token: token.toString(), operation_count: operationCount, fee_charged: fee,
    result_xdr: xdr.TransactionResult.fromXdrObject({
      feeCharged: BigInt(fee), result: { code: -1, results: results.slice(0, resultCount) }, ext: { v: 0 },
    }).toXdr("base64"),
  };
  const records = [
    { ...operations[2], to: "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN" },
    {
      type: "create_account", type_i: 0, source_account: account, funder: account,
      account: recipient, starting_balance: "0.1000000", created_at: tx.created_at,
    },
    { ...operations[2], source_account: recipient, from: recipient, to: account },
  ].slice(0, operationCount).map((op, index) => {
    const id = (token + BigInt(index + 1)).toString();
    return { ...op, id, paging_token: id, transaction_hash: tx.hash, transaction_successful: false };
  });
  await page.route(`**/api/orion/transactions/${tx.hash}`, route => route.fulfill({ json: tx }));
  await page.route(`**/api/orion/transactions/${tx.hash}/operations?**`, route => route.fulfill({
    json: { _embedded: { records }, has_more: false },
  }));
  return { tx, records };
}

test("a failed transaction explains the first failure, what to change and the failures that follow", async ({ page }) => {
  const { tx, records } = await serveReserveFailure(page);
  await page.goto(`/transactions/${tx.hash}`);
  // The header says what was attempted, then that it failed.
  const hero = page.locator('[data-slot="entity-hero"]');
  await expect(hero.getByRole("heading", { level: 1 })).toHaveText("Attempted 3 operations: Payment ×2, Create account");
  await expect(hero.locator('[data-slot="transaction-outcome"]')).toHaveText("Failed");
  await expect(page.getByRole("article", { name: "Transaction lifecycle", exact: true })).toContainText("Rolled back");
  await expect(page.getByRole("article", { name: "Fee charged", exact: true })).toContainText("0.0000300 XLM");
  const heading = page.getByRole("heading", { name: "Why it failed", exact: true });
  const panel = page.getByRole("article", { name: "Why it failed", exact: true });
  await expect(heading).toBeVisible({ timeout: 5000 });
  await expect(panel).toContainText("The account could not be created because the minimum XLM reserve was not covered.");
  await expect(panel.getByText("createAccountLowReserve", { exact: true })).toBeVisible();
  await expect(panel).toContainText("To fix:");
  await expect(panel).toContainText("Nothing committed. The sequence number was used, so a retry needs a new transaction.");
  const operation = panel.getByRole("link", { name: /^Operation 2 · Create account$/i });
  await expect(operation).toBeVisible();
  await expect(operation).toHaveAttribute("href", `/operations/${records[1].id}`);
  await expect(panel).not.toContainText("paymentSuccess");
  // Balances cannot have changed, so the board does not offer them.
  await expect(page.getByRole("article", { name: "Balance changes", exact: true })).toHaveCount(0);

  // A later failure stays in view with its own reason.
  const steps = panel.getByRole("list", { name: "Operation results" });
  const later = steps.getByRole("listitem").filter({ hasText: "opNoAccount" });
  await expect(later).toBeVisible();
  await expect(later).toContainText("The operation’s source account does not exist.");
  await expect(later.getByRole("link", { name: /^Operation 3 · Payment$/i })).toHaveAttribute("href", `/operations/${records[2].id}`);

  // Two failures take both rows; the operations list keeps the rolled-back success.
  await expect(steps.getByRole("listitem")).toHaveCount(2);
  await expect(steps.getByText("Succeeded · rolled back")).toHaveCount(0);
  await expect(panel.getByRole("link", { name: "All 3", exact: true })).toHaveAttribute("href", "#operations");
});

test("a success before the failure reads as rolled back", async ({ page }) => {
  const { tx, records } = await serveReserveFailure(page, 2, 2);
  await page.goto(`/transactions/${tx.hash}`);
  const panel = page.getByRole("article", { name: "Why it failed", exact: true });
  const steps = panel.getByRole("list", { name: "Operation results" });
  await expect(steps.getByRole("listitem")).toHaveCount(2, { timeout: 5000 });
  const rolledBack = steps.getByRole("listitem").filter({ hasText: "Succeeded · rolled back" });
  await expect(rolledBack).toBeVisible();
  await expect(rolledBack.getByRole("link", { name: /^Operation 1 · Payment$/i })).toHaveAttribute("href", `/operations/${records[0].id}`);
  await expect(steps.getByRole("listitem").filter({ hasText: "createAccountLowReserve" })).toBeVisible();
});

for (const theme of ["light", "dark"] as const) {
  test(`the failure diagnosis meets WCAG AA in ${theme} mode`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: theme });
    const { tx } = await serveReserveFailure(page);
    await page.goto(`/transactions/${tx.hash}`);
    await expect(page.getByRole("heading", { name: "Why it failed", exact: true })).toBeVisible({ timeout: 5000 });
    // Contrast is read on final colours, after the entrance.
    await expect(page.locator("html")).toHaveAttribute("data-settled", "");
    await page.addScriptTag({ content: axe.source });
    const violations = await page.evaluate(async () => {
      const engine = (window as unknown as { axe: typeof axe }).axe;
      return (await engine.run('[aria-label="Why it failed"]', { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"] } })).violations;
    });
    expect(violations.map(violation => ({ id: violation.id, nodes: violation.nodes.map(node => node.target) }))).toEqual([]);
  });
}

test("a failed transaction with mismatched operation results does not attribute a cause", async ({ page }) => {
  const { tx } = await serveReserveFailure(page, 2);
  await page.goto(`/transactions/${tx.hash}`);
  const heading = page.getByRole("heading", { name: "Why it failed", exact: true });
  const panel = page.getByRole("article", { name: "Why it failed", exact: true });
  await expect(heading).toBeVisible({ timeout: 5000 });
  await expect(panel).toContainText("One or more operations failed. A specific operation result could not be verified.");
  await expect(panel.getByText("txFailed", { exact: true })).toBeVisible();
  await expect(panel).toContainText("The result holds 2 operation results for 3 operations, so no single operation is named.");
  await expect(panel).not.toContainText("createAccountLowReserve");
  await expect(panel).not.toContainText("minimum XLM reserve");
  await expect(panel).not.toContainText("To fix:");
  await expect(panel.getByText(/^Operation \d+\b/i)).toHaveCount(0);
  await expect(panel.getByRole("link", { name: /^Operation \d+/i })).toHaveCount(0);
});

for (const [kind, result_xdr] of [["missing", undefined], ["malformed", "AAAA"]] as const) {
  test(`a failed transaction reports a ${kind} failure reason as unavailable`, async ({ page }) => {
    await installResults(page);
    const tx = { ...transactions[2], result_xdr };
    await page.route(`**/api/orion/transactions/${tx.hash}`, route => route.fulfill({ json: tx }));
    await page.goto(`/transactions/${tx.hash}`);

    await expect(page.locator('[data-slot="entity-hero"] [data-slot="transaction-outcome"]')).toHaveText("Failed");
    await expect(page.getByRole("article", { name: "Transaction lifecycle", exact: true })).toContainText("Rolled back");
    await expect(page.getByRole("article", { name: "Fee charged", exact: true })).toContainText("0.0000100 XLM");
    const heading = page.getByRole("heading", { name: "Why it failed", exact: true });
    const panel = page.getByRole("article", { name: "Why it failed", exact: true });
    await expect(heading).toBeVisible({ timeout: 5000 });
    await expect(panel).toContainText("The recorded result does not include a readable failure reason.");
    await expect(panel).not.toContainText("To fix:");
    await expect(panel.getByRole("link", { name: /^Operation \d+/i })).toHaveCount(0);
  });
}

test("operation details show a missing result without asserting a rollback", async ({ page }) => {
  await installResults(page);
  await page.goto(`/operations/${operations[0].id}`);
  const main = page.getByRole("main");
  const badge = main.getByText("Result unavailable", { exact: true });
  await expect(badge).toBeVisible();
  await expect(badge).not.toHaveClass(/text-destructive|bg-destructive/);
  await expect(main.getByText("Failed", { exact: true })).toHaveCount(0);
  await expect(main).not.toContainText("Operation changes were not committed.");
});

test("operation parent hash remains on one line and opens its exact transaction", async ({ page }) => {
  await installResults(page);
  const hash = "34de71e703b5bede70d5da2112c42158e9555c85f6b3c3b3552da6c9bd171e08";
  await page.route(`**/api/orion/operations/${operations[1].id}`, route => route.fulfill({ json: { ...operations[1], paging_token: operations[1].id, transaction_hash: hash } }));
  await page.route(url => url.pathname === `/api/orion/transactions/${hash}`, route => route.fulfill({ json: { ...transactions[1], id: hash, hash } }));
  await page.goto(`/operations/${operations[1].id}`);
  // The operation record's "Transaction" fact.
  const summary = page.locator('[data-slot="fact"]').filter({ has: page.getByRole("term").getByText("Transaction", { exact: true }) }).first();
  const link = summary.locator(`a[href="/transactions/${hash}"]`);
  await expect(link).toBeVisible();
  await expect(link).toHaveAttribute("title", hash);
  const lines = await link.evaluate(element => {
    const text = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
    const tops: number[] = [];
    let node: Node | null;
    while ((node = text.nextNode())) {
      const range = document.createRange();
      range.selectNodeContents(node);
      tops.push(...[...range.getClientRects()].map(rect => Math.round(rect.top)));
    }
    return [...new Set(tops)];
  });
  expect(lines).toHaveLength(1);
  await link.focus();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(`/transactions/${hash}`);
  await expect(page.getByRole("heading", { name: "Transaction", exact: true })).toBeVisible();
  // Not all of its operations are served here, so the one heading names the record, beside this hash.
  const hero = page.locator('[data-slot="transaction-detail"] [data-slot="entity-hero"]');
  await expect(hero.locator("code")).toHaveAttribute("title", hash);
  await expect(page.locator("h1")).toHaveCount(1);
});

for (const successful of [true, false]) {
  test(`operation details retain the explicit ${successful ? "successful" : "failed"} outcome`, async ({ page }) => {
    await installResults(page);
    await page.goto(`/operations/${operations[successful ? 1 : 2].id}`);
    const main = page.getByRole("main");
    await expect(main.getByText(successful ? "Successful" : "Failed", { exact: true })).toBeVisible();
    const rollback = main.getByText("Operation changes were not committed.", { exact: true });
    if (successful) await expect(rollback).toHaveCount(0);
    else await expect(rollback).toBeVisible();
  });
}

for (const successful of [true, false]) {
  test(`the Operation action uses the admitted ${successful ? "successful" : "failed"} parent for path evidence`, async ({ page }) => {
    await installScopedRowFixtures(page);
    const ledger = 65361580;
    const token = (BigInt(ledger) << BigInt(32)) + (BigInt(3) << BigInt(12));
    const id = (token + BigInt(1)).toString();
    const hash = "b".repeat(64);
    const tx = { ...transactions[1], id: hash, hash, paging_token: token.toString(), successful };
    const op = { ...operations[1], id, paging_token: id, transaction_hash: hash, transaction_successful: undefined,
      type: "path_payment_strict_send", type_i: 13, amount: successful ? "1.0000000" : "0.0000000",
      destination_min: "1.0000001", source_amount: "2.0000001", source_asset_type: "native" };
    await page.route(`**/api/orion/operations/${id}`, route => route.fulfill({ json: op }));
    await page.route(`**/api/orion/transactions/${hash}?operation_parent=1`, route => route.fulfill({ json: tx }));

    await page.goto(`/operations/${id}`);
    const action = page.getByRole("article", { name: "Action", exact: true });
    await expect(action.getByText("Amount unavailable", { exact: true })).toBeVisible();
    await expect(action.getByText("Execution result unavailable", { exact: true })).toBeVisible();
    await openOperationRawJson(page);
    const raw = page.getByRole("region", { name: "Operation source record JSON", exact: true });
    await expect(raw).toHaveText(JSON.stringify(op, null, 2));
  });
}

for (const conflict of ["parent", "outcome"] as const) {
  test(`standalone operation withholds an inconsistent ${conflict} claim`, async ({ page }) => {
    await installScopedRowFixtures(page);
    const ledger = 65361580;
    const token = (BigInt(ledger) << BigInt(32)) + (BigInt(3) << BigInt(12));
    const id = (token + BigInt(2)).toString();
    const hash = "b".repeat(64);
    const op = {
      ...operations[1], id, paging_token: id, transaction_hash: hash, amount: "7.0000001",
    };
    const tx = {
      ...transactions[1], id: hash, hash, ledger,
      paging_token: (conflict === "parent" ? token + BigInt(4096) : token).toString(),
      operation_count: conflict === "parent" ? 1 : 2,
      successful: conflict === "parent",
    };
    const parentReads: string[] = [];
    let corrected = false;
    await page.route(`**/api/orion/operations/${id}`, route => route.fulfill({ json: op }));
    await page.route(`**/api/orion/transactions/${hash}?operation_parent=1`, route => {
      const url = new URL(route.request().url());
      parentReads.push(url.pathname + url.search);
      return route.fulfill({ json: corrected ? { ...tx, paging_token: token.toString(), operation_count: 2 } : tx });
    });

    await page.goto(`/operations/${id}`);
    const main = page.getByRole("main");
    const explanation = conflict === "parent"
      ? "The reported parent transaction does not match this operation's recorded position."
      : "The operation and its parent transaction report different outcomes.";
    await expect(main.getByText(explanation, { exact: true })).toBeVisible({ timeout: 5000 });
    await expect(main.getByText("Result unavailable", { exact: true })).toBeVisible();
    await expect(main.getByRole("heading", { name: "Evidenced asset movements", exact: true })).toHaveCount(0);
    const position = main.getByRole("article", { name: "Position in transaction", exact: true });
    await expect(position.getByText("#2", { exact: true })).toHaveCount(conflict === "parent" ? 0 : 1);

    await openOperationRawJson(page);
    await expect(main.getByText("7.0000001", { exact: false }).first()).toBeVisible();
    if (conflict === "parent") {
      corrected = true;
      await main.getByRole("button", { name: "Try again", exact: true }).click();
      await expect(position.getByText("#2", { exact: true })).toBeVisible();
      await expect(main.getByText(explanation, { exact: true })).toHaveCount(0);
      const path = `/api/orion/transactions/${hash}?operation_parent=1`;
      expect(parentReads).toEqual([path, path]);
    }
  });
}

test("expanded account operation withholds a conflicting parent and retries its exact link", async ({ page }) => {
  await installResults(page);
  const ledger = 65361580;
  const token = (BigInt(ledger) << BigInt(32)) + (BigInt(3) << BigInt(12));
  const id = (token + BigInt(2)).toString();
  const hash = "b".repeat(64);
  const outerHash = "c".repeat(64);
  const op = { ...operations[1], id, paging_token: id, transaction_hash: hash, amount: "7.0000001" };
  const foreign = {
    ...transactions[1], id: hash, hash, ledger, paging_token: (token + BigInt(4096)).toString(),
    operation_count: 2, fee_charged: "1000000000",
  };
  const legacy = {
    ...foreign, id: outerHash, hash: outerHash, inner_transaction: { hash },
    paging_token: "999", fee_charged: "123456789", successful: false,
  };
  const requests: string[] = [];
  let corrected = false;
  await page.route(url => url.pathname === `/api/orion/accounts/${account}/operations`, route =>
    route.fulfill({ json: { _embedded: { records: [op] }, has_more: false } }));
  await page.route(url => url.pathname === `/api/orion/transactions/${hash}`, route => {
    const { pathname, search } = new URL(route.request().url());
    requests.push(pathname + search);
    return route.fulfill({ json: corrected ? legacy : foreign });
  });

  await page.goto(`/accounts/${account}?spam=show`);
  const row = page.locator(`[data-operation-id="${id}"]`);
  await row.getByRole("button", { name: new RegExp(`operation ${id}$`) }).click();
  const parentLink = row.locator(`a[href="/transactions/${hash}"]`);
  await expect(parentLink).toBeVisible();
  expect(requests).toEqual([]);
  await row.getByRole("button", { name: "Transaction fee and ledger", exact: true }).click();
  const foreignFee = row.getByText("100 XLM", { exact: false });
  const issue = row.getByText(/parent transaction does not match this operation's recorded position/i);
  await expect(issue.or(foreignFee).first()).toBeVisible();
  await expect(foreignFee).toHaveCount(0);
  await expect(issue).toBeVisible();
  await expect(row.locator(`a[href="/ledgers/${ledger}"]`)).toHaveCount(0);
  await expect(row.getByText("7.0000001", { exact: false }).first()).toBeVisible();
  const path = `/api/orion/transactions/${hash}?operation_parent=1`;
  expect(requests).toEqual([path]);

  corrected = true;
  await row.getByRole("button", { name: "Try again", exact: true }).click();
  await expect(row.getByText("12.3456789 XLM", { exact: false })).toBeVisible();
  await expect(row.locator(`a[href="/ledgers/${ledger}"]`)).toBeVisible();
  await expect(row.getByText(/operation and its parent transaction report different outcomes/i)).toBeVisible();
  await expect(parentLink).toBeVisible();
  await expect(issue).toHaveCount(0);
  expect(requests).toEqual([path, path]);
});
