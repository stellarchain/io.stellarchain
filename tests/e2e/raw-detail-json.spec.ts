import { expect, test } from "@playwright/test";
import { installScopedRowFixtures, scopedRowIds } from "./scoped-row-fixtures";

const preconditions = {
  timebounds: { min_time: "0", max_time: "18446744073709551615" },
  ledgerbounds: { min_ledger: 65361580, max_ledger: 65361581 },
  min_account_sequence: "9007199254740993",
  min_account_sequence_age: "120",
  min_account_sequence_ledger_gap: 4,
  extra_signers: [scopedRowIds.account, "GDUY7J7A33TQWOSOQGDO776GGLM3UQERL4J3SPT56F6YS4ID7MLDERI4"],
};
const tx = {
  id: scopedRowIds.transaction, hash: scopedRowIds.transaction, ledger: scopedRowIds.ledger,
  successful: true, source_account: scopedRowIds.account, fee_charged: "100", operation_count: 1,
  created_at: "2026-11-07T23:25:42Z", memo_type: "none", _links: {}, preconditions,
};
const predicate = { not: { abs_before_epoch: "9223372036854775807" } };
const balance = {
  id: "00000000" + "2".repeat(64), paging_token: "1", asset: "native", amount: "7.0000000",
  sponsor: scopedRowIds.account, last_modified_ledger: scopedRowIds.ledger, last_modified_time: tx.created_at,
  claimants: [{ destination: scopedRowIds.account, predicate }],
};

const records = [
  { name: "transaction preconditions", route: `/transactions/${tx.hash}`, endpoint: `/transactions/${tx.hash}`, record: tx,
    disclosure: "View preconditions", region: "Preconditions JSON", copy: "Copy preconditions JSON", value: preconditions, scrollable: true },
  { name: "claim predicate", route: `/claimable-balances/${balance.id}`, endpoint: `/claimable_balances/${balance.id}`, record: balance,
    disclosure: "Show exact predicate", region: "Claim predicate JSON", copy: "Copy claim predicate JSON", value: predicate, scrollable: false },
] as const;

for (const item of records) {
  test(`${item.name} JSON is keyboard-readable and copies exact values`, async ({ page }) => {
    await installScopedRowFixtures(page);
    await page.addInitScript(() => {
      let copied = "";
      Object.defineProperty(navigator, "clipboard", { value: {
        writeText: (value: string) => { copied = value; return Promise.resolve(); },
        readText: () => Promise.resolve(copied),
      } });
    });
    await page.route(`**/api/horizon${item.endpoint}`, route => route.fulfill({ json: item.record }));
    await page.goto(item.route);
    const disclosure = page.locator("summary").filter({ hasText: item.disclosure });
    const viewer = page.getByRole("region", { name: item.region, exact: true });
    await expect(disclosure).toBeVisible();
    await expect(viewer).toBeHidden();
    await disclosure.press("Enter");
    await expect(viewer).toBeVisible({ timeout: 3000 });
    await expect(viewer).toHaveAttribute("tabindex", "0");
    await viewer.focus();
    await expect(viewer).toBeFocused();
    const expected = JSON.stringify(item.value, null, 2);
    expect(await viewer.locator("code").textContent()).toBe(expected);
    if (item.scrollable) {
      await viewer.press("PageDown");
      await expect.poll(() => viewer.evaluate(element => element.scrollTop)).toBeGreaterThan(0);
    }
    await page.getByRole("button", { name: item.copy, exact: true }).press("Enter");
    await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe(expected);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize()!.width);
  });
}
