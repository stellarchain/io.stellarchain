import { test, expect, type Page } from "@playwright/test";
import { mkdir } from "node:fs/promises";
import { installScopedRowFixtures, scopedRowIds } from "./scoped-row-fixtures";
const asset = { stellar_asset: "native", symbol: "XLM" };
const quote = {
  usd: {
    price: 0.2,
    last_updated_at: "2026-11-12T23:40:00Z",
    percent_change_24h: 2.4,
  },
  btc: {
    price: 0.000002081444,
    last_updated_at: "2026-11-12T23:40:00Z",
    percent_change_24h: -1.2,
  },
  eur: { price: 0.18, last_updated_at: "2026-11-12T23:39:00Z" },
  gbp: { price: 0.16, last_updated_at: "2026-11-12T23:38:00Z" },
};
const latest = { asset, quote, sync: { stale: false } };
const usdcPayment = {
  asset_type: "credit_alphanum4",
  asset_code: "USDC",
  asset_issuer: "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN",
};
const seconds = { "5m": 300, "15m": 900, "1h": 3600, "4h": 14400, "1d": 86400 };
const candlePrices: Record<string, number> = { USD: 0.1, BTC: 0.000001, EUR: 0.09, GBP: 0.08 };
async function fixtures(
  page: Page,
  failCandles = false,
  paymentAsset: { asset_type: string; asset_code?: string; asset_issuer?: string } = { asset_type: "native" },
) {
  await installScopedRowFixtures(page);
  const reads: string[] = [];
  const failures = { candles: failCandles };
  await page.route("**/api/orion/prices/cex/**", async (route) => {
    const url = new URL(route.request().url());
    reads.push(url.pathname + url.search);
    if (url.pathname.endsWith("latest")) return route.fulfill({ json: latest });
    if (failures.candles)
      return route.fulfill({
        status: 503,
        json: { detail: "Temporarily unavailable" },
      });
    const interval = (url.searchParams.get("interval") ??
      "1h") as keyof typeof seconds;
    const currency = url.searchParams.get("quote") ?? "USD";
    const all = url.searchParams.get("range") === "all";
    const day = url.searchParams.get("from") ?? "2014-08-05";
    const start = Date.parse(day) / 1000;
    const count =
      all && interval === "1d"
        ? 4483
        : interval === "15m"
          ? 96
          : interval === "1d"
            ? 11
            : 24;
    const base = candlePrices[currency] ?? candlePrices.USD;
    // Orion's 5-minute series: flat price samples two minutes apart, each stamped with a 5-minute window.
    const samples = Array.from({ length: 30 }, (_, i) => {
      const unix = start + i * 120, price = currency === "BTC" ? 0.000001 : Number((0.1 + i * 0.001).toFixed(3));
      return { timestamp: new Date(unix * 1000).toISOString(), unix_ts: unix, time_close: new Date((unix + 299) * 1000).toISOString(), interval, quote: currency, open: price, high: price, low: price, close: price, volume: 127246842.57 };
    });
    const records = interval === "5m" ? samples : Array.from({ length: count }, (_, i) => ({
      timestamp: new Date((start + i * seconds[interval]) * 1000).toISOString(),
      unix_ts: start + i * seconds[interval],
      time_close: new Date(
        (start + (i + 1) * seconds[interval] - 1) * 1000,
      ).toISOString(),
      interval,
      quote: currency,
      open: base,
      high: base * 1.3,
      low: base * 0.9,
      close: base * 1.1,
      volume: 10,
    }));
    return route.fulfill({
      json: {
        ...latest,
        _embedded: { records },
        coverage: {
          from: records[0].timestamp,
          through: records.at(-1)!.time_close,
          complete: true,
          interval,
          quote: currency,
        },
      },
    });
  });
  await page.route(
    "**/api/orion/transactions/*/operations?**",
    async (route) => {
      const id = new URL(route.request().url()).pathname.split("/").at(-2)!;
      await route.fulfill({
        json: {
          _embedded: {
            records: [
              {
                id: "1",
                transaction_hash: id,
                type: "payment",
                ...paymentAsset,
                amount: "20.0000000",
                source_account:
                  "GBFJ5TMQINXXKN2CO3NFT2ESI4RZONHHBQ65CFWSWYUWUDSIPU6HWET2",
                from: "GBFJ5TMQINXXKN2CO3NFT2ESI4RZONHHBQ65CFWSWYUWUDSIPU6HWET2",
                to: "GC7OR3GHBTAAWFNLBH52RPLSVKARSH24CAG2XON3H6YPGYLVAP64BUQ4",
                transaction_successful: true,
              },
            ],
          },
        },
      });
    },
  );
  return {
    reads,
    recover: () => {
      failures.candles = false;
    },
  };
}
async function fits(page: Page) {
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(page.viewportSize()!.width + 1);
}
test("price workspace switches quote, candle interval and style with accessible OHLC data", async ({
  page,
}, info) => {
  await fixtures(page);
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/analytics?section=prices");
  await expect(
    page.locator('[data-slot="cex-candle-canvas"] canvas').first(),
  ).toBeVisible();
  await expect(page.locator('[data-slot="cex-spot-price"]')).toHaveText(
    "$0.20000",
  );
  await page.getByRole("radio", { name: "BTC", exact: true }).click();
  await expect(page).toHaveURL(/price_quote=BTC/);
  await expect(page.locator('[data-slot="cex-spot-price"]')).toHaveText(
    "0.000002081444",
  );
  await page.getByRole("radio", { name: "All", exact: true }).click();
  await expect(page).toHaveURL(/price_interval=1d/);
  await expect(page.locator('[data-slot="cex-visible-range"]')).toContainText(
    "5 Aug 2014",
  );
  await page.getByRole("radio", { name: "Area", exact: true }).click();
  await page.getByRole("button", { name: "View price data" }).click();
  await expect(
    page.getByRole("table", { name: "XLM OHLC price data" }),
  ).toBeVisible();
  await expect(
    page.getByRole("columnheader", { name: "Close · BTC" }),
  ).toBeVisible();
  await fits(page);
  await page.getByRole("button", { name: "Hide price data" }).click();
  await page.getByRole("radio", { name: "USD", exact: true }).click();
  await page.getByRole("radio", { name: "Candles", exact: true }).click();
  await mkdir("docs/screenshots", { recursive: true });
  await page.screenshot({
    path: `docs/screenshots/cex-price-${info.project.name}.png`,
    fullPage: true,
    animations: "disabled",
  });
  expect(errors).toEqual([]);
});
test("short ranges read 5-minute candles grouped from Orion's price samples", async ({ page }) => {
  const { reads } = await fixtures(page);
  await page.goto("/analytics?section=prices");
  const chart = page.locator('[data-slot="cex-price-chart"]');
  await expect(chart.locator('[data-slot="cex-candle-canvas"] canvas').first()).toBeVisible();
  expect(reads.some(read => read.includes("interval=5m"))).toBe(true);
  await expect(page.getByRole("combobox", { name: "Candle interval", exact: true })).toHaveText("5m");
  // Thirty samples two minutes apart fill twelve 5-minute UTC buckets.
  await expect(chart).toContainText("12 candles");
  await expect(chart.locator('[data-slot="cex-sampled-note"]')).toContainText("highs and lows cover sampled prices only");
  await chart.getByRole("button", { name: "View price data" }).click();
  // Newest first: the last bucket holds the samples at 0.128 and 0.129.
  const latest = chart.getByRole("table", { name: "XLM OHLC price data" }).locator("tbody tr").first().getByRole("cell");
  await expect(latest).toHaveText([/00:55/, "0.128", "0.129", "0.128", "0.129"]);
  // A month of 5-minute candles would exceed the page size, so its interval is unavailable there.
  await page.getByRole("radio", { name: "30D", exact: true }).click();
  await page.getByRole("combobox", { name: "Candle interval", exact: true }).click();
  await expect(page.getByRole("option", { name: "5m", exact: true })).toBeDisabled();
});
test("transaction values load on demand, compare then and now, and share price reads across rows", async ({
  page,
}, info) => {
  const { reads } = await fixtures(page);
  await page.goto("/ledgers/65361580");
  const rows = page.locator('[data-slot="transaction-activity-row"]');
  await expect(rows.first()).toBeVisible();
  expect(reads).toHaveLength(0);
  const trigger = rows
    .first()
    .getByRole("button", { name: "Transaction value then and now" });
  await trigger.scrollIntoViewIfNeeded();
  if (info.project.name === "mobile") await trigger.tap();
  else await trigger.focus();
  await expect(
    page
      .locator('[role="tooltip"]:not([data-state="closed"])')
      .getByText("$2.00", { exact: true }),
  ).toBeVisible();
  await expect(
    page
      .locator('[role="tooltip"]:not([data-state="closed"])')
      .getByText("$4.00", { exact: true }),
  ).toBeVisible();
  await expect(
    page
      .locator('[role="tooltip"]:not([data-state="closed"])')
      .getByText("Fee charged", { exact: false }),
  ).toBeVisible();
  await expect(
    page.locator('[role="tooltip"]:not([data-state="closed"])'),
  ).toContainText("15m candle open");
  await mkdir("docs/screenshots", { recursive: true });
  await page.screenshot({
    path: `docs/screenshots/transaction-value-${info.project.name}.png`,
    animations: "disabled",
  });
  await page.keyboard.press("Escape");
  const second = rows
    .nth(1)
    .getByRole("button", { name: "Transaction value then and now" });
  await second.scrollIntoViewIfNeeded();
  if (info.project.name === "mobile") await second.tap();
  else await second.focus();
  await expect(
    page
      .locator('[role="tooltip"]:not([data-state="closed"])')
      .getByText("$4.00", { exact: true }),
  ).toBeVisible();
  expect(reads.filter((p) => p.includes("/latest"))).toHaveLength(1);
  expect(reads.filter((p) => p.includes("/candles"))).toHaveLength(1);
  await fits(page);
  await page.keyboard.press("Escape");
  if (info.project.name === "mobile") await trigger.tap();
  else await trigger.click();
  await expect(
    page.locator('[role="tooltip"]:not([data-state="closed"])'),
  ).toContainText("At transaction");
});
test("native asset price history uses CEX candles and keeps data available", async ({
  page,
}) => {
  await fixtures(page);
  await page.goto("/assets/XLM/markets");
  await expect(page.locator('[data-slot="cex-price-chart"]')).toBeVisible();
  await expect(
    page.locator('[data-slot="cex-candle-canvas"] canvas').first(),
  ).toBeVisible();
  await fits(page);
});
test("account native value uses CEX USD without requiring a USDC market", async ({
  page,
}) => {
  await fixtures(page);
  const dexReads: string[] = [];
  page.on("request", (request) => {
    if (request.url().includes("/trade_aggregations?"))
      dexReads.push(request.url());
  });
  const id = "GBFJ5TMQINXXKN2CO3NFT2ESI4RZONHHBQ65CFWSWYUWUDSIPU6HWET2";
  await page.route(`**/api/orion/accounts/${id}`, (route) =>
    route.fulfill({
      json: {
        account_id: id,
        sequence: "1",
        subentry_count: 0,
        last_modified_ledger: 65361580,
        balances: [
          {
            asset_type: "native",
            balance: "100.0000000",
            buying_liabilities: "0",
            selling_liabilities: "0",
          },
        ],
        thresholds: { low_threshold: 1, med_threshold: 1, high_threshold: 1 },
        flags: {},
        signers: [],
        data: {},
        num_sponsored: 0,
        num_sponsoring: 0,
      },
    }),
  );
  await page.goto(`/accounts/${id}`);
  const value = page
    .getByRole("region", { name: "Account snapshot" })
    .locator('dl[aria-label="Account value"]');
  await expect(value).toContainText("20.00");
  await expect(value).toContainText("USD estimate");
  await expect(value).toContainText("1/1 priced");
  expect(dexReads).toEqual([]);
  await fits(page);
});
test("the explorer header keeps the display currency within reach", async ({ page, baseURL }, info) => {
  await installScopedRowFixtures(page, { activityOrigin: baseURL });
  if (info.project.name === "mobile") await page.setViewportSize({ width: 320, height: 720 });
  await page.goto(`/accounts/${scopedRowIds.account}`);
  await expect(page.getByRole("region", { name: "Account snapshot", exact: true })).toBeVisible();
  const header = page.getByRole("banner");
  const currency = header.getByRole("button", { name: "Display currency · USD", exact: true });
  const network = header.getByRole("button", { name: "Network: Stellar Mainnet", exact: true });
  await expect(network).toBeInViewport({ ratio: 1 });
  await expect(currency).toBeInViewport({ ratio: 1 });
  if (info.project.name === "mobile") await currency.tap();
  else await currency.press("Enter");
  const menu = page.getByRole("menu");
  const usd = menu.getByRole("menuitemradio", { name: "USD US Dollar" });
  const eur = menu.getByRole("menuitemradio", { name: "EUR Euro" });
  const savedCurrency = header.getByRole("button", { name: "Display currency · EUR", exact: true });
  await expect(usd).toHaveAttribute("aria-checked", "true");
  if (info.project.name === "mobile") {
    await eur.tap();
  } else {
    await expect(usd).toBeFocused();
    await page.keyboard.press("ArrowDown");
    await expect(eur).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(savedCurrency).toBeFocused();
  }
  await page.reload();
  await expect(savedCurrency).toBeInViewport({ ratio: 1 });
  await fits(page);
  if (info.project.name === "mobile") {
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(network).toBeInViewport({ ratio: 1 });
    await expect(savedCurrency).toBeInViewport({ ratio: 1 });
    await fits(page);
    await page.setViewportSize({ width: 768, height: 1024 });
    await page.goto("/markets");
    await expect(network).toBeInViewport({ ratio: 1 });
    await expect(savedCurrency).toBeInViewport({ ratio: 1 });
    await expect(header.getByRole("radiogroup", { name: "Theme" })).toBeInViewport({ ratio: 1 });
    await fits(page);
  }
});

test("account operations show on-demand then and now values in the saved display currency", async ({ page }, info) => {
  const { reads } = await fixtures(page);
  await page.clock.setFixedTime(new Date("2026-11-12T23:42:00Z"));
  const { account, transaction, ledger } = scopedRowIds;
  const accountPath = `/accounts/${account}`;
  const operationId = ((BigInt(ledger) << BigInt(32)) + (BigInt(100) << BigInt(12)) + BigInt(1)).toString();
  const payment = {
    id: operationId, paging_token: operationId, type: "payment", type_i: 1,
    transaction_hash: transaction, transaction_successful: true, created_at: "2026-11-07T23:25:42Z",
    source_account: account, from: account, to: usdcPayment.asset_issuer,
    asset_type: "native", amount: "20.0000000", _links: {},
  };
  const otherId = (BigInt(operationId) - BigInt(4096)).toString();
  const other = {
    id: otherId, paging_token: otherId, type: "set_options", type_i: 5,
    transaction_hash: "00000002" + "a".repeat(56), transaction_successful: true,
    created_at: payment.created_at, source_account: account, _links: {},
  };
  await page.route(`**/api/orion${accountPath}`, route => route.fulfill({ json: {
    account_id: account, sequence: "1", subentry_count: 0, last_modified_ledger: ledger,
    balances: [{ asset_type: "native", balance: "100.0000000" }],
    thresholds: { low_threshold: 1, med_threshold: 1, high_threshold: 1 },
    flags: {}, signers: [], data: {},
  } }));
  await page.route(`**/api/orion${accountPath}/operations?**`, route => route.fulfill({
    json: { _embedded: { records: [payment, other] }, has_more: false },
  }));
  await page.route(`**/api/orion${accountPath}/payments?**`, route => route.fulfill({
    json: { _embedded: { records: [payment] }, has_more: false },
  }));
  await page.route(`**/api/orion/transactions/${transaction}/operations?**`, route => route.fulfill({
    json: { _embedded: { records: [{ ...payment, created_at: "2026-11-08T00:25:42Z" }] }, has_more: false },
  }));
  const operationReads: string[] = [];
  page.on("request", request => {
    if (/\/api\/orion\/transactions\/[^/]+\/operations$/.test(new URL(request.url()).pathname))
      operationReads.push(request.url());
  });

  const tooltip = page.locator('[role="tooltip"]:not([data-state="closed"])').filter({ hasText: "reference value" });
  const valueButton = (id: string) => page.locator(`[data-operation-id="${id}"]`)
    .getByRole("button", { name: "Operation value then and now", exact: true });
  const open = async (id: string) => {
    const button = valueButton(id);
    await button.scrollIntoViewIfNeeded();
    if (info.project.name === "mobile") await button.tap();
    else await button.focus();
  };
  const close = () => page.keyboard.press("Escape");
  const candles = () => reads.filter(read => read.includes("/candles"));

  await page.goto(accountPath);
  await expect(page.locator(`[data-operation-id="${operationId}"]`)).toBeVisible();
  expect(candles()).toHaveLength(0);
  await open(otherId);
  await expect(tooltip).toContainText("No verified amount for this operation.");
  expect(candles()).toHaveLength(0);
  await close();
  await open(operationId);
  await expect(tooltip.getByText("$2.00", { exact: true })).toBeVisible();
  await expect(tooltip.getByText("$4.00", { exact: true })).toBeVisible();
  await expect(page.locator(`[data-operation-id="${operationId}"]`).getByRole("button", { name: /^Payment · operation/ })).toHaveAttribute("aria-expanded", "false");
  expect(operationReads).toHaveLength(0);
  await close();

  await page.getByRole("button", { name: "Display currency · USD" }).click();
  await page.getByRole("menuitemradio", { name: "EUR Euro" }).click();
  await open(operationId);
  await expect(tooltip.getByText("€1.80", { exact: true })).toBeVisible();
  await expect(tooltip.getByText("€3.60", { exact: true })).toBeVisible();
  expect(candles().map(read => new URL(read, "http://localhost").searchParams.get("quote"))).toEqual(["USD", "EUR"]);
  await close();
  await page.goto(accountPath + "?tab=payments");
  await expect(page.getByRole("button", { name: "Display currency · EUR" })).toBeVisible();
  await open(operationId);
  await expect(tooltip.getByText("€3.60", { exact: true })).toBeVisible();
  await close();

  await page.goto(accountPath + "?tab=transactions&spam=show");
  await page.getByRole("button", { name: `Preview transaction ${transaction}`, exact: true }).click();
  await page.getByRole("button", { name: "Display currency · EUR" }).click();
  await page.getByRole("menuitemradio", { name: "GBP British Pound" }).click();
  await open(operationId);
  await expect(tooltip.getByText("£1.60", { exact: true })).toBeVisible();
  await expect(tooltip.getByText("£3.20", { exact: true })).toBeVisible();
  await expect(tooltip).toContainText("7 Nov 2026, 23:25 UTC");
  const sterling = candles().map(read => new URL(read, "http://localhost").searchParams)
    .filter(params => params.get("quote") === "GBP");
  expect(sterling.map(params => params.get("from"))).toEqual(["2026-11-07"]);
  await fits(page);
});
const valuationAccount = "GBFJ5TMQINXXKN2CO3NFT2ESI4RZONHHBQ65CFWSWYUWUDSIPU6HWET2";
const quoteIssuer = "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN";
const quoteDay = Date.UTC(2026, 10, 12);
const dayMs = 86400000;
async function valuationFixtures(page: Page, assetCodes: string[], nativeBalance: string, bridge: boolean) {
  await fixtures(page);
  await page.clock.install({ time: new Date(quoteDay + 12 * 3600000) });
  await page.route(`**/api/orion/accounts/${valuationAccount}`, route => route.fulfill({ json: {
    account_id: valuationAccount, sequence: "1", subentry_count: assetCodes.length, last_modified_ledger: 65361580,
    balances: [
      { asset_type: "native", balance: nativeBalance },
      ...assetCodes.map(asset_code => ({ asset_type: "credit_alphanum4", asset_code, asset_issuer: quoteIssuer, balance: "10.0000000" })),
    ],
    thresholds: { low_threshold: 1, med_threshold: 1, high_threshold: 1 },
    flags: {}, signers: [], data: {}, num_sponsored: 0, num_sponsoring: 0,
  } }));
  await page.route("**/api/orion/statistics/markets/vwap?**", route => route.fulfill({ json: {
    _embedded: { records: bridge ? [{ timestamp: new Date(quoteDay).toISOString(), breakdown: [
      { base_asset: "native", counter_asset: `USDC:${quoteIssuer}`, value: "0.25" },
    ] }] : [] },
  } }));
  return page.getByRole("region", { name: "Account snapshot" }).locator('dl[aria-label="Account value"]');
}

test("account valuation uses only verified latest classic fallback quotes", async ({ page }) => {
  const value = await valuationFixtures(page, ["TEST", "OLD", "HEX", "PAIR", "HOUR", "BRDG"], "100.0000000", true);
  const reads = new Map<string, string[]>();
  await page.route("**/api/orion/trade_aggregations?**", route => {
    const url = new URL(route.request().url());
    const base = url.searchParams.get("base_asset_code")!;
    const counter = url.searchParams.get("counter_asset_type") === "native" ? "native" : url.searchParams.get("counter_asset_code")!;
    reads.set(base, [...(reads.get(base) ?? []), counter]);
    expect(url.searchParams.get("limit")).toBe("1");
    expect(url.searchParams.get("order")).toBe("desc");
    expect(url.searchParams.get("start_time")).toBe(String(quoteDay - 6 * dayMs));
    expect(url.searchParams.get("end_time")).toBe(String(quoteDay + dayMs));
    const direct: Record<string, string> = { TEST: "2.0000000", OLD: "200", HEX: "0x20", PAIR: "100", HOUR: "100" };
    const quote = counter === "native" ? direct[base] : base === "BRDG" ? "0.5000000" : undefined;
    const witness = new URL("/trade_aggregations" + url.search, "https://pubnet.stellarchain.io");
    if (base === "PAIR") witness.searchParams.set("base_asset_code", "WRNG");
    if (base === "HOUR") witness.searchParams.set("resolution", "3600000");
    return route.fulfill({ json: {
      _links: { self: { href: witness.href } },
      _embedded: { records: quote ? [{ timestamp: String(base === "OLD" ? 0 : quoteDay), avg: quote,
        open: "2", high: "2", low: "2", close: "2", base_volume: "1", counter_volume: "2", trade_count: "1" }] : [] },
      coverage: { complete: !!quote },
    } });
  });
  await page.goto(`/accounts/${valuationAccount}`);
  await expect.poll(() => reads.get("HOUR")).toEqual(["native", "USDC"]);
  await expect(value).toContainText("3/7 priced");
  await expect(value).toContainText("28.00");
  expect(reads.get("TEST")).toEqual(["native"]);
  expect(reads.get("BRDG")).toEqual(["native", "USDC"]);
});

test("an unavailable USDC quote never requests an identical market pair", async ({ page }) => {
  const value = await valuationFixtures(page, ["USDC"], "0.0000000", false);
  const counters: (string | null)[] = [];
  await page.route("**/api/orion/trade_aggregations?**", route => {
    const url = new URL(route.request().url());
    counters.push(url.searchParams.get("counter_asset_type"));
    return route.fulfill({ json: { _embedded: { records: [] }, coverage: { complete: true } } });
  });
  await page.goto(`/accounts/${valuationAccount}`);
  await expect.poll(() => counters.length).toBeGreaterThan(0);
  await expect(value).toContainText("No priced balance");
  await expect(value).toContainText("1/2 priced");
  await expect(value).toContainText("0.00");
  expect(counters).toEqual(["native"]);
});

test("account valuation holds queued quotes after a 429 and retries the missing asset", async ({ page }) => {
  const value = await valuationFixtures(page, ["KEEP", "ALFA", "BRAV", "CHAR"], "100.0000000", false);
  const allowLimit = Promise.withResolvers<void>();
  const releaseBrav = Promise.withResolvers<void>();
  const attempts: Record<string, number> = {};
  let inFlight = 0, peak = 0;
  await page.route("**/api/orion/trade_aggregations?**", async route => {
    const url = new URL(route.request().url());
    const base = url.searchParams.get("base_asset_code")!;
    const attempt = (attempts[base] ?? 0) + 1;
    attempts[base] = attempt;
    peak = Math.max(peak, ++inFlight);
    try {
      if (base === "ALFA" && attempt === 1) {
        await allowLimit.promise;
        return await route.fulfill({ status: 429, headers: { "Retry-After": "5" }, json: { detail: "Cooling down" } });
      }
      if (base === "BRAV") await releaseBrav.promise;
      const witness = new URL("/trade_aggregations" + url.search, "https://pubnet.stellarchain.io");
      return await route.fulfill({ json: {
        _links: { self: { href: witness.href } },
        _embedded: { records: [{ timestamp: String(quoteDay), avg: "2.0000000", open: "2", high: "2", low: "2", close: "2",
          base_volume: "1", counter_volume: "2", trade_count: "1" }] },
        coverage: { complete: true },
      } });
    } finally {
      inFlight--;
    }
  });

  try {
    await page.goto(`/accounts/${valuationAccount}`);
    await expect.poll(() => ({ ...attempts })).toEqual({ KEEP: 1, ALFA: 1, BRAV: 1 });
    await expect(value).toContainText("2/5 priced");
    allowLimit.resolve();
    const dialog = page.getByRole("dialog", { name: "Updates temporarily paused", exact: true });
    await expect(dialog.getByRole("button", { name: /^Retry in/ })).toBeDisabled();
    await page.clock.runFor(500);
    expect.soft(attempts.CHAR ?? 0).toBe(0);
    releaseBrav.resolve();
    await expect.poll(() => inFlight).toBe(0);

    await page.clock.fastForward(6000);
    const retry = dialog.getByRole("button", { name: "Try again", exact: true });
    await expect(retry).toBeEnabled();
    expect.soft({ ...attempts }).toEqual({ KEEP: 1, ALFA: 1, BRAV: 1 });
    await retry.click();
    await expect.poll(() => attempts.ALFA, { timeout: 4000 }).toBe(2);
    await expect(value).toContainText("5/5 priced");
    await expect(value).toContainText("36.00");
    expect(attempts).toEqual({ KEEP: 1, ALFA: 2, BRAV: 1, CHAR: 1 });
    expect(peak).toBe(2);
  } finally {
    allowLimit.resolve();
    releaseBrav.resolve();
  }
});

test("account valuation retries rejected direct quote evidence before its fallback", async ({ page }) => {
  const value = await valuationFixtures(page, ["ALFA"], "100.0000000", false);
  const reads: string[] = [];
  await page.route("**/api/orion/trade_aggregations?**", route => {
    const url = new URL(route.request().url());
    const direct = url.searchParams.get("counter_asset_type") === "native";
    reads.push(direct ? "native" : "USDC");
    if (!direct && reads.length === 2) {
      return route.fulfill({ status: 429, headers: { "Retry-After": "5" }, json: { detail: "Cooling down" } });
    }
    const witness = new URL("/trade_aggregations" + url.search, "https://pubnet.stellarchain.io");
    if (reads.length === 1) witness.searchParams.set("base_asset_code", "WRNG");
    return route.fulfill({ json: {
      _links: { self: { href: witness.href } },
      _embedded: { records: direct ? [{ timestamp: String(quoteDay), avg: "2.0000000", open: "2", high: "2", low: "2", close: "2",
        base_volume: "1", counter_volume: "2", trade_count: "1" }] : [] },
      coverage: { complete: direct },
    } });
  });

  await page.goto(`/accounts/${valuationAccount}`);
  const dialog = page.getByRole("dialog", { name: "Updates temporarily paused", exact: true });
  await expect(dialog.getByRole("button", { name: /^Retry in/ })).toBeDisabled();
  expect(reads).toEqual(["native", "USDC"]);
  await page.clock.fastForward(6000);
  await dialog.getByRole("button", { name: "Try again", exact: true }).click();
  await expect.poll(() => reads, { timeout: 5000 }).toEqual(["native", "USDC", "native"]);
  await expect(value).toContainText("2/2 priced");
  await expect(value).toContainText("24.00");
});

test("pricing failure is recoverable and never creates a zero price", async ({
  page,
}) => {
  const { recover } = await fixtures(page, true);
  await page.goto("/analytics?section=prices");
  await expect(
    page.getByText("Temporarily unavailable", { exact: false }).first(),
  ).toBeVisible();
  await expect(page.locator('[data-slot="cex-spot-price"]')).toHaveText(
    "$0.20000",
  );
  await expect(
    page.getByRole("button", { name: "Try again" }).first(),
  ).toBeVisible();
  await expect(page.locator('[data-slot="cex-candle-canvas"]')).toHaveCount(0);
  recover();
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(
    page.locator('[data-slot="cex-candle-canvas"] canvas').first(),
  ).toBeVisible();
});

test("transaction detail values preserve large fees separately from reported transfers", async ({
  page,
}, info) => {
  await fixtures(page);
  const hash = "a".repeat(64);
  const source = "GBFJ5TMQINXXKN2CO3NFT2ESI4RZONHHBQ65CFWSWYUWUDSIPU6HWET2";
  await page.route(`**/api/orion/transactions/${hash}`, (route) =>
    route.fulfill({
      json: {
        id: hash,
        hash,
        paging_token: "1",
        successful: true,
        source_account: source,
        operation_count: 1,
        ledger: 65361580,
        created_at: "2026-11-07T23:25:42Z",
        fee_charged: "10000000000",
        max_fee: "10000000000",
        source_account_sequence: "1",
        memo_type: "none",
        _links: {},
      },
    }),
  );
  await page.goto(`/transactions/${hash}`);
  const trigger = page.getByRole("button", {
    name: "Transaction value then and now",
  });
  await trigger.scrollIntoViewIfNeeded();
  if (info.project.name === "mobile") await trigger.tap();
  else await trigger.focus();
  const tip = page.locator('[role="tooltip"]:not([data-state="closed"])');
  await expect(tip.getByText("$100.00", { exact: true })).toBeVisible();
  await expect(tip.getByText("$200.00", { exact: true })).toBeVisible();
  await expect(tip).toContainText("Fee charged · 1000.0000000 XLM");
  await expect(tip.getByText("$4.00", { exact: true })).toBeVisible();
});

test("transaction valuation uses the second completed DEX bucket across UTC midnight", async ({ page }, info) => {
  await fixtures(page, false, usdcPayment);
  await page.clock.install({ time: new Date("2026-11-12T00:08:00Z") });
  await page.route("**/api/orion/prices/cex/latest", route => route.fulfill({ json: {
    ...latest,
    quote: { ...quote, usd: { ...quote.usd, last_updated_at: "2026-11-12T00:07:00Z" } },
  } }));
  const hash = "a".repeat(64);
  await page.route(`**/api/orion/transactions/${hash}`, route => route.fulfill({ json: {
    id: hash, hash, paging_token: "1", successful: true, operation_count: 1, ledger: 65361580,
    source_account: "GBFJ5TMQINXXKN2CO3NFT2ESI4RZONHHBQ65CFWSWYUWUDSIPU6HWET2",
    created_at: "2026-11-12T00:06:00Z", fee_charged: "100", max_fee: "100",
    source_account_sequence: "1", memo_type: "none", _links: {},
  } }));
  const requests: URL[] = [];
  const timestamp = Date.parse("2026-11-11T23:30:00Z");
  await page.route(url => url.pathname === "/api/orion/trade_aggregations" &&
    url.searchParams.get("resolution") === "900000", route => {
    const request = new URL(route.request().url());
    requests.push(request);
    const from = Number(request.searchParams.get("start_time")), to = Number(request.searchParams.get("end_time"));
    const records = from <= timestamp && timestamp < to ? [{
      timestamp: String(timestamp), avg: "10", open: "10", high: "10", low: "10", close: "10",
      base_volume: "1", counter_volume: "10", trade_count: "1",
    }] : [];
    return route.fulfill({ json: {
      _links: { self: { href: request.pathname.replace("/api/orion", "") + request.search } },
      _embedded: { records },
      coverage: { resolution_ms: 900_000, offset_ms: 0, bucket_alignment: "utc" },
    } });
  });

  await page.goto(`/transactions/${hash}`);
  const trigger = page.getByRole("button", { name: "Transaction value then and now" });
  if (info.project.name === "mobile") await trigger.tap();
  else await trigger.focus();
  const tip = page.locator('[data-slot="transaction-value-content"]');
  const prices = tip.getByText(/20\.0000000 USDC/).locator("..").locator("dd");

  await expect(prices).toHaveText(["$20.00", "$40.00"]);
  expect(requests).toHaveLength(1);
  expect(requests[0].searchParams.get("base_asset_issuer")).toBe(usdcPayment.asset_issuer);
  expect(requests[0].searchParams.get("start_time")).toBe(String(timestamp));
  expect(requests[0].searchParams.get("end_time")).toBe(String(Date.parse("2026-11-13T00:00:00Z")));
});

test("transaction issued-asset valuation rejects a foreign quote and recovers on reopen", async ({ page }, info) => {
  await fixtures(page, false, usdcPayment);
  await page.clock.install({ time: new Date("2026-11-12T23:45:00Z") });
  const historicalEnd = Date.parse("2026-11-08T00:00:00Z");
  let historicalReads = 0, currentReads = 0;
  await page.route(url => url.pathname === "/api/orion/trade_aggregations" &&
    url.searchParams.get("resolution") === "900000", route => {
    const request = new URL(route.request().url());
    const self = new URL(request.pathname.replace("/api/orion", "") + request.search, "https://pubnet.stellarchain.io");
    const historical = Number(request.searchParams.get("end_time")) === historicalEnd;
    if (historical) historicalReads++;
    else currentReads++;
    const foreign = historical && historicalReads === 1;
    if (foreign) self.searchParams.set("base_asset_code", "EURC");
    const price = foreign ? "30" : historical ? "10" : "6";
    return route.fulfill({ json: {
      _links: { self: { href: self.href } },
      _embedded: { records: [{
        timestamp: String(Date.parse(historical ? "2026-11-07T23:00:00Z" : "2026-11-12T23:15:00Z")),
        avg: price, open: price, high: price, low: price, close: price,
        base_volume: "1", counter_volume: price, trade_count: "1",
      }] },
    } });
  });

  await page.goto("/ledgers/65361580");
  const trigger = page.locator('[data-slot="transaction-activity-row"]').first()
    .getByRole("button", { name: "Transaction value then and now" });
  const tip = page.locator('[data-slot="transaction-value-content"]');
  const prices = tip.getByText(/20\.0000000 USDC/).locator("..").locator("dd");
  const open = () => info.project.name === "mobile" ? trigger.tap() : trigger.click();

  await open();
  await expect(prices).toHaveText(["Unavailable", "$24.00"]);
  await expect(tip).toContainText("Close and reopen to retry.");
  expect(historicalReads).toBe(1);
  await page.clock.fastForward(401);
  await page.keyboard.press("Escape");
  await expect(tip).toHaveCount(0);

  await open();
  await expect(prices).toHaveText(["$20.00", "$24.00"]);
  await expect(tip).not.toContainText("Close and reopen to retry.");
  expect(historicalReads).toBe(2);
  expect(currentReads).toBe(1);
});

test("reopening a transaction value retries a rejected historical candle response", async ({ page }, info) => {
  await fixtures(page);
  await page.clock.install({ time: new Date("2026-11-12T23:45:00Z") });
  let candleReads = 0;
  await page.route(url => url.pathname === "/api/orion/prices/cex/candles" && url.searchParams.get("limit") === "100", route => {
    if (++candleReads > 1) return route.fallback();
    return route.fulfill({
      json: {
        ...latest,
        _embedded: { records: [] },
        coverage: {
          from: "2026-11-07T00:00:00Z", through: "2026-11-07T23:59:59Z",
          complete: true, interval: "15m", quote: "BTC",
        },
      },
    });
  });
  await page.goto("/ledgers/65361580");
  const trigger = page.locator('[data-slot="transaction-activity-row"]').first()
    .getByRole("button", { name: "Transaction value then and now" });
  const tip = page.locator('[data-slot="transaction-value-content"]');
  const open = () => info.project.name === "mobile" ? trigger.tap() : trigger.click();

  await open();
  await expect(tip).toContainText("Close and reopen to retry.");
  await expect(tip.getByText("$4.00", { exact: true })).toBeVisible();
  expect(candleReads).toBe(1);
  // The tooltip ignores close events during its short focus-scroll grace period.
  await page.clock.fastForward(401);
  await page.keyboard.press("Escape");
  await expect(tip).toHaveCount(0);

  await open();
  await expect(tip.getByText("$2.00", { exact: true })).toBeVisible({ timeout: 4000 });
  await expect(tip.getByText("$4.00", { exact: true })).toBeVisible();
  await expect(tip).toContainText("Then: 15m candle open");
  await expect(tip).not.toContainText("Close and reopen to retry.");
  expect(candleReads).toBe(2);
});

const wrongPayment = "43210.0000001";
function scopedTransactionToken(order: number) {
  const ledger = BigInt(scopedRowIds.ledger) << BigInt(32);
  return ledger + (BigInt(order) << BigInt(12));
}

function scopedPayment(valid: boolean) {
  // Its echoed hash is unchanged. The TOID independently names the transaction.
  const parent = scopedTransactionToken(valid ? 100 : 101);
  return {
    id: String(parent + BigInt(1)), type: "payment", transaction_hash: scopedRowIds.transaction,
    source_account: scopedRowIds.account, to: scopedRowIds.account, transaction_successful: true,
    asset_type: "native", amount: valid ? "20.0000000" : wrongPayment,
  };
}

function scopedValuationParent(hash: string, order: number, count: number) {
  return {
    id: hash, hash, ledger: scopedRowIds.ledger, paging_token: String(scopedTransactionToken(order)),
    successful: true, source_account: scopedRowIds.account, operation_count: count,
    fee_charged: "100", created_at: "2026-11-07T23:25:42Z", memo_type: "none",
  };
}

test("transaction detail valuation shares admitted operation evidence and its Retry", async ({ page }, info) => {
  await fixtures(page);
  await page.clock.install({ time: new Date("2026-11-12T23:45:00Z") });
  const txPath = `/transactions/${scopedRowIds.transaction}`;
  let reads = 0, corrected = false;
  await page.route(url => url.pathname === "/api/orion" + txPath, route =>
    route.fulfill({ json: scopedValuationParent(scopedRowIds.transaction, 100, 2) }));
  await page.route(url => url.pathname === "/api/orion" + txPath + "/operations", route => {
    reads++;
    return route.fulfill({ json: { _embedded: { records: [scopedPayment(corrected)] } } });
  });
  await page.goto(txPath);
  const operationRetry = page.locator("#operations").getByRole("button", { name: "Try again", exact: true });
  await expect(operationRetry).toBeVisible();
  expect(reads).toBe(1);

  const trigger = page.getByRole("button", { name: "Transaction value then and now" });
  const open = () => info.project.use.hasTouch ? trigger.tap() : trigger.click();
  const tip = page.locator('[data-slot="transaction-value-content"]');
  const wrong = tip.getByText(wrongPayment, { exact: false });
  const unavailable = tip.getByText("Reported transfers could not be verified. Retry in Operations.", { exact: true });
  await open();
  await expect(unavailable.or(wrong).first()).toBeVisible();
  await expect(wrong).toHaveCount(0);
  await expect(unavailable).toBeVisible();
  await expect(tip).toContainText("Fee charged");
  expect(reads).toBe(1);

  await page.clock.fastForward(401);
  await page.keyboard.press("Escape");
  await expect(tip).toHaveCount(0);
  corrected = true;
  await operationRetry.click();
  await expect(page.getByText("Operation details are incomplete")).toBeVisible();
  await open();
  await expect(tip.getByText("20.0000000 XLM", { exact: false })).toBeVisible();
  await expect(tip).toContainText("1 of 2 operations returned.");
  await expect(unavailable).toHaveCount(0);
  expect(reads).toBe(2);
});

test("transaction record valuation uses joined operation evidence and supplied amounts", async ({ page }, info) => {
  await fixtures(page);
  await page.clock.install({ time: new Date("2026-11-12T23:45:00Z") });
  const first = scopedValuationParent(scopedRowIds.transaction, 100, 2);
  const second = scopedValuationParent("b".repeat(64), 99, 1);
  const payment = scopedPayment(true);
  let individualReads = 0;
  await page.route(url => /^\/api\/orion\/transactions\/[a-f\d]{64}\/operations$/.test(url.pathname), route => {
    individualReads++;
    return route.fallback();
  });
  await page.route(url => url.pathname === "/api/orion/operations" && url.searchParams.get("join") === "transactions", route =>
    route.fulfill({ json: {
      has_more: false,
      _embedded: { records: [
        { ...payment, id: String(BigInt(payment.id) + BigInt(1)), amount: "21.0000000", transaction: first },
        { ...payment, transaction: first },
        { ...payment, id: String(scopedTransactionToken(99) + BigInt(1)), transaction_hash: second.hash, amount: "30.0000000", transaction: second },
      ] },
    } }));

  await page.goto("/transactions?view=records");
  const open = (hash: string) => {
    const trigger = page.locator(`[data-transaction-hash="${hash}"]`)
      .getByRole("button", { name: "Transaction value then and now" });
    return info.project.use.hasTouch ? trigger.tap() : trigger.click();
  };
  const tip = page.locator('[data-slot="transaction-value-content"]');
  await open(first.hash);
  await expect(tip).toContainText("Reported transfer 1 of 2 · 20.0000000 XLM");
  await expect(tip).toContainText("Reported transfer 2 of 2 · 21.0000000 XLM");
  await page.clock.fastForward(401);
  await page.keyboard.press("Escape");
  await expect(tip).toHaveCount(0);
  await open(second.hash);
  await expect(tip).toContainText("Amount · 30.0000000 XLM");
  expect(individualReads).toBe(0);
});

test("transaction row valuation rejects a foreign position and a loose fee-bump alias", async ({ page }, info) => {
  await fixtures(page);
  await page.clock.install({ time: new Date("2026-11-12T23:45:00Z") });
  let reads = 0, corrected = false;
  const transaction = scopedValuationParent(scopedRowIds.transaction, 100, 1);
  const forgedAmount = "98765.4321000";
  const unprovedAlias = "c".repeat(64);
  await page.route(url => url.pathname === `/api/orion/ledgers/${scopedRowIds.ledger}/transactions`, route =>
    route.fulfill({ json: {
      has_more: false,
      _embedded: { records: [{
        ...transaction,
        amount: { value: forgedAmount, asset: "native" },
        operations: [{ ...scopedPayment(false), amount: forgedAmount }],
        inner_transaction: { hash: unprovedAlias },
        fee_bump_transaction: { hash: transaction.hash },
      }] },
    } }));
  await page.route(url => url.pathname === `/api/orion/transactions/${scopedRowIds.transaction}/operations`, route => {
    reads++;
    const payment = !corrected && reads === 2
      ? { ...scopedPayment(false), id: "1", transaction_hash: unprovedAlias }
      : scopedPayment(corrected);
    return route.fulfill({ json: { _embedded: { records: [payment] } } });
  });
  await page.goto(`/ledgers/${scopedRowIds.ledger}`);
  const row = page.locator(`[data-transaction-hash="${scopedRowIds.transaction}"]`);
  const trigger = row.getByRole("button", { name: "Transaction value then and now" });
  const open = () => info.project.use.hasTouch ? trigger.tap() : trigger.click();
  const tip = page.locator('[data-slot="transaction-value-content"]');
  const wrong = tip.getByText(wrongPayment, { exact: false });
  const forged = tip.getByText(forgedAmount, { exact: false });
  const unavailable = tip.getByText("Reported transfers could not be verified. Close and reopen to retry.", { exact: true });
  await expect(trigger).toBeVisible();
  expect(reads).toBe(0);
  await open();
  await expect(unavailable.or(wrong).or(forged).first()).toBeVisible();
  await expect(wrong).toHaveCount(0);
  await expect(forged).toHaveCount(0);
  await expect(unavailable).toBeVisible();
  await expect(tip).toContainText("Fee charged");
  expect(reads).toBe(1);

  await page.clock.fastForward(401);
  await page.keyboard.press("Escape");
  await expect(tip).toHaveCount(0);
  await open();
  await expect(unavailable.or(wrong).first()).toBeVisible();
  await expect(wrong).toHaveCount(0);
  await expect(unavailable).toBeVisible();
  expect(reads).toBe(2);

  await page.clock.fastForward(401);
  await page.keyboard.press("Escape");
  await expect(tip).toHaveCount(0);
  corrected = true;
  await open();
  await expect(tip.getByText("20.0000000 XLM", { exact: false })).toBeVisible();
  await expect(unavailable).toHaveCount(0);
  expect(reads).toBe(3);
});
