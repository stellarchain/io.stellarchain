import { expect, test } from "@playwright/test";
import { encodeMuxedContractAddress } from "@stellar/stellar-sdk/base";
import { installScopedRowFixtures } from "./scoped-row-fixtures";

test("contradictory parent outcome withholds derived muxed destinations and keeps raw source", async ({ page }) => {
  await installScopedRowFixtures(page);
  const id = "282196926354292737";
  const hash = "a".repeat(64);
  const source = "GC4DMGR7ZYSUEA6XI2BK5ZDFBKBH4JHQVZD5RFG655VR2ZMIVSDMXEA7";
  const contract = "CBGSBKYMYO6OMGHQXXNOBRGVUDFUDVC2XLC3SXON5R2SNXILR7XCKKY3";
  const destinationId = "18446744073709551615";
  const createdAt = "2026-11-27T19:08:57Z";
  const operation = {
    id, paging_token: id, type: "invoke_host_function", type_i: 24,
    source_account: source, transaction_hash: hash, transaction_successful: true,
    created_at: createdAt, _links: {},
    asset_balance_changes: [{ type: "mint", to: contract, destination_muxed_id: destinationId, asset_type: "native", amount: "2.0000000" }],
  };
  await page.route(`**/api/horizon/operations/${id}`, route => route.fulfill({ json: operation }));
  await page.route(`**/api/horizon/transactions/${hash}?operation_parent=1`, route => route.fulfill({ json: {
    id: hash, hash, paging_token: (BigInt(id) - BigInt(1)).toString(), ledger: 65704092,
    successful: false, source_account: source, fee_charged: "100", operation_count: 1,
    created_at: createdAt, _links: {},
  } }));

  const path = `/operations/${id}`;
  await page.goto(path);
  await expect(page.getByText("The operation and its parent transaction report different outcomes.", { exact: true })).toBeVisible();
  await expect(page.getByText("Muxed contract destinations", { exact: true })).toHaveCount(0, { timeout: 3000 });
  await expect(page.getByRole("link", { name: encodeMuxedContractAddress(contract, destinationId), exact: true })).toHaveCount(0);

  await page.goto(`${path}?tab=technical`);
  const raw = page.getByRole("region", { name: "Operation source record JSON", exact: true });
  await expect(raw).toBeVisible();
  expect(await raw.textContent()).toBe(JSON.stringify(operation, null, 2));
});
