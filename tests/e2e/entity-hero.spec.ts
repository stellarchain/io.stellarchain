import { expect, test, type Page } from "@playwright/test";
import { emptyDirectory, installScopedRowFixtures } from "./scoped-row-fixtures";

// Requirements:
// 1. A record's header is two lines at most, on desktop and phone, for accounts, contracts, ledgers and transactions.
// 2. A verified directory label leads with a filled tick on the name's line; the tick explains itself when pressed.
// 3. A warning label gets a red warning mark and never the tick; an unverified label says so and gets no tick.
// 4. A personal label leads with a person mark; beside a directory label it is a chip and never replaces the directory's name.
// 5. A record nobody has named leads with its identifier and a question mark; the heading reads the whole identifier.
// 6. The identifier is whole on a wide header and shortened in the middle on a narrow one, keeping the whole value.

const source = "GBFJ5TMQINXXKN2CO3NFT2ESI4RZONHHBQ65CFWSWYUWUDSIPU6HWET2";
const contract = "CBGSBKYMYO6OMGHQXXNOBRGVUDFUDVC2XLC3SXON5R2SNXILR7XCKKY3";
const transaction = "00000001" + "a".repeat(56);
const account = {
  id: source, account_id: source, sequence: "1", subentry_count: 0,
  thresholds: { low_threshold: 0, med_threshold: 0, high_threshold: 0 },
  flags: {}, signers: [], data: {}, num_sponsoring: 0, num_sponsored: 0,
  balances: [{ asset_type: "native", balance: "100.0000000", buying_liabilities: "0.0000000", selling_liabilities: "0.0000000" }],
};
const verified = { network: "mainnet", address: source, type: "account", label: "Fixture Exchange", source: "stellarchain", verification: "stellarchain_verified" };

async function setup(page: Page, addresses: object[] = [], labels: Record<string, string> = {}) {
  await installScopedRowFixtures(page);
  await page.route("**/api/directory", route => route.fulfill({ json: { ...emptyDirectory, addresses } }));
  await page.route(url => url.pathname === `/api/horizon/accounts/${source}`, route => route.fulfill({ json: account }));
  if (Object.keys(labels).length)
    await page.addInitScript(({ key, state }) => localStorage.setItem(key, JSON.stringify(state)), { key: "stellarchain:investigations:v1", state: { entities: [], labels } });
}

const hero = (page: Page) => page.locator('[data-slot="entity-hero"]');

/** Heights of the header's identity block and of its first line. */
const identity = (page: Page) => hero(page).locator("h1").evaluate(h1 => {
  const line = h1.parentElement!.parentElement!, block = line.parentElement!;
  return { block: block.getBoundingClientRect().height, line: line.getBoundingClientRect().height, lines: block.children.length };
});

test("every record header is two lines at most", async ({ page }) => {
  await setup(page, [verified]);
  for (const path of [`/accounts/${source}`, `/contracts/${contract}`, "/ledgers/65361580", `/transactions/${transaction}`]) {
    await page.goto(path);
    await expect(hero(page).locator("h1")).toBeVisible();
    const size = await identity(page);
    expect(size.lines, path).toBeLessThanOrEqual(2);
    expect(size.line, path).toBeLessThanOrEqual(33);
    expect(size.block, path).toBeLessThanOrEqual(57);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), path).toBeLessThanOrEqual(0);
  }
});

test("a verified directory label leads with a tick that explains itself", async ({ page }) => {
  await setup(page, [verified]);
  await page.goto(`/accounts/${source}`);
  const name = hero(page).locator('[data-slot="directory-label"]');
  await expect(name.getByRole("heading", { level: 1, name: "Fixture Exchange", exact: true })).toBeVisible();
  const tick = name.locator('[data-slot="verified-tick"]');
  await expect(tick).toBeVisible();
  // On the name's line, right after it.
  const [h1Box, tickBox] = [(await name.locator("h1").boundingBox())!, (await tick.boundingBox())!];
  expect(tickBox.x).toBeGreaterThan(h1Box.x + h1Box.width - 1);
  expect(tickBox.y + tickBox.height / 2).toBeGreaterThan(h1Box.y);
  expect(tickBox.y + tickBox.height / 2).toBeLessThan(h1Box.y + h1Box.height);
  // A press works on touch screens, where there is no hover.
  await page.getByRole("button", { name: "Directory label information", exact: true }).click();
  await expect(page.getByRole("tooltip")).toContainText("StellarChain verified");
  await expect(hero(page)).toContainText("Account");
});

test("a warning label gets the warning mark, never the tick, and an unverified label says so", async ({ page }) => {
  await setup(page, [
    { ...verified, label: "Scam" },
    { network: "mainnet", address: contract, type: "contract", label: "Fixture Router", source: "stellar-expert", verification: "unverified" },
  ]);
  await page.goto(`/accounts/${source}`);
  const name = hero(page).locator('[data-slot="directory-label"]');
  await expect(name).toHaveAttribute("data-risk", "true");
  await expect(name.locator('[data-slot="name-warning"]')).toBeVisible();
  await expect(name.locator('[data-slot="verified-tick"]')).toHaveCount(0);
  await expect(name.locator("h1")).toHaveClass(/text-ios-red/);
  await page.goto(`/contracts/${contract}`);
  const router = hero(page).locator('[data-slot="directory-label"]');
  await expect(router).toHaveText(/^Fixture Router\s*· unverified$/);
  await expect(router.locator('[data-slot="verified-tick"]')).toHaveCount(0);
});

test("a personal label leads with a person mark and stays beside a directory label", async ({ page }) => {
  await setup(page, [], { [`account:${source}`]: "My cold wallet" });
  await page.goto(`/accounts/${source}`);
  await expect(hero(page).getByRole("heading", { level: 1, name: "My cold wallet", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Personal label information", exact: true }).click();
  await expect(page.getByRole("tooltip")).toContainText("stored only in this browser");

  const both = await page.context().newPage();
  await setup(both, [verified], { [`account:${source}`]: "My cold wallet" });
  await both.goto(`/accounts/${source}`);
  await expect(hero(both).getByRole("heading", { level: 1, name: "Fixture Exchange", exact: true })).toBeVisible();
  await expect(hero(both).locator('[data-slot="verified-tick"]')).toBeVisible();
  await expect(hero(both).getByTitle(/^My cold wallet · Personal label/)).toBeAttached();
  await both.close();
});

test("a record nobody has named leads with its identifier and a question mark", async ({ page }) => {
  await setup(page);
  await page.goto(`/accounts/${source}`);
  await expect(hero(page).getByRole("heading", { level: 1, name: `Account ${source}`, exact: true })).toBeVisible();
  await expect(hero(page)).toContainText("Unlabelled");
  await page.getByRole("button", { name: "Unknown account label", exact: true }).click();
  await expect(page.getByRole("tooltip")).toContainText("This does not mean safe");
});

test("the identifier is whole on a wide header and shortened on a narrow one", async ({ page }, testInfo) => {
  await setup(page, [verified]);
  await page.goto(`/accounts/${source}`);
  const whole = hero(page).getByText(source, { exact: true });
  const short = hero(page).getByText("GBFJ5TMQ…PU6HWET2", { exact: true });
  if (testInfo.project.name === "desktop") {
    await expect(whole).toBeVisible();
    await expect(short).toBeHidden();
  } else {
    await expect(short).toBeVisible();
    await expect(short).toHaveAttribute("title", source);
    await expect(whole).toBeHidden();
  }
});
