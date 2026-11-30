import { expect, test } from "@playwright/test";
import { installScopedRowFixtures } from "./scoped-row-fixtures";

const sender = "GDUY7J7A33TQWOSOQGDO776GGLM3UQERL4J3SPT56F6YS4ID7MLDERI4";
const issuer = "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN";
const otherIssuer = "GC7OR3GHBTAAWFNLBH52RPLSVKARSH24CAG2XON3H6YPGYLVAP64BUQ4";
const date = "2026-11-29", low = 64_999_999, ledger = 65_000_000, head = ledger + 2;
const hash = "a".repeat(64);

function payment(sequence: number, transactionHash: string, assetIssuer: string) {
  const closed = `${date}T13:20:00Z`;
  const token = BigInt(sequence) * BigInt(4294967296) + BigInt(4096), id = String(token + BigInt(1));
  return {
    id, paging_token: id, type: "payment", source_account: sender, transaction_hash: transactionHash,
    created_at: closed, transaction_successful: true, from: sender, to: issuer,
    amount: "1.0000001", asset_type: "credit_alphanum4", asset_code: "USDC", asset_issuer: assetIssuer,
    transaction: { hash: transactionHash, successful: true, ledger: sequence, created_at: closed, source_account: sender,
      operation_count: 1, paging_token: String(token), fee_charged: "100", memo_type: "text", memo: "Invoice 018 " },
  };
}

test("historical payments preserve exact issuer and memo scope and link to the receipt despite archive gaps", async ({ page }) => {
  await installScopedRowFixtures(page);
  await page.clock.setFixedTime(new Date("2026-11-30T12:00:00Z"));
  const match = payment(ledger + 1, hash, issuer);
  const differentIssuer = payment(ledger, "b".repeat(64), otherIssuer);
  const scans: string[] = [];
  await page.route(url => url.pathname === `/api/horizon/accounts/${sender}/payments` && url.searchParams.get("join") === "transactions", route => {
    scans.push(new URL(route.request().url()).search);
    return route.fulfill({ json: { _embedded: { records: [match, differentIssuer] }, has_more: false,
      coverage: { complete: false, minimum_ledger: low, valid_through: head } } });
  });
  await page.route(url => url.pathname === "/api/horizon/ledgers" && url.searchParams.get("limit") === "1", route =>
    route.fulfill({ json: { _embedded: { records: [{ sequence: head, closed_at: "2026-11-30T00:05:00Z" }] } } }));

  await page.goto("/payments");
  await page.getByRole("button", { name: "Find historical payment", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Find a historical payment" });
  const search = dialog.getByRole("button", { name: "Search account payments" });
  await dialog.getByLabel("Account address").fill("Gabc");
  await search.click();
  await expect(dialog.getByRole("alert")).toHaveText("Enter the full G account address to search.");
  expect(scans).toHaveLength(0);

  await dialog.getByLabel("Account address").fill(sender);
  await dialog.getByLabel("From (UTC)").fill(date);
  await dialog.getByLabel("To (UTC)").fill(date);
  await dialog.getByLabel("Counterparty (optional)").fill(issuer);
  await dialog.getByLabel("Asset (optional)").fill(`USDC:${issuer}`);
  await dialog.getByLabel("Memo type").click();
  await page.getByRole("option", { name: "Exact text", exact: true }).click();
  const memo = dialog.getByLabel("Exact memo");
  await memo.fill("Invoice 018 ");
  await search.click();
  const results = dialog.getByRole("region", { name: "Payment search results" });
  await expect(results).toContainText("Found 1 matching movement.");
  await expect(results).toContainText("Partial account payment history. 2 records read.");
  await expect(results.getByRole("link", { name: "Payment receipt" })).toHaveAttribute("href", `/operations/${match.id}?tab=receipt&receipt_for=${hash}`);
  await expect(results).toContainText("Memo evidence: Orion");

  await memo.fill("Invoice 018");
  await search.click();
  await expect(results).toContainText("No matches in the available evidence.");
  await expect(results.getByRole("link", { name: "Payment receipt" })).toHaveCount(0);
  expect(scans).toEqual(Array(2).fill("?limit=200&order=desc&join=transactions"));
});
