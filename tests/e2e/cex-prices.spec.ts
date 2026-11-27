import { test, expect, type Page } from "@playwright/test";
import { mkdir } from "node:fs/promises";
import { installScopedRowFixtures } from "./scoped-row-fixtures";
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
};
const latest = { asset, quote, sync: { stale: false } };
const seconds = { "5m": 300, "15m": 900, "1h": 3600, "4h": 14400, "1d": 86400 };
async function fixtures(page: Page, failCandles = false) {
  await installScopedRowFixtures(page);
  const reads: string[] = [];
  const failures = { candles: failCandles };
  await page.route("**/api/horizon/prices/cex/**", async (route) => {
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
    const base = currency === "BTC" ? 0.000001 : 0.1;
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
    "**/api/horizon/transactions/*/operations?**",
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
                asset_type: "native",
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
  await page.route(`**/api/horizon/accounts/${id}`, (route) =>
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
  await page.route(`**/api/horizon/transactions/${hash}`, (route) =>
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
