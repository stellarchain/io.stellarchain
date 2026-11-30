import { test, expect, type Page } from "@playwright/test";
import { emptyDirectory, installScopedRowFixtures } from "./scoped-row-fixtures";

const exchange = "GBFJ5TMQINXXKN2CO3NFT2ESI4RZONHHBQ65CFWSWYUWUDSIPU6HWET2", router = "CBGSBKYMYO6OMGHQXXNOBRGVUDFUDVC2XLC3SXON5R2SNXILR7XCKKY3";
const issuer = "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN", validator = "GCGB2S2KGYARPVIA37HYZXVRM2YZUEXA6S33ZU5BUDC6THSB62LZSTYH";
const unnamed = "GDZURZR6RZKIQVOWZFWPVAUBMLLBQGXP2K5E5G7PEOV75IYPDFA36WK4", reported = "GAI3GJ2Q3B35AOZJ36C4ANE3HSS4NK7WI6DNO4ZSHRAX6NG7BMX6VJER";
const directory = {
  ...emptyDirectory,
  digests: { addresses: "a".repeat(64), assets: "b".repeat(64) },
  addresses: [
    { network: "mainnet", address: exchange, type: "account", label: "Fixture Exchange", source: "stellarchain", verification: "stellarchain_verified" },
    { network: "mainnet", address: router, type: "contract", label: "Fixture Router", source: "stellar-expert", verification: "unverified" },
    { network: "mainnet", address: validator, type: "account", label: "Fixture Validator 1", source: "stellar", verification: "first_party", role: "validator" },
    { network: "mainnet", address: unnamed, type: "account", source: "stellar-ledger", verification: "unverified" },
    { network: "mainnet", address: reported, type: "account", label: "Scam", source: "stellarchain", verification: "stellarchain_verified" },
  ],
  assets: [
    { network: "mainnet", id: "native", type: "asset", asset_code: "XLM", issuer: null, label: "Stellar Lumen", source: "stellar", verification: "first_party" },
    { network: "mainnet", id: `USDC-${issuer}`, type: "asset", asset_code: "USDC", issuer, label: "USD Coin", source: "circle", verification: "first_party" },
  ],
};

async function open(page: Page, path: string, body: unknown = directory, status = 200) {
  await installScopedRowFixtures(page);
  await page.route("**/api/directory", (route) => route.fulfill({ status, json: body }));
  await page.goto(path);
}
const rows = (page: Page) => page.getByRole("table", { name: "Directory records", exact: true }).locator("tbody tr");
const count = (page: Page) => page.locator('[data-slot="directory-count"]');

test("the directory page lists every record of the snapshot and links each to its own page", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await open(page, "/directory");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Directory");
  await expect(count(page)).toHaveText("7 records");
  await expect(rows(page)).toHaveCount(7);
  // Named records first, by name; a record without a label is listed last and says so.
  await expect(rows(page).first()).toContainText("Fixture Exchange");
  await expect(rows(page).last()).toContainText("No label");
  await expect(rows(page).last().getByRole("link").first()).toHaveAttribute("href", `/accounts/${unnamed}`);
  await expect(page.getByRole("link", { name: "Fixture Exchange", exact: true })).toHaveAttribute("href", `/accounts/${exchange}`);
  await expect(page.getByRole("link", { name: "Fixture Router", exact: true })).toHaveAttribute("href", `/contracts/${router}`);
  await expect(page.getByRole("link", { name: "USD Coin", exact: true })).toHaveAttribute("href", `/assets/USDC%3A${issuer}`);
  await expect(page.getByRole("link", { name: "Stellar Lumen", exact: true })).toHaveAttribute("href", "/assets/XLM");
  // A validator signing key may have no ledger account: its name opens the validators page at that validator,
  // and the key itself is copyable, never opened as an account.
  const key = rows(page).filter({ hasText: "Fixture Validator 1" });
  await expect(key).toHaveAttribute("data-kind", "validator");
  await expect(key.getByRole("link")).toHaveCount(1);
  await expect(key.getByRole("link", { name: "Fixture Validator 1", exact: true })).toHaveAttribute("href", `/validators?q=${validator}`);
  await expect(key.locator('a[href*="/accounts/"]')).toHaveCount(0);
  await expect(key.getByRole("button", { name: "Copy address" })).toBeVisible();
  // The snapshot's provenance: its digests and where to propose a correction.
  const snapshot = page.getByRole("article", { name: "Directory snapshot", exact: true });
  await expect(snapshot).toContainText("Current");
  await expect(snapshot.getByTitle("SHA-256 " + "a".repeat(64))).toBeVisible();
  await expect(snapshot.getByRole("link", { name: "Suggest a change" })).toHaveAttribute("href", /io\.stellarchain\.directory\/issues\/new/);
  // No sideways scroll at either viewport.
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  expect(errors).toEqual([]);
});

test("kind, verification, source, risk word and search filters live in the URL", async ({ page }) => {
  await open(page, "/directory?kind=contract");
  await expect(rows(page)).toHaveCount(1);
  await expect(count(page)).toHaveText("1 of 7 records · contracts");
  await expect(page.getByRole("tab", { name: "Contracts", exact: true })).toHaveAttribute("aria-selected", "true");

  await page.goto("/directory?verification=first_party");
  await expect(rows(page)).toHaveCount(3);
  await expect(count(page)).toContainText("first-party");
  await page.goto("/directory?source=stellar&kind=validator");
  await expect(rows(page)).toHaveCount(1);
  await expect(rows(page)).toContainText("Fixture Validator 1");
  // A risk word is counted as label text and filtered as published; nothing else is marked.
  await page.goto("/directory?risk=1");
  await expect(rows(page)).toHaveCount(1);
  await expect(rows(page)).toContainText("Scam");
  await expect(count(page)).toHaveText("1 of 7 records · risk-word labels");

  // Typing a search writes it to the URL and narrows the table; an identifier fragment matches too.
  const search = page.getByRole("searchbox", { name: "Search the directory" });
  await page.goto("/directory");
  await search.fill("fixture ex");
  await expect(rows(page)).toHaveCount(1);
  await expect(page).toHaveURL(/[?&]q=fixture(\+|%20)ex/);
  await search.fill(issuer.slice(0, 10));
  await expect(rows(page)).toHaveCount(1);
  await expect(rows(page)).toContainText("USD Coin");
  await search.fill("no such name");
  await expect(page.getByText("No record matches")).toBeVisible();
  await page.getByRole("button", { name: "Clear search and filters" }).click();
  await expect(rows(page)).toHaveCount(7);
  await expect(page).toHaveURL(/\/directory$/);
});

test("without the directory the page says so and shows no record; previews stay labelled as samples", async ({ page }) => {
  await open(page, "/directory", { detail: "The StellarChain Directory is unavailable." }, 503);
  await expect(count(page)).toHaveText("Directory unavailable");
  await expect(page.getByText("The directory is unavailable", { exact: true })).toBeVisible();
  await expect(page.getByRole("table", { name: "Directory records", exact: true })).toHaveCount(0);
  await expect(page.getByRole("article", { name: "Directory snapshot", exact: true })).toContainText("Unavailable");
  // The four designs ahead of the directory carry the preview pill and say "preview" in their names.
  const ahead = page.getByRole("region", { name: "Designed ahead of the directory" });
  await expect(ahead.locator("[data-preview]")).toHaveCount(4);
  for (const requirement of ["R-DIR-1", "R-DIR-2", "R-DIR-3", "R-IDN-1"]) await expect(ahead.locator(`[data-preview="${requirement}"]`)).toHaveCount(1);
  await expect(ahead.getByRole("article", { name: /preview, sample data/ })).toHaveCount(4);
  // Sample identities appear only there: no preview pill among the live widgets.
  await expect(page.getByRole("region", { name: "The directory at a glance" }).locator("[data-preview]")).toHaveCount(0);
});

test("a stale directory keeps its verified records visible through manual recovery", async ({ page }) => {
  await installScopedRowFixtures(page);
  let requests = 0;
  let release!: () => void;
  const pending = new Promise<void>(resolve => { release = resolve; });
  await page.route("**/api/directory", async route => {
    if (++requests === 1) return route.fulfill({ json: { ...directory, stale: true } });
    if (requests === 2) {
      await pending;
      return route.fulfill({ status: 503, json: { detail: "The StellarChain Directory is unavailable." } });
    }
    return route.fulfill({ json: { ...directory,
      fetched_at: "2026-11-26T00:01:00.000Z", digests: { ...directory.digests, addresses: "c".repeat(64) },
      addresses: [{ ...directory.addresses[0], label: "Recovered Exchange" }, ...directory.addresses.slice(1)],
    } });
  });
  await page.goto("/directory");
  const snapshot = page.getByRole("article", { name: "Directory snapshot", exact: true });
  await expect(snapshot).toContainText("Stale");
  await expect(rows(page).filter({ hasText: "Fixture Exchange" })).toHaveCount(1);
  const retry = page.getByRole("button", { name: "Retry directory", exact: true });
  const refreshing = page.getByRole("button", { name: "Refreshing directory…", exact: true });
  try {
    await retry.click();
    await expect(refreshing).toBeDisabled();
    await expect.poll(() => requests).toBe(2);
    await expect(rows(page).filter({ hasText: "Fixture Exchange" })).toHaveCount(1);
    await expect(snapshot).toContainText("Stale");
  } finally {
    release();
  }
  await expect(retry).toBeEnabled();
  await expect(rows(page).filter({ hasText: "Fixture Exchange" })).toHaveCount(1);
  await retry.click();
  await expect(snapshot).toContainText("Current");
  await expect(rows(page).filter({ hasText: "Recovered Exchange" })).toHaveCount(1);
  await expect(retry).toHaveCount(0);
  expect(requests).toBe(3);
});

test("stale directory recovery waits while hidden and resumes once visible", async ({ page }) => {
  await installScopedRowFixtures(page);
  await page.addInitScript(() => {
    let hidden = false;
    Object.defineProperty(document, "hidden", { get: () => hidden });
    Object.defineProperty(document, "visibilityState", { get: () => hidden ? "hidden" : "visible" });
    Object.assign(window, { setDirectoryHidden(value: boolean) {
      hidden = value;
      document.dispatchEvent(new Event("visibilitychange"));
    } });
  });
  await page.clock.install({ time: new Date("2026-11-26T12:00:00Z") });
  let requests = 0;
  await page.route("**/api/directory", route => route.fulfill({ json: { ...directory, stale: ++requests < 3 } }));
  await page.goto("/directory");
  const snapshot = page.getByRole("article", { name: "Directory snapshot", exact: true });
  await expect(snapshot).toContainText("Stale");
  const setHidden = (hidden: boolean) => page.evaluate(value => {
    (window as unknown as { setDirectoryHidden: (value: boolean) => void }).setDirectoryHidden(value);
  }, hidden);
  await setHidden(true);
  await page.clock.fastForward(61_000);
  expect(requests).toBe(1);
  await expect(rows(page)).toHaveCount(7);

  await setHidden(false);
  await expect.poll(() => requests).toBe(2);
  await expect(page.getByRole("button", { name: "Retry directory", exact: true })).toBeEnabled();
  await page.clock.fastForward(59_000);
  expect(requests).toBe(2);
  await page.clock.fastForward(2_000);
  await expect(snapshot).toContainText("Current");
  await expect(rows(page)).toHaveCount(7);
  expect(requests).toBe(3);
});

test("a federation address is recognised in search and never resolved", async ({ page }) => {
  const outside: string[] = [];
  page.on("request", (request) => {
    const host = new URL(request.url()).hostname;
    if (host !== "localhost" && host !== "127.0.0.1") outside.push(request.url());
  });
  await open(page, "/search?q=" + encodeURIComponent("alice*wallet.example"));
  const notice = page.getByRole("main").locator('[data-slot="federation-notice"]');
  await expect(page.getByText("Federation addresses are not resolved yet")).toBeVisible();
  await expect(notice).toContainText("alice*wallet.example");
  await expect(notice).toContainText("no request is made to wallet.example");
  await expect(page.getByText("No supported identifier recognized")).toHaveCount(0);

  await page.locator("header").first().getByRole("button", { name: /Search Stellar/ }).filter({ visible: true }).click();
  const dialog = page.getByRole("dialog", { name: "Search Stellar", exact: true });
  await dialog.getByRole("combobox").fill("bob*pay.example.org");
  await expect(dialog.locator('[data-slot="federation-notice"]')).toContainText("bob*pay.example.org is a federation address");
  await expect(dialog.getByRole("option")).toHaveCount(0);
  // A name without a domain is still an ordinary search.
  await dialog.getByRole("combobox").fill("bob*");
  await expect(dialog.locator('[data-slot="federation-notice"]')).toHaveCount(0);
  expect(outside.filter((url) => /example/.test(url))).toEqual([]);
});

test("an asset page shows what the directory says beside a profile marked as a preview", async ({ page }) => {
  await open(page, "/assets/XLM");
  const identity = page.getByRole("region", { name: "Asset identity", exact: true });
  const card = identity.getByRole("article", { name: "Directory identity", exact: true });
  await expect(card.locator('[data-slot="identity-label"]')).toHaveText("Stellar Lumen (verified)");
  await expect(card).toContainText("First-party: the project publishes the exact identifier");
  await expect(card).toContainText("Source: Stellar documentation");
  await expect(card.getByRole("link", { name: "Open this record in the directory" })).toHaveAttribute("href", "/directory?q=native");
  await expect(identity.locator('[data-preview="R-DIR-1"]')).toHaveCount(1);
  await expect(identity.locator("[data-preview]")).toHaveCount(1);
});

test("an unknown Directory verification stays unverified and its published source is readable", async ({ page }) => {
  const asset = { ...directory.assets[0], source: "constructor", verification: "constructor" };
  await open(page, "/assets/XLM", { ...emptyDirectory, assets: [asset] });
  const card = page.getByRole("article", { name: "Directory identity", exact: true });
  await expect(card.locator('[data-slot="identity-label"]')).toHaveText("Stellar Lumen");
  await expect(card).toContainText("Unverified: no verification recorded.");
  await expect(card).toContainText("Source: constructor");

  await page.goto("/directory");
  const record = rows(page).filter({ hasText: "Stellar Lumen" });
  await expect(record.getByTitle("no verification recorded", { exact: true })).toHaveText("Unverified");
  await expect(record.getByTitle("Published as constructor", { exact: true })).toHaveText("constructor");
});

test("an asset the directory does not list is not called safe", async ({ page }) => {
  await open(page, "/assets/XLM", emptyDirectory);
  const card = page.getByRole("article", { name: "Directory identity", exact: true });
  await expect(card.locator('[data-slot="identity-label"]')).toHaveText("No directory label");
  await expect(card).toContainText("Unknown does not mean safe");
  await expect(card).toContainText("Not listed");
});
