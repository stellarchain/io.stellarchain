import { errors, expect, test, type Page } from "@playwright/test";
import { STORED_LOGO, serveStoredLogo } from "./asset-logo-fixtures";
import { installScopedRowFixtures } from "./scoped-row-fixtures";

const issuer = "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN";
const native = "Stellar Lumens";
const rankedAsset = (asset_code: string, rank: number) => ({
  asset_code, asset_issuer: issuer, asset_type: "credit_alphanum12",
  accounts: { authorized: 100, unauthorized: 0, authorized_to_maintain_liabilities: 0 },
  balances: { authorized: "100", unauthorized: "0", authorized_to_maintain_liabilities: "0" },
  claimable_balances_amount: "0", contracts_amount: "0", liquidity_pools_amount: "0",
  num_liquidity_pools: 1, num_contracts: 0,
  identity: {
    status: "confirmed", name: asset_code, organization: "Fixture issuer",
    reviewed_at: "2026-11-25T00:00:00Z", expires_at: "2026-12-28T00:00:00Z",
    evidence: [{ kind: "official_issuer_listing", url: "https://example.com/listing", title: "Fixture listing" }],
  },
  risk: { status: "no_known_flags", blocking: false },
  ranking: { eligible: true, rank, score: String(100 - 10 * rank), reasons: [] },
  market_quality: {
    quote_asset: `USDC:${issuer}`, current_sell_depth: "20", median_depth_30d: "20",
    active_accounts_30d: "8", adjusted_volume_30d: "50", continuity: "0.90",
    observed_days: 28, expected_days: 30,
  },
});

async function installAssetRoutes(page: Page) {
  await installScopedRowFixtures(page);
  const reads: { code: string | null; issuer: string | null }[] = [];
  await page.route("**/api/orion/assets?**", route => {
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

test("issuer evidence waits for intent and refuses an unrelated account", async ({ page }) => {
  await page.clock.install({ time: new Date("2027-01-01T00:00:00Z") });
  await installAssetRoutes(page);
  let accountReads = 0;
  await page.route(`**/api/orion/accounts/${issuer}`, route => {
    const account_id = ++accountReads === 1 ? "GDHU6WRG4IEQXM5NZ4BMPKOXHW76MZM4Y2IEMFDVXBSDP6SJY4ITNPP2" : issuer;
    return route.fulfill({ json: {
      account_id, last_modified_ledger: 65000001, last_modified_time: "2026-11-30T12:00:00Z",
      flags: { auth_required: true, auth_revocable: false, auth_clawback_enabled: false },
      thresholds: { low_threshold: 1, med_threshold: 2, high_threshold: 3 },
      signers: [{ key: issuer, type: "ed25519_public_key", weight: 0 }],
    } });
  });
  await page.goto(`/assets/${encodeURIComponent(`USDC:${issuer}`)}`);
  await expect(page.getByText("Issuer review expired", { exact: true }).first()).toBeVisible();
  const evidence = page.getByRole("region", { name: "Issuer evidence" });
  await expect(evidence).toBeVisible();
  expect(accountReads).toBe(0);
  await evidence.getByRole("button", { name: "Read issuer account" }).click();
  await expect(evidence.getByRole("status")).toContainText("Issuer account evidence is unavailable");
  await expect(evidence.getByText("Master key weight")).toHaveCount(0);
  await evidence.getByRole("button", { name: "Refresh issuer account" }).click();
  await expect(evidence.getByText("Master key weight")).toBeVisible();
  await expect(evidence.getByText("Unknown", { exact: true })).toHaveCount(1);
  await expect(evidence.getByRole("link", { name: "#65,000,001" })).toHaveAttribute("href", "/ledgers/65000001");
  await expect(evidence.getByRole("link", { name: "Circle reserve disclosures" })).toHaveAttribute("href", "https://www.circle.com/transparency");
  expect(accountReads).toBe(2);
});

async function seedSavedAssets(page: Page, ids: string[]) {
  await page.addInitScript(ids => {
    const key = "stellarchain:watchlist:v1";
    if (localStorage.getItem(key) === null) localStorage.setItem(key, JSON.stringify(ids));
  }, ids);
}

function savedLookupCode(url: URL) {
  return url.pathname === "/api/orion/assets" && url.searchParams.get("asset_issuer") === issuer && url.searchParams.get("limit") === "1"
    ? url.searchParams.get("asset_code") ?? "" : "";
}

for (const selectAll of [false, true]) {
  test("asset issuer search settles the collection and its first request together" + (selectAll ? " when selecting All assets" : ""), async ({ page }) => {
    await installScopedRowFixtures(page);
    await page.clock.install({ time: new Date("2026-11-07T12:00:00Z") });
    const directoryReads: (string | null)[] = [];
    await page.route("**/api/orion/assets?**", route => {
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

test("Established assets keeps one ranking snapshot through refresh and retires its old continuation", async ({ page }) => {
  await installScopedRowFixtures(page);
  const anchor = Date.parse("2026-11-29T12:00:00Z");
  await page.clock.install({ time: anchor });
  const held = Promise.withResolvers<void>();
  let version = 1, oldContinuationReads = 0;
  const reads: string[] = [];
  const pages: Record<string, { snapshot: number; code: string; rank: number; next?: string }> = {
    "head-1": { snapshot: 1, code: "OLDHEAD", rank: 1, next: "old-1" },
    "old-1": { snapshot: 1, code: "OLDTAIL", rank: 2, next: "old-2" },
    "old-2": { snapshot: 1, code: "OLDLAST", rank: 3 },
    "head-2": { snapshot: 2, code: "NEWHEAD", rank: 1, next: "new-1" },
    "new-1": { snapshot: 2, code: "NEWTAIL", rank: 2 },
  };
  await page.route("**/api/orion/assets?**", async route => {
    const url = new URL(route.request().url());
    if (url.searchParams.get("view") !== "established") return route.fallback();
    const pageKey = url.searchParams.get("cursor") ?? `head-${version}`;
    reads.push(pageKey);
    const { snapshot, code, rank, next } = pages[pageKey];
    if (pageKey === "old-2") {
      if (++oldContinuationReads === 1) return route.fulfill({ status: 503, json: { detail: "Temporary fixture failure" } });
      await held.promise;
    }
    if (next) url.searchParams.set("cursor", next);
    return route.fulfill({ json: {
      applied: { view: "established", sort: "market_quality", order: "desc", window: "30d" },
      ranking: {
        model: "market_quality_v2", policy_version: "fixture-v1", identity_registry_version: "fixture-v1",
        snapshot_id: `snapshot-${snapshot}`, as_of: snapshot === 1 ? "2026-11-29T11:59:00Z" : "2026-11-29T12:00:01Z",
        as_of_ledger: 65361579 + snapshot, from: "2026-10-30", to: "2026-11-29", eligible_count: snapshot === 1 ? 3 : 2,
      },
      _embedded: { records: [rankedAsset(code, rank)] },
      ...(next ? { _links: { next: { href: url.pathname.replace("/api/orion", "") + url.search } } } : {}),
    } });
  });
  const reachFooter = () => page.evaluate(() => document.querySelector('[data-slot="infinite-scroll"]')?.scrollIntoView({ block: "center" }));
  const refreshRanking = async () => {
    // Expire the browser cache without also advancing a request's transport timer.
    const browserTime = await page.evaluate(() => Date.now());
    await page.clock.setFixedTime(browserTime + 61000);
    await page.clock.fastForward(10000);
  };
  try {
    await page.goto("/assets?view=established");
    const directory = page.getByRole("region", { name: "Stellar asset directory", exact: true });
    const table = directory.getByRole("table", { name: "Stellar assets", exact: true });
    const row = (code: string) => table.getByText(code, { exact: true });
    await expect(row("OLDHEAD")).toBeAttached();
    await reachFooter();
    await expect(row("OLDTAIL")).toBeAttached();
    await reachFooter();
    const retry = directory.getByRole("button", { name: "Try again", exact: true });
    await expect(retry).toBeVisible();
    await retry.focus();

    const sameHead = page.waitForResponse(response => {
      const url = new URL(response.url());
      return url.pathname === "/api/orion/assets" && url.searchParams.get("view") === "established" && !url.searchParams.has("cursor");
    });
    await refreshRanking();
    await (await sameHead).finished();
    await page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
    await expect.poll(() => reads.filter(read => read === "head-1").length).toBe(2);
    await expect(row("OLDTAIL")).toBeAttached();
    await expect(retry).toBeFocused();
    await retry.press("Enter");
    await expect.poll(() => oldContinuationReads).toBe(2);

    version = 2;
    const oldResponse = page.waitForResponse(response => new URL(response.url()).searchParams.get("cursor") === "old-2");
    await refreshRanking();
    await expect(row("NEWHEAD")).toBeAttached();
    await expect(row("OLDTAIL")).toHaveCount(0, { timeout: 3000 });
    held.resolve();
    await (await oldResponse).finished();
    await reachFooter();
    await expect(row("NEWTAIL")).toBeAttached();
    await expect(row("OLDLAST")).toHaveCount(0);
    expect(reads.filter(read => read === "new-1")).toEqual(["new-1"]);
  } finally {
    held.resolve();
  }
});

test("Established assets retries a rejected ranking continuation without reloading", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-11-29T12:00:00Z"));
  await installScopedRowFixtures(page);
  const expectedCursor = "page + next/%";
  const reads: string[] = [];
  let corrected = false;
  await page.route("**/api/orion/assets?**", route => {
    const url = new URL(route.request().url());
    if (url.searchParams.get("view") !== "established") return route.fallback();
    const cursor = url.searchParams.get("cursor");
    if (cursor !== null) reads.push(cursor);
    const rank = cursor === null ? 1 : 2;
    const code = cursor === null ? "RANKHEAD" : corrected ? "RANKTAIL" : "FOREIGNTAIL";
    const retired = cursor !== null && !corrected;
    url.searchParams.set("cursor", expectedCursor);
    return route.fulfill({ json: {
      applied: { view: "established", sort: "market_quality", order: "desc", window: "30d" },
      ranking: {
        model: "market_quality_v2", policy_version: "fixture-v1", identity_registry_version: "fixture-v1",
        snapshot_id: retired ? "retired-ranking" : "current-ranking", as_of: "2026-11-29T11:59:00Z",
        as_of_ledger: 65361580, from: "2026-10-30", to: "2026-11-29", eligible_count: 2,
      },
      _embedded: { records: [rankedAsset(code, rank)] },
      ...(cursor === null ? { _links: { next: { href: url.pathname.replace("/api/orion", "") + url.search } } } : {}),
    } });
  });

  await page.goto("/assets?view=established");
  const directory = page.getByRole("region", { name: "Stellar asset directory", exact: true });
  const table = directory.getByRole("table", { name: "Stellar assets", exact: true });
  const head = table.getByText("RANKHEAD", { exact: true });
  const failure = directory.getByText("The ranking snapshot changed. Refresh Established to continue.", { exact: true });
  await expect(head).toBeAttached();
  await page.evaluate(() => document.querySelector('[data-slot="infinite-scroll"]')?.scrollIntoView({ block: "center" }));
  await expect(failure).toBeVisible();
  await expect(table.getByText("FOREIGNTAIL", { exact: true })).toHaveCount(0);
  expect(reads).toEqual([expectedCursor]);

  corrected = true;
  await directory.getByRole("button", { name: "Try again", exact: true }).press("Enter");
  await expect.poll(() => reads.slice(), { timeout: 3000 }).toEqual([expectedCursor, expectedCursor]);
  await expect(table.getByText("RANKTAIL", { exact: true })).toBeAttached();
  await expect(head).toBeAttached();
  await expect(failure).toHaveCount(0);
});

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
  await page.route(`**/api/orion/claimable_balances/${id}`, route => route.fulfill({ json: {
    id, paging_token: id, asset, amount: "12.0000001", sponsor: other,
    last_modified_ledger: 65361580, last_modified_time: "2026-11-07T23:25:42Z",
    claimants: [{ destination: issuer, predicate: { unconditional: true } }],
  } }));
  await page.route("**/api/orion/assets?**", route => route.fulfill({ json: {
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
  await page.route(url => url.pathname === "/api/orion/assets" && url.searchParams.get("asset_code") === "uSdC"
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

test("the saved asset directory only shows the exact saved issuer", async ({ page }) => {
  const reads = await installAssetRoutes(page);
  const code = "uSdC", id = `${code}:${issuer}`;
  const other = "GBFJ5TMQINXXKN2CO3NFT2ESI4RZONHHBQ65CFWSWYUWUDSIPU6HWET2";
  const badIssuer = issuer.slice(0, -1) + "M";
  await seedSavedAssets(page, ["XLM", "native", id, `INVALID:${badIssuer}`]);
  let attempts = 0;
  await page.route(url => savedLookupCode(url) === code, route => {
    attempts++;
    return route.fulfill({ json: { _embedded: { records: [{
      asset_code: code, asset_issuer: attempts === 1 ? other : issuer, asset_type: "credit_alphanum4",
      ...(attempts === 1 ? {} : { name: { text: "Invalid optional name" } }),
    }] }, has_more: false } });
  });

  await page.goto("/assets?view=watchlist");
  const directory = page.getByRole("region", { name: "Stellar asset directory", exact: true });
  const table = directory.getByRole("table", { name: "Stellar assets", exact: true });
  const nativeRow = table.locator('a[title="XLM"][href="/assets/XLM"]');
  const unavailable = directory.getByText("1 saved assets unavailable", { exact: true });
  await expect(nativeRow).toHaveCount(1);
  await expect(unavailable).toBeVisible({ timeout: 5000 });
  await expect(table.locator(`a[href="/assets/${encodeURIComponent(`${code}:${other}`)}"]`)).toHaveCount(0, { timeout: 2000 });
  expect(reads).toEqual([]);

  await page.getByRole("searchbox", { name: "Search assets", exact: true }).fill(code);
  const filtered = (url: URL) => url.pathname === "/assets" && url.searchParams.get("view") === "watchlist" && url.searchParams.get("q") === code;
  await expect(page).toHaveURL(filtered);
  await expect(nativeRow).toHaveCount(0);
  await page.getByRole("navigation", { name: "Footer workspace", exact: true }).getByRole("link", { name: "Overview", exact: true }).click();
  await expect(page).toHaveURL("/");
  await page.goBack();
  await expect(page).toHaveURL(filtered);
  await expect(table.locator(`a[title="${id}"][href="/assets/${encodeURIComponent(id)}"]`)).toBeVisible();
  await expect(unavailable).toHaveCount(0);
  expect(attempts).toBe(2);
});

test("leaving the saved asset directory stops its next lookup batch", async ({ page }) => {
  await installAssetRoutes(page);
  const codes = Array.from({ length: 8 }, (_, index) => `ITEM${index}`);
  // The board previews five saved icons. Its native icon needs no metadata read.
  await seedSavedAssets(page, ["XLM", ...codes.map(code => `${code}:${issuer}`)]);
  const gate = Promise.withResolvers<void>();
  const started: string[] = [];
  await page.route("**/api/orion/assets?**", async route => {
    const code = savedLookupCode(new URL(route.request().url()));
    if (!codes.includes(code)) return route.fallback();
    started.push(code);
    await gate.promise;
    await route.fulfill({ json: { _embedded: { records: [] }, has_more: false } });
  });

  await page.goto("/assets?view=watchlist");
  await expect.poll(() => started.slice().sort()).toEqual(codes.slice(0, 4));
  await page.getByRole("navigation", { name: "Footer workspace", exact: true }).getByRole("link", { name: "Overview", exact: true }).click();
  await expect(page.getByRole("region", { name: "Stellar asset directory", exact: true })).toHaveCount(0);
  const nextBatch = page.waitForRequest(request => codes.slice(4).includes(savedLookupCode(new URL(request.url()))), { timeout: 1000 })
    .catch((error: unknown) => { if (!(error instanceof errors.TimeoutError)) throw error; });
  gate.resolve();
  expect(await nextBatch).toBeUndefined();
});

for (const alreadySaved of [false, true]) {
  const title = alreadySaved
    ? "the asset watchlist keeps a loaded logo while saved membership changes"
    : "the asset watchlist keeps a loaded logo while the saved directory settles";
  test(title, async ({ page }) => {
    await installAssetRoutes(page);
    const id = `WARM:${issuer}`;
    const ids = [id, `HELD:${issuer}`];
    await seedSavedAssets(page, alreadySaved ? [id] : ids);
    await serveStoredLogo(page);
    const held = Promise.withResolvers<void>();
    let heldReads = 0;
    let warmReads = 0;
    await page.route(url => ["WARM", "HELD"].includes(savedLookupCode(url)), async route => {
      const code = savedLookupCode(new URL(route.request().url()));
      if (code === "HELD") {
        heldReads++;
        await held.promise;
      } else warmReads++;
      return route.fulfill({ json: { _embedded: { records: [{
        asset_code: code, asset_issuer: issuer, asset_type: "credit_alphanum4",
        ...(code === "WARM" ? { logo: STORED_LOGO.record } : {}),
      }] }, has_more: false } });
    });

    try {
      await page.goto(alreadySaved ? "/assets?view=watchlist" : "/assets?view=all");
      const icon = page.locator(`[data-asset-icon="${id}"]`);
      const logo = icon.getByRole("img", { name: "WARM logo", exact: true });
      await icon.scrollIntoViewIfNeeded();
      await expect(logo).toHaveAttribute("src", STORED_LOGO.src);
      if (alreadySaved) {
        await page.evaluate(ids => {
          const key = "stellarchain:watchlist:v1";
          const oldValue = localStorage.getItem(key);
          const newValue = JSON.stringify(ids);
          localStorage.setItem(key, newValue);
          window.dispatchEvent(new StorageEvent("storage", { key, oldValue, newValue, storageArea: localStorage }));
        }, ids);
        await expect.poll(() => heldReads).toBe(1);
      } else {
        const watchlist = page.getByRole("tab", { name: /^Watchlist\b/ });
        if (await watchlist.isVisible()) await watchlist.press("Enter");
        else {
          await page.getByRole("button", { name: "More asset collections", exact: true }).click();
          await page.getByRole("menuitem", { name: /^Watchlist\b/ }).click();
        }
      }
      await expect(page).toHaveURL(url => url.searchParams.get("view") === "watchlist");
      const table = page.getByRole("table", { name: "Stellar assets", exact: true });
      await expect(table.locator(`a[title="${id}"]`)).toHaveCount(0);
      await expect(logo).toHaveAttribute("src", STORED_LOGO.src);

      held.resolve();
      await expect(table.locator(`a[title="HELD:${issuer}"]`)).toBeVisible();
      await expect(logo).toHaveAttribute("src", STORED_LOGO.src);
      expect(warmReads).toBe(1);
    } finally {
      held.resolve();
    }
  });
}

test("asset logos come from the explorer's own origin, and an issuer's image host is never contacted", async ({ page, baseURL }) => {
  await installAssetRoutes(page);
  const codes = ["KEPT", "HOST", "BARE"];
  await seedSavedAssets(page, codes.map(code => `${code}:${issuer}`));
  const issuerImage = "https://issuer.example.invalid/logo.png";
  await page.route(url => codes.includes(savedLookupCode(url)), route => {
    const code = savedLookupCode(new URL(route.request().url()));
    return route.fulfill({ json: { _embedded: { records: [{
      asset_code: code, asset_issuer: issuer, asset_type: "credit_alphanum4",
      // Orion stored KEPT's logo; HOST only names an image on its issuer's host.
      ...(code === "KEPT" && { logo: STORED_LOGO.record, logo_url: STORED_LOGO.record.url, image: STORED_LOGO.record.url }),
      ...(code === "HOST" && { logo_url: issuerImage, image: issuerImage }),
    }] }, has_more: false } });
  });
  await serveStoredLogo(page);
  const requested: { url: string; type: string }[] = [];
  page.on("request", request => requested.push({ url: request.url(), type: request.resourceType() }));
  await page.addInitScript(() => {
    const refused: string[] = [];
    (window as unknown as { __refused: string[] }).__refused = refused;
    document.addEventListener("securitypolicyviolation", event => refused.push(`${event.effectiveDirective} ${event.blockedURI}`));
  });

  await page.goto("/assets?view=watchlist");
  const table = page.getByRole("table", { name: "Stellar assets", exact: true });
  for (const code of codes) await expect(table.locator(`a[title="${code}:${issuer}"]`)).toBeVisible();

  const icon = (code: string) => page.locator(`[data-asset-icon="${code}:${issuer}"]`).first();
  await icon("KEPT").scrollIntoViewIfNeeded();
  const logo = icon("KEPT").getByRole("img", { name: "KEPT logo", exact: true });
  await expect(logo).toHaveAttribute("src", STORED_LOGO.src);
  expect(await logo.evaluate((image: HTMLImageElement) => image.naturalWidth)).toBe(STORED_LOGO.record.width);
  for (const [code, letters] of [["HOST", "HO"], ["BARE", "BA"]]) {
    await icon(code).scrollIntoViewIfNeeded();
    await expect(icon(code).getByText(letters, { exact: true })).toBeVisible();
    await expect(icon(code).locator("img")).toHaveCount(0);
  }
  // The table draws its own mark from the same records.
  const row = (code: string) => table.getByRole("row").filter({ has: page.locator(`a[title="${code}:${issuer}"]`) });
  await expect(row("KEPT").locator(`img[src="${STORED_LOGO.src}"]`)).toBeVisible();
  await expect(row("HOST").locator("img")).toHaveCount(0);
  await expect(row("BARE").locator("img")).toHaveCount(0);

  const origin = new URL(baseURL!).origin;
  const images = requested.filter(request => request.type === "image" && /^https?:/.test(request.url)).map(request => new URL(request.url));
  expect(images.filter(url => url.origin !== origin).map(String)).toEqual([]);
  expect(images.some(url => url.pathname === STORED_LOGO.src)).toBe(true);
  expect(requested.filter(request => request.url.includes("issuer.example.invalid"))).toEqual([]);
  // Nothing was refused either: the page never asked for the issuer's image.
  expect(await page.evaluate(() => (window as unknown as { __refused: string[] }).__refused)).toEqual([]);
});

for (const slowSibling of [false, true]) {
  const title = slowSibling
    ? "a rate-limited saved asset directory can retry while a sibling read is pending"
    : "a rate-limited saved asset directory waits for coordinated retry";
  test(title, async ({ page }) => {
    await installAssetRoutes(page);
    await page.clock.install();
    const codes = Array.from({ length: 8 }, (_, index) => `RATE${index}`);
    await seedSavedAssets(page, ["XLM", ...codes.map(code => `${code}:${issuer}`)]);
    const limitedAsset = `${codes[0]}:${issuer}`;
    if (slowSibling) {
      await page.addInitScript(asset => {
        const observe = IntersectionObserver.prototype.observe;
        let visible = false;
        const pending = new Map<Element, IntersectionObserver>();
        IntersectionObserver.prototype.observe = function (target) {
          if (!visible && target.getAttribute("data-asset-icon") === asset) pending.set(target, this);
          else observe.call(this, target);
        };
        document.addEventListener("show-limited-watchlist-icon", () => {
          visible = true;
          for (const [target, observer] of pending) observe.call(observer, target);
          pending.clear();
        }, { once: true });
      }, limitedAsset);
    }
    await serveStoredLogo(page);
    let limited = true;
    const sibling = Promise.withResolvers<void>();
    const started: string[] = [];
    await page.route("**/api/orion/assets?**", async route => {
      const code = savedLookupCode(new URL(route.request().url()));
      if (!codes.includes(code)) return route.fallback();
      started.push(code);
      if (limited && code === codes[0])
        return route.fulfill({ status: 429, headers: { "Retry-After": "5" }, json: { detail: "Asset lookups are rate limited" } });
      if (slowSibling && limited && code === codes[1]) await sibling.promise;
      return route.fulfill({ json: { _embedded: { records: [{
        asset_code: code, asset_issuer: issuer, asset_type: "credit_alphanum12",
        ...(code === codes[0] ? { logo: STORED_LOGO.record } : {}),
      }] }, has_more: false } });
    });

    try {
      await page.goto("/assets?view=watchlist");
      const dialog = page.getByRole("dialog", { name: "Updates temporarily paused", exact: true });
      await expect(dialog.getByRole("button", { name: /^Retry in/ })).toBeDisabled();
      await expect.poll(() => started.length).toBeGreaterThanOrEqual(4);
      const nextBatch = page.waitForRequest(request => {
        const code = savedLookupCode(new URL(request.url()));
        return codes.slice(4).includes(code) || (slowSibling && code === codes[0]);
      }, { timeout: 1000 })
        .catch((error: unknown) => { if (!(error instanceof errors.TimeoutError)) throw error; });
      const icon = page.locator(`[data-asset-icon="${limitedAsset}"]`);
      if (slowSibling) {
        await icon.scrollIntoViewIfNeeded();
        await page.evaluate(() => document.dispatchEvent(new Event("show-limited-watchlist-icon")));
      }
      // Advance past the cooldown while leaving the held transport within its timeout.
      await page.clock.fastForward(6_000);
      const retry = dialog.getByRole("button", { name: "Try again", exact: true });
      await expect(retry).toBeEnabled();
      expect(await nextBatch).toBeUndefined();
      expect(started.slice().sort()).toEqual(codes.slice(0, 4));

      limited = false;
      await retry.click();
      await expect(dialog).toHaveCount(0);
      await expect.poll(() => started.filter(code => code === codes[0]).length, { timeout: 4000 }).toBe(2);
      sibling.resolve();
      const table = page.getByRole("table", { name: "Stellar assets", exact: true });
      await expect(table.locator(`a[title="${codes.at(-1)}:${issuer}"]`)).toBeVisible();
      await icon.scrollIntoViewIfNeeded();
      await expect(icon.getByRole("img", { name: `${codes[0]} logo`, exact: true })).toHaveAttribute("src", STORED_LOGO.src);
      expect(started.slice(4).sort()).toEqual(slowSibling ? codes.filter(code => code !== codes[1]) : codes);
    } finally {
      sibling.resolve();
    }
  });
}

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
  const shareUrl = new URL(`/assets/${alias}`, process.env.NEXT_PUBLIC_EXPLORER_MAINNET_URL || page.url());
  await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe(shareUrl.href);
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

test("Established labels an incomplete market window and shows issuer-reviewed assets instead of a false empty state", async ({ page }) => {
  await installScopedRowFixtures(page);
  const asOf = new Date(Date.now() - 1000).toISOString();
  const to = new Date().toISOString().slice(0, 10);
  const from = new Date(Date.parse(to) - 30 * 86_400_000).toISOString().slice(0, 10);
  const cursorReads: (string | null)[] = [];
  const lookupRecord = (code: string, assetIssuer: string) => ({
    asset_code: code,
    asset_issuer: assetIssuer,
    asset_type: code.length <= 4 ? "credit_alphanum4" : "credit_alphanum12",
    accounts: { authorized: 120, unauthorized: 0, authorized_to_maintain_liabilities: 0 },
    balances: { authorized: "5000000.0000000", unauthorized: "0", authorized_to_maintain_liabilities: "0" },
    claimable_balances_amount: "0",
    contracts_amount: "0",
    liquidity_pools_amount: "0",
    num_liquidity_pools: 3,
    num_contracts: 0,
    trusted_accounts: 120,
  });
  await page.route("**/api/orion/assets?**", route => {
    const url = new URL(route.request().url());
    const params = url.searchParams;
    if (params.get("view") === "established") {
      if (params.has("cursor")) cursorReads.push(params.get("cursor"));
      const search = params.get("search");
      return route.fulfill({ json: {
        _embedded: { records: [] },
        applied: {
          view: "established", sort: "market_quality", window: "30d", order: "desc",
          ...(search !== null ? { search } : {}),
        },
        ranking: {
          model: "market_quality_v2", policy_version: "2026-12-12.observed-v2", identity_registry_version: "2026-11-07.1",
          snapshot_id: "sha256:incomplete-fixture", as_of: asOf, as_of_ledger: 66187205,
          from, to, eligible_count: 0,
        },
        coverage: {
          as_of_ledger: 66187205, catalog_complete: false, complete: false,
          identity_registry_loaded: true, market_window_complete: false, orderbook_snapshot_fresh: false,
          reason: "insufficient_market_observations", source: "market_quality_snapshot_v2",
        },
        observed_assets: 0, has_more: false,
      } });
    }
    const code = params.get("asset_code"), assetIssuer = params.get("asset_issuer");
    if (code && assetIssuer && params.get("limit") === "1") {
      return route.fulfill({ json: { _embedded: { records: [lookupRecord(code, assetIssuer)] }, has_more: false } });
    }
    const allRecords = [
      lookupRecord("USDC", issuer),
      lookupRecord("EURC", "GDHU6WRG4IEQXM5NZ4BMPKOXHW76MZM4Y2IEMFDVXBSDP6SJY4ITNPP2"),
      lookupRecord("BLND", "GDHU6WRG4IEQXM5NZ4BMPKOXHW76MZM4Y2IEMFDVXBSDP6SJY4ITNPP2"),
    ].filter(record => !params.get("search") || record.asset_code.toLowerCase().includes(params.get("search")!.toLowerCase()));
    return route.fulfill({ json: {
      _embedded: { records: allRecords },
      has_more: false, observed_assets: allRecords.length,
    } });
  });

  await page.goto("/assets");
  const collections = page.getByRole("tablist", { name: "Asset collections", exact: true });
  await expect(collections.getByRole("tab", { name: "Established", exact: true })).toHaveAttribute("aria-selected", "true");
  const directory = page.getByRole("region", { name: "Stellar asset directory", exact: true });
  const table = directory.getByRole("table", { name: "Stellar assets", exact: true });

  await expect(table.getByText("USDC", { exact: true }).first()).toBeVisible();
  await expect(table.getByText("EURC", { exact: true }).first()).toBeVisible();
  await expect(directory.getByText("Market ranking pending", { exact: true })).toBeVisible();
  await expect(directory.getByText("The source's 30-day market observations are incomplete right now.", { exact: true })).toBeVisible();
  await expect(directory.getByText("No reviewed assets returned", { exact: true })).toHaveCount(0);

  await directory.getByRole("button", { name: "How assets are selected", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByText(/These are issuer-reviewed assets, not market-quality ranks\./)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);

  const search = page.getByRole("searchbox", { name: "Search assets", exact: true });
  await search.fill("USDC");
  await expect(page).toHaveURL(url => url.searchParams.get("q") === "USDC");
  await expect(table.getByText("USDC", { exact: true }).first()).toBeVisible();

  await search.fill("BLND");
  await expect(directory.getByText("No matching assets", { exact: true })).toBeVisible();
  await directory.getByRole("button", { name: "Search all assets", exact: true }).click();
  await expect(page).toHaveURL(url => url.searchParams.get("view") === "all" && url.searchParams.get("q") === "BLND");
  await expect(directory.getByRole("table", { name: "Stellar assets", exact: true }).getByText("BLND", { exact: true }).first()).toBeVisible();
  expect(cursorReads).toEqual([]);
});
