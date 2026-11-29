import { expect, test, type Page } from "@playwright/test";
import { NOTABLE_POOLS, USDC } from "../../src/lib/explorer-discovery";
import { installScopedRowFixtures } from "./scoped-row-fixtures";

const observedAt = "2026-11-29T12:00:00Z";
const observed = new Date(observedAt).getTime();
const issuer = USDC.split(":")[1];
const assets = NOTABLE_POOLS.map((_, index) => `POOL${index + 1}:${issuer}`);

async function fixture(page: Page, firstStatus = 200) {
  await installScopedRowFixtures(page);
  await page.clock.install({ time: observed + 60000 });
  const reads = NOTABLE_POOLS.map(() => 0);
  let status = firstStatus;
  await page.route("**/api/horizon/liquidity_pools/*", route => {
    const id = new URL(route.request().url()).pathname.split("/").at(-1)!;
    const index = NOTABLE_POOLS.indexOf(id);
    if (index < 0) return route.fallback();
    reads[index]++;
    if (index === 0 && status !== 200) return route.fulfill({
      status,
      headers: status === 429 ? { "Retry-After": "120" } : undefined,
      json: { detail: "Pool unavailable in fixture" },
    });
    return route.fulfill({ json: {
      id, paging_token: id, type: "constant_product", fee_bp: 30, total_shares: "10.0000000", total_trustlines: String(7 + index),
      reserves: [{ asset: assets[index], amount: `${80 + index * 10}.0000000` }, { asset: "native", amount: "5.0000000" }],
      last_modified_ledger: 65226408, last_modified_time: observedAt,
    } });
  });
  await page.route("**/api/horizon/statistics/markets/vwap?**", route => route.fulfill({ json: { _embedded: { records: [{
    timestamp: "2026-11-29T00:00:00Z",
    breakdown: assets.map(counter_asset => ({ base_asset: "native", counter_asset, value: "0.2" })),
  }] } } }));
  await page.route("**/api/horizon/prices/cex/latest", route => route.fulfill({ json: {
    asset: { stellar_asset: "native", symbol: "XLM" },
    quote: { usd: { price: 0.2, last_updated_at: observedAt }, btc: { price: 0.00000208, last_updated_at: observedAt } },
    sync: { stale: false },
  } }));
  return { reads, respondWith: (next: number) => { status = next; } };
}

test("a failed Major pairs refresh keeps the pool rows, focused link and last verified estimate", async ({ page }) => {
  const pools = await fixture(page);
  await page.goto("/liquidity-pools");
  const results = page.getByRole("tabpanel", {name: "Pool directory", exact: true});
  const link = results.getByRole("link", {name: "POOL1 / XLM", exact: true});
  const estimate = page.getByRole("article", {name: "Estimated liquidity in this view", exact: true});
  const stale = page.getByText("1 of 4 selected pool records could not be refreshed. Showing their last loaded values.", {exact: true});
  await expect(estimate).toContainText("4 of 4 pools priced");
  await expect(estimate).toContainText("$384");
  await link.focus();
  await expect(link).toBeFocused();
  const position = (await results.boundingBox())!.y;

  pools.respondWith(503);
  await page.clock.fastForward(61000);
  await expect.poll(() => pools.reads).toEqual([2, 2, 2, 2]);
  // Wait for the completed refresh to be rendered before inspecting focus.
  await expect(stale.or(page.getByText("3 of 4 selected pool records loaded. Some records are unavailable.", {exact: true}))).toBeVisible();
  await expect(link).toBeFocused({timeout: 1000});
  await expect(stale).toBeVisible();
  await expect(estimate).toContainText("$384");
  expect((await results.boundingBox())!.y).toBeCloseTo(position, 0);

  pools.respondWith(200);
  await page.getByRole("button", {name: "Try again", exact: true}).click();
  await expect.poll(() => pools.reads).toEqual([3, 3, 3, 3]);
  await expect(stale).toHaveCount(0);
  await expect(estimate).toContainText("4 of 4 pools priced");

  pools.respondWith(404);
  await page.clock.fastForward(61000);
  await expect.poll(() => pools.reads).toEqual([4, 4, 4, 4]);
  await expect(link).toHaveCount(0);
  await expect(page.getByText("3 of 4 selected pool records loaded. Some records are unavailable.", {exact: true})).toBeVisible();
  await expect(estimate).toContainText("3 of 3 pools priced");
});

test("Major pairs shows explicit partial coverage if a pool is unavailable on first load", async ({ page }) => {
  await fixture(page, 503);
  await page.goto("/liquidity-pools");
  await expect(page.getByText("3 of 4 selected pool records loaded. Some records are unavailable.", {exact: true})).toBeVisible();
  await expect(page.getByRole("article", {name: "Estimated liquidity in this view", exact: true})).toContainText("3 of 3 pools priced");
  await expect(page.getByRole("tabpanel", {name: "Pool directory", exact: true}).getByRole("link", {name: "POOL2 / XLM", exact: true})).toBeVisible();
});


test("a limited Major pairs member pauses the whole refresh until shared retry", async ({ page }) => {
  const pools = await fixture(page);
  await page.goto("/liquidity-pools");
  const estimate = page.getByRole("article", { name: "Estimated liquidity in this view", exact: true });
  await expect(estimate).toContainText("4 of 4 pools priced");
  pools.respondWith(429);
  await page.clock.fastForward(61000);
  await expect.poll(() => pools.reads).toEqual([2, 2, 2, 2]);
  const dialog = page.getByRole("dialog", { name: "Updates temporarily paused", exact: true });
  await expect(dialog.getByRole("button", { name: /^Retry in/ })).toBeDisabled({ timeout: 2000 });
  await dialog.getByRole("button", { name: "Keep browsing", exact: true }).click();

  const notice = page.locator('[data-slot="rate-limit-notice"]');
  await Promise.all([
    expect(page.waitForRequest(request => new URL(request.url()).pathname === `/api/horizon/liquidity_pools/${NOTABLE_POOLS[0]}`, {
      timeout: 1500,
    })).rejects.toThrow("Timeout"),
    page.clock.fastForward(61000),
  ]);
  expect(pools.reads).toEqual([2, 2, 2, 2]);
  await expect(notice.getByRole("button", { name: /^Retry in/ })).toBeDisabled();
  await expect(estimate).toContainText("$384");
  await expect(page.getByRole("tabpanel", { name: "Pool directory", exact: true })
    .getByRole("link", { name: "POOL1 / XLM", exact: true })).toBeVisible();

  pools.respondWith(200);
  await page.clock.fastForward(61000);
  expect(pools.reads).toEqual([2, 2, 2, 2]);
  await notice.getByRole("button", { name: "Try again", exact: true }).click();
  await expect.poll(() => pools.reads).toEqual([3, 3, 3, 3]);
  await expect(notice).toHaveCount(0);
  await expect(estimate).toContainText("4 of 4 pools priced");
});

const poolId = (key: string) => key.repeat(64);

async function revealPoolContinuation(page: Page) {
  // The document footer can be tall enough to scroll past the paging marker.
  await page.evaluate(() => {
    document.querySelector('[data-slot="infinite-scroll"]')?.scrollIntoView({ block: "center" });
  });
}

async function allPoolsFixture(page: Page, holdCursor?: string) {
  await fixture(page);
  let ids = ["d", "c", "b", "a"];
  let headTrustlines = "7";
  let rejectHead = false;
  const reads: (string | null)[] = [];
  const held = Promise.withResolvers<void>();
  await page.route("**/api/horizon/liquidity_pools?**", async route => {
    const url = new URL(route.request().url());
    const cursor = url.searchParams.get("cursor");
    reads.push(cursor);
    const from = cursor === null ? 0 : ids.findIndex(key => poolId(key) === cursor) + 1;
    const page = ids.slice(from, from + 2);
    const next = new URL(url.pathname.replace("/api/horizon", ""), "https://pubnet.stellarchain.io");
    next.search = url.search;
    if (page.length) next.searchParams.set("cursor", poolId(page.at(-1)!));
    if (holdCursor && cursor === poolId(holdCursor)) await held.promise;
    const records = page.map(key => ({
      id: poolId(key), paging_token: poolId(key), type: "constant_product", fee_bp: 30,
      total_shares: "10.0000000", total_trustlines: key === "d" ? headTrustlines : "7",
      reserves: [{ asset: `POOL${key.toUpperCase()}:${issuer}`, amount: "80.0000000" }, { asset: "native", amount: "5.0000000" }],
      last_modified_ledger: 65226408, last_modified_time: observedAt,
    }));
    return route.fulfill({ json: {
      _links: page.length ? { next: { href: next.href } } : {},
      _embedded: { records: cursor === null && rejectHead ? [...records, null] : records },
    } });
  });
  return {
    reads,
    replace: (keys: string[]) => { ids = keys; },
    updateTrustlines: () => { headTrustlines = "777"; },
    rejectHead: (reject: boolean) => { rejectHead = reject; },
    release: held.resolve,
  };
}

test("All pools describes its provider order as pool IDs", async ({ page }) => {
  await allPoolsFixture(page);
  await page.goto("/liquidity-pools?pool_view=all");
  await expect(page.getByRole("tabpanel", { name: "Pool directory", exact: true }))
    .toContainText("Loaded by pool ID; sorting applies to loaded pools", { timeout: 5000 });
});

test("All pools keeps a paged window when a new provider head displaces a pool", async ({ page }) => {
  const pools = await allPoolsFixture(page);
  await page.goto("/liquidity-pools?pool_view=all");
  const directory = page.getByRole("tabpanel", { name: "Pool directory", exact: true });
  const link = (key: string) => directory.getByRole("link", { name: `POOL${key.toUpperCase()} / XLM`, exact: true });
  await expect(link("c")).toBeVisible();
  await revealPoolContinuation(page);
  await expect(link("a")).toBeVisible();
  expect(pools.reads).toContain(poolId("c"));
  await link("c").focus();
  await expect(link("c")).toBeFocused();

  pools.updateTrustlines();
  await page.clock.fastForward(11_000);
  await expect(directory.locator(`[data-pool-id="${poolId("d")}"]:visible`).getByText("777", { exact: true })).toBeVisible();
  await expect(link("a")).toBeVisible();

  pools.replace(["e", "d", "c", "b", "a"]);
  await page.clock.fastForward(11_000);
  await expect.poll(() => pools.reads.filter(cursor => cursor === null).length).toBe(3);
  const latest = page.getByRole("button", { name: "Latest pools", exact: true });
  await expect(latest.or(link("e"))).toBeVisible({ timeout: 5000 });
  await expect(link("c")).toBeFocused({ timeout: 1000 });
  await expect(link("a")).toBeVisible();
  await expect(link("e")).toHaveCount(0);

  await latest.focus();
  await latest.press("Enter");
  await expect(directory).toBeFocused();
  await expect(link("e")).toBeVisible();
  await expect(latest).toHaveCount(0);
  await revealPoolContinuation(page);
  await expect(link("c")).toBeVisible();
  expect(pools.reads).toContain(poolId("d"));
});

test("All pools still refreshes an unpaged head automatically", async ({ page }) => {
  await page.setViewportSize({ width: page.viewportSize()!.width, height: 400 });
  const pools = await allPoolsFixture(page);
  await page.goto("/liquidity-pools?pool_view=all");
  const directory = page.getByRole("tabpanel", { name: "Pool directory", exact: true });
  await expect(directory.getByRole("link", { name: "POOLC / XLM", exact: true })).toBeVisible();
  expect(pools.reads).toEqual([null]);
  pools.replace(["e", "d", "c", "b", "a"]);
  await page.clock.fastForward(11_000);
  await expect(directory.getByRole("link", { name: "POOLE / XLM", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Latest pools", exact: true })).toHaveCount(0);
  expect(pools.reads).toEqual([null, null]);
});

test("All pools keeps the last valid head when an idle refresh returns an invalid row", async ({ page }) => {
  await fixture(page);
  const read: string[] = [];
  let phase = "initial";
  const original = {
    id: poolId("c"), paging_token: poolId("c"), type: "constant_product", fee_bp: 30,
    total_shares: "10.0000000", total_trustlines: "18",
    reserves: [{ asset: assets[0], amount: "80.0000000" }, { asset: "native", amount: "5.0000000" }],
    last_modified_ledger: 65226408, last_modified_time: observedAt,
  };
  await page.route(url => url.pathname === "/api/horizon/liquidity_pools" && !url.searchParams.has("cursor"), route => {
    read.push(new URL(route.request().url()).search);
    const records = phase === "invalid" ? [original, null] : [
      phase === "recovered" ? { ...original, total_trustlines: "77" } : original,
    ];
    return route.fulfill({ json: { _embedded: { records }, has_more: false } });
  });

  await page.goto("/liquidity-pools?pool_view=all");
  const directory = page.getByRole("tabpanel", { name: "Pool directory", exact: true });
  const link = directory.getByRole("link", { name: "POOL1 / XLM", exact: true });
  const row = directory.locator(`[data-pool-id="${original.id}"]:visible`);
  const notice = page.getByRole("alert").filter({ hasText: "Orion returned an invalid pool directory page" });
  const routeFailure = page.getByRole("heading", { name: "This page couldn’t load", exact: true });
  await expect(link).toBeVisible();
  await expect(row.getByText("18", { exact: true })).toBeVisible();
  await link.focus();

  phase = "invalid";
  await page.clock.fastForward(11_000);
  await expect.poll(() => read.length).toBe(2);
  await expect(notice.or(routeFailure)).toBeVisible();
  await expect(notice).toBeVisible({ timeout: 1000 });
  await expect(routeFailure).toHaveCount(0);
  await expect(link).toBeFocused();
  await expect(row.getByText("18", { exact: true })).toBeVisible();

  phase = "recovered";
  const retry = notice.getByRole("button", { name: "Try again", exact: true });
  await retry.focus();
  await retry.press("Enter");
  await expect(row.getByText("77", { exact: true })).toBeVisible();
  await expect(notice).toHaveCount(0);
  await expect(directory).toBeFocused({ timeout: 1000 });
  expect(read).toEqual(Array(3).fill("?limit=100&order=desc"));
});

test("All pools head Retry keeps already accepted older pages", async ({ page }) => {
  const pools = await allPoolsFixture(page);
  await page.goto("/liquidity-pools?pool_view=all");
  const directory = page.getByRole("tabpanel", { name: "Pool directory", exact: true });
  const head = directory.getByRole("link", { name: "POOLD / XLM", exact: true });
  const older = directory.getByRole("link", { name: "POOLA / XLM", exact: true });
  const notice = page.getByRole("alert").filter({ hasText: "Orion returned an invalid pool directory page" });
  await expect(head).toBeVisible();
  await revealPoolContinuation(page);
  await expect(older).toBeVisible();

  pools.rejectHead(true);
  await page.clock.fastForward(11_000);
  const latest = page.getByRole("button", { name: "Latest pools", exact: true });
  await expect(notice.or(latest)).toBeVisible();
  await expect(notice).toBeVisible({ timeout: 1000 });
  await expect(older).toBeVisible();

  pools.rejectHead(false);
  pools.updateTrustlines();
  await notice.getByRole("button", { name: "Try again", exact: true }).click();
  await expect(directory.locator(`[data-pool-id="${poolId("d")}"]:visible`).getByText("777", { exact: true })).toBeVisible();
  await expect(older).toBeVisible();
  await expect(notice).toHaveCount(0);
  expect(pools.reads.filter(cursor => cursor === null)).toEqual([null, null, null]);
  expect(pools.reads.filter(cursor => cursor === poolId("c"))).toEqual([poolId("c")]);
});

test("asset pools retries the same cursor after a continuation reports the wrong issuer", async ({ page }) => {
  await fixture(page);
  const foreign = "USDC:GC7OR3GHBTAAWFNLBH52RPLSVKARSH24CAG2XON3H6YPGYLVAP64BUQ4";
  const makePool = (key: string, reserve: string) => ({
    id: poolId(key), paging_token: poolId(key), fee_bp: 30, total_trustlines: "18",
    reserves: [{ asset: reserve, amount: "80.0000000" }, { asset: "native", amount: "5.0000000" }],
  });
  const head = `?limit=100&order=desc&reserves=${encodeURIComponent(USDC)}`;
  const continuation = head + `&cursor=${poolId("d")}`;
  const reads: string[] = [];
  let recovered = false;
  await page.route(url => url.pathname === "/api/horizon/liquidity_pools" && url.searchParams.get("reserves") === USDC, route => {
    const url = new URL(route.request().url());
    reads.push(url.search);
    return route.fulfill({ json: url.searchParams.has("cursor") ? {
      _embedded: { records: [makePool("c", recovered ? USDC : foreign)] }, has_more: false,
    } : {
      _embedded: { records: [makePool("d", USDC)] }, _links: { next: { href: "/liquidity_pools" + continuation } },
    } });
  });

  await page.goto(`/assets/${encodeURIComponent(USDC)}/pools`);
  const directory = page.locator("#pool-directory-results");
  const row = (key: string) => directory.locator(`[data-pool-id="${poolId(key)}"]:visible`);
  const footer = page.locator('[data-slot="infinite-scroll"]');
  const error = footer.getByText("Orion returned an invalid pool directory page", { exact: false });
  await expect(row("d")).toBeVisible();
  await revealPoolContinuation(page);
  await expect(error.or(row("c"))).toBeVisible();
  await expect(error).toBeVisible({ timeout: 1000 });
  await expect(row("d")).toBeVisible();
  await expect(row("c")).toHaveCount(0);

  recovered = true;
  await footer.getByRole("button", { name: "Try again", exact: true }).click();
  await expect(row("c")).toBeVisible();
  await expect(row("d")).toBeVisible();
  await expect(error).toHaveCount(0);
  expect(reads).toEqual([head, continuation, continuation]);
});

test("All pools drops an older continuation settling after Latest is chosen", async ({ page }) => {
  const pools = await allPoolsFixture(page, "c");
  try {
    await page.goto("/liquidity-pools?pool_view=all");
    const directory = page.getByRole("tabpanel", { name: "Pool directory", exact: true });
    await page.getByRole("link", { name: "POOLC / XLM", exact: true }).waitFor();
    await revealPoolContinuation(page);
    await expect.poll(() => pools.reads).toContain(poolId("c"));
    pools.replace(["e", "d", "c", "b"]);
    await page.clock.fastForward(11_000);
    const latest = page.getByRole("button", { name: "Latest pools", exact: true });
    await expect(latest).toBeVisible({ timeout: 5000 });
    await latest.click();
    await expect(directory.getByRole("link", { name: "POOLE / XLM", exact: true })).toBeVisible();
    await revealPoolContinuation(page);
    await expect(directory.getByRole("link", { name: "POOLB / XLM", exact: true })).toBeVisible();
    expect(pools.reads).toContain(poolId("d"));

    const stalePage = page.waitForResponse(response => new URL(response.url()).searchParams.get("cursor") === poolId("c"));
    pools.release();
    expect(await (await stalePage).finished()).toBeNull();
    await page.evaluate(() => new Promise<void>(done => requestAnimationFrame(() => requestAnimationFrame(() => done()))));
    await expect(directory.getByRole("link", { name: "POOLA / XLM", exact: true })).toHaveCount(0);
    await expect(directory.getByRole("link", { name: "POOLE / XLM", exact: true })).toBeVisible();
  } finally {
    pools.release();
  }
});
