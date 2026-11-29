import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";
import { StrKey } from "@stellar/stellar-sdk/base";
import { installScopedRowFixtures, scopedRowIds } from "./scoped-row-fixtures";

const { account, ledger } = scopedRowIds;
const muxedAccount = StrKey.encodeMed25519PublicKey(Buffer.concat([StrKey.decodeEd25519PublicKey(account), Buffer.alloc(8, 1)]));
const sender = "GDUY7J7A33TQWOSOQGDO776GGLM3UQERL4J3SPT56F6YS4ID7MLDERI4";
const recipient = "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN";
const date = "2026-11-07";
const accountPath = "/accounts/" + account;

function payment(sequence: number, created_at: string, to: string, amount: string) {
  const id = String((BigInt(sequence) << BigInt(32)) + BigInt(4097));
  return {
    id, paging_token: id, type: "payment", type_i: 1, created_at, from: sender, to, amount,
    asset_type: "native", transaction_hash: sequence.toString(16).padStart(64, "0"), transaction: { memo_type: "none" },
  };
}

test("the payment statement keeps only verified rows before a foreign payment and recovers on rerun", async ({ page, baseURL }) => {
  await installScopedRowFixtures(page, { activityOrigin: new URL(baseURL!).origin });
  await page.clock.setFixedTime(new Date("2026-11-08T12:00:00Z"));
  const own = payment(ledger, date + "T23:25:42Z", muxedAccount, "12.5000000");
  const foreign = {
    ...payment(ledger - 1, date + "T22:25:42Z", recipient, "765.4321000"),
    source_account: sender, transaction_successful: true,
  };
  const sponsored = {
    ...foreign, type: "create_account", type_i: 0, from: undefined, to: undefined,
    funder: sender, account: recipient, sponsor: account, starting_balance: "1.0000000",
  };
  const low = { sequence: ledger - 2, closed_at: "2026-11-06T23:59:00Z" };
  const head = { sequence: ledger + 1, closed_at: "2026-11-08T00:05:00Z" };
  let corrected = false;
  const reads: string[] = [];
  await page.route(url => url.pathname === "/api/horizon" + accountPath + "/payments" &&
    url.searchParams.get("join") === "transactions", route => {
    reads.push(new URL(route.request().url()).search);
    return route.fulfill({ json: {
      _embedded: { records: [own, corrected ? sponsored : foreign] },
      has_more: false,
      coverage: { complete: true, minimum_ledger: low.sequence, valid_through: head.sequence },
    } });
  });
  await page.route(url => url.pathname === "/api/horizon/ledgers" && url.searchParams.get("limit") === "1", route =>
    route.fulfill({ json: { _embedded: { records: [head] } } }));
  await page.route(url => url.pathname === "/api/horizon/ledgers/" + low.sequence, route => route.fulfill({ json: low }));

  await page.goto(accountPath);
  await page.getByRole("button", { name: /^Download a statement for account / }).click();
  const dialog = page.getByRole("dialog", { name: "Account statement (CSV)", exact: true });
  const status = dialog.locator('[data-slot="statement-status"]');
  const prepare = dialog.getByRole("button", { name: "Prepare statement", exact: true });
  const download = async () => {
    const [file] = await Promise.all([
      page.waitForEvent("download"),
      dialog.getByRole("button", { name: "Download CSV", exact: true }).click(),
    ]);
    return readFile(await file.path(), "utf8");
  };
  await dialog.getByLabel("From (UTC)").fill(date);
  await dialog.getByLabel("To (UTC)").fill(date);
  await prepare.click();
  await expect(status).toHaveAttribute("data-state", "partial");
  await expect(status).toContainText("1 record from " + date);
  await expect(status).toContainText("payments outside this account");
  const partial = await download();
  expect(partial).toContain("# Coverage: Partial");
  expect(partial).toContain(`,payment,in,${sender},${muxedAccount},12.5000000,`);
  expect(partial).not.toContain(foreign.id);
  expect(partial).not.toContain(foreign.amount);

  corrected = true;
  await dialog.getByRole("button", { name: "Start over", exact: true }).click();
  await prepare.click();
  await expect(status).toHaveAttribute("data-state", "complete");
  await expect(status).toContainText("2 records from " + date);
  const complete = await download();
  expect(complete).toContain("# Coverage: Complete");
  expect(complete).toContain(`,create_account,other,${sender},${recipient},1.0000000,`);
  expect(complete).not.toContain(foreign.amount);
  expect(reads).toEqual(Array(2).fill("?limit=200&order=desc&join=transactions"));
});
