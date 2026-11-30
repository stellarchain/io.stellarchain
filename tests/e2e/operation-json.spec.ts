import { expect, test, type Locator, type Page } from "@playwright/test";
import { Address, encodeMuxedContractAddress, nativeToScVal } from "@stellar/stellar-sdk/base";
import { installScopedRowFixtures } from "./scoped-row-fixtures";

const source = "GC4DMGR7ZYSUEA6XI2BK5ZDFBKBH4JHQVZD5RFG655VR2ZMIVSDMXEA7";
const transaction = {
  id: "a".repeat(64), hash: "a".repeat(64), ledger: 65704092, successful: true,
  source_account: source, fee_charged: "100", operation_count: 1,
  created_at: "2026-11-27T19:08:57Z", _links: {},
};
const operation = {
  id: "282196926354292737", paging_token: "282196926354292737",
  type: "manage_sell_offer", type_i: 3, source_account: source,
  transaction_hash: transaction.hash, transaction_successful: true,
  created_at: transaction.created_at, amount: "134.1896514", price: "0.0352969",
  price_r: { n: 75799470, d: 2147483647 }, offer_id: "1867829875",
  // UI-only fallback fields cover unknown objects, array delimiters and long tokens.
  audit_fields: [{ cursor: "9007199254740993", decimal: "1.0000000", enabled: false, missing: null, data: "ab".repeat(250) }, []],
  audit_empty: {},
  _links: {},
};

async function installOperation(page: Page) {
  await installScopedRowFixtures(page);
  await page.addInitScript(() => {
    let copied = "";
    Object.defineProperty(navigator, "clipboard", { value: {
      writeText: (value: string) => { copied = value; return Promise.resolve(); },
      readText: () => Promise.resolve(copied),
    } });
  });
  await page.route(/\/api\/horizon\/operations\?/, route =>
    route.fulfill({ json: { _embedded: { records: [operation] }, has_more: false, _links: {} } }),
  );
  await page.route(`**/api/horizon/operations/${operation.id}`, route => route.fulfill({ json: operation }));
  await page.route(url => url.pathname === `/api/horizon/transactions/${transaction.hash}`, route => route.fulfill({ json: transaction }));
}

async function expectFields(scope: Locator) {
  for (const key of ["price_r", "audit_fields", "audit_empty"] as const) {
    const region = scope.getByRole("region", { name: `${key} JSON`, exact: true });
    await expect(region).toBeVisible({ timeout: 3000 });
    expect(await region.locator("code").textContent()).toBe(JSON.stringify(operation[key], null, 2));
  }
  await expect(scope.getByText(operation.amount, { exact: true })).toBeVisible();
  await expect(scope.getByText(operation.price, { exact: true })).toBeVisible();
  await expect(scope.getByText(operation.offer_id, { exact: true })).toBeVisible();
}

async function expectNoPageOverflow(page: Page) {
  const widths = await page.evaluate(() => ({ content: document.documentElement.scrollWidth, viewport: innerWidth }));
  expect(widths.content).toBeLessThanOrEqual(widths.viewport + 1);
  if (page.viewportSize()!.width === 390) expect(widths.viewport).toBe(390);
}

test("expanded operation rows format and copy structured source fields", async ({ page }) => {
  await installOperation(page);
  await page.goto("/operations?view=records");
  const row = page.locator(`[data-operation-id="${operation.id}"]`);
  const disclosure = row.getByRole("button", { name: new RegExp(`operation ${operation.id}$`) });
  await disclosure.focus();
  await expect(disclosure).toBeFocused();
  await page.keyboard.press("Enter");
  const details = row.locator('[data-slot="account-operation-details"]');
  await expect(details).toBeVisible();
  await expectFields(details);
  await expect(details.getByText(operation.id, { exact: true })).toBeVisible();
  await expect(details.getByRole("link", { name: "Full operation", exact: true })).toHaveAttribute("href", `/operations/${operation.id}`);

  const price = details.getByRole("region", { name: "price_r JSON", exact: true });
  await expect(price).toHaveAttribute("tabindex", "0");
  await price.focus();
  await expect(price).toBeFocused();
  const copy = details.getByRole("button", { name: "Copy price_r JSON", exact: true });
  await copy.focus();
  await page.keyboard.press("Enter");
  await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe(JSON.stringify(operation.price_r, null, 2));
  await expectNoPageOverflow(page);
});

test("operation detail formats structured fields and retains the complete source record", async ({ page }) => {
  await installOperation(page);
  await page.goto(`/operations/${operation.id}`);
  const decoded = page.getByRole("tabpanel", { name: "Decoded action" });
  await expect(decoded.getByText("Operation fields", { exact: true })).toBeVisible();
  await expectFields(decoded);
  await expectNoPageOverflow(page);

  await page.goto(`/operations/${operation.id}?tab=technical`);
  const raw = page.getByRole("region", { name: "Operation source record JSON", exact: true });
  await expect(raw).toBeVisible();
  expect(await raw.textContent()).toBe(JSON.stringify(operation, null, 2));
  await expectNoPageOverflow(page);
});

test("manage data names and values stay literal in expanded rows and operation details", async ({ page }) => {
  await installOperation(page);
  // This is both a valid address spelling and base64 for 42 bytes. A Manage Data
  // key can use the spelling without referring to that account.
  const literal = "GDUY7J7A33TQWOSOQGDO776GGLM3UQERL4J3SPT56F6YS4ID7MLDERI4";
  const values = [literal, "", null, undefined];
  const parentToken = BigInt(operation.id) - BigInt(1);
  const records = values.map((value, index) => {
    const id = (parentToken + BigInt(values.length - index)).toString();
    return {
      id, paging_token: id, type: "manage_data", type_i: 10, source_account: source,
      transaction_hash: transaction.hash, transaction_successful: true, created_at: transaction.created_at,
      name: literal, value, _links: {},
    };
  });
  await page.route("**/api/horizon/operations?**", route => route.fulfill({ json: {
    _embedded: { records }, has_more: false, _links: {},
  } }));
  await page.route(url => url.pathname === `/api/horizon/transactions/${transaction.hash}`, route => route.fulfill({ json: {
    ...transaction, paging_token: parentToken.toString(), operation_count: records.length,
  } }));
  for (const record of records) {
    await page.route(`**/api/horizon/operations/${record.id}`, route => route.fulfill({ json: record }));
  }

  const expectDataFields = async (scope: Locator, value: string | null | undefined) => {
    const name = scope.getByText("Name", { exact: true }).locator("..").locator("dd");
    await expect(name.getByRole("link")).toHaveCount(0);
    await expect(name.locator("code")).toHaveText(literal);
    const valueLabel = scope.getByText("Value", { exact: true });
    if (value === undefined) {
      await expect(valueLabel).toHaveCount(0);
      return;
    }
    const field = valueLabel.locator("..").locator("dd");
    if (value === literal) {
      await expect(field.getByRole("link")).toHaveCount(0);
      await expect(field.locator("code")).toHaveText(literal);
      const copy = field.getByRole("button", { name: "Copy data value", exact: true });
      await copy.focus();
      await expect(copy).toBeFocused();
      await page.keyboard.press("Enter");
      await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe(literal);
    } else {
      await expect(field.getByRole("region", { name: "value JSON", exact: true }).locator("code")).toHaveText(JSON.stringify(value));
    }
  };

  await page.goto("/operations?view=records");
  for (const record of records) {
    const row = page.locator(`[data-operation-id="${record.id}"]`);
    await row.getByRole("button", { name: /· operation / }).click();
    await expectDataFields(row.locator('[data-slot="account-operation-details"]'), record.value);
  }
  await expectNoPageOverflow(page);

  for (const record of records) {
    await page.goto(`/operations/${record.id}`);
    await expectDataFields(page.getByRole("tabpanel", { name: "Decoded action" }), record.value);
  }
  await page.goto(`/operations/${records[1].id}?tab=technical`);
  const raw = page.getByRole("region", { name: "Operation source record JSON", exact: true });
  await expect(raw).toBeVisible();
  expect(await raw.textContent()).toBe(JSON.stringify(records[1], null, 2));
  await expectNoPageOverflow(page);
});

test("operation overview withholds an invalid Classic amount and keeps its raw value", async ({ page }) => {
  await installOperation(page);
  const payment = {
    ...operation, type: "payment", type_i: 1, amount: "0.00000001", asset_type: "native",
    from: source, to: "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN",
  };
  await page.route(`**/api/horizon/operations/${operation.id}`, route => route.fulfill({ json: payment }));
  await page.goto(`/operations/${operation.id}`);

  const action = page.getByRole("article", { name: "Action", exact: true });
  await expect(action).toContainText("Amount unavailable", { timeout: 5000 });
  await expect(page.getByText("Evidenced asset movements", { exact: true })).toHaveCount(0);
  await expect(page.getByRole("tabpanel", { name: "Decoded action" }).getByText(payment.amount, { exact: true })).toBeVisible();
  await page.goto(`/operations/${operation.id}?tab=technical`);
  await expect(page.getByRole("region", { name: "Operation source record JSON", exact: true }))
    .toContainText('"amount": "0.00000001"');
});

test("the action card identifies an unavailable operation result", async ({ page }) => {
  await installOperation(page);
  await page.route(`**/api/horizon/operations/${operation.id}`, route => route.fulfill({ json: {
    ...operation, transaction_successful: undefined,
  } }));
  await page.goto(`/operations/${operation.id}`);
  const action = page.getByRole("article", { name: "Action", exact: true });
  await expect(action).toContainText("Execution result unavailable", { timeout: 5000 });
  await expect(page.getByText("Result unavailable", { exact: true })).toBeVisible();
});

test("operation detail keeps each reported muxed contract destination exact", async ({ page }) => {
  await installOperation(page);
  const contract = "CBGSBKYMYO6OMGHQXXNOBRGVUDFUDVC2XLC3SXON5R2SNXILR7XCKKY3";
  const id = "18446744073709551615";
  const address = encodeMuxedContractAddress(contract, id);
  const changes = [
    { type: "transfer", from: source, to: contract, destination_muxed_id: id, asset_type: "native", amount: "1.0000000" },
    { type: "mint", to: contract, destination_muxed_id: "0", asset_type: "native", amount: "2.0000000" },
    { type: "transfer", from: source, to: contract, destination_muxed_id: "18446744073709551616", asset_type: "native", amount: "3.0000000" },
  ];
  await page.route(`**/api/horizon/operations/${operation.id}`, route => route.fulfill({ json: {
    ...operation, type: "invoke_host_function", type_i: 24, asset_balance_changes: changes,
  } }));
  await page.goto(`/operations/${operation.id}`);
  await expect(page.getByText("Muxed contract destinations", { exact: true })).toBeVisible({ timeout: 3000 });
  await expect(page.getByRole("link", { name: address, exact: true })).toHaveAttribute("href", `/tools?tool=address#q=${address}`);
  await expect(page.getByText(id, { exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: encodeMuxedContractAddress(contract, "0"), exact: true })).toBeVisible();
  await expect(page.getByText(changes[2].destination_muxed_id, { exact: true })).toHaveCount(0);
  await expectNoPageOverflow(page);
});

test("Soroban inspection distinguishes a numeric-key map from bytes and retains undecoded XDR", async ({ page }) => {
  await installOperation(page);
  const contract = "CBGSBKYMYO6OMGHQXXNOBRGVUDFUDVC2XLC3SXON5R2SNXILR7XCKKY3";
  const parameters = [
    { type: "Address", value: new Address(contract).toScVal() },
    { type: "Symbol", value: nativeToScVal("inspect", { type: "symbol" }) },
    { type: "Map", value: nativeToScVal(new Map([[0, 12], [1, 255]])) },
    { type: "Bytes", value: nativeToScVal(new Uint8Array([12, 255])) },
  ].map(({ type, value }) => ({ type, value: value.toXdr("base64") }));
  const undecoded = "invalid";
  await page.route(`**/api/horizon/operations/${operation.id}`, route => route.fulfill({ json: {
    ...operation, type: "invoke_host_function", type_i: 24, function: "invoke_contract",
    parameters: [...parameters, { type: "Unknown", value: undecoded }],
  } }));
  await page.goto(`/operations/${operation.id}`);
  const invocation = page.getByRole("table").filter({ has: page.getByRole("columnheader", { name: "Decoded value" }) });
  const rows = invocation.getByRole("row");
  await expect(rows.nth(1)).toContainText("map[2]");
  await expect(rows.nth(1)).toContainText("255");
  await expect(rows.nth(1).getByRole("button", { name: /as hex/ })).toHaveCount(0);
  await expect(rows.nth(2)).toContainText("0cff");
  await rows.nth(2).getByRole("button", { name: "Copy argument 2 as hex" }).click();
  await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe("0cff");
  await rows.nth(3).getByRole("button", { name: "Raw XDR" }).click();
  await expect(rows.nth(3).locator("pre")).toHaveText(undecoded);
});

test("Soroban strings expose empty text, exact whitespace, and invalid UTF-8", async ({ page }) => {
  await installOperation(page);
  const contract = "CBGSBKYMYO6OMGHQXXNOBRGVUDFUDVC2XLC3SXON5R2SNXILR7XCKKY3";
  const whitespace = " A   B\nC ";
  const toStringValue = (value: string | Uint8Array) => nativeToScVal(value, { type: "string" });
  const parameters = [
    { type: "Address", value: new Address(contract).toScVal() },
    { type: "Symbol", value: nativeToScVal("inspect", { type: "symbol" }) },
    { type: "String", value: toStringValue("") },
    { type: "String", value: toStringValue("0xff") },
    { type: "String", value: toStringValue(Uint8Array.of(255)) },
    { type: "Map", value: nativeToScVal(new Map([["", whitespace]])) },
  ].map(({ type, value }) => ({ type, value: value.toXdr("base64") }));
  const record = {
    ...operation, type: "invoke_host_function", type_i: 24,
    function: "invoke_contract", parameters,
  };
  await page.route("**/api/horizon/operations?**", route => route.fulfill({ json: {
    _embedded: { records: [record] }, has_more: false, _links: {},
  } }));
  await page.route(`**/api/horizon/operations/${record.id}`, route => route.fulfill({ json: record }));

  await page.goto(`/operations/${record.id}`);
  const table = page.getByRole("table").filter({ has: page.getByRole("columnheader", { name: "Decoded value" }) });
  const rows = table.getByRole("row");
  await expect(rows.nth(1).getByText('""', { exact: true })).toBeVisible({ timeout: 3000 });
  await expect(rows.nth(2).getByText('"0xff"', { exact: true })).toBeVisible();
  await expect(rows.nth(3).getByText("0xff", { exact: true })).toBeVisible();
  await expect(rows.nth(3)).toContainText("Invalid UTF-8");
  const map = rows.nth(4);
  await expect(map.getByText('""', { exact: true })).toBeVisible();
  const mapValue = map.getByText(JSON.stringify(whitespace), { exact: true });
  await expect(mapValue).toBeVisible();
  expect(await mapValue.textContent()).toBe(JSON.stringify(whitespace));
  await expectNoPageOverflow(page);

  await page.goto("/operations?view=records");
  const row = page.locator(`[data-operation-id="${record.id}"]`);
  await row.getByRole("button", { name: /· operation / }).click();
  const details = row.getByRole("region", { name: `Operation ${record.id} details`, exact: true });
  await expect(details.getByText('""', { exact: true })).toHaveCount(2);
  await expect(details.getByText('"0xff"', { exact: true })).toBeVisible();
  await expect(details.getByText("0xff", { exact: true })).toBeVisible();
  await expect(details.getByText(/Invalid UTF-8/)).toBeVisible();
  expect(await details.getByText(JSON.stringify(whitespace), { exact: true }).textContent()).toBe(JSON.stringify(whitespace));
  await expectNoPageOverflow(page);
});
