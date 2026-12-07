import { expect, test, type Page } from "@playwright/test";
import axe from "axe-core";
import { emptyDirectory, installScopedRowFixtures, scopedRowIds } from "./scoped-row-fixtures";

const { account, contract, transaction } = scopedRowIds;
const warningLabel = (address: string, label: string) =>
  ({ network: "mainnet", address, type: address.startsWith("C") ? "contract" : "account", label, source: "stellar-expert", verification: "unverified" });
const AA = ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"];

async function serveDirectory(page: Page, addresses: unknown[], origin?: string) {
  await installScopedRowFixtures(page, origin ? { activityOrigin: origin } : {});
  await page.route("**/api/directory", route => route.fulfill({ json: { ...emptyDirectory, addresses } }));
}

/** The fixture transaction as Orion records it, with a text memo. */
async function serveMemo(page: Page, memo: string) {
  const ledger = 65361580;
  await page.route(`**/api/orion/transactions/${transaction}`, route => route.fulfill({ json: {
    id: transaction, hash: transaction, paging_token: ((BigInt(ledger) << BigInt(32)) + (BigInt(100) << BigInt(12))).toString(),
    ledger, successful: true, source_account: account, fee_charged: "100", operation_count: 1,
    created_at: "2026-11-07T23:25:42Z", memo_type: "text", memo, _links: {},
  } }));
}

test("a transaction that calls a contract labelled as phishing leads with a security warning", async ({ page }) => {
  await serveDirectory(page, [warningLabel(contract, "Phishing")]);
  await page.goto(`/transactions/${transaction}`);
  const warning = page.getByRole("region", { name: "This transaction involves an address labelled “Phishing”", exact: true });
  await expect(warning).toBeVisible({ timeout: 5000 });
  await expect(warning).toContainText("Security warning");
  await expect(warning.getByRole("listitem")).toHaveCount(1);
  await expect(warning.getByRole("listitem")).toContainText("Contract");
  await expect(warning.locator('[data-slot="risk-label"]')).toContainText("Phishing");
  await expect(warning.locator(`a[href="/contracts/${contract}"]`)).toBeVisible();
  await expect(warning).toContainText("What to do: Do not send funds to this address, sign anything it asks for, or share a secret key.");
  await expect(warning).toContainText("A label is the Directory’s description, not a finding by this explorer.");
  await expect(warning.getByRole("link", { name: "Suggest a change", exact: true })).toHaveAttribute("href", /issues\/new\?template=directory-change\.yml$/);

  // Between the record's header and its board, so it is read before any figure.
  const header = page.locator('[data-slot="entity-hero"]'), lead = page.locator(".bento > *").first();
  await expect(lead).toHaveAccessibleName("Action");
  const [top, above, below] = [await header.boundingBox(), await warning.boundingBox(), await lead.boundingBox()];
  expect(top && above && below && top.y + top.height <= above.y && above.y + above.height <= below.y).toBe(true);
});

test("an account and a contract the Directory labels as a warning carry it on their own pages", async ({ page, baseURL }) => {
  await serveDirectory(page, [warningLabel(account, "Scam"), warningLabel(contract, "Phishing")], new URL(baseURL!).origin);
  await page.goto(`/accounts/${account}`);
  const own = page.getByRole("region", { name: "The StellarChain Directory labels this account “Scam”", exact: true });
  await expect(own).toBeVisible({ timeout: 5000 });
  await expect(own).toContainText("Do not send this account funds, sign anything it asks for, or share a secret key.");
  // The page's own label hook stays unique; the warning repeats the label under its own hook.
  await expect(page.locator('[data-slot="directory-label"]')).toHaveCount(1);
  await expect(own.locator('[data-slot="risk-label"]')).toContainText("Scam");
  // Its own row names the account without linking to the page it is on.
  await expect(own.getByText(`${account.slice(0, 4)}…${account.slice(-4)}`, { exact: true })).toBeVisible();
  await expect(own.locator(`a[href="/accounts/${account}"]`)).toHaveCount(0);
  await page.goto(`/contracts/${contract}`);
  const called = page.getByRole("region", { name: "The StellarChain Directory labels this contract “Phishing”", exact: true });
  await expect(called).toBeVisible({ timeout: 5000 });
  await expect(called).toContainText("Do not send this contract funds or authorize calls to it, and never share a secret key.");
});

test("a participant whose label is not a warning raises none", async ({ page }) => {
  await serveDirectory(page, [{ network: "mainnet", address: contract, type: "contract", label: "Fixture Router", source: "stellarchain", verification: "stellarchain_verified" }]);
  await page.goto(`/transactions/${transaction}`);
  // The label renders, so the Directory has been applied before the absence is read.
  await expect(page.getByRole("link", { name: "Fixture Router (verified)", exact: true }).first()).toBeAttached({ timeout: 5000 });
  await expect(page.locator('[data-slot="risk-warning"]')).toHaveCount(0);
});

test("a web address in a memo raises a caution and is never made a link", async ({ page }) => {
  await serveDirectory(page, []);
  await serveMemo(page, "Claim 500 XLM at stellar-gift.xyz");
  await page.goto(`/transactions/${transaction}`);
  const caution = page.getByRole("region", { name: "This transaction’s memo contains a web address", exact: true });
  await expect(caution).toBeVisible({ timeout: 5000 });
  await expect(caution).toHaveAttribute("data-level", "caution");
  await expect(caution).toContainText("Caution");
  await expect(caution.locator("code")).toHaveText("stellar-gift.xyz");
  await expect(caution.getByRole("link", { name: /stellar-gift/ })).toHaveCount(0);
  await expect(caution).toContainText("Spam rules read only this record; they describe what it contains, not anyone’s intent.");
  await expect(caution.getByRole("link", { name: "Suggest a change", exact: true })).toHaveCount(0);
});

for (const theme of ["light", "dark"] as const) {
  test(`the warnings meet WCAG AA in ${theme} mode`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: theme });
    await serveDirectory(page, [warningLabel(contract, "Phishing")]);
    await page.goto(`/transactions/${transaction}`);
    const danger = page.locator('[data-slot="risk-warning"][data-level="danger"]');
    await expect(danger).toBeVisible({ timeout: 5000 });
    await expect(page.locator("html")).toHaveAttribute("data-settled", "");
    await page.addScriptTag({ content: axe.source });
    const scan = () => page.evaluate(async (tags) => {
      const engine = (window as unknown as { axe: typeof axe }).axe;
      return (await engine.run('[data-slot="risk-warning"]', { runOnly: { type: "tag", values: tags } })).violations
        .map(violation => ({ id: violation.id, nodes: violation.nodes.map(node => node.target) }));
    }, AA);
    expect(await scan()).toEqual([]);

    await serveMemo(page, "Claim at stellar-gift.xyz");
    await page.route("**/api/directory", route => route.fulfill({ json: emptyDirectory }));
    await page.reload();
    await expect(page.locator('[data-slot="risk-warning"][data-level="caution"]')).toBeVisible({ timeout: 5000 });
    await expect(page.locator("html")).toHaveAttribute("data-settled", "");
    await page.addScriptTag({ content: axe.source });
    expect(await scan()).toEqual([]);
  });
}
