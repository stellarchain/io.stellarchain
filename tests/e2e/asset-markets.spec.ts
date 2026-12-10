import { errors, expect, test, type Page } from "@playwright/test";
import axe from "axe-core";
import { classicPoolId, NATIVE_USDC_POOL } from "../fixtures/classic-pool";
import { marketLiquidityPair, marketLiquidityReadTime, marketLiquidityWireWithCompletedCapture } from "../fixtures/market-liquidity";
import { STORED_LOGO, serveStoredLogo } from "./asset-logo-fixtures";
import { installScopedRowFixtures } from "./scoped-row-fixtures";

const issuer = "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN";
const counterIssuer = "GC7OR3GHBTAAWFNLBH52RPLSVKARSH24CAG2XON3H6YPGYLVAP64BUQ4";
const asset = "USDC:" + issuer, base = "/assets/" + encodeURIComponent(asset);
const markets = Array.from({ length: 55 }, (_, index) => ({
  id: `${asset}/PAIR${index}:${counterIssuer}`, paging_token: `pair:${index + 1}:90071992547409931`,
  base_asset: asset, counter_asset: `PAIR${index}:${counterIssuer}`, venue: "sdex",
  price: index === 54 ? "9007199254740993.0000001" : "7.1234567",
  base_volume_24h: "339810000.0000001", counter_volume_24h: null,
  trades_24h: 55 - index, price_change_24h_pct: null, source_ledger: 100,
  observed_at: "2026-11-14T12:00:00Z",
  volume_xlm_24h: 1000 + index, volume_xlm_observed: index !== 54, tvl_xlm: index === 0 ? "50.0000001" : null,
}));

const tradeOperation = "281277472639975425";
const recentTrade = {
  id: `${tradeOperation}-3`, paging_token: `${tradeOperation}-3`, base_asset_type: "credit_alphanum4", base_asset_code: "USDC", base_asset_issuer: issuer,
  counter_asset_type: "credit_alphanum12", counter_asset_code: "PAIR0", counter_asset_issuer: counterIssuer,
  base_amount: "9007199254740993.0000001", counter_amount: "7.0000001", price: { n: "70000001", d: "10000000" }, base_is_seller: true,
  ledger_close_time: "2026-11-14T12:00:00Z", trade_type: "orderbook", _links: { operation: { href: `https://pubnet.stellarchain.io/operations/${tradeOperation}` } },
};

async function section(page: Page, name: string) {
  await page.evaluate(async () => { await document.fonts.ready; await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))); });
  const link = page.getByRole("navigation", { name: "Asset sections", exact: true }).getByRole("link", { name, exact: true });
  if (await link.isVisible()) await link.click();
  else { await page.getByRole("button", { name: "More asset sections", exact: true }).click(); await page.getByRole("menuitem", { name, exact: true }).click(); }
}

const terminalControls = (page: Page) => page.getByRole("radiogroup", { name: "Market terminal panel", exact: true });

async function terminalPanel(page: Page, label: string) {
  const wide = await page.evaluate(() => window.matchMedia("(min-width: 64rem)").matches);
  if (wide) return;
  const target = terminalControls(page).getByRole("radio", { name: label, exact: true });
  await expect(target).toBeVisible();
  if (!(await target.isChecked())) await target.click();
  await expect(target).toBeChecked();
}

test.beforeEach(async ({ page }) => {
  await installScopedRowFixtures(page);
  await page.route("**/api/orion/assets?**", route => route.fulfill({ json: { _embedded: { records: [{
    asset_code: "USDC", asset_issuer: issuer, home_domain: "circle.com",
    accounts: { authorized: 2548614, unauthorized: 0, authorized_to_maintain_liabilities: 0 },
    balances: { authorized: "339810000.0000000", unauthorized: "0", authorized_to_maintain_liabilities: "0" },
    contracts_amount: "0", liquidity_pools_amount: "0", claimable_balances_amount: "0",
    coverage: { complete: false }, num_liquidity_pools: 935, num_contracts: 47376,
  }] } } }));
  await page.route("**/api/orion/markets?**", route => {
    const url = new URL(route.request().url());
    if (url.searchParams.has("asset")) expect(url.searchParams.get("asset")).toBe(asset);
    const source = markets.filter(row => (!url.searchParams.has("base_asset") || row.base_asset === url.searchParams.get("base_asset")) && (!url.searchParams.has("counter_asset") || row.counter_asset === url.searchParams.get("counter_asset")));
    const cursor = url.searchParams.get("cursor"), start = cursor ? source.findIndex(row => row.paging_token === cursor) + 1 : 0;
    const rows = source.slice(start, start + Number(url.searchParams.get("limit"))), more = start + rows.length < source.length;
    return route.fulfill({ json: { _embedded: { records: rows }, has_more: more,
      next_cursor: more ? rows.at(-1)!.paging_token : null, total_markets: source.length,
      coverage: { complete: true, window: "24h", from: "2026-11-13T12:00:00Z", through: "2026-11-14T12:00:00Z", source_bundle_id: "fixture-a", source_ledger: 100 } } });
  });
  await page.route("**/api/orion/markets/liquidity?**", route => route.fulfill({ status: 404, json: { detail: "No hourly captures for this pair" } }));
  await page.route("**/api/orion/liquidity_pools?**", route => route.fulfill({ json: { _embedded: { records: [{
    id: NATIVE_USDC_POOL, fee_bp: 30, total_shares: "1.0000000", total_trustlines: "2",
    reserves: [{ asset, amount: "922337203685.4775806" }, { asset: "native", amount: "7.0000000" }],
    last_modified_ledger: 100, last_modified_time: null,
  }] }, has_more: false } }));
  // Books are checked against the pair they were read for, so echo the requested quote.
  await page.route("**/api/orion/order_book?**", route => route.fulfill({ json: {
    base: { asset_type: "credit_alphanum4", asset_code: "USDC", asset_issuer: issuer },
    counter: { asset_type: "credit_alphanum12", asset_code: new URL(route.request().url()).searchParams.get("buying_asset_code") ?? "PAIR0", asset_issuer: counterIssuer },
    bids: [{ price: "7.0000001", amount: "11.0000001", price_r: { n: 70000001, d: 10000000 } }],
    asks: [{ price: "7.1000001", amount: "12.0000001", price_r: { n: 71000001, d: 10000000 } }],
  } }));
  await page.route("**/api/orion/trades?**", route => route.fulfill({ json: { _embedded: { records: [recentTrade] } } }));
  await page.route("**/api/orion/trade_aggregations?**", route => {
    // Two observations in each daily page, leaving a gap between them.
    const url = new URL(route.request().url()), end = Number(url.searchParams.get("end_time")), resolution = Number(url.searchParams.get("resolution"));
    return route.fulfill({ json: { _embedded: { records: [3, 1].map(buckets => ({ timestamp: String(end - buckets * resolution), avg: "7.0000001", open: "6.0000001", high: "8.0000001", low: "5.0000001", close: "7.0000001", base_volume: "1.0000001", counter_volume: "7.0000001", trade_count: "4" })) }, coverage: { complete: false, venues: ["sdex", "amm"] } } });
  });
});

test("the markets heading and highlight surfaces are visible before hydration", async ({ page }) => {
  // Allow the inline scripts that reveal streamed HTML and withhold hydration bundles.
  await page.route("**/_next/static/**/*.js", route => route.abort());
  await page.goto("/markets");
  await expect(page.getByRole("heading", { name: "Stellar markets", exact: true })).toBeVisible({ timeout: 4000 });
  const board = page.getByRole("region", { name: "Market highlights", exact: true });
  await expect(board.getByText("Loading pairs…", { exact: true })).toBeVisible();
  await expect(board.locator("article")).toHaveCount(5);
  await expect(board.locator("article").first()).toHaveCSS("opacity", "1");
});

test("markets use circular corners on the board and both table surfaces", async ({ page }) => {
  await page.goto("/markets");
  const round = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("corner-shape"));
  const board = page.getByRole("region", { name: "Market highlights", exact: true });
  const surfaces = board.locator('[data-slot="widget-surface"]');
  await expect(surfaces).toHaveCount(5);
  for (const surface of await surfaces.all())
    await expect(surface).toHaveCSS("corner-shape", round, { timeout: 3000 });
  const pairs = page.getByRole("region", { name: "Stellar trading pairs", exact: true });
  await expect(pairs.locator('[data-slot="card"]')).toHaveCSS("corner-shape", round);
  await page.getByRole("tab", { name: "Liquidity pools", exact: true }).click();
  const pools = page.getByRole("region", { name: "Asset liquidity pools", exact: true });
  await expect(pools.locator('[data-slot="card"]')).toHaveCSS("corner-shape", round);
});

for (const theme of ["light", "dark"] as const) {
  test(`overlapping market logos have opaque backing in ${theme} mode`, async ({ page, isMobile }) => {
    await page.emulateMedia({ colorScheme: theme });
    const counter = markets[0].counter_asset;
    await serveStoredLogo(page);
    await page.route("**/api/orion/assets?**", route => {
      const query = new URL(route.request().url()).searchParams;
      if (query.get("asset_code") !== "PAIR0" || query.get("asset_issuer") !== counterIssuer) return route.fallback();
      return route.fulfill({ json: { _embedded: { records: [{
        asset_code: "PAIR0", asset_issuer: counterIssuer, ...(theme === "light" && { logo: STORED_LOGO.record }),
      }] } } });
    });

    await page.goto(isMobile ? `/markets/${encodeURIComponent(asset)}/${encodeURIComponent(counter)}` : "/markets");
    const pair = isMobile ? page.locator('[data-slot="entity-hero"]') : page.getByRole("row").filter({
      has: page.getByRole("link", { name: "Open market USDC / PAIR0", exact: true }),
    });
    const rear = pair.locator(`[data-asset-icon="${asset}"]`);
    const front = pair.locator(`[data-asset-icon="${counter}"]`);
    await front.scrollIntoViewIfNeeded();
    if (theme === "light") await expect(front.locator("img")).toHaveAttribute("src", STORED_LOGO.src);
    else await expect(front.getByText("PA", { exact: true })).toBeVisible();

    const rearBounds = (await rear.boundingBox())!;
    const frontBounds = (await front.boundingBox())!;
    expect(frontBounds.x).toBeGreaterThan(rearBounds.x);
    expect(frontBounds.x).toBeLessThan(rearBounds.x + rearBounds.width);
    const backing = await page.evaluate(token => {
      const sample = document.createElement("span");
      sample.style.backgroundColor = `var(${token})`;
      document.body.append(sample);
      const color = getComputedStyle(sample).backgroundColor;
      sample.remove();
      return color;
    }, isMobile ? "--widget-page" : "--widget-surface");
    await expect(front).toHaveCSS("background-color", backing);
    await expect(rear).toHaveCSS("background-color", backing);
  });
}

test("the standalone pool directory uses circular clips on its board and table", async ({ page }) => {
  await page.goto("/liquidity-pools?pool_view=all");
  const round = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("corner-shape"));
  const board = page.getByRole("region", { name: "Liquidity in this view", exact: true });
  const surfaces = board.locator('[data-slot="widget-surface"]');
  await expect(surfaces).toHaveCount(6);
  for (const surface of await surfaces.all())
    await expect(surface).toHaveCSS("corner-shape", round, { timeout: 3000 });

  const results = page.getByRole("tabpanel", { name: "Pool directory", exact: true });
  await expect(results.getByRole("link", { name: "USDC / XLM", exact: true })).toBeVisible();
  await expect(results.locator("..")).toHaveCSS("corner-shape", round);
});

for (const [failure, firstResponse] of [
  ["transient metadata failure", { status: 503, json: { detail: "Asset metadata temporarily unavailable" } }],
  ["malformed metadata", { json: { _embedded: { assets: [] } } }],
  ["metadata for another issuer", { json: { _embedded: { records: [{ asset_code: "USDC", asset_issuer: counterIssuer }] } } }],
] as const) {
  test(`asset logos recover from ${failure} on the next visit`, async ({ page }) => {
    const directory = "/liquidity-pools?pool_view=all";
    let attempts = 0;
    await serveStoredLogo(page);
    await page.route("**/api/orion/assets?**", route => {
      const query = new URL(route.request().url()).searchParams;
      if (query.get("asset_code") !== "USDC" || query.get("asset_issuer") !== issuer || query.get("limit") !== "1") return route.fallback();
      attempts++;
      return attempts === 1
        ? route.fulfill(firstResponse)
        : route.fulfill({ json: { _embedded: { records: [{ asset_code: "USDC", asset_issuer: issuer, logo: STORED_LOGO.record }] } } });
    });

    await page.goto(directory);
    const results = page.getByRole("tabpanel", { name: "Pool directory", exact: true });
    const usdc = results.locator(`[data-asset-icon="${asset}"]:visible`);
    await usdc.scrollIntoViewIfNeeded();
    await expect(usdc.getByText("US", { exact: true })).toBeVisible();
    const xlm = results.locator('[data-asset-icon="native"]:visible');
    await expect(xlm.locator("img")).toHaveAttribute("src", "/assets/stellar-xlm.svg");
    await page.getByRole("navigation", { name: "Footer workspace", exact: true }).getByRole("link", { name: "Overview", exact: true }).click();
    await expect(page).toHaveURL("/");
    await page.goBack();
    await expect(page).toHaveURL(directory);
    await usdc.scrollIntoViewIfNeeded();
    await expect.poll(() => attempts, { timeout: 4000 }).toBe(2);
    await expect(usdc.locator("img")).toHaveAttribute("src", STORED_LOGO.src, { timeout: 4000 });
  });
}

test("leaving the pool directory releases queued asset logos", async ({ page }) => {
  await page.setViewportSize({ width: page.viewportSize()!.width, height: 2700 });
  const pools = Array.from({ length: 8 }, (_, index) => {
    const asset = `COIN${index}:${issuer}`;
    return {
      id: classicPoolId(asset, "native"), fee_bp: 30, total_shares: "1.0000000", total_trustlines: "2",
      reserves: [{ asset, amount: "17.0000000" }, { asset: "native", amount: "15.0000000" }],
      last_modified_ledger: 100,
    };
  }).sort((a, b) => b.id.localeCompare(a.id));
  await page.route("**/api/orion/liquidity_pools?**", route => route.fulfill({ json: { _embedded: { records: pools }, has_more: false } }));
  const isLogoRead = (url: string) => {
    const { pathname, searchParams } = new URL(url);
    return pathname === "/api/orion/assets" && searchParams.get("asset_code")?.startsWith("COIN") && searchParams.get("asset_issuer") === issuer;
  };
  const gate = Promise.withResolvers<void>();
  const started: string[] = [];
  await page.route("**/api/orion/assets?**", async route => {
    const url = route.request().url();
    if (!isLogoRead(url)) return route.fallback();
    started.push(url);
    await gate.promise;
    await route.fulfill({ json: { _embedded: { records: [] } } });
  });

  await page.goto("/liquidity-pools?pool_view=all");
  const results = page.getByRole("tabpanel", { name: "Pool directory", exact: true });
  const lastPool = results.getByRole("link", { name: /^COIN\d+ \/ XLM$/ }).last();
  await lastPool.scrollIntoViewIfNeeded();
  await expect(lastPool).toBeInViewport();
  await expect.poll(() => started.length).toBeGreaterThanOrEqual(3);
  await page.getByRole("navigation", { name: "Footer workspace", exact: true }).getByRole("link", { name: "Overview", exact: true }).click();
  await expect(results).toHaveCount(0);
  const inFlight = [...started];
  const lateRead = page.waitForRequest(request => Boolean(isLogoRead(request.url()) && !inFlight.includes(request.url())), { timeout: 1000 })
    .catch((error: unknown) => { if (!(error instanceof errors.TimeoutError)) throw error; });
  gate.resolve();
  expect(await lateRead).toBeUndefined();
  expect(started).toHaveLength(3);
});

test("one pool quote retry updates both the USD estimates and the reference card", async ({ page }) => {
  const observedAt = "2026-11-12T23:40:00Z";
  await page.clock.setFixedTime(new Date("2026-11-12T23:41:00Z"));
  await page.route("**/api/orion/liquidity_pools?**", route => route.fulfill({ json: { _embedded: { records: [{
    id: NATIVE_USDC_POOL, fee_bp: 30, total_shares: "1.0000000", total_trustlines: "2",
    reserves: [{ asset, amount: "17.0000000" }, { asset: "native", amount: "15.0000000" }],
    last_modified_ledger: 100, last_modified_time: null,
  }] }, has_more: false } }));
  await page.route("**/api/orion/statistics/markets/vwap?**", route => route.fulfill({ json: { _embedded: { records: [{
    timestamp: "2026-11-11T00:00:00Z",
    breakdown: [{ base_asset: "native", counter_asset: asset, value: "0.2" }],
  }] } } }));
  let available = false;
  await page.route("**/api/orion/prices/cex/latest", route => available
    ? route.fulfill({ json: {
        asset: { stellar_asset: "native", symbol: "XLM" },
        quote: {
          usd: { price: 0.2, last_updated_at: observedAt, percent_change_24h: 2.4 },
          btc: { price: 0.00000208, last_updated_at: observedAt },
        },
        sync: { stale: false },
      } })
    : route.fulfill({ status: 503, json: { detail: "XLM quote temporarily unavailable" } }));

  await page.goto("/liquidity-pools?pool_view=all");
  const board = page.getByRole("region", { name: "Liquidity in this view", exact: true });
  const reference = board.getByRole("article", { name: "XLM to USD reference price", exact: true });
  const estimates = board.getByRole("article", { name: "Estimated liquidity in this view", exact: true });
  await expect(reference.getByText("No current quote", { exact: true })).toBeVisible();
  await expect(estimates).toContainText("0 of 1 pools priced");
  available = true;
  await page.getByRole("alert").filter({ hasText: /503/ }).getByRole("button", { name: "Try again", exact: true }).click();
  await expect(estimates).toContainText("1 of 1 pools priced");
  await expect(estimates.getByRole("list", { name: "Share of priced liquidity", exact: true })
    .getByText("$20", { exact: true })).toBeVisible();
  await expect(reference).toContainText("$0.2000");
  await expect(reference).toContainText("+2.40% in 24 hours");
});

test("the markets board and live indicator stay still with browser motion enabled", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/markets");
  const board = page.getByRole("region", { name: "Market highlights", exact: true });
  await expect(board.getByRole("group", { name: "Most traded", exact: true })).toContainText("USDC / PAIR0");
  const viewport = page.viewportSize()!;
  const banner = page.getByRole("banner");
  const ledger = banner.getByRole("link", { name: /^View ledger #/ });
  await expect(ledger).toBeVisible();
  await expect(ledger).toContainText(/#\d/);

  // Market values paint at their final position and the live ledger is one plain value.
  await expect(board.locator(".tick, number-flow-react")).toHaveCount(0);
  await expect(ledger.locator(".tick, .halo")).toHaveCount(0);
  await expect(banner).toHaveCSS("backdrop-filter", "none");
  if (viewport.width < 1024)
    await expect(page.getByRole("navigation", { name: "Quick navigation" })).toHaveCSS("backdrop-filter", "none");

  const quotes = board.getByRole("article", { name: "Quote assets of the loaded pairs" });
  await quotes.getByText("USDC", { exact: true }).hover();
  const transitions = await quotes.evaluate(element => element.getAnimations({ subtree: true }).length);
  expect(transitions).toBe(0);
  for (const count of await quotes.locator("dl > div").all())
    await expect(count).toHaveCSS("opacity", "1");

  if (viewport.width < 768) {
    const ledgerText = await ledger.textContent();
    const currency = banner.getByRole("button", { name: /^Display currency ·/ });
    const hasCurrency = (await currency.count()) > 0;
    // The stream controls occupy their own row on narrow screens.
    await page.setViewportSize({ ...viewport, width: Math.min(viewport.width, 360) });
    await expect(ledger).toBeInViewport();
    if (hasCurrency) await expect(currency).toBeInViewport();
    expect(await ledger.textContent()).toBe(ledgerText);
    await expect(ledger.locator(".tick, .halo")).toHaveCount(0);
  }
});

test("global markets retain loaded pages while refreshing the snapshot", async ({ page }) => {
  await page.goto("/markets");
  const feed = page.getByRole("region", { name: "Stellar trading pairs", exact: true });
  const rows = feed.locator('[data-slot="asset-market-row"]');
  const refresh = page.getByRole("button", { name: "Refresh markets", exact: true });
  const stale = feed.getByText("Showing the last markets loaded. Refresh failed.", { exact: true });
  await feed.getByRole("button", { name: "Load more markets", exact: true }).click();
  await expect(rows).toHaveCount(55);

  let status = 503;
  let bundle = "fixture-a";
  let release: () => void = () => {};
  let pending = new Promise<void>((resolve) => { release = resolve; });
  await page.route("**/api/orion/markets?**", async route => {
    await pending;
    if (status === 503) return route.fulfill({ status, json: { detail: "Market snapshot temporarily unavailable" } });
    const result = markets.slice(0, 50);
    return route.fulfill({ json: { _embedded: { records: result }, has_more: true,
      next_cursor: result.at(-1)!.paging_token, total_markets: markets.length,
      coverage: { complete: true, window: "24h", from: "2026-11-13T12:00:00Z", through: "2026-11-14T12:00:00Z", source_bundle_id: bundle, source_ledger: 100 } } });
  });

  for (const result of ["failure", "same snapshot", "new snapshot"]) {
    await refresh.click();
    await expect(refresh).toBeDisabled();
    try {
      await expect(rows).toHaveCount(55, { timeout: 3000 });
    } finally {
      release();
    }
    await expect(refresh).toBeEnabled();
    await expect(rows).toHaveCount(result === "new snapshot" ? 50 : 55);
    if (result === "failure") await expect(stale).toBeVisible();
    else await expect(stale).toHaveCount(0);
    status = 200;
    if (result === "same snapshot") bundle = "fixture-b";
    pending = new Promise<void>((resolve) => { release = resolve; });
  }
});

test("market chart assets resolve on direct navigation and reload", async ({ page }) => {
  const failedAssets: string[] = [];
  page.on("response", response => {
    if (new URL(response.url()).pathname.startsWith("/_next/") && response.status() >= 400) failedAssets.push(response.url());
  });
  await page.goto("/markets/" + encodeURIComponent(asset) + "/" + encodeURIComponent("PAIR0:" + counterIssuer));
  await expect(page.locator('[data-slot="market-candle-canvas"] canvas').first()).toBeVisible();
  await page.reload();
  await expect(page.locator('[data-slot="market-candle-canvas"] canvas').first()).toBeVisible();
  await page.getByRole("radio", { name: "Line chart", exact: true }).click();
  await expect(page.locator('[data-slot="market-candle-canvas"]')).toHaveAttribute("data-chart-style", "area");
  expect(failedAssets).toEqual([]);
});

test("asset overview links to all paginated on-chain markets and pools", async ({ page }) => {
  const errors: string[] = [], externalData: string[] = [];
  const appOrigin = new URL(process.env.PLAYWRIGHT_BASE_URL ?? "http://localhost:3000").origin;
  page.on("pageerror", error => errors.push(error.message));
  page.on("request", request => { if (["fetch", "xhr"].includes(request.resourceType()) && new URL(request.url()).origin !== appOrigin) externalData.push(request.url()); });
  await page.goto(base);
  await expect(page.getByRole("heading", { name: "Markets on Stellar", exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "View all markets", exact: true })).toHaveAttribute("href", base + "/pairs");
  await page.getByRole("link", { name: "View all markets", exact: true }).click();
  await expect(page).toHaveURL(new RegExp("/pairs$"));
  await expect(page).toHaveTitle(/USDC.*Markets/);
  await expect(page.getByRole("region", { name: "Asset markets", exact: true }).getByRole("button", { name: "Source details", exact: true })).toBeVisible();
  const rows = page.getByRole("region", { name: "Asset trading pairs", exact: true }).locator('[data-slot="asset-market-row"]');
  await expect(rows).toHaveCount(50);
  await expect(rows.first().getByRole("link", { name: "Open market USDC / PAIR0", exact: true })).toHaveAttribute("href", "/markets/" + encodeURIComponent(asset) + "/" + encodeURIComponent("PAIR0:" + counterIssuer));
  const inspect = rows.first().getByRole("button", { name: "Inspect market USDC / PAIR0", exact: true });
  await inspect.focus();
  await page.keyboard.press("Enter");
  await expect(inspect).toHaveAttribute("aria-expanded", "true");
  const observation = page.getByRole("region", { name: "Market observation", exact: true });
  await expect(observation).toBeVisible();
  await expect(observation.locator('[data-slot="fact"]', { hasText: "Base volume · 24h" }).getByRole("definition")).toHaveText("339,810,000.0000001");
  await expect(observation.getByRole("link", { name: "Full market", exact: true })).toHaveAttribute("href", "/markets/" + encodeURIComponent(asset) + "/" + encodeURIComponent("PAIR0:" + counterIssuer));
  await page.keyboard.press("Enter");
  await expect(inspect).toHaveAttribute("aria-expanded", "false");
  await page.getByRole("button", { name: "Load more markets", exact: true }).click();
  await expect(rows).toHaveCount(55);
  await expect(rows.last()).toContainText("9,007,199,254,740,993.0000001");
  await expect(rows.first().getByTitle(`PAIR0:${counterIssuer}`, { exact: true })).toHaveAttribute("href", "/assets/" + encodeURIComponent("PAIR0:" + counterIssuer));
  await expect(rows.first().getByTitle(`PAIR0:${counterIssuer}`, { exact: true })).toHaveAccessibleDescription(`PAIR0:${counterIssuer}`);
  await page.getByRole("tab", { name: "Liquidity pools", exact: true }).click();
  const pools = page.getByRole("region", { name: "Asset pool markets", exact: true });
  await expect(pools.getByRole("link", { name: /View pool/ })).toHaveAttribute("href", "/liquidity-pools/" + NATIVE_USDC_POOL);
  await expect(pools).toContainText("922,337,203,685.4775806");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize()!.width);
  expect(errors).toEqual([]);
  expect(externalData).toEqual([]);
});

test("hourly spread and depth retries an invalid pair and exposes only exact completed captures", async ({ page }) => {
  let reads = 0;
  // The pair headline and related market list both scope their reads to XLM.
  await page.route("**/api/orion/markets?**", route => {
    const query = new URL(route.request().url()).searchParams;
    expect(query.get("asset")).toBe(marketLiquidityPair.base);
    if (query.has("base_asset")) {
      expect(query.get("base_asset")).toBe(marketLiquidityPair.base);
      expect(query.get("counter_asset")).toBe(marketLiquidityPair.counter);
    }
    return route.fulfill({ json: { _embedded: { records: [] }, has_more: false } });
  });
  await page.route("**/api/orion/markets/liquidity?**", route => {
    const query = new URL(route.request().url()).searchParams;
    expect(Object.fromEntries(query)).toEqual({ ...marketLiquidityPair, hours: "24" });
    const wire = marketLiquidityWireWithCompletedCapture();
    return route.fulfill({
      headers: { "x-orion-read-started-at": String(marketLiquidityReadTime) },
      json: ++reads === 1 ? { ...wire, pair: "native/USDC" } : wire,
    });
  });
  await page.goto("/markets/XLM/" + encodeURIComponent(marketLiquidityPair.counter));
  const widget = page.getByRole("article", { name: "Spread and depth over 24 hours", exact: true });
  await expect(widget.getByText("Hourly observations unavailable.", { exact: true })).toBeVisible();
  await expect(widget.getByRole("button", { name: "Hourly detail" })).toHaveCount(0);
  await widget.getByRole("button", { name: "Retry", exact: true }).click();
  await expect(widget.getByText("1 of 24 hours measured", { exact: true })).toBeVisible();
  expect(reads).toBe(2);
  const detail = widget.getByRole("button", { name: "Hourly detail", exact: true });
  await detail.focus();
  await page.keyboard.press("Enter");
  const dialog = page.getByRole("dialog", { name: "Hourly spread and depth", exact: true });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole("listitem")).toHaveCount(24);
  await expect(dialog.getByRole("listitem").first()).toContainText("2026-11-30 14:00 UTC");
  await expect(dialog.getByRole("listitem").first()).toContainText("116862.3012640");
  await expect(dialog.getByRole("listitem").last()).toContainText("Outside Orion’s window");
  await expect(dialog.getByText("2026-11-30T15:20:14Z", { exact: true })).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(detail).toBeFocused();
});

test("each market opens a reloadable page with prices, order book and exact trade evidence", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.goto(base + "/pairs");
  const market = page.getByRole("link", { name: "Open market USDC / PAIR0", exact: true });
  await market.focus();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL("/markets/" + encodeURIComponent(asset) + "/" + encodeURIComponent("PAIR0:" + counterIssuer));
  await expect(page.getByRole("heading", { name: "USDC / PAIR0", exact: true })).toBeVisible();
  await expect(page).toHaveTitle(/USDC \/ PAIR0 market/);
  const snapshot = page.getByRole("region", { name: "Market snapshot", exact: true });
  await expect(snapshot).toContainText("7.1234567");
  await expect(snapshot.getByText("24h trades", { exact: true })).toBeVisible();
  expect(await snapshot.evaluate(element => element.scrollWidth <= element.clientWidth)).toBe(true);
  const book = page.getByRole("region", { name: "Market order book", exact: true });
  await terminalPanel(page, "Order book");
  await expect(book).toContainText("7.0000001");
  await terminalPanel(page, "Trades");
  const trades = page.getByRole("region", { name: "Market recent trades", exact: true });
  await expect(trades.getByRole("button", { name: "Trade amount 9.007199e+15 USDC", exact: true })).toBeVisible();
  await trades.getByRole("button", { name: "Trade amount 9.007199e+15 USDC", exact: true }).focus();
  await expect(trades.getByRole("button", { name: "Trade amount 9.007199e+15 USDC", exact: true })).toHaveAccessibleDescription(/9007199254740993\.0000001 USDC/);
  await expect(trades.getByRole("link", { name: "Open trade operation 281277472639975425 at 12:00:00", exact: true })).toHaveAttribute("href", "/operations/281277472639975425");
  await terminalPanel(page, "Chart");
  await expect(page.locator('[data-slot="market-candle-canvas"]')).toHaveAttribute("data-chart-style", "candles");
  expect((await page.locator('[data-slot="market-candle-canvas"]').boundingBox())!.height).toBeGreaterThanOrEqual(page.viewportSize()!.width >= 640 ? 420 : 320);
  await page.getByLabel("Line chart", { exact: true }).click();
  await expect(page.locator('[data-slot="market-candle-canvas"]')).toHaveAttribute("data-chart-style", "area");
  await page.getByLabel("Candlestick chart", { exact: true }).click();
  await page.getByRole("button", { name: "Inspect daily observations", exact: true }).click();
  await expect(page.getByRole("table", { name: "Exact market daily observations", exact: true })).toContainText("6.0000001");
  await expect(page.getByLabel("Daily observations table", { exact: true })).toBeFocused();
  await page.getByLabel("7 days", { exact: true }).click();
  await expect(page).toHaveURL(/market_range=7/);
  await expect(page.getByRole("group", { name: /2 of 7 completed UTC days observed/ })).toBeVisible();
  await page.reload();
  await terminalPanel(page, "Order book");
  await expect(book).toContainText("7.0000001");
  await expect(page.getByRole("heading", { name: "USDC / PAIR0", exact: true })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Breadcrumb", exact: true }).getByRole("link", { name: "Markets", exact: true })).toHaveAttribute("href", "/markets");
  await expect(page.getByRole("link", { name: "USDC markets", exact: true })).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize()!.width);
  expect(errors).toEqual([]);
});

test("market search and sort persist in the URL and independent order book errors recover", async ({ page }) => {
  await page.goto(base + "/pairs");
  await page.getByRole("combobox", { name: "Sort loaded markets", exact: true }).click();
  await page.getByRole("option", { name: "Pair name", exact: true }).click();
  await page.getByRole("searchbox", { name: "Search asset markets", exact: true }).fill("PAIR12");
  await expect(page).toHaveURL(/market_sort=pair/);
  const rows = page.getByRole("region", { name: "Asset trading pairs", exact: true }).locator('[data-slot="asset-market-row"]');
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText("PAIR12");
  await page.reload();
  await expect(rows).toHaveCount(1);
  let failed = true;
  await page.route("**/api/orion/order_book?**", route => failed ? route.fulfill({ status: 503, json: { detail: "Unavailable fixture" } }) : route.fallback());
  await page.goto("/markets/" + encodeURIComponent(asset) + "/" + encodeURIComponent("PAIR0:" + counterIssuer));
  const book = page.getByRole("region", { name: "Market order book", exact: true });
  await terminalPanel(page, "Order book");
  await expect(book).toContainText("503");
  const failedHeader = (await book.locator('[data-slot="card-header"]').boundingBox())!;
  await terminalPanel(page, "Trades");
  await expect(page.getByRole("region", { name: "Market recent trades", exact: true }).getByRole("button", { name: "Trade amount 9.007199e+15 USDC", exact: true })).toBeVisible();
  await terminalPanel(page, "Order book");
  failed = false;
  await book.getByRole("button", { name: "Try again", exact: true }).click();
  await expect(book).toContainText("7.0000001");
  await expect(book).not.toContainText("503");
  const recoveredHeader = (await book.locator('[data-slot="card-header"]').boundingBox())!;
  expect(recoveredHeader.height).toBe(failedHeader.height);
  expect(recoveredHeader.y).toBe(failedHeader.y);
});

test("asset summary remains consistent across markets, holders and overview", async ({ page }) => {
  await page.goto(base + "/pairs");
  const summary = page.getByRole("region", { name: "Asset at a glance", exact: true });
  const facts = ["Observed supply", "339.81M", "Trustline accounts", "2,548,614", "Liquidity pools", "935", "Smart contracts", "47,376"];
  for (const text of facts) await expect(summary.getByText(text, { exact: true })).toBeVisible();
  const before = (await summary.boundingBox())!;
  await section(page, "Holders");
  for (const text of facts) await expect(summary.getByText(text, { exact: true })).toBeVisible();
  expect((await summary.boundingBox())!.height).toBeCloseTo(before.height, 0);
  await section(page, "Overview");
  for (const text of facts) await expect(summary.getByText(text, { exact: true })).toBeVisible();
});

test("global markets paginate, link to pair pages and measure depth automatically for rows on screen", async ({ page }) => {
  const books: string[] = [];
  page.on("request", request => { if (request.url().includes("/api/orion/order_book?")) books.push(new URL(request.url()).searchParams.get("buying_asset_code") ?? ""); });
  await page.goto("/markets");
  await expect(page.getByRole("heading", { name: "Stellar markets", exact: true })).toBeVisible();
  await expect(page).toHaveTitle(/Stellar markets/);
  const rows = page.getByRole("region", { name: "Stellar trading pairs", exact: true }).locator('[data-slot="asset-market-row"]');
  await expect(rows).toHaveCount(50);
  if (page.viewportSize()!.width >= 1024) {
    // No click: the visible rows read their books; off-screen rows wait.
    await expect(page.getByRole("columnheader", { name: /^Depth\s*−2% · \+2%$/ })).toBeVisible();
    // Visible values lead the name; the unit and band follow for screen readers.
    await expect(page.getByRole("button", { name: "11 bids, 85.2 asks · USDC / PAIR49 depth in PAIR49, within 2% of the midpoint", exact: true })).toBeVisible();
    // One fixture row reports TVL, so the liquidity column stays.
    await expect(page.getByRole("columnheader", { name: /^Liquidity/ })).toBeVisible();
    // The 50th row (PAIR0) is below the fold until it is scrolled to.
    expect(new Set(books).size).toBeLessThan(50);
    expect(books).not.toContain("PAIR0");
    await rows.last().scrollIntoViewIfNeeded();
    await expect(page.getByRole("button", { name: /^11 bids, 85\.2 asks · USDC \/ PAIR0 depth in PAIR0,/ })).toBeVisible();
  }
  await page.getByRole("button", { name: "Load more markets", exact: true }).click();
  await expect(rows).toHaveCount(55);
  // A hidden depth column never reads an order book.
  if (page.viewportSize()!.width < 1024) expect(books).toEqual([]);
  await page.getByRole("tab", { name: "Liquidity pools", exact: true }).click();
  await expect(page.getByRole("region", { name: "Asset pool markets", exact: true }).getByRole("link", { name: /View pool/ })).toHaveAttribute("href", "/liquidity-pools/" + NATIVE_USDC_POOL);
  await page.getByRole("tab", { name: "Trading pairs", exact: true }).click();
  await page.getByRole("link", { name: "Open market USDC / PAIR0", exact: true }).click();
  await expect(page.getByRole("heading", { name: "USDC / PAIR0", exact: true })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Breadcrumb", exact: true }).getByRole("link", { name: "Markets", exact: true })).toHaveAttribute("href", "/markets");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize()!.width);
});

for (const suspension of ["paused", "hidden"] as const) {
  test(`market background reads stop starting while ${suspension}`, async ({ page }) => {
    if (suspension === "hidden") {
      await page.addInitScript(() => {
        Object.defineProperty(document, "hidden", { get: () => document.documentElement?.hasAttribute("data-test-hidden") });
      });
    }
    const gate = Promise.withResolvers<void>();
    const backgroundRead = /\/api\/orion\/(order_book|trade_aggregations)\?/;
    let started = 0, finished = 0;
    page.on("requestfinished", request => {
      if (backgroundRead.test(request.url())) finished++;
    });
    await page.route(backgroundRead, async route => {
      started += 1;
      await gate.promise;
      await route.fallback();
    });
    await page.goto("/markets");
    if (page.viewportSize()!.width < 1024) {
      const inspect = page.getByRole("button", { name: /^Inspect market / });
      for (let index = 0; index < 5; index++) await inspect.nth(index).click();
    }
    await expect.poll(() => started).toBe(3);
    const live = page.getByRole("switch", { name: "Live updates" });
    const setHidden = (hidden: boolean) => page.evaluate(value => {
      document.documentElement.toggleAttribute("data-test-hidden", value);
      document.dispatchEvent(new Event("visibilitychange"));
    }, hidden);
    if (suspension === "paused") {
      await live.click();
      await expect(live).toHaveAttribute("aria-checked", "false");
    } else {
      await setHidden(true);
    }
    const unexpectedRead = page.waitForRequest(backgroundRead, { timeout: 1000 }).catch((error: unknown) => {
      if (error instanceof errors.TimeoutError) return null;
      throw error;
    });
    gate.resolve();
    await expect.poll(() => finished).toBeGreaterThanOrEqual(3);
    expect(await unexpectedRead).toBeNull();
    expect(started).toBe(3);

    if (suspension === "paused") await live.click();
    else await setHidden(false);
    await expect.poll(() => started).toBeGreaterThan(3);
  });
}


test("global markets hide a liquidity column that no loaded market reports", async ({ page }) => {
  await page.route("**/api/orion/markets?**", route => route.fulfill({ json: {
    _embedded: { records: markets.slice(0, 3).map(row => ({ ...row, tvl_xlm: null })) }, has_more: false, next_cursor: null, total_markets: 3,
    coverage: { complete: true, window: "24h", from: "2026-11-13T12:00:00Z", through: "2026-11-14T12:00:00Z", source_bundle_id: "fixture-a", source_ledger: 100 },
  } }));
  await page.goto("/markets");
  const feed = page.getByRole("region", { name: "Stellar trading pairs", exact: true });
  await expect(feed.locator('[data-slot="asset-market-row"]')).toHaveCount(3);
  await expect(feed.getByRole("columnheader", { name: /^Liquidity/ })).toHaveCount(0);
  // Hidden is stated, never shown as zero.
  await expect(feed).toContainText("No loaded market reports liquidity (TVL), so that column is hidden.");
  const sort = page.getByRole("combobox", { name: "Sort loaded markets", exact: true });
  await sort.click();
  await expect(page.getByRole("option", { name: "Most trades", exact: true })).toBeVisible();
  await expect(page.getByRole("option", { name: "Most liquidity", exact: true })).toHaveCount(0);
  await page.keyboard.press("Escape");
  // A shared liquidity-sorted URL keeps its choice.
  await page.goto("/markets?market_sort=liquidity");
  await expect(page.getByRole("combobox", { name: "Sort loaded markets", exact: true })).toContainText("Most liquidity");
});

test("each loaded market contributes only its counter asset to the quote chart", async ({ page }) => {
  const rows = [
    { ...markets[0], id: `native/${asset}`, base_asset: "native", counter_asset: asset },
    { ...markets[1], id: `${asset}/native`, counter_asset: "native" },
    { ...markets[2], id: `PAIR2:${counterIssuer}/USDC:${counterIssuer}`, base_asset: `PAIR2:${counterIssuer}`, counter_asset: `USDC:${counterIssuer}` },
  ];
  await page.route("**/api/orion/markets?**", route => route.fulfill({
    json: { _embedded: { records: rows }, has_more: false, total_markets: rows.length },
  }));
  await page.goto("/markets");
  const quotes = page.getByRole("article", { name: "Quote assets of the loaded pairs", exact: true });
  await expect(quotes.locator("dd")).toHaveText(Array.from({ length: 3 }, () => /^1\s*33%$/));
});

test("global markets highlight loaded leaders, sort from column headers and filter by asset", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.goto("/markets");
  const highlights = page.getByRole("region", { name: "Market highlights", exact: true });
  // Leaders come from the loaded pairs; a missing change is never ranked as zero.
  await expect(highlights.getByRole("group", { name: "Most traded", exact: true })).toContainText("USDC / PAIR0");
  await expect(highlights.getByRole("group", { name: "Top gainers", exact: true })).toContainText("No loaded pair rose");
  await expect(highlights.getByRole("group", { name: "Market activity", exact: true })).toContainText("50 of 50 pairs have an XLM volume");
  const rows = page.getByRole("region", { name: "Stellar trading pairs", exact: true }).locator('[data-slot="asset-market-row"]');
  await expect(rows).toHaveCount(50);
  await expect(rows.first()).toContainText("1");
  if (page.viewportSize()!.width >= 1024) {
    const trades = page.getByRole("columnheader", { name: /^Trades/ });
    await trades.getByRole("button").click();
    await expect(page).toHaveURL(/market_sort=trades/);
    await expect(trades).toHaveAttribute("aria-sort", "descending");
    await trades.getByRole("button").click();
    await expect(page).toHaveURL(/market_order=asc/);
    await expect(trades).toHaveAttribute("aria-sort", "ascending");
    await expect(rows.first()).toContainText("PAIR49");
    await expect(page.getByRole("combobox", { name: "Sort loaded markets", exact: true })).toContainText("Fewest trades");
  }
  const assets = page.getByRole("radiogroup", { name: "Asset in pair", exact: true });
  await expect(assets.getByRole("radio", { name: /^USDC/ })).toContainText("50");
  await assets.getByRole("radio", { name: /^Other/ }).click();
  await expect(page).toHaveURL(/market_quote=other/);
  await expect(page.getByText("No matching loaded markets", { exact: true })).toBeVisible();
  await assets.getByRole("radio", { name: /^All/ }).click();
  await expect(rows).toHaveCount(50);
  if (page.viewportSize()!.width >= 1280)
    await expect(page.getByRole("img", { name: /^USDC \/ PAIR\d+ last 7 days/ }).first()).toBeVisible();
  // The dense overview stays within WCAG 2.2 A/AA for the rendered state.
  await page.addScriptTag({ content: axe.source });
  const violations = await page.evaluate(async () => {
    const engine = (window as unknown as { axe: typeof axe }).axe;
    return (await engine.run("main", { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"] } })).violations;
  });
  expect(violations.map(v => ({ id: v.id, nodes: v.nodes.map(n => n.target) }))).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize()!.width);
  expect(errors).toEqual([]);
});

test("legacy Stellar DEX URLs redirect to venue-free pair pages with chart preferences", async ({ page }) => {
  const canonical = "/markets/" + encodeURIComponent(asset) + "/" + encodeURIComponent("PAIR0:" + counterIssuer);
  await page.goto("/markets/sdex/" + encodeURIComponent(asset) + "/" + encodeURIComponent("PAIR0:" + counterIssuer) + "?market_range=7&chart_style=area");
  await expect(page).toHaveURL(canonical + "?market_range=7&chart_style=area");
  await expect(page.getByRole("heading", { name: "USDC / PAIR0", exact: true })).toBeVisible();
  await expect(page.locator('[data-slot="market-candle-canvas"]')).toHaveAttribute("data-chart-style", "area");
  await expect(page.getByRole("group", { name: /2 of 7 completed UTC days observed/ })).toBeVisible();
});

test("pair and trade routes share one issuer-qualified market card", async ({ page }) => {
  const incoming = "/markets/" + encodeURIComponent(asset) + "/native";
  const canonical = "/markets/" + encodeURIComponent(asset) + "/XLM";
  const breadcrumb = page.getByRole("navigation", { name: "Breadcrumb", exact: true });
  for (const [section, title] of [["", "market"], ["/trades", "trade history"]]) {
    await page.goto(incoming + section, { waitUntil: "domcontentloaded" });
    await expect(page).toHaveTitle(`USDC / XLM ${title} — StellarChain`);
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", new RegExp(`${canonical}${section}$`));
    await expect(page.locator('meta[property="og:image"]')).toHaveAttribute("content", new RegExp(`${canonical}/opengraph-image$`));
    await expect(page.locator('meta[property="og:image:alt"]')).toHaveAttribute("content", "A Stellar market on StellarChain");
  }
  const pairLink = breadcrumb.getByRole("link", { name: "USDC / XLM", exact: true });
  await expect(pairLink).toHaveAttribute("href", canonical, { timeout: 3000 });
  await expect(pairLink).toHaveAttribute("title", `${asset} / native`);

  for (const path of [
    "/markets/XLM/native",
    "/markets/USDC/XLM/trades",
    "/markets/" + encodeURIComponent(asset + ":") + "/XLM",
    "/markets/" + encodeURIComponent(asset + "::extra") + "/XLM/trades",
  ]) {
    await page.goto(path, { waitUntil: "domcontentloaded" });
    await expect(page.getByRole("heading", { name: "Page not found", exact: true })).toBeVisible();
    await expect(breadcrumb.getByRole("link", { name: "Market not found", exact: true })).toHaveAttribute("aria-current", "page");
  }
});

test("contract market observations stay available while classic trade history is absent", async ({ page }) => {
  const contract = "CBGSBKYMYO6OMGHQXXNOBRGVUDFUDVC2XLC3SXON5R2SNXILR7XCKKY3";
  const pair = "/markets/" + contract + "/XLM";
  const classicReads: string[] = [];
  page.on("request", request => {
    const path = new URL(request.url()).pathname;
    if (/^\/api\/orion\/(order_book|trades|trade_aggregations)$/.test(path)) classicReads.push(path);
  });
  await page.route("**/api/orion/markets?**", route => {
    if (new URL(route.request().url()).searchParams.get("asset") !== contract) return route.fallback();
    return route.fulfill({ json: { _embedded: { records: [{
      ...markets[0], id: contract + "/native", base_asset: contract,
      counter_asset: "native", venue: "soroswap", price: "5.125",
    }] }, has_more: false } });
  });
  await page.goto(pair);
  const market = page.getByRole("region", { name: "Market snapshot", exact: true });
  await expect(market.getByRole("heading", { name: contract + " / XLM", exact: true })).toBeVisible();
  await expect(market.getByText("5.125", { exact: true })).toBeVisible();
  await page.goto(pair + "/trades");
  await expect(page.getByRole("heading", { name: "Page not found", exact: true })).toBeVisible();
  expect(classicReads).toEqual([]);
});

for (const hasStellarDex of [true, false]) {
  test(`market details use the headline observation ${hasStellarDex ? "when Stellar DEX is second" : "without Stellar DEX"}`, async ({ page }) => {
    const pool = { ...markets[0], venue: "soroswap", price: "5.125", observed_at: "2026-11-14T12:10:00Z" };
    const second = {
      ...markets[0], venue: hasStellarDex ? "sdex" : "phoenix", price: "7.0000001",
      source_ledger: 200, observed_at: "2026-11-14T13:20:00Z", trades_24h: 10,
    };
    const selected = hasStellarDex ? second : pool;
    const observed = hasStellarDex ? "14 Nov 2026, 13:20:00 UTC" : "14 Nov 2026, 12:10:00 UTC";

    await page.route("**/api/orion/markets?**", route => {
      const { searchParams } = new URL(route.request().url());
      if (searchParams.get("asset") !== asset || searchParams.get("base_asset") !== asset ||
          searchParams.get("counter_asset") !== pool.counter_asset) return route.fallback();
      return route.fulfill({ json: {
        _embedded: { records: [pool, second] }, has_more: false,
        coverage: { complete: false, window: "24h" },
      } });
    });

    await page.goto(`/markets/${encodeURIComponent(asset)}/${encodeURIComponent(pool.counter_asset)}`);
    const snapshot = page.getByRole("region", { name: "Market snapshot", exact: true });
    await expect(snapshot.getByTitle(`${selected.price} PAIR0 per USDC`, { exact: true })).toBeVisible();
    await expect(snapshot.getByText(`Observed ${observed}`, { exact: true })).toBeVisible();
    await expect(snapshot.getByText("Market activity coverage is incomplete.", { exact: true })).toBeVisible();
    // The badge names the venue the figures come from; the other venue is named apart from them.
    const figures = hasStellarDex ? "Stellar DEX" : "soroswap", elsewhere = hasStellarDex ? "soroswap" : "phoenix";
    await expect(snapshot.getByText(figures, { exact: true })).toBeVisible();
    await expect(snapshot.getByText(`· Also on ${elsewhere} · not in these figures`, { exact: true })).toBeVisible();
    await expect(snapshot.getByText(elsewhere, { exact: true })).toHaveCount(0);

    const details = page.getByRole("region", { name: "Market details", exact: true });
    await expect(details.getByRole("link", { name: `#${selected.source_ledger}`, exact: true })).toHaveAttribute("href", `/ledgers/${selected.source_ledger}`, { timeout: 5000 });
    await expect(details.getByText(observed, { exact: true })).toBeVisible();
    await expect(details.getByText(figures, { exact: true })).toBeVisible();
    await expect(details.getByText(`${elsewhere} · not included`, { exact: true })).toBeVisible();
    await expect(details.getByText("Rolling 24h", { exact: true })).toBeVisible();
  });
}

test("double-escaped market identifiers stay missing in page and metadata", async ({ page }) => {
  const path = "/markets/" + encodeURIComponent(encodeURIComponent(asset)) + "/XLM";
  for (const section of ["", "/trades"]) {
    await page.goto(path + section, { waitUntil: "domcontentloaded" });
    await expect(page.getByRole("heading", { name: "Page not found", exact: true })).toBeVisible();
    await expect(page).toHaveTitle("Market not found — StellarChain", { timeout: 3000 });
    await expect(page.locator('link[rel="canonical"]')).toHaveCount(0);
    const breadcrumb = page.getByRole("navigation", { name: "Breadcrumb", exact: true });
    await expect(breadcrumb.getByRole("link", { name: "Market not found", exact: true })).toHaveAttribute("aria-current", "page");
  }
  const cards = await Promise.all([
    `/markets/${encodeURIComponent(asset)}/XLM/opengraph-image`,
    `${path}/opengraph-image`,
    "/markets/USDC/XLM/opengraph-image",
  ].map(url => page.request.get(url)));
  for (const card of cards) {
    expect(card.ok()).toBe(true);
    expect(card.headers()["content-type"]).toBe("image/png");
  }
  const [valid, doubleEscaped, generic] = await Promise.all(cards.map(card => card.body()));
  expect(doubleEscaped.equals(generic)).toBe(true);
  expect(valid.equals(generic)).toBe(false);
});

test("market cards share one header rule, aligned rows and consistent table insets", async ({ page }) => {
  await page.goto("/markets/" + encodeURIComponent(asset) + "/" + encodeURIComponent("PAIR0:" + counterIssuer));
  await expect(page.getByRole("radiogroup", { name: "Market history period", exact: true })).toBeVisible();
  await terminalPanel(page, "Trades");
  await expect(page.locator('[data-slot="market-trade-row"]').first()).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  const panels = [["Chart", "Market price history"], ["Order book", "Market order book"], ["Trades", "Market recent trades"], ["Markets", "Related Stellar markets"]] as const;
  const widths = page.viewportSize()!.width >= 1280 ? [1024, 1280, 1440, 1920] : [320, 390, 768];
  for (const width of widths) {
    await page.setViewportSize({ width, height: 1000 });
    const compact = await terminalControls(page).isVisible();
    for (const dark of [false, true]) {
      await page.evaluate(value => document.documentElement.classList.toggle("dark", value), dark);
      const cards: Record<string, { top: number; height: number }> = {};
      for (const [panel, name] of panels) {
        await terminalPanel(page, panel);
        const region = page.getByRole("region", { name, exact: true }), header = region.locator('[data-slot="card-header"]').first();
        await expect(header).toBeVisible();
        const rule = await header.evaluate(element => {
          const css = getComputedStyle(element);
          return { height: element.getBoundingClientRect().height, paddingLeft: css.paddingLeft, paddingTop: css.paddingTop, paddingBottom: css.paddingBottom, border: css.borderBottomWidth };
        });
        expect(rule.height).toBeGreaterThanOrEqual(56);
        expect(rule.paddingLeft).toBe("16px");
        expect(rule.paddingTop).toBe(rule.paddingBottom);
        expect(rule.border).toBe("1px");
        const box = (await region.boundingBox())!;
        cards[panel] = { top: Math.round(box.y), height: Math.round(box.height) };
      }
      if (!compact) {
        // Chart and book share the first row, trades and markets the second; cards in a row match.
        expect(cards.Chart.top).toBe(cards["Order book"].top);
        expect(cards.Chart.height).toBe(cards["Order book"].height);
        expect(cards.Trades.top).toBe(cards.Markets.top);
        expect(cards.Trades.height).toBe(cards.Markets.height);
        expect(cards.Trades.top).toBeGreaterThan(cards.Chart.top + cards.Chart.height);
      }
      await terminalPanel(page, "Trades");
      const table = page.getByRole("table", { name: "Market trades", exact: true });
      const insets = await table.evaluate(element => ({ head: getComputedStyle(element.querySelector("th")!).paddingLeft, body: getComputedStyle(element.querySelector("td")!).paddingLeft }));
      expect(insets.head).toBe(insets.body);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    }
  }
});

test("the order book reads as price, amount and total around the mid, with spread and ±2% depth", async ({ page }) => {
  await page.goto("/markets/" + encodeURIComponent(asset) + "/" + encodeURIComponent("PAIR0:" + counterIssuer));
  await terminalPanel(page, "Order book");
  const book = page.getByRole("region", { name: "Market order book", exact: true });
  // Asks report base amounts and bids quote amounts; both rows show base amount and quote total.
  await expect(book.getByRole("button", { name: "7.1000001 12.00 85.20", exact: true })).toBeVisible();
  await expect(book.getByRole("button", { name: "7.0000001 1.57 11.00", exact: true })).toBeVisible();
  await expect(book.getByRole("button", { name: "7.0000001 1.57 11.00", exact: true })).toHaveAccessibleDescription(/Amount 11\.0000001 PAIR0/);
  await expect(book).toContainText("7.0500001");
  await expect(book).toContainText("1.408%");
  const depth = book.locator("dl");
  await expect(depth).toContainText("Depth ±2%");
  await expect(depth.getByRole("definition")).toHaveText(["11", "85.2"]);
  await terminalPanel(page, "Trades");
  const trades = page.getByRole("region", { name: "Market recent trades", exact: true });
  await expect(trades.getByRole("columnheader", { name: "Time · UTC", exact: true })).toBeVisible();
  if (page.viewportSize()!.width >= 768) {
    await expect(trades.getByRole("columnheader", { name: "Total · PAIR0", exact: true })).toBeVisible();
    await expect(trades.getByRole("cell", { name: "Order book", exact: true })).toBeVisible();
  }
});

test("one outlier trade does not flatten the daily candles, and the chart says so", async ({ page }) => {
  const path = "/markets/" + encodeURIComponent(asset) + "/" + encodeURIComponent("PAIR0:" + counterIssuer);
  await page.goto(path);
  const chart = page.getByRole("region", { name: "Market price history", exact: true });
  await expect(page.locator('[data-slot="market-candle-canvas"] canvas').first()).toBeVisible();
  await expect(chart).not.toContainText("Outlier wicks");
  await page.route("**/api/orion/trade_aggregations?**", route => {
    const end = Number(new URL(route.request().url()).searchParams.get("end_time"));
    const day = (days: number, low: string) => ({ timestamp: String(end - days * 86400000), avg: "7.0000001", open: "6.9000000", high: "7.2000000", low, close: "7.1000000", base_volume: "1.0000001", counter_volume: "7.0000001", trade_count: "4" });
    return route.fulfill({ json: { _embedded: { records: [day(4, "6.8000000"), day(3, "6.8500000"), day(2, "0.5000000"), day(1, "6.8000000")] }, coverage: { complete: true } } });
  });
  await page.reload();
  await expect(page.locator('[data-slot="market-candle-canvas"] canvas').first()).toBeVisible();
  await expect(chart).toContainText("Outlier wicks run past the edge; select a day for its exact high and low.");
});

test("the price chart steps through days from the keyboard and reads a gap as no trades", async ({ page }) => {
  await page.goto("/markets/" + encodeURIComponent(asset) + "/" + encodeURIComponent("PAIR0:" + counterIssuer));
  const chart = page.getByRole("group", { name: /completed UTC days observed/ }), legend = page.getByLabel("Selected candle values", { exact: true });
  await expect(page.locator('[data-slot="market-candle-canvas"] canvas')).toBeVisible();
  // The fixture trades three days and one day before the window ends, leaving a gap between.
  const latest = (await legend.innerText()).slice(0, 10);
  const before = (days: number) => new Date(Date.parse(latest + "T00:00:00Z") - days * 86400000).toISOString().slice(0, 10);
  await chart.focus();
  await page.keyboard.press("ArrowLeft");
  await expect(legend).toContainText(before(1));
  await expect(legend).toContainText("No trades this UTC day");
  await page.keyboard.press("ArrowLeft");
  await expect(legend).toContainText(before(2));
  await expect(legend).toContainText("O 6.0000001");
  await page.keyboard.press("Escape");
  await expect(legend).toContainText(latest);
  await expect(legend).not.toContainText("No trades");
});

test("the week reads seven completed UTC daily buckets and labels their dates", async ({ page }) => {
  const day = 86400000, end = Date.UTC(2026, 10, 15);
  const requests: Record<string, string>[] = [];
  await page.clock.setFixedTime(new Date(end + day / 2));
  await page.route("**/api/orion/trade_aggregations?**", route => {
    requests.push(Object.fromEntries(new URL(route.request().url()).searchParams));
    return route.fulfill({ json: { coverage: { complete: true, venues: ["sdex"] }, _embedded: { records: [{ timestamp: String(end - day), avg: "7.0000001", open: "6.9000000", high: "7.2000000", low: "6.8000000", close: "7.1000000", base_volume: "1.0000001", counter_volume: "7.0000001", trade_count: "4" }] } } });
  });
  await page.goto("/markets/" + encodeURIComponent(asset) + "/" + encodeURIComponent("PAIR0:" + counterIssuer) + "?market_range=7");
  const chart = page.getByRole("region", { name: "Market price history", exact: true });
  await expect(chart.getByRole("group", { name: /^USDC daily price in PAIR0\. 1 of 7 completed UTC days observed; missing days remain gaps\./ })).toBeVisible();
  expect(requests).toEqual([expect.objectContaining({
    resolution: String(day), start_time: String(end - 7 * day), end_time: String(end), order: "asc", limit: "200",
    base_asset_code: "USDC", base_asset_issuer: issuer, counter_asset_code: "PAIR0", counter_asset_issuer: counterIssuer,
  })]);
  await expect(chart.getByLabel("Selected candle values", { exact: true })).toHaveText(/^2026-11-14/);
  await expect(chart.getByLabel("Displayed market history period", { exact: true })).toHaveText("2026-11-08 – 2026-11-14 · UTC");
  await chart.getByRole("button", { name: "Inspect daily observations", exact: true }).click();
  const table = page.getByRole("table", { name: "Exact market daily observations", exact: true });
  await expect(table.getByRole("columnheader", { name: "UTC date", exact: true })).toBeVisible();
  await expect(table.getByRole("cell", { name: "2026-11-14", exact: true })).toBeVisible();
});

test("an XLM-quoted market shows a labelled USD reference; other quotes never read the CEX quote", async ({ page }) => {
  const cex: string[] = [];
  await page.route("**/api/orion/prices/cex/latest", route => { cex.push(route.request().url()); return route.fulfill({ json: { asset: { stellar_asset: "native", symbol: "XLM" }, quote: { usd: { price: 0.2, last_updated_at: "2026-11-12T23:40:00Z", percent_change_24h: 2.4 }, btc: { price: 0.000002081444, last_updated_at: "2026-11-12T23:40:00Z", percent_change_24h: -1.2 } }, sync: { stale: false } } }); });
  await page.route("**/api/orion/markets?**", route => {
    const url = new URL(route.request().url());
    if (url.searchParams.get("counter_asset") !== "native") return route.fallback();
    return route.fulfill({ json: { _embedded: { records: [{ ...markets[0], id: asset + "/native", counter_asset: "native", price: "7.5000000" }] }, has_more: false, coverage: { complete: true, window: "24h" } } });
  });
  await page.goto("/markets/" + encodeURIComponent(asset) + "/" + encodeURIComponent("PAIR0:" + counterIssuer));
  const snapshot = page.getByRole("region", { name: "Market snapshot", exact: true });
  await expect(snapshot).toContainText("7.1234567");
  await expect(snapshot).not.toContainText("≈ $");
  expect(cex).toEqual([]);
  await page.goto("/markets/" + encodeURIComponent(asset) + "/XLM");
  await expect(page.getByRole("heading", { name: "USDC / XLM", exact: true })).toBeVisible();
  await expect(snapshot).toContainText("7.5000000");
  await expect(snapshot).toContainText("≈ $1.500");
  await expect(snapshot.getByTitle(/Orion CEX XLM\/USD 0\.2/)).toBeVisible();
});

test("quiet market terminal retains its metrics and a separate trade history destination", async ({ page }) => {
  const path = "/markets/" + encodeURIComponent(asset) + "/" + encodeURIComponent("PAIR0:" + counterIssuer);
  await page.goto(path);
  await expect(page.getByRole("heading", { name: "USDC / PAIR0", exact: true })).toBeVisible();
  for (const name of ["USDC markets", "Copy market link", "Refresh market", "Refresh order book", "Refresh trades"])
    await expect(page.getByRole("button", { name, exact: true }).or(page.getByRole("link", { name, exact: true }))).toHaveCount(0);
  await terminalPanel(page, "Markets");
  await expect(page.getByRole("searchbox", { name: "Filter markets", exact: true })).toBeVisible();
  for (const label of ["Pair", "Price", "24h change"])
    await expect(page.getByRole("region", { name: "Related Stellar markets", exact: true }).getByRole("columnheader", { name: label, exact: true })).toBeVisible();
  await terminalPanel(page, "Trades");
  await expect(page.getByRole("button", { name: "Load more trades", exact: true })).toHaveCount(0);
  const history = page.getByRole("link", { name: "Trade history", exact: true });
  await expect(history).toHaveAttribute("href", path + "/trades");
  await history.click();
  await expect(page.getByRole("heading", { name: "USDC / PAIR0 trade history", exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "USDC / PAIR0", exact: true })).toHaveAttribute("href", path);
});

test("compact market terminals poll only the selected live panel and open all panels at lg", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.clock.install();
  const reads = { book: 0, trades: 0, related: 0, history: 0, snapshot: 0 };
  page.on("request", request => {
    const { pathname, searchParams } = new URL(request.url());
    if (pathname === "/api/orion/order_book") reads.book++;
    if (pathname === "/api/orion/trades") reads.trades++;
    if (pathname === "/api/orion/trade_aggregations") reads.history++;
    if (pathname === "/api/orion/markets") {
      if (searchParams.has("counter_asset")) reads.snapshot++;
      else if (searchParams.get("asset") === asset) reads.related++;
    }
  });
  await page.goto("/markets/" + encodeURIComponent(asset) + "/" + encodeURIComponent("PAIR0:" + counterIssuer));
  const chart = page.locator('[data-slot="market-candle-canvas"]');
  const book = page.getByRole("region", { name: "Market order book", exact: true });
  const trades = page.getByRole("region", { name: "Market recent trades", exact: true });
  const related = page.getByRole("region", { name: "Related Stellar markets", exact: true });
  const panelReads = () => [reads.book, reads.trades, reads.related];
  await expect(chart).toBeVisible();
  await expect(book).toBeHidden();
  await expect(trades).toBeHidden();
  await expect(related).toBeHidden();
  expect(reads.history).toBeGreaterThan(0);
  const snapshot = reads.snapshot;
  await page.clock.fastForward(10001);
  await expect.poll(() => reads.snapshot).toBeGreaterThan(snapshot);
  expect(panelReads()).toEqual([0, 0, 0]);

  await terminalPanel(page, "Trades");
  await expect(trades.getByRole("link", { name: /^Open trade operation/ }).first()).toBeVisible();
  const recent = reads.trades;
  await page.clock.fastForward(10001);
  await expect.poll(() => reads.trades).toBeGreaterThan(recent);
  expect([reads.book, reads.related]).toEqual([0, 0]);

  await page.setViewportSize({ width: 1040, height: 844 });
  await expect(terminalControls(page)).toBeHidden();
  await expect(book.getByRole("button", { name: "7.1000001 12.00 85.20", exact: true })).toBeVisible();
  await expect(related.getByRole("table", { name: "Related markets", exact: true })).toBeVisible();
  await expect(chart).toBeVisible();
  expect(reads.book).toBeGreaterThan(0);
  expect(reads.related).toBeGreaterThan(0);

  await page.setViewportSize({ width: 1023, height: 844 });
  await expect(terminalControls(page)).toBeVisible();
  await expect(book).toBeHidden();
  await expect(related).toBeHidden();
  const before = { ...reads };
  await page.clock.fastForward(10001);
  await expect.poll(() => reads.trades).toBeGreaterThan(before.trades);
  expect([reads.book, reads.related]).toEqual([before.book, before.related]);
});

test("market reads update automatically, hold an inspected trade window and retain older history", async ({ page }) => {
  let price = "7.1234567", current = "281277472639975425", reads = 0;
  const trade = (operation: string) => ({ id: operation + "-3", paging_token: operation + "-3", base_asset_type: "credit_alphanum4", base_asset_code: "USDC", base_asset_issuer: issuer, counter_asset_type: "credit_alphanum12", counter_asset_code: "PAIR0", counter_asset_issuer: counterIssuer, base_amount: "1.0000001", counter_amount: "7.0000001", price: { n: "70000001", d: "10000000" }, base_is_seller: true, ledger_close_time: "2026-11-14T12:00:00Z", trade_type: "orderbook", _links: { operation: { href: "https://pubnet.stellarchain.io/operations/" + operation } } });
  await page.route("**/api/orion/markets?**", route => {
    const url = new URL(route.request().url());
    if (!url.searchParams.has("counter_asset")) return route.fallback();
    reads++;
    return route.fulfill({ json: { _embedded: { records: [{ ...markets[0], price }] }, has_more: false, coverage: { complete: true, window: "24h" } } });
  });
  await page.route("**/api/orion/trades?**", route => {
    const cursor = new URL(route.request().url()).searchParams.get("cursor");
    return route.fulfill({ json: { _embedded: { records: [trade(cursor ? "281277472639970001" : current)] }, ...(cursor ? {} : { _links: { next: { href: "/trades?cursor=" + current + "-3" } } }) } });
  });
  await page.clock.install();
  const path = "/markets/" + encodeURIComponent(asset) + "/" + encodeURIComponent("PAIR0:" + counterIssuer);
  await page.goto(path);
  const snapshot = page.getByRole("region", { name: "Market snapshot", exact: true });
  await expect(snapshot).toContainText(price);
  await terminalPanel(page, "Trades");
  const panel = page.getByRole("region", { name: "Market recent trades", exact: true });
  const original = panel.getByRole("link", { name: "Open trade operation " + current + " at 12:00:00", exact: true });
  await original.focus();
  price = "8.1234567"; current = "281277472639980001";
  await page.clock.fastForward(10001);
  await expect(snapshot).toContainText(price);
  await expect(original).toBeFocused();
  await expect(panel.getByRole("link", { name: "Open trade operation " + current + " at 12:00:00", exact: true })).toHaveCount(0);
  await panel.getByRole("button", { name: "Show latest trades", exact: true }).click();
  await expect(panel.getByRole("link", { name: "Open trade operation " + current + " at 12:00:00", exact: true })).toBeVisible();
  await page.getByRole("switch", { name: "Live updates", exact: true }).click();
  const pausedReads = reads;
  await page.clock.fastForward(30001);
  expect(reads).toBe(pausedReads);
  await page.getByRole("switch", { name: "Live updates", exact: true }).click();
  await expect.poll(() => reads).toBeGreaterThan(pausedReads);
  await page.getByRole("link", { name: "Trade history", exact: true }).click();
  await expect(page.getByRole("table", { name: "Market trade history", exact: true }).locator("tbody tr")).toHaveCount(1);
  await page.getByRole("button", { name: "Load more trades", exact: true }).click();
  await expect(page.getByRole("table", { name: "Market trade history", exact: true }).locator("tbody tr")).toHaveCount(2);
  await expect(page.getByRole("link", { name: "Open trade operation 281277472639970001", exact: true })).toBeVisible();
});

test("recent trades require agreement before linking to an operation and can recover", async ({ page }) => {
  const unrelated = "281277472639975424";
  let valid = false;
  await page.route("**/api/orion/trades?**", route => route.fulfill({ json: { _embedded: { records: [valid ? recentTrade : {
    ...recentTrade, _links: { operation: { href: `https://pubnet.stellarchain.io/operations/${unrelated}` } },
  }] } } }));
  await page.goto("/markets/" + encodeURIComponent(asset) + "/" + encodeURIComponent("PAIR0:" + counterIssuer));
  await terminalPanel(page, "Trades");
  const panel = page.getByRole("region", { name: "Market recent trades", exact: true });
  const retry = panel.getByRole("button", { name: "Try again", exact: true });
  await expect(retry).toBeVisible();
  await expect(panel.locator('[data-slot="market-trade-row"]')).toHaveCount(0);
  await expect(panel.getByRole("link", { name: new RegExp(unrelated) })).toHaveCount(0);
  valid = true;
  await retry.click();
  await expect(panel.getByRole("link", { name: `Open trade operation ${tradeOperation} at 12:00:00`, exact: true })).toHaveAttribute("href", `/operations/${tradeOperation}`);
  await expect(panel.locator('[data-slot="market-trade-row"]')).toHaveCount(1);
});

test("held market trades offer Latest when a known execution gains its pool link", async ({ page }) => {
  const pool = "a".repeat(64), operation = "281277472639975425", id = operation + "-3";
  let identified = false, updates = 0;
  await page.route("**/api/orion/trades?**", route => {
    if (identified) updates++;
    return route.fulfill({ json: { _embedded: { records: [{
      id, paging_token: id,
      base_asset_type: "credit_alphanum4", base_asset_code: "USDC", base_asset_issuer: issuer,
      counter_asset_type: "credit_alphanum12", counter_asset_code: "PAIR0", counter_asset_issuer: counterIssuer,
      base_amount: "1.0000001", counter_amount: "7.0000001", price: { n: "70000001", d: "10000000" },
      base_is_seller: true, ledger_close_time: "2026-11-14T12:00:00Z", trade_type: "liquidity_pool",
      ...(identified ? { counter_liquidity_pool_id: pool } : {}),
      _links: { operation: { href: "https://pubnet.stellarchain.io/operations/" + operation } },
    }] } } });
  });
  await page.clock.install();
  await page.goto("/markets/" + encodeURIComponent(asset) + "/" + encodeURIComponent("PAIR0:" + counterIssuer));
  await terminalPanel(page, "Trades");
  const panel = page.getByRole("region", { name: "Market recent trades", exact: true });
  const trade = panel.getByRole("link", { name: "Open trade operation " + operation + " at 12:00:00", exact: true });
  const poolLink = panel.locator(`a[href="/liquidity-pools/${pool}"]`);
  await trade.focus();

  identified = true;
  await page.clock.fastForward(10001);
  await expect.poll(() => updates).toBeGreaterThan(0);
  await expect(trade).toBeFocused();
  await expect(poolLink).toHaveCount(0);
  if (await terminalControls(page).isVisible()) {
    await terminalPanel(page, "Order book");
    await expect(panel).toBeHidden();
    await terminalPanel(page, "Trades");
    await expect(trade).toBeVisible();
    await expect(poolLink).toHaveCount(0);
  }
  await panel.getByRole("button", { name: "Show latest trades", exact: true }).click();
  await expect(poolLink).toHaveCount(1);
});

test("held related markets offer Latest when a same-ID pair link is corrected", async ({ page }) => {
  const original = "PAIR0:" + counterIssuer, corrected = "PAIR0:" + issuer;
  const root = "/markets/" + encodeURIComponent(asset) + "/";
  let revised = false, updates = 0;
  await page.route("**/api/orion/markets?**", route => {
    const params = new URL(route.request().url()).searchParams;
    if (params.get("asset") !== asset || params.has("base_asset") || params.has("counter_asset")) return route.fallback();
    if (revised) updates++;
    return route.fulfill({ json: { _embedded: { records: [{
      ...markets[0], id: "orion-market-1", counter_asset: revised ? corrected : original,
    }] }, has_more: false } });
  });
  await page.clock.install();
  await page.goto(root + encodeURIComponent(original));
  await terminalPanel(page, "Markets");
  const panel = page.getByRole("region", { name: "Related Stellar markets", exact: true });
  const pair = panel.getByRole("table", { name: "Related markets", exact: true }).locator("tbody a").first();
  await expect(pair).toHaveAttribute("href", root + encodeURIComponent(original));
  await expect(pair).toHaveAttribute("aria-current", "page");
  await pair.focus();

  revised = true;
  await page.clock.fastForward(10001);
  await expect.poll(() => updates).toBeGreaterThan(0);
  await expect(pair).toBeFocused();
  await expect(pair).toHaveAttribute("href", root + encodeURIComponent(original));
  const latest = panel.getByRole("button", { name: "Show latest markets", exact: true });
  await expect(latest).toBeVisible();
  await latest.click();
  await expect(pair).toHaveAttribute("href", root + encodeURIComponent(corrected));
  await expect(pair).not.toHaveAttribute("aria-current", "page");
});

test("compact terminal panel navigation never pans the whole terminal", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 844 });
  await page.goto("/markets/" + encodeURIComponent(asset) + "/" + encodeURIComponent("PAIR0:" + counterIssuer));
  const terminal = page.getByRole("region", { name: "Market terminal", exact: true });
  for (const name of ["Markets", "Trades", "Order book", "Chart"]) {
    await terminalPanel(page, name);
    expect(await terminal.evaluate(element => element.scrollLeft)).toBe(0);
    const heading = (await page.getByRole("heading", { name: "USDC / PAIR0", exact: true }).boundingBox())!;
    expect(heading.x).toBeGreaterThanOrEqual((await terminal.boundingBox())!.x);
  }
});

test("a late market observation keeps a compact panel press on the same control", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 844 });
  const requested = Promise.withResolvers<void>();
  const respond = Promise.withResolvers<void>();
  await page.route(url => url.pathname === "/api/orion/markets" && url.searchParams.has("base_asset") && url.searchParams.has("counter_asset"), async route => {
    requested.resolve();
    await respond.promise;
    return route.fallback();
  });
  try {
    await page.goto("/markets/" + encodeURIComponent(asset) + "/" + encodeURIComponent("PAIR0:" + counterIssuer));
    await requested.promise;
    const group = terminalControls(page);
    const radio = group.getByRole("radio", { name: "Markets", exact: true });
    const venue = page.getByRole("region", { name: "Market snapshot", exact: true }).getByText("Stellar DEX", { exact: true });
    await expect(group.getByRole("radio", { name: "Chart", exact: true })).toBeChecked();
    await expect(venue).toHaveCount(0);
    const bounds = (await radio.boundingBox())!;
    const point = { x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height / 2 };
    await page.mouse.move(point.x, point.y);
    await page.mouse.down();
    respond.resolve();
    await expect(venue).toBeVisible();
    const releaseHitsRadio = await radio.evaluate((node, { x, y }) => node.contains(document.elementFromPoint(x, y)), point);
    await page.mouse.up();
    expect(releaseHitsRadio).toBe(true);
    await expect(radio).toBeChecked();
    await expect(page).toHaveURL(url => url.searchParams.get("market_panel") === "markets");
    await expect(page.getByRole("region", { name: "Related Stellar markets", exact: true })).toBeVisible();
  } finally {
    respond.resolve();
  }
});


test("completed daily history advances at the UTC boundary and respects pause", async ({ page }) => {
  const ends: number[] = [];
  await page.route("**/api/orion/trade_aggregations?**", route => {
    const end = Number(new URL(route.request().url()).searchParams.get("end_time"));
    ends.push(end);
    return route.fulfill({ json: { _embedded: { records: [{ timestamp: String(end - 86400000), avg: "7.0000001", open: "6.0000001", high: "8.0000001", low: "5.0000001", close: "7.0000001", base_volume: "1.0000001", counter_volume: "7.0000001", trade_count: "4" }] }, coverage: { complete: false, venues: ["sdex"] } } });
  });
  await page.clock.install({ time: new Date("2026-11-14T23:59:50Z") });
  await page.goto("/markets/" + encodeURIComponent(asset) + "/" + encodeURIComponent("PAIR0:" + counterIssuer));
  await expect(page.locator('[data-slot="market-candle-canvas"]')).toBeAttached();
  const first = ends.at(-1)!;
  await page.clock.fastForward(12000);
  await expect.poll(() => ends.at(-1)).toBe(first + 86400000);
  await page.getByRole("switch", { name: "Live updates", exact: true }).click();
  const pausedReads = ends.length;
  await page.clock.fastForward(86400000);
  expect(ends).toHaveLength(pausedReads);
  await page.getByRole("switch", { name: "Live updates", exact: true }).click();
  await expect.poll(() => ends.at(-1)).toBe(first + 172800000);
});


test("market identity links and order book controls include their visible labels", async ({ page }) => {
  for (const path of [base + "/pairs", "/markets/" + encodeURIComponent(asset) + "/" + encodeURIComponent("PAIR0:" + counterIssuer)]) {
    await page.goto(path);
    const panels = path.startsWith("/markets/") ? page.viewportSize()!.width < 1024 ? ["Order book", "Trades", "Markets"] : ["Order book"] : [null];
    for (const panel of panels) {
      if (panel) {
        await terminalPanel(page, panel);
        await expect(page.getByRole("region", { name: panel === "Order book" ? "Market order book" : panel === "Trades" ? "Market recent trades" : "Related Stellar markets", exact: true })).toBeVisible();
        if (panel === "Order book") await expect(page.getByRole("button", { name: "7.1000001 12.00 85.20", exact: true })).toBeVisible();
      } else await expect(page.getByRole("main").getByRole("table").first()).toBeVisible();
      await page.addScriptTag({ content: axe.source });
      const violations = await page.evaluate(async () => {
        const engine = (window as unknown as { axe: typeof axe }).axe;
        return (await engine.run('main', { runOnly: ["label-content-name-mismatch"] })).violations;
      });
      expect(violations.map(v => ({ id: v.id, nodes: v.nodes.map(n => n.target) }))).toEqual([]);
    }
  }
});

test("order book inspection retains exact values and stable rows across updates", async ({ page }, info) => {
  let ask = { price: "7.2000000", amount: "123456789.0000001", price_r: { n: 72, d: 10 } };
  await page.route("**/api/orion/order_book?**", route => route.fulfill({ json: {
    base: { asset_type: "credit_alphanum4", asset_code: "USDC", asset_issuer: issuer },
    counter: { asset_type: "credit_alphanum12", asset_code: "PAIR0", asset_issuer: counterIssuer },
    bids: [], asks: [ask],
  } }));
  await page.clock.install();
  await page.goto("/markets/" + encodeURIComponent(asset) + "/" + encodeURIComponent("PAIR0:" + counterIssuer));
  await terminalPanel(page, "Order book");
  const panel = page.getByRole("region", { name: "Market order book", exact: true });
  const level = panel.getByRole("button", { name: /7\.2000000/ });
  if (info.project.name === "mobile") await level.tap();
  else await level.focus();
  await expect(page.getByRole("tooltip")).toContainText("123456789.0000001 USDC");
  await expect(level).toHaveAccessibleDescription(/123456789\.0000001 USDC/);
  const before = (await level.boundingBox())!;
  expect(await level.locator("span.relative").evaluateAll(spans => spans.every(span => span.scrollWidth <= span.clientWidth))).toBe(true);
  ask = { ...ask, price: "7.3000000", price_r: { n: 73, d: 10 } };
  await page.clock.fastForward(10001);
  await expect(panel.getByRole("button", { name: "Show latest order book", exact: true })).toBeVisible();
  await expect(level).toBeFocused();
  expect((await level.boundingBox())!.y).toBe(before.y);
  await panel.getByRole("button", { name: "Show latest order book", exact: true }).click();
  await expect(panel.getByRole("button", { name: /7\.3000000/ })).toBeVisible();
  await expect(page.getByLabel("Order book levels", { exact: true })).toBeFocused();
});

test("market All ignores a partial issuer origin when choosing the first window", async ({ page }) => {
  await page.clock.install({ time: new Date("2026-11-15T12:00:00Z") });
  const origins = new Set<string>();
  await page.route("**/api/orion/accounts/*/operations?**", route => {
    const request = new URL(route.request().url());
    const account = request.pathname.split("/").at(-2);
    if (!account || request.searchParams.get("order") !== "asc" || request.searchParams.get("limit") !== "1") return route.fallback();
    origins.add(account);
    return route.fulfill({ json: {
      coverage: { complete: true, missing_ranges: [{ from_ledger: 43, to_ledger: 44 }] },
      _embedded: { records: [{ type: "create_account", transaction_successful: true, account, created_at: "2025-11-01T07:00:00Z" }] },
    } });
  });
  const starts: number[] = [];
  await page.route(url => url.pathname === "/api/orion/trade_aggregations" && url.searchParams.has("start_time"), route => {
    const from = new URL(route.request().url()).searchParams.get("start_time")!;
    starts.push(Number(from));
    return route.fulfill({ json: { coverage: { complete: true }, _embedded: { records: [{
      timestamp: from, avg: "7.0000001", open: "6.0000001", high: "8.0000001", low: "5.0000001", close: "7.0000001",
      base_volume: "1.0000001", counter_volume: "7.0000001", trade_count: "4",
    }] } } });
  });
  const path = "/markets/" + encodeURIComponent(asset) + "/" + encodeURIComponent("PAIR0:" + counterIssuer);
  await page.goto(path + "?market_range=all");
  await expect(page.getByRole("radio", { name: "All market history", exact: true })).toHaveAttribute("aria-checked", "true");
  await expect.poll(() => starts.length).toBeGreaterThan(0);
  expect([...origins].sort()).toEqual([issuer, counterIssuer].sort());
  await expect.poll(() => Math.min(...starts), { timeout: 8000 }).toBe(Date.parse("2015-09-30"));
});

test("market All and custom dates traverse every daily page and keep exact older observations accessible", async ({ page }) => {
  const errors: string[] = []; page.on("pageerror", error => errors.push(error.message));
  const day = 86400000, end = Date.UTC(2026, 10, 15), origin = Date.UTC(2021, 0, 19), requests: [number, number][] = [];
  await page.clock.install({ time: new Date(end + 43200000) });
  await page.route("**/api/orion/accounts/*/operations?**", route => {
    const account = new URL(route.request().url()).pathname.split("/").at(-2);
    return route.fulfill({ json: { coverage: { complete: true }, _embedded: { records: [{ type: "create_account", transaction_successful: true, account, created_at: new Date(origin + 1000).toISOString() }] } } });
  });
  await page.route("**/api/orion/trade_aggregations?**", route => {
    const url = new URL(route.request().url()), from = Number(url.searchParams.get("start_time")), to = Number(url.searchParams.get("end_time"));
    requests.push([from, to]); expect(to - from).toBeLessThanOrEqual(200 * day);
    return route.fulfill({ json: { coverage: { complete: true, venues: ["sdex", "amm"], missing_buckets_semantics: "no_trades" }, _embedded: { records: Array.from({ length: (to - from) / day }, (_, i) => from + i * day).filter(time => time !== origin + 10 * day).map(time => ({ timestamp: String(time), avg: "7.0000001", open: time < origin + 100 * day ? "600000000000000.0000001" : "6.0000001", high: time < origin + 100 * day ? "800000000000000.0000001" : "8.0000001", low: "5.0000001", close: "7.0000001", base_volume: "9007199254740993.0000001", counter_volume: "7.0000001", trade_count: "4" })) } } });
  });
  const path = "/markets/" + encodeURIComponent(asset) + "/" + encodeURIComponent("PAIR0:" + counterIssuer);
  await page.goto(path);
  await expect(page.locator('[data-slot="market-candle-canvas"]')).toBeVisible();
  requests.length = 0;
  await page.getByRole("radio", { name: "All market history", exact: true }).click();
  await expect(page.getByLabel("Displayed market history period", { exact: true })).toContainText("2021-01-19");
  expect(requests.length).toBeGreaterThan(10);
  const ordered = [...requests].sort((a, b) => a[0] - b[0]);
  expect(ordered[0][0]).toBe(origin); expect(ordered.at(-1)![1]).toBe(end);
  for (let i = 1; i < ordered.length; i++) expect(ordered[i][0]).toBe(ordered[i - 1][1]);
  const days = (end - origin) / day;
  await expect(page.getByRole("group", { name: new RegExp(`${days - 1} of ${days} completed UTC days observed`) })).toBeVisible();
  const bounds = (await page.locator('[data-slot="market-candle-canvas"]').boundingBox())!;
  await page.mouse.move(bounds.x + 8, bounds.y + 70);
  await expect(page.getByLabel("Selected candle values", { exact: true })).toContainText("2021-");
  await page.getByRole("button", { name: "Reset market chart view", exact: true }).click();
  await page.mouse.move(bounds.x + 12, bounds.y + 72);
  await expect(page.getByLabel("Selected candle values", { exact: true })).toContainText("2021-");
  await page.getByRole("button", { name: "Inspect daily observations", exact: true }).click();
  const table = page.getByRole("table", { name: "Exact market daily observations", exact: true });
  await expect(table.locator("tbody tr")).toHaveCount(50);
  await expect(table).toContainText("9,007,199,254,740,993.0000001");
  await page.getByRole("button", { name: "Next daily observations", exact: true }).click();
  await expect(table.locator("tbody tr").first()).toContainText(new Date(origin + 51 * day).toISOString().slice(0, 10));
  await page.getByRole("button", { name: "Custom market date range", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Market date range", exact: true });
  await dialog.getByLabel("From", { exact: true }).fill("2023-01-01");
  await dialog.getByLabel("Through", { exact: true }).fill("2026-11-15");
  await dialog.getByRole("button", { name: "Apply range", exact: true }).click();
  await expect(dialog.getByRole("alert")).toContainText("completed UTC days");
  await dialog.getByLabel("Through", { exact: true }).fill("2024-12-31");
  await dialog.getByRole("button", { name: "Apply range", exact: true }).click();
  await expect(dialog).not.toBeVisible();
  await expect(page).toHaveURL(/market_range=custom.*market_from=2023-01-01.*market_to=2024-12-31/);
  await expect(page.getByRole("group", { name: /731 of 731 completed UTC days observed/ })).toBeVisible();
  await page.reload();
  await expect(page.getByLabel("Displayed market history period", { exact: true })).toContainText("2023-01-01 – 2024-12-31");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize()!.width);
  expect(errors).toEqual([]);
});

for (const rollover of [false, true]) {
  test(`market All pauses pending history and ${rollover ? "catches up after a UTC rollover" : "resumes the same windows"}`, async ({ page }) => {
    const day = 86400000, from = Date.UTC(2025, 4, 1), end = Date.UTC(2026, 10, 15);
    const starts: number[] = [];
    const held = Promise.withResolvers<void>();
    const released = Promise.withResolvers<void>();
    let fulfilled = 0;
    await page.clock.install({ time: new Date(end + day / 2) });
    await page.route("**/api/orion/accounts/*/operations?**", route => {
      const account = new URL(route.request().url()).pathname.split("/").at(-2);
      return route.fulfill({ json: { coverage: { complete: true }, _embedded: { records: [{
        type: "create_account", transaction_successful: true, account, created_at: new Date(from + 1000).toISOString(),
      }] } } });
    });
    await page.route("**/api/orion/trade_aggregations?**", async route => {
      const params = new URL(route.request().url()).searchParams;
      const start = Number(params.get("start_time"));
      starts.push(start);
      const initial = start < from + 400 * day;
      if (initial) await held.promise;
      await route.fulfill({ json: { _embedded: { records: [{
        timestamp: String(start), avg: "7.0000001", open: "6.0000001", high: "8.0000001", low: "5.0000001",
        close: "7.0000001", base_volume: "1.0000001", counter_volume: "7.0000001", trade_count: "4",
      }] } } });
      if (initial && ++fulfilled === 2) released.resolve();
    });
    const expected = [from, from + 200 * day, from + 400 * day];
    const live = page.getByRole("switch", { name: "Live updates", exact: true });
    try {
      const path = "/markets/" + encodeURIComponent(asset) + "/" + encodeURIComponent("PAIR0:" + counterIssuer);
      await page.goto(path + "?market_range=all");
      await expect.poll(() => starts.slice().sort((a, b) => a - b)).toEqual(expected.slice(0, 2));
      await live.click();
      await expect(live).not.toBeChecked();
      held.resolve();
      await released.promise;
      await page.evaluate(() => new Promise<void>(done => requestAnimationFrame(() => requestAnimationFrame(() => done()))));
      expect(starts.slice().sort((a, b) => a - b)).toEqual(expected.slice(0, 2));

      if (rollover) await page.clock.fastForward(day / 2 + 1000);
      await live.click();
      await expect(live).toBeChecked();
      const days = (end - from) / day + (rollover ? 1 : 0);
      await expect(page.getByRole("group", { name: new RegExp(`3 of ${days} completed UTC days observed`) })).toBeVisible();
      expect(starts.slice().sort((a, b) => a - b)).toEqual((rollover ? [...expected, ...expected] : expected).sort((a, b) => a - b));
    } finally {
      held.resolve();
    }
  });
}

test("a failed later history window stays unavailable until the whole selected range can be retried", async ({ page }) => {
  await page.clock.install({ time: new Date("2026-11-15T12:00:00Z") });
  const end = Date.UTC(2026, 10, 15); let failed = true;
  await page.route("**/api/orion/trade_aggregations?**", route => {
    const url = new URL(route.request().url()), from = Number(url.searchParams.get("start_time")), to = Number(url.searchParams.get("end_time"));
    if (failed && from === end - 165 * 86400000) return route.fulfill({ status: 503, json: { detail: "Missing older history window" } });
    return route.fulfill({ json: { coverage: { complete: true }, _embedded: { records: [{ timestamp: String(to - 86400000), avg: "7.0000001", open: "6.0000001", high: "8.0000001", low: "5.0000001", close: "7.0000001", base_volume: "1.0000001", counter_volume: "7.0000001", trade_count: "4" }] } } });
  });
  await page.goto("/markets/" + encodeURIComponent(asset) + "/" + encodeURIComponent("PAIR0:" + counterIssuer));
  await expect(page.locator('[data-slot="market-candle-canvas"]')).toBeVisible();
  await page.getByRole("radio", { name: "365 days", exact: true }).click();
  const chart = page.getByRole("region", { name: "Market price history", exact: true });
  await expect(chart).toContainText("503");
  await expect(page.locator('[data-slot="market-candle-canvas"]')).toHaveCount(0);
  failed = false;
  await chart.getByRole("button", { name: "Try again", exact: true }).click();
  await expect(page.getByRole("group", { name: /2 of 365 completed UTC days observed/ })).toBeVisible();
});

test("trade history exposes classic pool executions, oldest access and honest archive coverage", async ({ page }) => {
  const pool = "a".repeat(64), path = "/markets/" + encodeURIComponent(asset) + "/" + encodeURIComponent("PAIR0:" + counterIssuer) + "/trades";
  const record = { base_asset_type: "credit_alphanum4", base_asset_code: "USDC", base_asset_issuer: issuer, counter_asset_type: "credit_alphanum12", counter_asset_code: "PAIR0", counter_asset_issuer: counterIssuer, base_amount: "0.0000001", counter_amount: "7.0000001", price: { n: "70000001", d: "1" }, base_is_seller: true };
  const records = [{ ...record, id: "281277472639975425-0", paging_token: "281277472639975425-0", ledger_close_time: "2026-11-14T12:00:00Z", trade_type: "orderbook", _links: { operation: { href: "https://pubnet.stellarchain.io/operations/281277472639975425" } } }, { ...record, id: "200000000000000001-0", paging_token: "200000000000000001-0", ledger_close_time: "2021-01-26T12:00:00Z", trade_type: "liquidity_pool", counter_liquidity_pool_id: pool, _links: { operation: { href: "https://pubnet.stellarchain.io/operations/200000000000000001" } } }];
  await page.route("**/api/orion/trades?**", route => {
    const p = new URL(route.request().url()).searchParams;
    const rows = records.filter(row => !p.has("trade_type") || row.trade_type === p.get("trade_type"));
    if (p.get("order") === "asc") rows.reverse();
    return route.fulfill({ json: { _embedded: { records: rows.slice(0, Number(p.get("limit"))) }, coverage: { complete: false, reason: "horizon_recent_retention_window", retained_from: "2025-11-17T00:00:00Z" } } });
  });
  await page.goto(path);
  const table = page.getByRole("table", { name: "Market trade history", exact: true });
  await expect(table.locator("tbody tr")).toHaveCount(2);
  await expect(page.getByRole("note")).toContainText("historical execution archive is incomplete");
  await expect(table.getByRole("link", { name: "Liquidity pool", exact: true })).toHaveAttribute("href", "/liquidity-pools/" + pool);
  await page.getByRole("combobox", { name: "Trade history order", exact: true }).click();
  await page.getByRole("option", { name: "Oldest available", exact: true }).click();
  await expect(table.locator("tbody tr").first()).toContainText("2021");
  // Venues are the page's collection tabs.
  const venues = page.getByRole("tablist", { name: "Trade venues", exact: true });
  await venues.getByRole("tab", { name: "Liquidity pools", exact: true }).click();
  await expect(table.locator("tbody tr")).toHaveCount(1);
  await expect(table).toContainText("0.0000001");
  await expect(page).toHaveURL(/trade_order=asc.*trade_type=liquidity_pool/);
  await page.reload();
  await expect(venues.getByRole("tab", { name: "Liquidity pools", exact: true })).toHaveAttribute("aria-selected", "true");
  await expect(page.getByRole("combobox", { name: "Trade history order", exact: true })).toContainText("Oldest available");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize()!.width);
});

test("trade history reports gaps from an admitted continuation even when the archive summary is complete", async ({ page }) => {
  const olderId = (BigInt(tradeOperation) - BigInt(1)).toString();
  const older = {
    ...recentTrade, id: olderId + "-1", paging_token: olderId + "-1",
    _links: { operation: { href: "/operations/" + olderId } },
  };
  await page.route("**/api/orion/trades?**", route => {
    const params = new URL(route.request().url()).searchParams;
    const continued = params.has("cursor");
    const archive = params.get("limit") === "1";
    return route.fulfill({ json: {
      _embedded: { records: [continued || archive ? older : recentTrade] },
      has_more: !continued && !archive,
      ...(!continued && !archive ? { _links: { next: { href: "/trades?cursor=" + recentTrade.paging_token } } } : {}),
      coverage: continued
        ? { complete: true, missing_ranges: [{ from_ledger: 65492753, to_ledger: 65492754 }] }
        : { complete: true },
    } });
  });
  await page.goto("/markets/" + encodeURIComponent(asset) + "/" + encodeURIComponent("PAIR0:" + counterIssuer) + "/trades");
  const table = page.getByRole("table", { name: "Market trade history", exact: true });
  await expect(table.locator("tbody tr")).toHaveCount(1);
  await page.getByRole("button", { name: "Load more trades", exact: true }).click();
  await expect(table.locator("tbody tr")).toHaveCount(2);
  await expect(page.getByText(/historical execution archive is incomplete/i)).toBeVisible({ timeout: 3000 });
});

test("a failed archive coverage check leaves current trades visible and can retry separately", async ({ page }) => {
  let newestReads = 0, archiveReads = 0;
  await page.route("**/api/orion/trades?**", route => {
    const params = new URL(route.request().url()).searchParams;
    if (params.get("order") === "asc" && params.get("limit") === "1") {
      archiveReads++;
      return archiveReads === 1
        ? route.fulfill({ status: 503, json: { detail: "Archive temporarily unavailable" } })
        : route.fulfill({ json: { _embedded: { records: [recentTrade] }, coverage: { complete: false } } });
    }
    newestReads++;
    return route.fallback();
  });
  await page.goto("/markets/" + encodeURIComponent(asset) + "/" + encodeURIComponent("PAIR0:" + counterIssuer) + "/trades");
  const table = page.getByRole("table", { name: "Market trade history", exact: true });
  await expect(table.locator("tbody tr")).toHaveCount(1);
  const diagnostic = page.getByRole("alert").filter({ hasText: "Archive coverage unavailable" });
  await expect(diagnostic.getByText("Archive coverage unavailable", { exact: true })).toBeVisible({ timeout: 5000 });
  await expect(page.getByText("Data unavailable", { exact: true })).toHaveCount(0);

  await diagnostic.getByRole("button", { name: "Retry archive check", exact: true }).click();
  await expect(diagnostic).toHaveCount(0);
  await expect(page.getByText(/historical execution archive is incomplete/i)).toBeVisible();
  await expect(table.locator("tbody tr")).toHaveCount(1);
  expect(archiveReads).toBe(2);
  expect(newestReads).toBe(1);
});

for (const order of ["desc", "asc"] as const) {
  test(`market ${order} trade history rejects overlap and retries the same exact cursor`, async ({ page }) => {
    const positions = order === "desc" ? [10, 2, 1] : [2, 10, 11];
    const [head, tail, following] = positions.map(position => ({
      ...recentTrade, id: `${tradeOperation}-${position}`, paging_token: `${tradeOperation}-${position}`,
      price: { n: String(position * 10000000 + 1), d: "10000000" },
    }));
    const cursors: string[] = [];
    await page.route("**/api/orion/trades?**", route => {
      const requested = new URL(route.request().url()).searchParams;
      if (requested.get("limit") === "1") return route.fulfill({ json: { _embedded: { records: [order === "asc" ? head : following] } } });
      const cursor = requested.get("cursor");
      if (cursor === null) return route.fulfill({ json: {
        _embedded: { records: [head, tail] }, _links: { next: { href: `/trades?cursor=${tail.paging_token}` } },
      } });
      cursors.push(cursor);
      return route.fulfill({ json: { _embedded: { records: cursors.length === 1 ? [head, following] : [following] }, has_more: false } });
    });
    const path = "/markets/" + encodeURIComponent(asset) + "/" + encodeURIComponent("PAIR0:" + counterIssuer) + "/trades";
    await page.goto(path + "?trade_order=" + order);
    const table = page.getByRole("table", { name: "Market trade history", exact: true });
    const rows = table.locator("tbody tr");
    const view = page.getByRole("tabpanel", { name: "Trades for the selected venue" });
    await expect(rows).toHaveCount(2);
    await view.getByRole("button", { name: "Load more trades", exact: true }).click();
    const retry = view.locator('[data-slot="infinite-scroll"]').getByRole("button", { name: "Try again", exact: true });
    await expect(retry).toBeVisible();
    await expect(rows).toHaveCount(2);
    await retry.click();
    await expect(rows).toHaveCount(3);
    await expect(rows.last()).toContainText(order === "desc" ? "1.0000001" : "11.0000001");
    expect(cursors).toEqual([tail.paging_token, tail.paging_token]);
    const summary = page.getByRole("region", { name: "Loaded trades at a glance", exact: true });
    await expect(summary.getByText(order === "desc" ? "10.0000001" : "11.0000001", { exact: true })).toBeVisible();
  });
}

test("an empty historical window preserves incomplete or unreported coverage", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-11-15T12:00:00Z"));
  let complete: false | undefined = false;
  await page.route("**/api/orion/trade_aggregations?**", route => route.fulfill({ json: { _embedded: { records: [] }, ...(complete === false ? { coverage: { complete } } : {}) } }));
  await page.goto("/markets/" + encodeURIComponent(asset) + "/" + encodeURIComponent("PAIR0:" + counterIssuer));
  const chart = page.getByRole("region", { name: "Market price history", exact: true });
  await expect(chart).toContainText("No daily prices");
  await expect(chart).toContainText("Partial daily history.");
  complete = undefined;
  await page.getByRole("radio", { name: "7 days", exact: true }).click();
  await expect(chart.getByLabel("Displayed market history period", { exact: true })).toHaveText("2026-11-08 – 2026-11-14 · UTC");
  await expect(chart).toContainText("No daily prices");
  await expect(chart).toContainText("Daily history coverage is unreported.");
});
