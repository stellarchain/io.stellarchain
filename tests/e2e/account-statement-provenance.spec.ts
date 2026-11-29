import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import { installScopedRowFixtures, scopedRowIds } from "./scoped-row-fixtures";

const { account, ledger } = scopedRowIds;
const sender = "GDUY7J7A33TQWOSOQGDO776GGLM3UQERL4J3SPT56F6YS4ID7MLDERI4";
const recipient = "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN";
const date = "2026-11-07";
const accountPath = "/accounts/" + account;

function operation(sequence: number, created_at: string) {
  const id = String((BigInt(sequence) << BigInt(32)) + BigInt(4097));
  return {
    id, paging_token: id, created_at,
    transaction_hash: sequence.toString(16).padStart(64, "0"),
    transaction_successful: true,
  };
}

async function prepareStatement(
  page: Page, origin: string, kind: "payments" | "operations", records: unknown[],
  coverage = "complete", recordCount = records.length,
) {
  await installScopedRowFixtures(page, { activityOrigin: origin });
  await page.clock.setFixedTime(new Date("2026-11-08T12:00:00Z"));
  const low = { sequence: ledger - 3, closed_at: "2026-11-06T23:59:00Z" };
  const head = { sequence: ledger + 1, closed_at: "2026-11-08T00:05:00Z" };
  await page.route(url => url.pathname === "/api/horizon" + accountPath + "/" + kind &&
    url.searchParams.get("join") === "transactions", route => route.fulfill({ json: {
    _embedded: { records },
    has_more: false,
    coverage: { complete: true, minimum_ledger: low.sequence, valid_through: head.sequence },
  } }));
  await page.route(url => url.pathname === "/api/horizon/ledgers" && url.searchParams.get("limit") === "1", route =>
    route.fulfill({ json: { _embedded: { records: [head] } } }));
  await page.route(url => url.pathname === "/api/horizon/ledgers/" + low.sequence, route => route.fulfill({ json: low }));

  await page.goto(accountPath);
  await page.getByRole("button", { name: /^Download a statement for account / }).click();
  const dialog = page.getByRole("dialog", { name: "Account statement (CSV)", exact: true });
  if (kind === "operations") {
    await dialog.getByRole("combobox", { name: "Content", exact: true }).click();
    await page.getByRole("option", { name: "All operations (one row each)", exact: true }).click();
  }
  await dialog.getByLabel("From (UTC)").fill(date);
  await dialog.getByLabel("To (UTC)").fill(date);
  await dialog.getByRole("button", { name: "Prepare statement", exact: true }).click();
  const status = dialog.locator('[data-slot="statement-status"]');
  await expect(status).toHaveAttribute("data-state", coverage, { timeout: 6000 });
  await expect(status).toContainText(`${recordCount} ${recordCount === 1 ? "record" : "records"} from ${date}`);
  const [file] = await Promise.all([
    page.waitForEvent("download"),
    dialog.getByRole("button", { name: "Download CSV", exact: true }).click(),
  ]);
  return readFile(await file.path(), "utf8");
}

for (const kind of ["payments", "operations"] as const) {
  test(`the ${kind} statement ignores unrelated joined transaction evidence`, async ({ page, baseURL }) => {
    const own = operation(ledger, date + "T23:25:42Z");
    const later = operation(ledger - 1, date + "T22:25:42Z");
    const payment = { type: "payment", source_account: sender, from: sender, to: account, asset_type: "native" };
    const rows = [{
      ...own, ...payment, amount: "12.5000000",
      transaction: { hash: "d".repeat(64), memo_type: "text", memo: "foreign joined memo", successful: false },
    }, {
      ...later, ...payment, amount: "7.0000000",
      transaction: { id: later.transaction_hash, hash: later.transaction_hash, memo_type: "text", memo: "verified memo", successful: true },
    }];
    const csv = await prepareStatement(page, new URL(baseURL!).origin, kind, rows);

    expect(csv).toContain("# Coverage: Complete");
    expect(csv).not.toContain("foreign joined memo");
    expect(csv).toContain("verified memo");
    expect(csv).toContain(own.id);
    if (kind === "payments") expect(csv).toContain(`,payment,in,${sender},${account},12.5000000,`);
  });
}

test("the payment statement keeps account-scoped Soroban movements and operation coverage", async ({ page, baseURL }) => {
  const own = operation(ledger, date + "T23:25:42Z");
  const unrelated = operation(ledger - 1, date + "T22:25:42Z");
  const soroban = { type: "invoke_host_function", source_account: account, transaction: { memo_type: "none" } };
  const foreignTransfer = { type: "transfer", from: sender, to: recipient, amount: "2.3620938", asset_type: "native" };
  const records = [{
    ...own, ...soroban,
    asset_balance_changes: [
      { type: "transfer", from: account, to: sender, amount: "19.2352889", asset_type: "native" },
      foreignTransfer,
      { type: "mint", to: account, amount: "0.0000001", asset_type: "native" },
      { type: "burn", from: account, amount: "2.5000000", asset_type: "native" },
      { type: "clawback", from: account, amount: "1.1000000", asset_type: "native" },
    ],
  }, {
    ...unrelated, ...soroban, asset_balance_changes: [foreignTransfer],
  }];
  const csv = await prepareStatement(page, new URL(baseURL!).origin, "payments", records);

  expect(csv).toContain("# Coverage: Complete");
  expect(csv).toContain(`,invoke_host_function:transfer,out,${account},${sender},19.2352889,`);
  expect(csv).toContain(`,invoke_host_function:mint,in,,${account},0.0000001,`);
  expect(csv).toContain(`,invoke_host_function:burn,out,${account},,2.5000000,`);
  expect(csv).toContain(`,invoke_host_function:clawback,out,${account},,1.1000000,`);
  expect(csv).not.toContain(foreignTransfer.amount);
  expect(csv).not.toContain(unrelated.id);
  expect(csv.match(/^2026-11-07T/gm)).toHaveLength(4);
});

test("the operations statement verifies account membership and preserves the sponsored prefix", async ({ page, baseURL }) => {
  const own = { ...operation(ledger, date + "T23:25:42Z"), source_account: account };
  const sponsored = { ...operation(ledger - 1, date + "T22:25:42Z"), source_account: sender, sponsor: account };
  const foreign = { ...operation(ledger - 2, date + "T21:25:42Z"), source_account: sender };
  const csv = await prepareStatement(page, new URL(baseURL!).origin, "operations", [own, sponsored, foreign].map(row => ({
    ...row, type: "manage_data", type_i: 10, name: "example", value: "YQ==",
    transaction: { hash: row.transaction_hash, memo_type: "none", successful: true },
  })), "partial", 2);

  expect(csv).toContain("# Coverage: Partial");
  expect(csv).toContain("operations outside this account");
  expect(csv).toContain(own.id);
  expect(csv).toContain(sponsored.id);
  expect(csv).not.toContain(foreign.id);
  expect(csv).not.toContain(foreign.created_at);
});

test("the operations statement withholds conflicting transaction outcomes for an exact parent", async ({ page, baseURL }) => {
  const disputed = { ...operation(ledger, date + "T23:25:42Z"), source_account: account };
  const failed = { ...operation(ledger - 1, date + "T22:25:42Z"), source_account: account, transaction_successful: false };
  const rows = [{
    ...disputed, type: "manage_data", type_i: 10, name: "example", value: "YQ==",
    transaction: { hash: disputed.transaction_hash, memo_type: "none", successful: false },
  }, {
    ...failed, type: "manage_data", type_i: 10, name: "example", value: "YQ==",
    transaction: { hash: failed.transaction_hash, memo_type: "none", successful: false },
  }];
  const csv = await prepareStatement(page, new URL(baseURL!).origin, "operations", rows);

  expect(csv).toContain("# Coverage: Complete");
  expect(csv).toContain(`,manage_data,${account},,none,,${disputed.transaction_hash},${disputed.id}`);
  expect(csv).toContain(`,manage_data,${account},false,none,,${failed.transaction_hash},${failed.id}`);
});

for (const kind of ["payments", "operations"] as const) {
  test(`the ${kind} statement stops before a contradictory operation cursor`, async ({ page, baseURL }) => {
    const own = operation(ledger, date + "T23:25:42Z");
    const disputed = operation(ledger - 1, date + "T22:25:42Z");
    const details = { type: "payment", source_account: sender, from: sender, to: account, asset_type: "native" };
    const rows = [
      { ...own, ...details, amount: "12.5000000" },
      { ...disputed, ...details, amount: "7.0000000", paging_token: operation(ledger - 2, date + "T21:25:42Z").paging_token },
    ];
    const csv = await prepareStatement(page, new URL(baseURL!).origin, kind, rows, "partial", 1);

    expect(csv).toContain("# Coverage: Partial");
    expect(csv).toContain("paging cursor does not match the operation identity");
    expect(csv).toContain(own.id);
    expect(csv).not.toContain(disputed.id);
    expect(csv).not.toContain(disputed.created_at);
  });
}
