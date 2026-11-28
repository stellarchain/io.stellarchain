import { test, expect, type Page } from "@playwright/test";
import { emptyDirectory, installScopedRowFixtures } from "./scoped-row-fixtures";

// The shared fixtures' transactions all come from `source`; `contract` has a fixture record.
const source = "GBFJ5TMQINXXKN2CO3NFT2ESI4RZONHHBQ65CFWSWYUWUDSIPU6HWET2", contract = "CBGSBKYMYO6OMGHQXXNOBRGVUDFUDVC2XLC3SXON5R2SNXILR7XCKKY3";
const directory = {
  ...emptyDirectory,
  addresses: [
    { network: "mainnet", address: source, type: "account", label: "Fixture Exchange", source: "stellarchain", verification: "stellarchain_verified" },
    { network: "mainnet", address: contract, type: "contract", label: "Fixture Router", source: "stellar-expert", verification: "unverified" },
  ],
};
const account = {
  id: source, account_id: source, sequence: "1", subentry_count: 0,
  thresholds: { low_threshold: 0, med_threshold: 0, high_threshold: 0 },
  flags: {}, signers: [], data: {}, num_sponsoring: 0, num_sponsored: 0,
  balances: [{ asset_type: "native", balance: "100.0000000", buying_liabilities: "0.0000000", selling_liabilities: "0.0000000" }],
};
async function labels(page: Page, body: unknown = directory, status = 200) {
  await installScopedRowFixtures(page);
  await page.route("**/api/directory", route => route.fulfill({ status, json: body }));
  await page.route(url => url.pathname === `/api/horizon/accounts/${source}`, route => route.fulfill({ json: account }));
}

test("directory labels name addresses in lists, verified ones are marked, and the source is not shown", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  await labels(page);
  await page.goto("/ledgers/65361580");
  const named = page.getByRole("link", { name: "Fixture Exchange (verified)", exact: true }).first();
  await expect(named).toBeVisible();
  await expect(named).toHaveAttribute("href", `/accounts/${source}`);
  // The full address and what the label rests on stay on hover.
  await expect(named).toHaveAttribute("title", new RegExp(`^Fixture Exchange · StellarChain verified: .*not an endorsement\\. ${source}$`));
  await expect(page.getByText(/stellar-expert|StellarExpert/)).toHaveCount(0);
  await expect(page.getByRole("contentinfo").getByRole("link", { name: "Labels: StellarChain Directory", exact: true })).toHaveAttribute("href", /io\.stellarchain\.directory\/blob\/main\/NOTICE$/);
  expect(errors).toEqual([]);
});

test("account and contract headers show their directory label and its verification", async ({ page }) => {
  await labels(page);
  await page.goto(`/accounts/${source}`);
  const badge = page.locator('[data-slot="directory-label"]');
  await expect(badge).toHaveText("Fixture Exchange (verified)");
  await expect(badge).toHaveAttribute("title", /StellarChain verified/);
  await expect(page.getByRole("button", { name: "Directory label information", exact: true })).toBeVisible();
  await page.goto(`/contracts/${contract}`);
  await expect(page.getByRole("heading", { level: 1, name: "Fixture Router", exact: true })).toBeVisible();
  await expect(page.locator('[data-slot="directory-label"]')).toHaveText(/^Fixture Router\s*· unverified$/);
});

test("names resolve through the directory in global search and on the search page", async ({ page }) => {
  await labels(page);
  await page.goto("/ledgers/65361580");
  await page.locator("header").first().getByRole("button", { name: /Search Stellar/ }).filter({ visible: true }).click();
  const dialog = page.getByRole("dialog", { name: "Search Stellar", exact: true });
  await dialog.getByRole("combobox").fill("fixture ex");
  const option = dialog.getByRole("option", { name: /Fixture Exchange/ });
  await expect(option).toBeVisible();
  await option.click();
  await expect(page).toHaveURL(new RegExp(`/accounts/${source}$`));
  await page.goto("/search?q=fixture");
  const matches = page.getByRole("region", { name: "Directory label matches", exact: true });
  await expect(matches).toContainText("Fixture Exchange");
  await expect(matches).toContainText("StellarChain verified");
  await expect(matches).toContainText("Fixture Router");
  await expect(matches).not.toContainText("stellar-expert");
  await expect(page.getByText("No supported identifier recognized")).toHaveCount(0);
});

test("without the directory, addresses stay shortened and pages keep working", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  await labels(page, { detail: "The StellarChain Directory is unavailable." }, 503);
  await page.goto("/ledgers/65361580");
  await expect(page.getByRole("link", { name: "GBFJ…WET2", exact: true }).first()).toBeVisible();
  await expect(page.getByRole("link", { name: /Fixture Exchange/ })).toHaveCount(0);
  await page.goto(`/accounts/${source}`);
  await page.getByRole("button", { name: "Unknown account label", exact: true }).hover();
  await expect(page.getByRole("tooltip")).toContainText("Directory labels are unavailable right now");
  expect(errors).toEqual([]);
});

test("an address the directory labels as a scam gets a warning mark, not the verified tick", async ({ page }) => {
  const scam = { ...directory, addresses: [{ network: "mainnet", address: source, type: "account", label: "Scam", source: "stellarchain", verification: "stellarchain_verified" }] };
  await labels(page, scam);
  await page.goto("/ledgers/65361580");
  const named = page.getByRole("link", { name: "Scam (warning label, verified)", exact: true }).first();
  await expect(named).toBeVisible();
  await expect(named.locator('[data-slot="directory-warning"]')).toBeVisible();
  await expect(named).toHaveAttribute("title", /^Scam · StellarChain verified: .*A warning label from the StellarChain Directory.*not a finding by this explorer\./);
  await expect(page.getByRole("link", { name: "Scam (verified)", exact: true })).toHaveCount(0);
  await page.goto(`/accounts/${source}`);
  const badge = page.locator('[data-slot="directory-label"]');
  await expect(badge).toHaveText("Scam (warning label, verified)");
  await expect(badge).toHaveAttribute("data-risk", "true");
});
