import { Buffer } from "node:buffer";
import { StrKey } from "@stellar/stellar-sdk/base";
import { expect, test } from "@playwright/test";
import { installScopedRowFixtures, scopedRowIds } from "./scoped-row-fixtures";

const owner = scopedRowIds.account;
const foreign = "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN";
const detailPath = "/accounts/" + owner;
const muxedId = Buffer.alloc(8);
muxedId.writeBigUInt64BE(BigInt(42));
const muxed = StrKey.encodeMed25519PublicKey(Buffer.concat([StrKey.decodeEd25519PublicKey(owner), muxedId]));
const account = {
  id: owner, account_id: owner, sequence: "1", subentry_count: 0,
  last_modified_ledger: scopedRowIds.ledger, last_modified_time: "2026-11-07T23:25:42Z",
  // Liabilities are reported, as Orion does: an unreported one leaves the available balance unknown.
  balances: [{ asset_type: "native", balance: "100.0000001", buying_liabilities: "0.0000000", selling_liabilities: "0.0000000" }],
  thresholds: { low_threshold: 1, med_threshold: 1, high_threshold: 1 },
  flags: {}, signers: [{ key: owner, weight: 1, type: "ed25519_public_key" }],
  data: {}, num_sponsored: 0, num_sponsoring: 0,
};

test("account detail rejects a foreign account and recovers on retry", async ({ page }) => {
  await installScopedRowFixtures(page);
  const pageErrors: string[] = [];
  const foreignReads: string[] = [];
  page.on("pageerror", error => pageErrors.push(error.message));
  page.on("request", request => {
    const path = new URL(request.url()).pathname;
    if (path.startsWith("/api/orion/accounts/" + foreign)) foreignReads.push(path);
  });
  let allowMatch = false;
  let reads = 0;
  await page.route("**/api/orion" + detailPath, route => {
    reads++;
    return route.fulfill({ json: allowMatch ? account : {
      ...account, id: foreign, account_id: foreign,
      balances: [{ asset_type: "native", balance: "876543.2100001" }],
    } });
  });

  await page.goto(detailPath);
  const main = page.getByRole("main");
  const detailError = main.getByRole("alert").filter({ hasText: "The source did not return a valid record for this account." });
  const retry = detailError.getByRole("button", { name: "Try again", exact: true });
  const snapshot = main.getByRole("region", { name: "Account snapshot" });
  await expect(retry).toBeVisible({ timeout: 4000 });
  await expect(snapshot).toHaveCount(0);
  await expect(main.getByRole("button", { name: "Add to watchlist" })).toHaveCount(0);
  expect(reads).toBe(1);
  expect(foreignReads).toEqual([]);

  allowMatch = true;
  await retry.click();
  await expect(snapshot.getByText("99.0000001 available", { exact: true })).toBeVisible();
  await expect(main.getByRole("heading", { name: "Account " + owner, exact: true })).toBeVisible();
  await expect(retry).toHaveCount(0);
  await expect(page).toHaveURL(detailPath);
  expect(reads).toBe(2);
  expect(foreignReads).toEqual([]);
  expect(pageErrors).toEqual([]);
});

test("a muxed account link reads the underlying account at its canonical data path", async ({ page }) => {
  await installScopedRowFixtures(page);
  let reads = 0;
  await page.route("**/api/orion" + detailPath, route => {
    reads++;
    return route.fulfill({ json: account });
  });
  const alias = "/accounts/" + muxed;
  await page.goto(alias);
  const main = page.getByRole("main");
  await expect(main.getByRole("region", { name: "Account snapshot" }).getByText("99.0000001 available", { exact: true })).toBeVisible();
  await expect(main.getByRole("heading", { name: "Account " + owner, exact: true })).toBeVisible();
  await expect(page).toHaveURL(alias);
  expect(reads).toBe(1);
});

const merge = {
  type: "account_merge", account: owner, into: foreign,
  created_at: account.last_modified_time, transaction_hash: scopedRowIds.transaction,
};

test("a missing account can still show its verified merge history", async ({ page }) => {
  await installScopedRowFixtures(page);
  await page.route("**/api/orion" + detailPath, route => route.fulfill({
    status: 404, json: { title: "Resource Missing", detail: "The account was not found." },
  }));
  await page.route("**/api/orion" + detailPath + "/operations?order=desc&limit=1", route => route.fulfill({
    json: { _embedded: { records: [merge] } },
  }));
  await page.goto(detailPath);
  await expect(page.getByRole("main").getByText("This account was merged", { exact: true })).toBeVisible();
  await expect(page).toHaveURL(detailPath);
});

test("a settled account 404 replaces the last balances until a valid read restores them", async ({ page }) => {
  await installScopedRowFixtures(page);
  await page.clock.install({ time: new Date("2026-11-27T12:00:00Z") });
  let status = 200;
  await page.route("**/api/orion" + detailPath, route =>
    route.fulfill(status === 200 ? { json: account } : { status, json: { detail: "Unavailable" } }));
  await page.route("**/api/orion" + detailPath + "/operations?order=desc&limit=1", route =>
    route.fulfill({ json: { _embedded: { records: [merge] } } }));
  await page.goto(detailPath);

  const main = page.getByRole("main");
  const snapshot = main.getByRole("region", { name: "Account snapshot" });
  const merged = main.getByText("This account was merged", { exact: true });
  const poll = async (nextStatus: number) => {
    status = nextStatus;
    const settled = page.waitForResponse(response =>
      new URL(response.url()).pathname === "/api/orion" + detailPath && response.status() === nextStatus);
    await page.clock.fastForward(61_000);
    await settled;
  };

  await expect(snapshot).toBeVisible();
  await poll(404);
  await expect(merged).toBeVisible({ timeout: 4000 });
  await expect(snapshot).toHaveCount(0);

  await poll(502);
  await expect(snapshot).toHaveCount(0);
  await expect(merged).toBeVisible();

  await poll(200);
  await expect(snapshot).toBeVisible();
  await expect(merged).toHaveCount(0);
  await expect(page).toHaveURL(detailPath);
});
