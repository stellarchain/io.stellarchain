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
