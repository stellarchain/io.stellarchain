import { expect, test, type Page } from "@playwright/test";
import { installScopedRowFixtures } from "./scoped-row-fixtures";

const issuer = "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN";
const native = "Stellar Lumens";

async function installAssetRoutes(page: Page) {
  await installScopedRowFixtures(page);
  const reads: { code: string | null; issuer: string | null }[] = [];
  await page.route("**/api/horizon/assets?**", route => {
    const params = new URL(route.request().url()).searchParams;
    const request = { code: params.get("asset_code"), issuer: params.get("asset_issuer") };
    if (request.code) reads.push(request);
    const records = request.code && [null, issuer].includes(request.issuer) ? [{
      asset_code: request.code, asset_issuer: issuer, asset_type: "credit_alphanum4",
      accounts: { authorized: 1, authorized_to_maintain_liabilities: 0, unauthorized: 0 },
      balances: { authorized: "1.0000000", authorized_to_maintain_liabilities: "0", unauthorized: "0" },
    }] : [];
    return route.fulfill({ json: { _embedded: { records }, _links: {}, has_more: false } });
  });
  return reads;
}

for (const selectAll of [false, true]) {
  test("asset issuer search settles the collection and its first request together" + (selectAll ? " when selecting All assets" : ""), async ({ page }) => {
    await installScopedRowFixtures(page);
    await page.clock.install({ time: new Date("2026-11-07T12:00:00Z") });
    const directoryReads: (string | null)[] = [];
    await page.route("**/api/horizon/assets?**", route => {
      const params = new URL(route.request().url()).searchParams;
      if (params.get("view") === "established") return route.fulfill({ json: {
        _embedded: { records: [] },
        applied: { view: "established", sort: "market_quality", order: "desc", window: "30d" },
        ranking: {
          model: "market_quality_v2", policy_version: "fixture-v1", identity_registry_version: "fixture-v1",
          snapshot_id: "fixture-1", as_of: "2026-11-07T11:59:00Z", as_of_ledger: 65000000,
          from: "2026-10-08", to: "2026-11-07", eligible_count: 0,
        },
      } });
      if (params.get("limit") === "30") directoryReads.push(params.get("asset_issuer"));
      return route.fulfill({ json: { _embedded: { records: [] }, has_more: false } });
    });

    await page.goto(selectAll ? "/assets?view=established" : "/assets");
    const collections = page.getByRole("tablist", { name: "Asset collections", exact: true });
    const established = collections.getByRole("tab", { name: "Established", exact: true });
    await expect(established).toHaveAttribute("aria-selected", "true");
    const browserTime = await page.evaluate(() => Date.now());
    await page.clock.pauseAt(browserTime + 1000);
    await page.getByRole("searchbox", { name: "Search assets", exact: true }).fill(issuer);
    await expect(page).toHaveURL(url => url.searchParams.get("q") === issuer);
    await expect(page.getByRole("status", { name: "Updating results", exact: true })).toBeVisible();
    expect(await established.getAttribute("aria-selected")).toBe("true");
    expect(directoryReads).toEqual([]);

    const all = collections.getByRole("tab", { name: "All assets", exact: true });
    if (selectAll) {
      await all.press("Enter");
      await expect(page).toHaveURL(url => url.searchParams.get("view") === "all");
    } else {
      await page.clock.runFor(300);
    }
    await expect(all).toHaveAttribute("aria-selected", "true");
    await expect.poll(() => directoryReads.length).toBe(1);
    expect(directoryReads).toEqual([issuer]);
  });
}

test("native asset aliases resolve the complete native detail and retain their path and query", async ({ page }) => {
  const reads = await installAssetRoutes(page);
  for (const path of [
    "/assets/XLM",
    "/assets/xlm",
    "/assets/%58LM",
    "/assets/native",
    "/assets/native/holders?holder_q=one",
    "/assets/xlm/holders?holder_q=two",
  ]) {
    await test.step(path, async () => {
      await page.goto(path);
      await expect(page).toHaveURL(path);
      await expect(page.getByRole("heading", { name: native, exact: true })).toBeVisible({ timeout: 5000 });
      await expect(page.getByRole("region", { name: "Asset at a glance", exact: true })).toBeVisible({ timeout: 3000 });
      await expect(page.locator("link[rel=canonical]")).toHaveAttribute("href", path.includes("/holders") ? /\/assets\/XLM\/holders$/ : /\/assets\/XLM$/);
      expect(reads).toEqual([]);
    });
  }
});

test("issued asset routes retain the exact code and issuer in raw and encoded URLs", async ({ page }) => {
  const reads = await installAssetRoutes(page);
  const examples = [
    { code: "uSdC", path: `/assets/uSdC:${issuer}` },
    { code: "uSdC", path: `/assets/uSdC%3A${issuer}/holders` },
    { code: "XLM", path: `/assets/XLM%3A${issuer}/holders` },
  ];
  for (const { path, code } of examples) {
    await test.step(path, async () => {
      reads.length = 0;
      await page.goto(path);
      await expect(page).toHaveURL(path);
      await expect(page.getByRole("heading", { name: code, exact: true })).toBeVisible();
      await expect.poll(() => reads).toContainEqual({ code, issuer });
    });
  }
});

test("an issued asset preview withholds a mismatched issuer", async ({ page }) => {
  await installScopedRowFixtures(page);
  const other = "GBFJ5TMQINXXKN2CO3NFT2ESI4RZONHHBQ65CFWSWYUWUDSIPU6HWET2";
  const id = "00000000" + "1".repeat(64);
  const asset = `USDC:${issuer}`;
  await page.route(`**/api/horizon/claimable_balances/${id}`, route => route.fulfill({ json: {
    id, paging_token: id, asset, amount: "12.0000001", sponsor: other,
    last_modified_ledger: 65361580, last_modified_time: "2026-11-07T23:25:42Z",
    claimants: [{ destination: issuer, predicate: { unconditional: true } }],
  } }));
  await page.route("**/api/horizon/assets?**", route => route.fulfill({ json: {
    _embedded: { records: [{
      asset_code: "USDC", asset_issuer: other, asset_type: "credit_alphanum4",
      accounts: { authorized: 1, unauthorized: 0, authorized_to_maintain_liabilities: 0 },
      balances: { authorized: "10.0000000" },
    }] },
  } }));
  await page.goto(`/claimable-balances/${id}`);
  const link = page.getByRole("region", { name: "On-chain details" }).getByRole("link", { name: asset, exact: true });
  await link.focus();
  await expect(page.getByText("Preview unavailable. Open the record to retry.", { exact: true })).toBeVisible({ timeout: 3000 });
  await expect(page.getByRole("link", { name: "Open record", exact: true })).toHaveAttribute("href", `/assets/${encodeURIComponent(asset)}`);
});

test("symbol-only nested asset links open the existing issuer search", async ({ page }) => {
  const reads = await installAssetRoutes(page);
  await page.goto("/assets/uSdC/holders");
  await expect(page).toHaveURL("/search?q=uSdC", { timeout: 5000 });
  await expect(page.getByRole("table", { name: "Assets matching uSdC", exact: true })).toBeVisible();
  expect(reads).toContainEqual({ code: "uSdC", issuer: null });
});

test("an asset detail rejects another issuer and can retry the exact lookup", async ({ page }) => {
  await installAssetRoutes(page);
  let reads = 0;
  let correctIssuerAvailable = false;
  const error = "The source did not return a verified record for this asset.";
  await page.route(url => url.pathname === "/api/horizon/assets" && url.searchParams.get("asset_code") === "uSdC"
    && url.searchParams.get("asset_issuer") === issuer && url.searchParams.get("limit") === "1", route => {
    reads++;
    return route.fulfill({ json: { _embedded: { records: [{
      asset_code: "uSdC", asset_issuer: correctIssuerAvailable ? issuer : "GBFJ5TMQINXXKN2CO3NFT2ESI4RZONHHBQ65CFWSWYUWUDSIPU6HWET2",
      asset_type: "credit_alphanum4",
      accounts: { authorized: 1, authorized_to_maintain_liabilities: 0, unauthorized: 0 },
      balances: { authorized: "1.0000000", authorized_to_maintain_liabilities: "0", unauthorized: "0" },
    }] } } });
  });
  await page.goto(`/assets/uSdC%3A${issuer}`);
  await expect(page.getByText(error, { exact: true })).toBeVisible({ timeout: 5000 });
  const beforeRetry = reads;
  correctIssuerAvailable = true;
  await page.getByRole("button", { name: "Try again", exact: true }).click();
  await expect.poll(() => reads).toBeGreaterThan(beforeRetry);
  await expect(page.getByText(error, { exact: true })).toHaveCount(0);
  const facts = page.getByRole("region", { name: "Asset at a glance", exact: true });
  await expect(facts.getByText("100.0% authorized", { exact: true })).toBeVisible();
});

test("malformed asset identities show the not-found page without an asset lookup", async ({ page }) => {
  const reads = await installAssetRoutes(page);
  for (const path of [`/assets/uSdC%253A${issuer}`, `/assets/uSdC%3A${issuer}%3Aextra/holders`]) {
    await test.step(path, async () => {
      await page.goto(path);
      await expect(page.getByRole("heading", { name: "Page not found", exact: true })).toBeVisible({ timeout: 5000 });
      expect(reads).toEqual([]);
    });
  }
});

test("working top-level native aliases retain their saved watch, label, and page copy", async ({ page }) => {
  await installAssetRoutes(page);
  const alias = "xLm";
  const aliasKey = "asset:" + alias;
  const watchKey = "stellarchain:watchlist:v1";
  const personalKey = "stellarchain:investigations:v1";
  const otherAsset = "uSdC:" + issuer;
  await page.addInitScript(({ alias, aliasKey, watchKey, personalKey, otherAsset }) => {
    if (localStorage.getItem(watchKey) === null)
      localStorage.setItem(watchKey, JSON.stringify([alias, otherAsset]));
    if (localStorage.getItem(personalKey) === null)
      localStorage.setItem(personalKey, JSON.stringify({ labels: { [aliasKey]: "Saved alias label", "asset:XLM": "Keep this label" } }));
    let copied = "";
    Object.defineProperty(navigator, "clipboard", { value: {
      writeText: (value: string) => { copied = value; return Promise.resolve(); },
      readText: () => Promise.resolve(copied),
    } });
  }, { alias, aliasKey, watchKey, personalKey, otherAsset });

  await page.goto(`/assets/${alias}?range=90d#saved`);
  await expect(page.getByRole("heading", { name: native, exact: true })).toBeVisible();
  const remove = page.getByRole("button", { name: "Remove from watchlist", exact: true });
  await expect(remove).toHaveAttribute("aria-pressed", "true");
  await remove.click();
  expect(await page.evaluate(key => JSON.parse(localStorage.getItem(key)!), watchKey)).toEqual([otherAsset]);
  await page.getByRole("button", { name: "Add to watchlist", exact: true }).click();
  expect(await page.evaluate(key => JSON.parse(localStorage.getItem(key)!), watchKey)).toEqual([otherAsset, alias]);

  const editLabel = page.getByRole("button", { name: "Edit personal label", exact: true });
  const dialog = page.getByRole("dialog", { name: "Personal label", exact: true });
  await editLabel.press("Enter");
  await expect(dialog.getByLabel("Label", { exact: true })).toHaveValue("Saved alias label");
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(editLabel).toBeFocused();

  await page.keyboard.press("Enter");
  await dialog.getByLabel("Label", { exact: true }).fill("Updated alias label");
  await dialog.getByRole("button", { name: "Save label" }).click();
  await expect(dialog).toBeHidden();
  await expect(editLabel).toBeFocused();
  const labels = await page.evaluate(key => JSON.parse(localStorage.getItem(key)!).labels, personalKey);
  expect(labels).toEqual({ [aliasKey]: "Updated alias label", "asset:XLM": "Keep this label" });

  await page.getByRole("button", { name: "Copy page link", exact: true }).click();
  await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe(page.url());
  await page.reload();
  await expect(remove).toHaveAttribute("aria-pressed", "true");
  await editLabel.click();
  await expect(dialog.getByLabel("Label", { exact: true })).toHaveValue("Updated alias label");

  for (const path of ["/assets/XLM", `/assets/${alias}/holders`]) {
    await page.goto(path);
    await expect(page.getByRole("button", { name: "Copy asset ID", exact: true })).toBeVisible();
    await expect(remove).toHaveCount(0);
    await expect(editLabel).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Copy page link", exact: true })).toHaveCount(0);
  }
});
