import { test, expect, type Page } from "@playwright/test";
import { installScopedRowFixtures, scopedRowIds } from "./scoped-row-fixtures";

const watchKey = "stellarchain:watchlist:v1";
const asset = "USDC:GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN";
const globalCategories = new Set([
  "/api/orion/statistics/accounts",
  "/api/orion/statistics/payments",
  "/api/orion/statistics/contracts",
]);

async function expectLatestLedger(page: Page) {
  await expect(page.locator('a[aria-label^="View ledger #"]')).toHaveAttribute("href", `/ledgers/${scopedRowIds.ledger}`);
}

test("native asset aliases share one watch row and count across both existing stores", async ({ page, context }, testInfo) => {
  const personalKey = "stellarchain:investigations:v1";
  await installScopedRowFixtures(page);
  await page.addInitScript(({ key, personalKey, asset }) => {
    if (localStorage.getItem(key) === null) localStorage.setItem(key, JSON.stringify(["native", "XLM", asset]));
    if (localStorage.getItem(personalKey) === null) localStorage.setItem(personalKey, JSON.stringify({
      entities: [{ ref: { kind: "asset", id: "xLm" }, label: "Legacy native", addedAt: "2026-11-17T12:00:00Z" }],
      labels: { "asset:xLm": "Legacy native" },
    }));
  }, { key: watchKey, personalKey, asset });
  await page.goto("/watchlist");
  const rows = page.getByRole("main").getByRole("table").getByRole("row");
  await expect(rows).toHaveCount(3);
  await expect(rows.filter({ hasText: "Legacy native" }).getByRole("link", { name: "XLM", exact: true })).toBeVisible();
  if (testInfo.project.name === "desktop") {
    const sidebar = page.getByRole("navigation", { name: "Primary navigation" });
    await expect(sidebar.getByRole("link", { name: "Watchlist 2", exact: true })).toBeVisible();
  }

  const other = await context.newPage();
  await installScopedRowFixtures(other);
  await other.goto("/watchlist");
  await other.getByRole("row").filter({ hasText: "Legacy native" }).getByRole("button", { name: "Remove from watchlist" }).click();
  await expect(rows).toHaveCount(2);
  await expect(page.getByRole("link", { name: "XLM", exact: true })).toHaveCount(0);
  expect(await page.evaluate(key => JSON.parse(localStorage.getItem(key)!), watchKey)).toEqual([asset]);
  expect(await page.evaluate(key => JSON.parse(localStorage.getItem(key)!), personalKey)).toMatchObject({
    entities: [], labels: { "asset:xLm": "Legacy native" },
  });
  await other.close();
});

test("removing an asset preserves another tab's latest saved assets", async ({ page }) => {
  await installScopedRowFixtures(page);
  await page.addInitScript(({ key, id }) => localStorage.setItem(key, JSON.stringify([id])), { key: watchKey, id: asset });
  await page.goto("/watchlist");
  const remove = page.getByRole("button", { name: "Remove from watchlist", exact: true });
  await expect(remove).toBeVisible();
  // Simulate an intervening same-origin tab write before its storage event has
  // reached React. The click handler must read current storage, not its render.
  await remove.evaluate((button, { key, id }) => {
    localStorage.setItem(key, JSON.stringify([id, "XLM"]));
    (button as HTMLButtonElement).click();
  }, { key: watchKey, id: asset });
  expect(await page.evaluate(key => JSON.parse(localStorage.getItem(key)!), watchKey)).toEqual(["XLM"]);
  await expect(page.getByRole("link", { name: "XLM", exact: true })).toBeVisible();
});

test("watchlist removal synchronizes with another open tab", async ({ page, context }) => {
  await installScopedRowFixtures(page);
  await page.addInitScript(({ key, id }) => localStorage.setItem(key, JSON.stringify([id])), { key: watchKey, id: asset });
  await page.goto("/watchlist");
  await expect(page.getByRole("button", { name: "Remove from watchlist", exact: true })).toBeVisible();
  const other = await context.newPage();
  await installScopedRowFixtures(other);
  await other.goto("/watchlist");
  await other.getByRole("button", { name: "Remove from watchlist", exact: true }).click();
  for (const tab of [page, other])
    await expect(tab.getByText("No watched entities yet", { exact: true })).toBeVisible();
  await other.close();
});

for (const initiallyWatched of [false, true]) {
  test(`a stale ${initiallyWatched ? "Remove" : "Add"} action preserves its intent after another tab changes the same asset`, async ({ page }) => {
    await installScopedRowFixtures(page);
    await page.addInitScript(({ key, ids }) => localStorage.setItem(key, JSON.stringify(ids)), {
      key: watchKey, ids: initiallyWatched ? [asset] : [],
    });
    await page.route(url => url.pathname === "/api/orion/assets", route => route.fulfill({ json: {
      _embedded: { records: [{
        asset_code: "USDC", asset_issuer: asset.split(":")[1], asset_type: "credit_alphanum4",
        accounts: { authorized: 1, unauthorized: 0, authorized_to_maintain_liabilities: 0 },
        balances: { authorized: "1.0000000", unauthorized: "0", authorized_to_maintain_liabilities: "0" },
        coverage: { complete: false },
      }] },
    } }));
    await page.goto(`/assets/${encodeURIComponent(asset)}/holders`);
    const action = page.getByRole("button", { name: initiallyWatched ? "Remove USDC from watchlist" : "Add USDC to watchlist", exact: true });
    await expect(action).toBeVisible();
    await action.evaluate((button, { key, ids }) => {
      localStorage.setItem(key, JSON.stringify(ids));
      (button as HTMLButtonElement).click();
    }, { key: watchKey, ids: initiallyWatched ? ["XLM"] : [asset, "XLM"] });
    expect(await page.evaluate(key => JSON.parse(localStorage.getItem(key)!), watchKey))
      .toEqual(initiallyWatched ? ["XLM"] : [asset, "XLM"]);
  });
}

test("pausing a pending Asset Watchlist read does not retry an earlier unavailable asset", async ({ page }) => {
  await installScopedRowFixtures(page);
  const issuer = asset.split(":")[1];
  const codes = ["TEST1", "TEST2", "TEST3", "TEST4", "TEST5"];
  await page.addInitScript(({ key, ids }) => localStorage.setItem(key, JSON.stringify(ids)), {
    key: watchKey, ids: codes.map(code => code + ":" + issuer),
  });
  const release = Promise.withResolvers<void>();
  const reads: string[] = [];
  const lookup = (url: URL) => url.pathname === "/api/orion/assets" && url.searchParams.get("asset_issuer") === issuer &&
    codes.includes(url.searchParams.get("asset_code") ?? "");
  await page.route(lookup, async route => {
    const code = new URL(route.request().url()).searchParams.get("asset_code")!;
    const count = reads.filter(read => read === code).length;
    reads.push(code);
    if (code === codes[0] && count === 0) return route.fulfill({ status: 503, json: { detail: "Fixture unavailable" } });
    if (code === codes[4]) await release.promise;
    return route.fulfill({ json: { _embedded: { records: [{
      asset_code: code, asset_issuer: issuer, asset_type: "credit_alphanum12",
      accounts: { authorized: 1, unauthorized: 0, authorized_to_maintain_liabilities: 0 },
      balances: { authorized: "1.0000000", unauthorized: "0", authorized_to_maintain_liabilities: "0" },
      coverage: { complete: false }, num_liquidity_pools: 0, num_contracts: 0,
    }] } } });
  });
  const toggle = page.getByRole("switch", { name: "Live updates", exact: true });
  const directory = page.getByRole("region", { name: "Asset markets", exact: true });
  try {
    await page.goto("/assets?view=watchlist");
    await expect.poll(() => [...reads].sort()).toEqual(codes);
    await expect(toggle).toBeChecked();
    const repeated = page.waitForRequest(request => lookup(new URL(request.url())), { timeout: 1500 });
    await Promise.all([
      expect(repeated).rejects.toThrow("Timeout"),
      (async () => {
        await toggle.click();
        await expect(toggle).not.toBeChecked();
        await toggle.click();
        await expect(toggle).toBeChecked();
      })(),
    ]);

    release.resolve();
    await expect(directory.getByText("1 saved assets unavailable", { exact: true })).toBeVisible();
    await expect(directory.getByRole("table", { name: "Stellar assets", exact: true }).locator("tbody tr")).toHaveCount(4);
    expect([...reads].sort()).toEqual(codes);
  } finally {
    release.resolve();
  }
});

test("global analytics load on the overview and stop on specialist pages", async ({ page }) => {
  await page.addInitScript(() => Object.assign(window, { SharedWorker: undefined }));
  await page.clock.install();
  await installScopedRowFixtures(page);
  const paths: string[] = [];
  let ledgerReads = 0;
  page.on("request", request => {
    const path = new URL(request.url()).pathname;
    paths.push(path);
    if (path === "/api/orion/ledgers") ledgerReads++;
  });
  await page.goto("/watchlist");
  await expectLatestLedger(page);
  expect(paths.filter(path => globalCategories.has(path) || path === "/api/orion/operations")).toEqual([]);

  await page.getByRole("link", { name: "StellarChain overview", exact: true }).click();
  await expect(page.getByRole("region", { name: "Payment activity", exact: true })).toBeVisible();
  await expect.poll(() => paths.filter(path => globalCategories.has(path)).length).toBe(3);
  // Search retains the latest ledger and transaction even on a lightweight page.
  await page.getByRole("navigation", { name: "Footer workspace" }).getByRole("link", { name: "Watchlist", exact: true }).click();
  await expect(page.getByText("No watched entities yet", { exact: true })).toBeVisible();
  const before = ledgerReads;
  await page.clock.fastForward(60_001);
  await expect.poll(() => ledgerReads).toBeGreaterThan(before);
  expect(paths.filter(path => globalCategories.has(path)).length).toBe(3);
  await page.keyboard.press("Control+k");
  await expect(page.getByRole("dialog", { name: "Search Stellar", exact: true })).toBeVisible();
  await expect(page.getByText(/^Latest ledger #/)).toBeVisible();
  await expect(page.getByRole("option", { name: /^Latest transaction/ })).toBeVisible();
});

test("operations overview avoids a raw operation feed until records are opened", async ({ page }) => {
  await page.addInitScript(() => Object.assign(window, { SharedWorker: undefined }));
  await page.clock.install();
  await installScopedRowFixtures(page);
  let operationReads = 0;
  page.on("request", request => {
    if (new URL(request.url()).pathname === "/api/orion/operations") operationReads++;
  });
  await page.goto("/operations?view=overview");
  await expectLatestLedger(page);
  expect(operationReads).toBe(0);
  await page.getByRole("tab", { name: "Records", exact: true }).click();
  // The records are the default view, so their address names no view.
  await expect(page).toHaveURL("/operations");
  await expect(page.locator('[data-slot="operation-activity-row"]').first()).toBeVisible();
  expect(operationReads).toBeGreaterThan(0);
  await page.getByRole("tab", { name: "Overview", exact: true }).click();
  await expect(page.getByRole("tab", { name: "Overview", exact: true })).toHaveAttribute("aria-selected", "true");
  await expect(page).toHaveURL("/operations?view=overview");
  const before = operationReads;
  await page.clock.fastForward(10_001);
  expect(operationReads).toBe(before);
});

for (const query of ["family=invalid", "result=failed"]) {
  test(`an unsupported Operations selector (${query}) keeps the overview it names and its scoped reads`, async ({ page }) => {
    await installScopedRowFixtures(page);
    await page.clock.install();
    let operationReads = 0;
    page.on("request", request => {
      if (new URL(request.url()).pathname === "/api/orion/operations") operationReads++;
    });

    const path = "/operations?view=overview&" + query;
    await page.goto(path);
    await expect(page.getByRole("tab", { name: "Overview", exact: true })).toHaveAttribute("aria-selected", "true", { timeout: 4000 });
    await expect(page.getByRole("region", { name: "Operation analytics overview", exact: true })).toBeVisible();
    await page.clock.fastForward(10_001);
    expect(operationReads).toBe(0);
    await expect(page).toHaveURL(path);
  });

  test(`an unsupported Operations selector (${query}) without a view opens the records on All operations`, async ({ page }) => {
    await installScopedRowFixtures(page);
    const path = "/operations?" + query;
    await page.goto(path);
    await expect(page.getByRole("tab", { name: "Records", exact: true })).toHaveAttribute("aria-selected", "true", { timeout: 4000 });
    const families = page.getByRole("radiogroup", { name: "Operation family", exact: true });
    await expect(families.getByRole("radio", { name: /^All operations/ })).toBeChecked({ timeout: 4000 });
    await expect(page.locator('[data-slot="operation-activity-row"]').nth(1)).toBeVisible();
    await expect(page).toHaveURL(path);
  });
}

test("an explicit Operations Records link with an invalid family selects All", async ({ page }) => {
  await installScopedRowFixtures(page);
  const path = "/operations?view=records&family=invalid";
  await page.goto(path);
  await expect(page.getByRole("tab", { name: "Records", exact: true })).toHaveAttribute("aria-selected", "true");
  const families = page.getByRole("radiogroup", { name: "Operation family", exact: true });
  await expect(families.getByRole("radio", { name: /^All operations/ })).toBeChecked({ timeout: 4000 });
  await expect(page.locator('[data-slot="operation-activity-row"]').nth(1)).toBeVisible();
  await expect(page).toHaveURL(path);
});

test("a newly opened hidden tab defers network initialization until visible", async ({ page }) => {
  await page.addInitScript(() => {
    let hidden = true;
    Object.defineProperty(document, "hidden", { get: () => hidden });
    Object.defineProperty(document, "visibilityState", { get: () => hidden ? "hidden" : "visible" });
    Object.assign(window, { SharedWorker: undefined, auditShow() {
      hidden = false;
      document.dispatchEvent(new Event("visibilitychange"));
    } });
  });
  await page.clock.install();
  await installScopedRowFixtures(page);
  const reads: string[] = [];
  page.on("request", request => {
    if (request.url().includes("/api/orion/")) reads.push(request.url());
  });
  await page.goto("/watchlist");
  await expect(page.getByText("No watched entities yet", { exact: true })).toBeVisible();
  await page.clock.fastForward(60_001);
  expect(reads).toEqual([]);
  await page.evaluate(() => (window as unknown as { auditShow: () => void }).auditShow());
  await expectLatestLedger(page);
  expect(reads.some(url => new URL(url).pathname === "/api/orion/ledgers")).toBe(true);
});

test("an operation-feed failure leaves the network header available", async ({ page }) => {
  await installScopedRowFixtures(page);
  await page.route("**/api/orion/operations?**", route => route.fulfill({ status: 503, json: { title: "Service unavailable" } }));
  await page.goto("/operations?view=records");
  await expect(page.locator("main").getByText("Data unavailable", { exact: true }).first()).toBeVisible();
  await expectLatestLedger(page);
});
