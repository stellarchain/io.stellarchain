import { errors, expect, test, type Page } from "@playwright/test";
import { installScopedRowFixtures } from "./scoped-row-fixtures";

const id = "ffffe478b19c0d27c19fecdf36b6b60fefc563e1806109a58b86b4138abd085a";
const base = "LIBRE:GAYCCWKECNGDRHYU3UTREBD2XLC3CUQN6FV22TKM4WCQER3IWR7TF5CY";
const counter = "NFIUM:GD76B36XOOH432PICDIVEOD4RU7TEFJ5DZVA2C5MW5LKTSCARK45V3DB";
const now = Date.UTC(2026, 10, 15, 12), day = 86400000;
const path = "/liquidity-pools/" + id;

const pool = {
  id, type: "constant_product", fee_bp: 30, total_trustlines: "1", total_shares: "90988.3130213",
  reserves: [{ asset: base, amount: "3359.2793432" }, { asset: counter, amount: "2483630.2241708" }],
  last_modified_ledger: 65485009, last_modified_time: "2026-11-15T02:51:27Z",
};

async function fixture(page: Page) {
  await installScopedRowFixtures(page);
  await page.clock.install({ time: new Date(now) });
  await page.route("**/api/horizon/liquidity_pools/" + id, route => route.fulfill({ json: pool }));
  await page.route("**/api/horizon/prices/cex/latest", route => route.fulfill({ json: {
    asset: { stellar_asset: "native", symbol: "XLM" }, sync: { stale: false },
    quote: { usd: { price: 0.2, last_updated_at: new Date(now).toISOString() }, btc: { price: 0.000002, last_updated_at: new Date(now).toISOString() } },
  } }));
  await page.route("**/api/horizon/accounts/*/operations?**", route => route.fulfill({ json: {
    coverage: { complete: true }, _embedded: { records: [{ type: "create_account", transaction_successful: true, account: new URL(route.request().url()).pathname.split("/").at(-2), created_at: "2026-01-01T00:00:00Z" }] },
  } }));
}

function panel(page: Page) {
  return page.locator('[data-slot="card"]').filter({ has: page.getByRole("heading", { name: "DEX reference price", exact: true }) });
}

test("a confirmed pool 404 removes the earlier snapshot while a transient failure keeps it", async ({ page }) => {
  await fixture(page);
  let status = 200;
  const poolPath = "/api/horizon/liquidity_pools/" + id;
  const pricePath = "/api/horizon/statistics/markets/vwap";
  const priceReads: string[] = [];
  await page.route("**" + poolPath, route => route.fulfill(
    status === 200 ? { json: pool } : { status, json: { detail: "Unavailable fixture" } },
  ));
  await page.route("**" + pricePath + "?**", route => {
    priceReads.push(route.request().url());
    return route.fulfill({ json: { _embedded: { records: [] } } });
  });
  const poll = async (next: number) => {
    status = next;
    const response = page.waitForResponse(result => new URL(result.url()).pathname === poolPath && result.status() === next);
    await page.clock.fastForward(61_000);
    await response;
  };
  await page.goto(path);
  const snapshot = page.getByRole("region", { name: "Pool snapshot", exact: true });
  const details = page.getByRole("heading", { name: "Pool details", exact: true });
  const notFound = page.getByRole("alert").filter({ hasText: "Record not found" });
  await expect(snapshot).toBeVisible();
  await expect(details).toBeVisible();
  await poll(503);
  await expect(page.getByText(/temporarily unavailable \(503\)/i)).toBeVisible();
  await expect(snapshot).toBeVisible();
  await expect(details).toBeVisible();

  await poll(404);
  await expect(notFound).toBeVisible();
  await expect(snapshot).toHaveCount(0, { timeout: 2000 });
  await expect(details).toHaveCount(0);
  expect(priceReads.length).toBeGreaterThan(0);
  const lastPriceRead = priceReads.length;
  await poll(404);
  expect(priceReads).toHaveLength(lastPriceRead);

  status = 200;
  await notFound.getByRole("button", { name: "Try again", exact: true }).click();
  await expect(snapshot).toBeVisible();
  await expect(details).toBeVisible();
  await expect(notFound).toHaveCount(0);
  await expect(page).toHaveURL(path);
});

test("pool reference charts read their exact pair for every range even when the global summary is unavailable", async ({ page }) => {
  await fixture(page);
  const requests: URL[] = [], errors: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.route("**/api/horizon/statistics/markets/vwap?**", route => route.fulfill({ status: 503, json: { detail: "Global summary unavailable" } }));
  await page.route("**/api/horizon/trade_aggregations?**", route => {
    const url = new URL(route.request().url()), resolution = Number(url.searchParams.get("resolution")), last = Math.floor(now / resolution) * resolution;
    requests.push(url);
    expect(url.searchParams.get("base_asset_code")).toBe("LIBRE");
    expect(url.searchParams.get("base_asset_issuer")).toBe(base.split(":")[1]);
    expect(url.searchParams.get("counter_asset_code")).toBe("NFIUM");
    expect(url.searchParams.get("counter_asset_issuer")).toBe(counter.split(":")[1]);
    return route.fulfill({ json: { coverage: { complete: false }, _embedded: { records: [5, 4, 1, 0].map((ago, i) => ({ timestamp: String(last - ago * resolution), avg: String(730 + i) })) } } });
  });
  await page.goto(path);
  const chart = panel(page);
  for (const name of ["30D", "7D", "90D", "1Y", "All history"]) {
    if (name !== "30D") await chart.getByRole("radio", { name, exact: true }).click();
    await expect(chart.getByRole("img", { name: /LIBRE price in NFIUM\. 4 of 6 (days|weeks) observed/ })).toBeVisible();
    await expect(chart).toContainText("Historical price coverage is incomplete.");
    await expect(chart).not.toContainText("Global summary unavailable");
    const curves = chart.locator(".recharts-area-curve");
    await expect(curves).toHaveCount(1);
    expect((await curves.getAttribute("d"))!.match(/M/g)).toHaveLength(2);
  }
  expect(requests).toHaveLength(5);
  expect(requests.at(-1)!.searchParams.get("resolution")).toBe(String(7 * day));
  expect(errors).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize()!.width);
});

test("failed pool price reads show recovery without claiming there are no prices", async ({ page }) => {
  await fixture(page);
  let failed = true;
  await page.route("**/api/horizon/trade_aggregations?**", route => failed
    ? route.fulfill({ status: 503, json: { detail: "Pair history temporarily unavailable" } })
    : route.fulfill({ json: { coverage: { complete: true }, _embedded: { records: [{ timestamp: String(Math.floor(now / day) * day), avg: "739.334" }] } } }));
  await page.goto(path);
  const chart = panel(page);
  await expect(chart).toContainText("503");
  await expect(chart).not.toContainText("No reference prices");
  failed = false;
  await chart.getByRole("button", { name: /try again/i }).click();
  await expect(chart.getByRole("img", { name: /1 of 1 days observed/ })).toBeVisible();
});

test("an empty pair history keeps partial coverage visible without inventing a price", async ({ page }) => {
  await fixture(page);
  await page.route("**/api/horizon/trade_aggregations?**", route => route.fulfill({ json: { coverage: { complete: false }, _embedded: { records: [] } } }));
  await page.goto(path);
  const chart = panel(page);
  await expect(chart).toContainText("No reference prices");
  await expect(chart).toContainText("Historical price coverage is incomplete.");
  await expect(chart.getByRole("img")).toHaveCount(0);
});

test("pool reference prices reject a different pair in the source witness", async ({ page }) => {
  await fixture(page);
  let wrongPair = true;
  await page.route("**/api/horizon/trade_aggregations?**", route => {
    const request = new URL(route.request().url());
    const witness = new URL("/trade_aggregations" + request.search, "https://pubnet.stellarchain.io");
    if (wrongPair) witness.searchParams.set("counter_asset_code", "WRNG");
    return route.fulfill({ json: { _links: { self: { href: witness.href } }, coverage: { complete: true },
      _embedded: { records: [{ timestamp: String(Math.floor(now / day) * day), avg: "739.334" }] } } });
  });
  await page.goto(path);
  const chart = panel(page);
  await expect(chart).toContainText("different market pair");
  await expect(chart.getByRole("img")).toHaveCount(0);
  wrongPair = false;
  await chart.getByRole("button", { name: /try again/i }).click();
  await expect(chart.getByRole("img", { name: /1 of 1 days observed/ })).toBeVisible();
  await expect(chart).toContainText("partial day");
});

test("issued asset DEX history does not turn a hex price into an observation", async ({ page }) => {
  await fixture(page);
  await page.route("**/api/horizon/assets?**", route => route.fulfill({ json: { _embedded: {
    records: [{ asset_code: "LIBRE", asset_issuer: base.split(":")[1] }],
  } } }));
  let invalid = true;
  await page.route("**/api/horizon/trade_aggregations?**", route => {
    const request = new URL(route.request().url());
    const direct = request.searchParams.get("base_asset_code") === "LIBRE" && request.searchParams.get("counter_asset_code") === "USDC";
    return route.fulfill({ json: { coverage: { complete: true }, _embedded: { records: direct
      ? [{ timestamp: Math.floor(now / day) * day, avg: invalid ? "0x20" : "7.0000001" }] : [] } } });
  });
  await page.goto(`/assets/${encodeURIComponent(base)}/markets`);
  const chart = page.getByRole("region", { name: "LIBRE price", exact: true });
  await chart.getByRole("radio", { name: "1Y", exact: true }).press("Space");
  await expect(chart).toContainText("Price data unavailable");
  await expect(chart.getByRole("img")).toHaveCount(0);
  invalid = false;
  await chart.getByRole("button", { name: /try again/i }).click();
  await expect(chart.getByRole("img", { name: /LIBRE daily price in USDC\. 1 of 1 days/ })).toBeVisible();
  await expect(chart).toContainText("partial day");
});

async function deferDexHistory(page: Page, counterCode: string) {
  const gate = Promise.withResolvers<void>();
  const starts: number[] = [];
  const matches = (url: URL) => url.pathname === "/api/horizon/trade_aggregations" &&
    url.searchParams.get("base_asset_code") === "LIBRE" &&
    url.searchParams.get("base_asset_issuer") === base.split(":")[1] &&
    url.searchParams.get("counter_asset_code") === counterCode &&
    url.searchParams.get("order") === "asc";
  await page.route(matches, async route => {
    const start = Number(new URL(route.request().url()).searchParams.get("start_time"));
    const first = starts.length === 0;
    starts.push(start);
    if (first) await gate.promise;
    await route.fulfill({ json: {
      coverage: { complete: false },
      _embedded: { records: [{ timestamp: String(start), avg: "735.334" }] },
      ...(first ? { _links: { next: { href: route.request().url() } } } : {}),
    } });
  });
  return {
    starts,
    async releaseWithoutContinuation() {
      const first = page.waitForResponse(response => matches(new URL(response.url())));
      const unexpected = page.waitForRequest(request => matches(new URL(request.url())), { timeout: 1000 }).catch((error: unknown) => {
        if (error instanceof errors.TimeoutError) return null;
        throw error;
      });
      gate.resolve();
      expect(await (await first).finished()).toBeNull();
      expect(await unexpected).toBeNull();
      expect(starts).toHaveLength(1);
    },
  };
}

async function leavePricePage(page: Page) {
  await page.getByRole("navigation", { name: "Footer workspace", exact: true }).getByRole("link", { name: "Overview", exact: true }).click();
  await expect(page).toHaveURL("/");
}

for (const mode of ["paused", "hidden", "unmounted"] as const) {
  test(`pool DEX history stops queued reads while ${mode}`, async ({ page }) => {
    await fixture(page);
    if (mode === "hidden") {
      await page.addInitScript(() => {
        Object.defineProperty(document, "hidden", { get: () => document.documentElement?.hasAttribute("data-test-hidden") });
      });
    }
    const history = await deferDexHistory(page, "NFIUM");
    await page.goto(path);
    await expect.poll(() => history.starts.length).toBe(1);
    const live = page.getByRole("switch", { name: "Live updates", exact: true });
    const hidden = (value: boolean) => page.evaluate(state => {
      document.documentElement.toggleAttribute("data-test-hidden", state);
      document.dispatchEvent(new Event("visibilitychange"));
    }, value);
    if (mode === "paused") {
      await live.click();
      await expect(live).toHaveAttribute("aria-checked", "false");
    } else if (mode === "hidden") await hidden(true);
    else await leavePricePage(page);
    await history.releaseWithoutContinuation();

    if (mode === "unmounted") return;
    if (mode === "paused") await live.click();
    else await hidden(false);
    await expect(panel(page).getByRole("img", { name: /2 of 30 days observed/ })).toBeVisible();
    expect(history.starts).toEqual([history.starts[0], history.starts[0] + day]);
  });
}

test("issued asset DEX history stops queued reads when leaving its price page", async ({ page }) => {
  await fixture(page);
  await page.route("**/api/horizon/assets?**", route => route.fulfill({ json: { _embedded: {
    records: [{ asset_code: "LIBRE", asset_issuer: base.split(":")[1] }],
  } } }));
  const history = await deferDexHistory(page, "USDC");
  await page.goto(`/assets/${encodeURIComponent(base)}/markets`);
  const periods = page.getByRole("radiogroup", { name: "Price history period", exact: true });
  await periods.getByRole("radio", { name: "1Y", exact: true }).press("Space");
  await expect.poll(() => history.starts.length).toBe(1);
  await leavePricePage(page);
  await history.releaseWithoutContinuation();
});
