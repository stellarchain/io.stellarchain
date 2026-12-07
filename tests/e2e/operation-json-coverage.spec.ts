import { expect, test } from "@playwright/test";
import { Address, nativeToScVal } from "@stellar/stellar-sdk/base";
import { fieldLabel } from "../../src/lib/stellar-model";
import { TRANSACTION_OPERATION_TYPES } from "../../src/lib/transaction-records";
import { installScopedRowFixtures } from "./scoped-row-fixtures";

const source = "GBFJ5TMQINXXKN2CO3NFT2ESI4RZONHHBQ65CFWSWYUWUDSIPU6HWET2";
const recipient = "GDUY7J7A33TQWOSOQGDO776GGLM3UQERL4J3SPT56F6YS4ID7MLDERI4";
const contract = "CBGSBKYMYO6OMGHQXXNOBRGVUDFUDVC2XLC3SXON5R2SNXILR7XCKKY3";
const balanceId = "0".repeat(8) + "f".repeat(64);
const poolId = "b".repeat(64);
const amount = "134.1896514";
const price = { n: 75799470, d: 2147483647 };
const credit = { asset_type: "credit_alphanum4", asset_code: "BLND", asset_issuer: source };
const offer = {
  amount,
  price: "0.0352969",
  price_r: price,
  buying_asset_type: "native",
  selling_asset_type: credit.asset_type,
  selling_asset_code: credit.asset_code,
  selling_asset_issuer: credit.asset_issuer,
  offer_id: "9223372036854775807",
};
const path = { from: source, to: recipient, asset_type: "native", amount, source_amount: "200.0000000", source_asset_type: "native" };
const reserves = [{ asset: "native", amount }, { asset: `BLND:${source}`, amount: "0.0000000" }];
const fieldsByType: Record<string, Record<string, unknown>> = {
  create_account: { funder: source, account: recipient, starting_balance: "1.0000000" },
  payment: { from: source, to: recipient, ...credit, amount },
  path_payment_strict_receive: { ...path, source_max: "210.0000000", path: [credit] },
  manage_sell_offer: offer,
  create_passive_sell_offer: { ...offer, offer_id: 0 },
  set_options: { signer_key: recipient, signer_weight: 0, set_flags: [1, 4], set_flags_s: ["auth_required_flag", "auth_immutable_flag"], clear_flags: [], clear_flags_s: [] },
  change_trust: { ...credit, limit: "922337203685.4775807" },
  allow_trust: { ...credit, trustor: recipient, authorize: false },
  account_merge: { into: recipient },
  inflation: {},
  manage_data: { name: "config.memo_required", value: "MQ==" },
  bump_sequence: { bump_to: "9223372036854775807" },
  manage_buy_offer: offer,
  path_payment_strict_send: { ...path, destination_min: "100.0000000", path: [] },
  create_claimable_balance: {
    asset: "native", amount,
    claimants: [{ destination: recipient, predicate: { and: [{ rel_before: "60" }, { not: { unconditional: true } }] } }],
  },
  claim_claimable_balance: { balance_id: balanceId, claimant: recipient },
  begin_sponsoring_future_reserves: { sponsored_id: recipient },
  end_sponsoring_future_reserves: { begin_sponsor: source },
  revoke_sponsorship: { offer_id: offer.offer_id },
  clawback: { from: recipient, ...credit, amount },
  clawback_claimable_balance: { balance_id: balanceId },
  set_trust_line_flags: { ...credit, trustor: recipient, set_flags: [], clear_flags: [2] },
  liquidity_pool_deposit: {
    liquidity_pool_id: poolId, reserves_max: reserves, min_price: offer.price,
    min_price_r: price, max_price: "1.0000000", max_price_r: { n: 1, d: 1 },
    reserves_deposited: reserves, shares_received: amount,
  },
  liquidity_pool_withdraw: { liquidity_pool_id: poolId, reserves_min: reserves, shares: amount, reserves_received: reserves },
  invoke_host_function: {
    function: "invoke_contract",
    parameters: [
      { type: "Address", value: new Address(contract).toScVal().toXdr("base64") },
      { type: "Symbol", value: nativeToScVal("record", { type: "symbol" }).toXdr("base64") },
      { type: "Vec", value: nativeToScVal([false, "9223372036854775807"]).toXdr("base64") },
    ],
  },
  extend_footprint_ttl: { extend_to: 120 },
  restore_footprint: {},
  manage_offer: offer,
  bump_footprint_expiration: { ledgers_to_expire: 120 },
  future_operation: { new_field: { nested: [null, false, 0, "0001", [], {}, ["a", "b"]] } },
};

test("each operation kind retains its source fields when expanded", async ({ page }) => {
  const types = [
    ...TRANSACTION_OPERATION_TYPES.map(({ type }) => type),
    "manage_offer", "bump_footprint_expiration", "future_operation",
  ];
  expect(Object.keys(fieldsByType).sort()).toEqual([...types].sort());
  const operations = types.map((type, index) => {
    const id = (BigInt("282197038023131138") - (BigInt(index) << BigInt(12))).toString();
    return {
      _links: {}, id, paging_token: id, type, source_account: source,
      transaction_hash: "00000001" + "a".repeat(56),
      transaction_successful: true, created_at: "2026-11-07T23:25:42Z",
      ...fieldsByType[type],
    };
  });
  const unknown = operations.at(-1)!;
  await installScopedRowFixtures(page);
  await page.route("**/api/orion/operations?**", route => route.fulfill({
    json: { _embedded: { records: operations }, has_more: false, _links: {} },
  }));
  await page.route(`**/api/orion/operations/${unknown.id}`, route => route.fulfill({ json: unknown }));
  await page.goto("/operations?view=records");
  await expect(page.locator('[data-slot="operation-activity-row"]')).toHaveCount(types.length);

  for (const operation of operations) {
    await test.step(operation.type, async () => {
      const row = page.locator(`[data-operation-id="${operation.id}"]`);
      // A row's summary can put an address in its middle, and an address is its own target: click the row's edge.
      await row.getByRole("button", { name: /· operation / }).click({ position: { x: 6, y: 6 } });
      const details = row.locator('[data-slot="account-operation-details"]');
      const href = `/operations/${operation.id}`;
      await expect(details.getByText(operation.id, { exact: true })).toBeVisible();
      await expect(details.getByRole("link", { name: "Full operation", exact: true })).toHaveAttribute("href", href);
      for (const [field, value] of Object.entries(fieldsByType[operation.type])) {
        if (field === "function" || field === "parameters" || (field === "from" && value === source)) continue;
        // Every source field is listed under a readable label: `asset_type` reads "Asset type".
        const label = details.getByText(fieldLabel(field), { exact: true });
        await expect(label).toBeVisible();
        if (typeof value === "object") {
          const json = details.getByRole("region", { name: `${field} JSON`, exact: true });
          await expect(json).toHaveAttribute("tabindex", "0", { timeout: 5000 });
          expect(await json.textContent()).toBe(JSON.stringify(value, null, 2));
        } else if (value !== source && value !== recipient) {
          await expect(label.locator("..").locator("dd")).toHaveText(String(value));
        }
      }
      if (operation.type === "invoke_host_function") {
        const args = details.locator('[data-slot="decoded-operation-value"]');
        await expect(args.first()).toContainText("vec[2]");
        await expect(args.first()).toContainText("false");
        await expect(args.first()).toContainText("9223372036854775807");
      }
    });
  }

  await page.goto(`/operations/${unknown.id}?tab=technical`);
  const raw = page.getByRole("region", { name: "Operation source record JSON", exact: true });
  await expect(raw).toBeVisible();
  expect(await raw.textContent()).toBe(JSON.stringify(unknown, null, 2));
});
