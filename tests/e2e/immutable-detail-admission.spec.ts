import { expect, test } from "@playwright/test";
import { installScopedRowFixtures, scopedRowIds } from "./scoped-row-fixtures";

const created = "2026-11-07T23:25:42Z";
const ledger = {
  id: "f".repeat(64), hash: "f".repeat(64), prev_hash: "e".repeat(64),
  sequence: scopedRowIds.ledger, paging_token: String(scopedRowIds.ledger), closed_at: created,
  successful_transaction_count: 99, failed_transaction_count: 1, operation_count: 100,
  base_fee_in_stroops: 100, base_reserve_in_stroops: 5000000, protocol_version: 23, max_tx_set_size: 1000,
  total_coins: "100000000000.0000000", fee_pool: "1.0000000", _links: {},
};
const foreignSequence = scopedRowIds.ledger - 3;
const operationId = ((BigInt(scopedRowIds.ledger) << BigInt(32)) + (BigInt(100) << BigInt(12)) + BigInt(1)).toString();
const foreignOperationId = (BigInt(operationId) - BigInt(4096)).toString();
const recipient = "GDUY7J7A33TQWOSOQGDO776GGLM3UQERL4J3SPT56F6YS4ID7MLDERI4";
const operation = {
  id: operationId, paging_token: operationId, type: "payment", type_i: 1,
  source_account: scopedRowIds.account, from: scopedRowIds.account, to: recipient,
  transaction_hash: scopedRowIds.transaction, created_at: created,
  asset_type: "native", amount: "5.0000001", _links: {},
};

const cases = [
  {
    kind: "ledger", path: `/ledgers/${ledger.sequence}`, title: "Ledger 65,361,580", foreignTitle: "Ledger 65,361,577", record: ledger,
    malformed: { ...ledger, hash: null },
    foreign: { ...ledger, id: "d".repeat(64), hash: "d".repeat(64), sequence: foreignSequence, paging_token: String(foreignSequence) },
  },
  {
    kind: "operation", path: `/operations/${operationId}`, title: "Payment", foreignTitle: "Create account", record: operation,
    malformed: { ...operation, type: null },
    foreign: {
      id: foreignOperationId, paging_token: foreignOperationId, type: "create_account", type_i: 0,
      source_account: scopedRowIds.account, funder: scopedRowIds.account, account: recipient, starting_balance: "5.0000001",
      transaction_hash: "00000002" + "a".repeat(56), created_at: created, _links: {},
    },
  },
] as const;

for (const entity of cases) {
  for (const response of ["malformed", "foreign"] as const) {
    test(`${entity.kind} detail rejects a ${response} response and recovers on retry`, async ({ page }) => {
      await installScopedRowFixtures(page);
      const pageErrors: string[] = [];
      page.on("pageerror", error => pageErrors.push(error.message));
      let allowMatch = false, reads = 0;
      await page.route(`**/api/horizon${entity.path}`, route => {
        reads++;
        return route.fulfill({ json: allowMatch ? entity.record : entity[response] });
      });
      await page.goto(entity.path);
      const main = page.getByRole("main");
      const retry = main.getByRole("button", { name: "Try again", exact: true });
      const heading = main.getByRole("heading", { name: entity.title, exact: true, level: 1 });
      const foreign = main.getByRole("heading", { name: entity.foreignTitle, exact: true, level: 1 });
      await expect(retry).toBeVisible({ timeout: 3000 });
      await expect(heading).toHaveCount(0);
      await expect(foreign).toHaveCount(0);
      expect(reads).toBe(1);
      expect(pageErrors).toEqual([]);

      allowMatch = true;
      await retry.click();
      await expect(heading).toBeVisible();
      await expect(retry).toHaveCount(0);
      await expect(foreign).toHaveCount(0);
      await expect(page).toHaveURL(entity.path);
      expect(reads).toBe(2);
      if (entity.kind === "operation") {
        await expect(main.getByText("Result unavailable", { exact: true })).toBeVisible();
        await expect(main.getByText("Operation changes were not committed.", { exact: true })).toHaveCount(0);
      }
      expect(pageErrors).toEqual([]);
    });
  }
}

const transactionPath = `/transactions/${scopedRowIds.transaction}`;
const transactionApi = `/api/horizon${transactionPath}`;
const transaction = {
  id: scopedRowIds.transaction, hash: scopedRowIds.transaction, ledger: scopedRowIds.ledger,
  successful: true, source_account: scopedRowIds.account, fee_charged: "100", operation_count: 1,
  created_at: created, memo_type: "none",
};
const witnessedTransaction = {
  ...transaction, paging_token: (BigInt(operationId) - BigInt(1)).toString(),
};
const contradictoryTransaction = { ...witnessedTransaction, ledger: foreignSequence };

for (const [fault, invalid, valid] of [
  ["an out-of-range ledger", { ...transaction, ledger: 0x1_0000_0000 }, transaction],
  ["a ledger that contradicts its application order", contradictoryTransaction, witnessedTransaction],
] as const) {
  test(`transaction detail rejects ${fault} and retries the same hash`, async ({ page }) => {
    await installScopedRowFixtures(page);
    const reads: string[] = [];
    let corrected = false;
    await page.route(url => url.pathname === transactionApi, route => {
      const url = new URL(route.request().url());
      reads.push(url.pathname + url.search);
      return route.fulfill({ json: corrected ? valid : invalid });
    });
    await page.goto(transactionPath);
    const main = page.getByRole("main");
    const details = main.locator('[data-slot="transaction-detail"]');
    const error = main.getByRole("alert").filter({ has: page.getByText("The source did not return a valid record for this transaction. Please try again.", { exact: true }) });
    const retry = error.getByRole("button", { name: "Try again", exact: true });
    await expect(error.or(details)).toBeVisible();
    await expect(details).toHaveCount(0, { timeout: 2000 });
    await expect(error).toBeVisible();
    expect(reads).toEqual([transactionApi]);

    corrected = true;
    await retry.click();
    await expect(details.getByText("Ledger 65,361,580", { exact: true })).toBeVisible();
    await expect(retry).toHaveCount(0);
    await expect(page).toHaveURL(transactionPath);
    expect(reads).toEqual([transactionApi, transactionApi]);
  });
}

test("transaction preview rejects a contradictory ledger and keeps the exact record link for recovery", async ({ page }) => {
  await installScopedRowFixtures(page);
  await page.route(`**/api/horizon/operations/${operationId}`, route => route.fulfill({ json: operation }));
  const reads: string[] = [];
  let corrected = false;
  await page.route(url => url.pathname === transactionApi, route => {
    const url = new URL(route.request().url());
    reads.push(url.pathname + url.search);
    return route.fulfill({ json: corrected ? witnessedTransaction : contradictoryTransaction });
  });
  await page.goto(`/operations/${operationId}`);
  const record = page.getByLabel("Operation record", { exact: true });
  const trigger = record.locator(`a[href="${transactionPath}"]`);
  await expect(trigger).toBeVisible();
  const parentApi = transactionApi + "?operation_parent=1";
  await expect.poll(() => reads).toEqual([parentApi]);
  await trigger.focus();
  const preview = page.locator('[data-slot="hover-card-content"]');
  const open = preview.getByRole("link", { name: "Open record", exact: true });
  await expect(open).toHaveAttribute("href", transactionPath);
  const wrongLedger = preview.getByText(String(foreignSequence), { exact: true });
  const unavailable = preview.getByText("Preview unavailable. Open the record to retry.", { exact: true });
  await expect(unavailable.or(wrongLedger)).toBeVisible();
  await expect(wrongLedger).toHaveCount(0, { timeout: 2000 });
  await expect(unavailable).toBeVisible();
  expect(reads).toEqual([parentApi, transactionApi]);

  corrected = true;
  await trigger.press("Enter");
  await expect(page).toHaveURL(transactionPath);
  const details = page.getByRole("main").locator('[data-slot="transaction-detail"]');
  await expect(details.getByText("Ledger 65,361,580", { exact: true })).toBeVisible();
  expect(reads).toEqual([parentApi, transactionApi, transactionApi]);
});

const contractPath = `/contracts/${scopedRowIds.contract}`;
const contractApi = `/api/horizon${contractPath}`;
const foreignContract = "CADQOBYHA4DQOBYHA4DQOBYHA4DQOBYHA4DQOBYHA4DQOBYHA4DQP5KR";

for (const recovery of ["Retry", "returning to the tab"] as const) {
  test(`contract overview rejects a foreign summary and reads the same address on ${recovery}`, async ({ page }) => {
    await installScopedRowFixtures(page);
    if (recovery === "returning to the tab") {
      await page.addInitScript(() => {
        let hidden = false;
        Object.defineProperty(document, "hidden", { get: () => hidden });
        Object.defineProperty(document, "visibilityState", { get: () => hidden ? "hidden" : "visible" });
        Object.assign(window, { setContractTabHidden(value: boolean) {
          hidden = value;
          document.dispatchEvent(new Event("visibilitychange"));
        } });
      });
    }
    const reads: string[] = [];
    let corrected = false;
    await page.route(url => url.pathname === contractApi, route => {
      const url = new URL(route.request().url());
      reads.push(url.pathname + url.search);
      return route.fulfill({ json: {
        contract_id: corrected ? scopedRowIds.contract : foreignContract,
        executable_type: corrected ? "wasm" : "stellar_asset",
        functions: [],
      } });
    });
    await page.goto(contractPath);
    const main = page.getByRole("main");
    const summary = main.getByRole("region", { name: "Contract activity summary", exact: true });
    const foreignType = main.getByText("Asset contract", { exact: true });
    const error = main.getByText("Contract identity does not match the requested address.", { exact: true });
    const retry = main.getByRole("button", { name: "Try again", exact: true });
    await expect(error).toBeVisible();
    await expect(summary).toHaveCount(0);
    await expect(foreignType).toHaveCount(0);
    expect(reads).toEqual([contractApi]);

    corrected = true;
    if (recovery === "Retry") {
      await retry.click();
    } else {
      await page.evaluate(() => {
        const { setContractTabHidden } = window as unknown as { setContractTabHidden: (hidden: boolean) => void };
        setContractTabHidden(true);
        setContractTabHidden(false);
      });
    }
    await expect(summary).toBeVisible({ timeout: 3500 });
    await expect(main.getByText("WASM contract", { exact: true })).toBeVisible();
    await expect(error).toHaveCount(0);
    await expect(foreignType).toHaveCount(0);
    await expect(page).toHaveURL(contractPath);
    expect(reads).toEqual([contractApi, contractApi]);
  });
}

test("contract directory preview keeps its row facts when a foreign summary is returned", async ({ page }) => {
  await installScopedRowFixtures(page);
  const seed = { contract_id: scopedRowIds.contract, executable_type: "wasm", invocations_24h: 1, wasm_size_bytes: 1024 };
  await page.route(url => url.pathname === "/api/horizon/contracts", route => route.fulfill({ json: {
    _embedded: { total_indexed: 1, records: [seed] },
  } }));
  const reads: string[] = [];
  let corrected = false;
  await page.route(url => url.pathname === contractApi, route => {
    const url = new URL(route.request().url());
    reads.push(url.pathname + url.search);
    return route.fulfill({ json: corrected
      ? { ...seed, wasm_size_bytes: 2048 }
      : { contract_id: foreignContract, executable_type: "stellar_asset", wasm_size_bytes: 9999 },
    });
  });

  await page.goto("/contracts?panel=directory");
  await page.getByRole("button", { name: `Preview contract ${scopedRowIds.contract}`, exact: true }).click();
  const preview = page.getByRole("region", { name: "Contract preview", exact: true });
  const foreignType = preview.getByText("Built-in asset contract", { exact: true });
  const error = preview.getByText("Contract identity does not match the requested address.", { exact: true });
  await expect(error.or(foreignType)).toBeVisible();
  await expect(foreignType).toHaveCount(0, { timeout: 2000 });
  await expect(preview.getByText("1,024 bytes", { exact: true })).toBeVisible();
  await expect(preview.getByRole("link", { name: "Interface", exact: true })).toHaveAttribute("href", `${contractPath}/functions`);
  await expect(error).toBeVisible();
  expect(reads).toEqual([contractApi]);

  corrected = true;
  await preview.getByRole("button", { name: "Try again", exact: true }).click();
  await expect(preview.getByText("2,048 bytes", { exact: true })).toBeVisible();
  await expect(preview.getByText("1,024 bytes", { exact: true })).toHaveCount(0);
  await expect(error).toHaveCount(0);
  await expect(foreignType).toHaveCount(0);
  expect(reads).toEqual([contractApi, contractApi]);
});
