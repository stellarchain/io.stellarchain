import { expect, test } from "@playwright/test";
import { installScopedRowFixtures, scopedRowIds } from "./scoped-row-fixtures";

const issuer = "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN";
const asset = `USDC:${issuer}`;
const token = (BigInt(scopedRowIds.ledger) << BigInt(32)) + (BigInt(3) << BigInt(12));
const operationId = (token + BigInt(2)).toString();
const foreignId = (token + BigInt(1)).toString();
const hash = "b".repeat(64);
const createdAt = "2026-11-07T23:25:42Z";
const operationPath = "/operations/" + operationId;
const parentPath = "/transactions/" + hash;
const operation = {
  id: operationId, paging_token: operationId, type: "payment", type_i: 1,
  source_account: scopedRowIds.account, from: scopedRowIds.account, to: issuer,
  asset_type: "credit_alphanum4", asset_code: "USDC", asset_issuer: issuer, amount: "5.0000001",
  transaction_hash: hash, created_at: createdAt, transaction_successful: true,
};

for (const evidence of ["matching", "foreign"] as const) {
  test(`asset transfer operation preview handles ${evidence} record identity`, async ({ page }) => {
    await installScopedRowFixtures(page);
    await page.route("**/api/orion/assets?**", route => route.fulfill({
      json: { _embedded: { records: [{ asset_type: "credit_alphanum4", asset_code: "USDC", asset_issuer: issuer }] } },
    }));
    await page.route("**/api/orion/assets/*/transfers?**", route => route.fulfill({
      json: { asset, has_more: false, _embedded: { records: [{
        id: operationId, paging_token: operationId, operation_id: operationId, kind: "payment",
        asset, from: operation.from, to: operation.to, amount: operation.amount,
        transaction_hash: hash, created_at: createdAt, successful: true,
      }] } },
    }));
    let operationReads = 0, parentReads = 0;
    await page.route("**/api/orion" + operationPath, route => {
      operationReads++;
      return route.fulfill({ json: evidence === "matching" ? operation : {
        ...operation, id: foreignId, paging_token: foreignId, type: "create_account", type_i: 0,
      } });
    });
    await page.route(`**/api/orion${parentPath}?operation_parent=1`, route => {
      parentReads++;
      return route.fulfill({ json: {
        id: hash, hash, ledger: scopedRowIds.ledger, paging_token: token.toString(), successful: false,
        source_account: scopedRowIds.account, operation_count: 2, created_at: createdAt, fee_charged: "100",
      } });
    });

    await page.goto(`/assets/${encodeURIComponent(asset)}/transfers`);
    const transfers = page.getByRole("region", { name: "Recorded asset transfers", exact: true });
    const trigger = transfers.getByRole("link", { name: "Payment", exact: true }).filter({ visible: true });
    await expect(trigger).toHaveAttribute("href", operationPath);
    await trigger.focus();
    const preview = page.locator('[data-slot="hover-card-content"]');
    const open = preview.getByRole("link", { name: "Open record", exact: true });
    await expect(open).toHaveAttribute("href", operationPath);
    if (evidence === "foreign") {
      await expect(preview.getByText("Preview unavailable. Open the record to retry.", { exact: true })).toBeVisible({ timeout: 4000 });
      await expect(preview.getByText(foreignId, { exact: true })).toHaveCount(0);
    } else {
      await expect(preview.getByText("Reported status", { exact: true })).toBeVisible({ timeout: 4000 });
      await expect(preview.getByText(operationId, { exact: true })).toBeVisible();
      await expect(preview.getByText("Successful", { exact: true })).toBeVisible();
    }
    expect(operationReads).toBe(1);
    expect(parentReads).toBe(0);

    if (evidence === "matching") {
      await trigger.press("Enter");
      await expect(page).toHaveURL(operationPath);
      const main = page.getByRole("main");
      await expect(main.getByText("The operation and its parent transaction report different outcomes.", { exact: true })).toBeVisible();
      await expect(main.getByText("Result unavailable", { exact: true })).toBeVisible();
      expect(parentReads).toBe(1);
    }
  });
}

test("an operation's transaction preview shows its ledger and keeps the requested fee-bump alias", async ({ page }) => {
  await installScopedRowFixtures(page);
  const inner = "c".repeat(64);
  const alias = inner.toUpperCase();
  const aliasPath = "/transactions/" + alias;
  await page.route("**/api/orion" + operationPath, route => route.fulfill({
    json: { ...operation, transaction_hash: alias },
  }));
  await page.route(url => url.pathname === "/api/orion" + aliasPath, route => route.fulfill({
    contentType: "application/hal+json",
    json: {
      id: hash, hash, ledger: scopedRowIds.ledger, paging_token: token.toString(), successful: true,
      source_account: scopedRowIds.account, operation_count: 2, created_at: createdAt, fee_charged: "100", max_fee: "200",
      inner_transaction: { hash: inner },
      _links: { self: { href: `https://pubnet.stellarchain.io${parentPath}` } },
    },
  }));

  await page.goto(operationPath);
  const main = page.getByRole("main");
  const record = main.getByLabel("Operation record", { exact: true });
  const trigger = record.getByRole("link", { name: alias.slice(0, 12) + "…" + alias.slice(-12), exact: true });
  await expect(trigger).toHaveAttribute("href", aliasPath);
  await trigger.focus();

  const preview = page.locator('[data-slot="hover-card-content"]');
  await expect(preview.getByRole("link", { name: "Open record", exact: true })).toHaveAttribute("href", aliasPath);
  await expect(preview.getByText(hash, { exact: true })).toBeVisible({ timeout: 4000 });
  await expect(preview.getByText(String(scopedRowIds.ledger), { exact: true })).toBeVisible({ timeout: 4000 });

  await trigger.press("Enter");
  await expect(page).toHaveURL(aliasPath);
  await expect(main.getByRole("heading", { name: "Transaction", exact: true })).toBeVisible();
  // Not all of its operations are served here, so the one heading names the record, beside the record's own hash.
  const header = main.locator('[data-slot="transaction-detail"] [data-slot="entity-hero"]');
  await expect(header.locator(`code[title="${hash}"]`)).toBeVisible();
  await expect(main.getByRole("heading", { level: 1 })).toHaveCount(1);
});
