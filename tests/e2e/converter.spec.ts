import { expect, test, type Page } from "@playwright/test";
import { installScopedRowFixtures } from "./scoped-row-fixtures";

const USDC_ISSUER = "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN";
const EURC_ISSUER = "GDHU6WRG4IEQXM5NZ4BMPKOXHW76MZM4Y2IEMFDVXBSDP6SJY4ITNPP2";
const AQUA_ISSUER = "GBNZILSTVQZ4R7IKQDGHYGY2QXL5QOFJYQMXPKWRRM5PAV7Y4M67AQUA";
const USDC = `USDC:${USDC_ISSUER}`;
const AQUA = `AQUA:${AQUA_ISSUER}`;
/** An asset the converter does not list by name: it must be named from the issuer's record. */
const GOV = `GOV:${AQUA_ISSUER}`;

type Level = [n: number, d: number, amount: string];
const level = ([n, d, amount]: Level) => ({ price: (n / d).toFixed(7), amount, price_r: { n, d } });
/** Order books by `base>counter`: XLM is 0.125 USDC at the mid, 8 XLM per USDC, 10 per EURC, 0.01 per AQUA. */
const BOOKS: Record<string, { bids: Level[]; asks: Level[] }> = {
  [`native>${USDC}`]: { bids: [[124, 1000, "50.0000000"], [123, 1000, "1000.0000000"]], asks: [[126, 1000, "5000.0000000"]] },
  [`${USDC}>native`]: { bids: [[79, 10, "4000.0000000"]], asks: [[81, 10, "500.0000000"]] },
  [`EURC:${EURC_ISSUER}>native`]: { bids: [[99, 10, "4000.0000000"]], asks: [[101, 10, "500.0000000"]] },
  [`${AQUA}>native`]: { bids: [[99, 10000, "4000.0000000"]], asks: [[101, 10000, "500000.0000000"]] },
  [`${GOV}>native`]: { bids: [[49, 100, "100.0000000"]], asks: [[51, 100, "100.0000000"]] },
};
/** XLM in each quoted currency: 1,000 XLM is 125 USD, 100 EUR, 80 GBP and 0.0025 BTC. */
const PRICES = { usd: 0.125, eur: 0.1, gbp: 0.08, btc: 0.0000025 };

const sideAsset = (params: URLSearchParams, side: string) => params.get(`${side}_asset_type`) === "native"
  ? "native" : `${params.get(`${side}_asset_code`)}:${params.get(`${side}_asset_issuer`)}`;
const assetJson = (id: string) => {
  if (id === "native") return { asset_type: "native" };
  const [code, issuer] = id.split(":");
  return { asset_type: code.length > 4 ? "credit_alphanum12" : "credit_alphanum4", asset_code: code, asset_issuer: issuer };
};
const aquaRecord = { asset_type: "credit_alphanum4", asset_code: "AQUA", asset_issuer: AQUA_ISSUER, name: "Aquarius", home_domain: "aqua.network" };
const govRecord = { asset_type: "credit_alphanum4", asset_code: "GOV", asset_issuer: AQUA_ISSUER, name: "Governance Token", home_domain: "aqua.network" };

async function installConverterFixtures(page: Page) {
  await installScopedRowFixtures(page);
  const spot = (price: number) => ({ price, last_updated_at: new Date().toISOString() });
  const quote = () => ({ usd: spot(PRICES.usd), eur: spot(PRICES.eur), gbp: spot(PRICES.gbp), btc: spot(PRICES.btc) });
  const identity = { stellar_asset: "native", symbol: "XLM" };
  await page.route("**/api/orion/prices/cex/latest", route => route.fulfill({ json: { asset: identity, quote: quote(), sync: { stale: false } } }));
  await page.route("**/api/orion/prices/cex/candles?**", route => {
    const params = new URL(route.request().url()).searchParams, code = params.get("quote")!;
    const from = Date.parse(params.get("from")!), to = Date.parse(params.get("to")!);
    const records = [];
    for (let at = from, step = 0; at <= to; at += 86400000, step++) {
      const close = PRICES[code.toLowerCase() as keyof typeof PRICES] * (1 + (step % 5) / 100);
      records.push({ timestamp: new Date(at).toISOString().replace(".000", ""), unix_ts: at / 1000, interval: "1d", quote: code,
        time_close: new Date(at + 86399000).toISOString().replace(".000", ""), open: close, high: close, low: close, close });
    }
    return route.fulfill({ json: { asset: identity, quote: quote(), sync: { stale: false }, _embedded: { records },
      coverage: { from: new Date(from).toISOString(), through: new Date(to + 86399000).toISOString(), complete: true, interval: "1d", quote: code } } });
  });
  await page.route("**/api/orion/order_book?**", route => {
    const params = new URL(route.request().url()).searchParams, limit = Number(params.get("limit"));
    const base = sideAsset(params, "selling"), counter = sideAsset(params, "buying");
    const book = BOOKS[`${base}>${counter}`] ?? { bids: [], asks: [] };
    return route.fulfill({ json: { base: assetJson(base), counter: assetJson(counter),
      bids: book.bids.slice(0, limit).map(level), asks: book.asks.slice(0, limit).map(level) } });
  });
  await page.route("**/api/orion/trade_aggregations?**", route => route.fulfill({ json: { _embedded: { records: [] }, coverage: { complete: true, venues: ["sdex", "amm"] } } }));
  await page.route("**/api/orion/assets?**", route => {
    const params = new URL(route.request().url()).searchParams;
    const records = params.get("asset_code") === "GOV" ? [govRecord]
      : params.get("search")?.toLowerCase() === "aqua" || params.get("asset_code") === "AQUA" ? [aquaRecord] : [];
    return route.fulfill({ json: { _embedded: { records }, has_more: false } });
  });
}

const result = (page: Page) => page.locator('[data-slot="converter-result"]');

test.beforeEach(async ({ page }) => {
  await installConverterFixtures(page);
});

test("converts at the mid-market rate, with both unit rates, their source and quick tables", async ({ page }) => {
  await page.goto("/convert?amount=1000&from=XLM&to=USD");
  await expect(page.getByRole("heading", { name: "Converter", exact: true })).toBeVisible();
  await expect(result(page)).toContainText("1,000.00 XLM", { timeout: 15000 });
  await expect(result(page)).toContainText("125.00 USD");
  await expect(result(page)).toContainText("1 XLM = 0.125 USD");
  await expect(result(page)).toContainText("1 USD = 8.00 XLM");
  await expect(page.getByRole("list", { name: "Rate sources" })).toContainText("XLM/USD");
  await expect(page.getByRole("list", { name: "Rate sources" })).toContainText("CEX reference");
  const table = page.getByRole("table").first();
  await expect(table.getByRole("row", { name: /10,000 XLM/ })).toContainText("1,250.00 USD");
  await expect(page.locator('a[href="/convert"][aria-current="page"]').first()).toBeAttached();
});

test("typing an amount converts it and keeps it in the link; an invalid amount explains itself", async ({ page }) => {
  await page.goto("/convert?from=XLM&to=USD");
  await expect(result(page)).toContainText("0.125 USD", { timeout: 15000 });
  const amount = page.getByRole("textbox", { name: "Amount" });
  await amount.fill("2,500.5");
  await expect(result(page)).toContainText("312.56 USD");
  await expect(page).toHaveURL(/[?&]amount=2500\.5(&|$)/);
  await amount.fill("abc");
  await expect(amount).toHaveAttribute("aria-invalid", "true");
  await expect(page.getByText("Enter an amount such as 1,250.50.")).toBeVisible();
  await expect(page).toHaveURL(/[?&]amount=2500\.5(&|$)/);
});

test("swapping exchanges the two units in the conversion and the link", async ({ page }) => {
  await page.goto("/convert?amount=1000&from=XLM&to=USD");
  await expect(result(page)).toContainText("125.00 USD", { timeout: 15000 });
  await page.getByRole("button", { name: "Swap the two currencies" }).click();
  await expect(page).toHaveURL(/from=USD&to=XLM|to=XLM.*from=USD/);
  await expect(result(page)).toContainText("1,000.00 USD");
  await expect(result(page)).toContainText("8,000.00 XLM");
});

test("the picker searches by keyboard and returns focus; a currency crosses another through XLM", async ({ page }) => {
  await page.goto("/convert?amount=1000&from=XLM&to=USD");
  await expect(result(page)).toContainText("125.00 USD", { timeout: 15000 });
  const from = page.getByRole("button", { name: /^From XLM/ });
  await from.focus();
  await page.keyboard.press("Enter");
  const search = page.getByRole("combobox", { name: "Search from currencies and assets" });
  await expect(search).toBeFocused();
  await page.keyboard.type("eur");
  await expect(page.getByRole("option", { name: /^EUR Euro/ })).toBeVisible();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/from=EUR/);
  await expect(page.getByRole("button", { name: /^From EUR Euro/ })).toBeFocused();
  // 1,000 EUR is 10,000 XLM, which is 1,250 USD.
  await expect(result(page)).toContainText("1,250.00 USD");
  await expect(page.getByRole("list", { name: "Rate sources" })).toContainText("XLM/EUR");
});

test("any asset is found by search, and an on-chain pair shows what the order book would fill", async ({ page }) => {
  await page.goto("/convert?amount=1000&from=XLM&to=USD");
  await expect(result(page)).toContainText("125.00 USD", { timeout: 15000 });
  await expect(page.getByRole("article", { name: /^Order book fill/ })).toHaveCount(0);
  await page.getByRole("button", { name: /^To USD/ }).click();
  await page.getByRole("combobox", { name: "Search to currencies and assets" }).fill("aqua");
  const aqua = page.getByRole("option", { name: /AQUA Aquarius/ });
  await expect(aqua).toBeVisible();
  await aqua.click();
  await expect(page).toHaveURL(new RegExp(`to=${AQUA.replace(":", "(:|%3A)")}`));
  await expect(result(page)).toContainText("100,000.00 AQUA");

  await page.getByRole("button", { name: /^Convert to USDC/ }).click();
  await expect(page).toHaveURL(new RegExp(`to=${USDC.replace(":", "(:|%3A)")}`));
  await expect(result(page)).toContainText("125.00 USDC");
  const fill = page.getByRole("article", { name: "Order book fill for XLM to USDC" });
  // 50 USDC at 0.124, then the rest of 1,000 XLM at 0.123, rounded down to whole stroops.
  await expect(fill).toContainText("123.4032257");
  await expect(fill).toContainText("125.00 USDC");
  await expect(fill).toContainText("-1.28%");
  await expect(fill).toContainText("2 of 2");
  await expect(fill).toContainText("AMM pools and multi-hop routes are not included");
});

test("the daily rate history switches between 7 and 30 UTC days", async ({ page }) => {
  const windows: number[] = [];
  page.on("request", request => {
    const url = new URL(request.url());
    if (url.pathname.endsWith("/prices/cex/candles")) windows.push((Date.parse(url.searchParams.get("to")!) - Date.parse(url.searchParams.get("from")!)) / 86400000 + 1);
  });
  await page.goto("/convert?amount=1000&from=XLM&to=GBP");
  const history = page.getByRole("article", { name: "XLM to GBP rate history" });
  await expect(history.getByRole("img")).toBeVisible({ timeout: 15000 });
  await expect(history.getByRole("radio", { name: "30D" })).toBeChecked();
  await history.getByText("7D", { exact: true }).click();
  await expect(history.getByRole("radio", { name: "7D" })).toBeChecked();
  await expect.poll(() => windows).toEqual(expect.arrayContaining([30, 7]));
});

test("an asset from the link is named from its issuer's record and priced through its XLM book", async ({ page }) => {
  let lookups = 0;
  page.on("request", request => {
    const url = new URL(request.url());
    if (url.pathname.endsWith("/assets") && url.searchParams.get("asset_code") === "GOV") lookups++;
  });
  await page.goto(`/convert?amount=10&from=${encodeURIComponent(GOV)}&to=XLM`);
  await expect(page.getByRole("button", { name: /^From GOV Governance Token/ })).toBeVisible({ timeout: 15000 });
  await expect(result(page)).toContainText("10.00 GOV");
  // The GOV/XLM book's midpoint is 0.5 XLM.
  await expect(result(page)).toContainText("5.00 XLM");
  await expect(page.getByRole("list", { name: "Rate sources" })).toContainText("GOV/XLM");
  await page.waitForTimeout(2000);
  // The name and the icon read the same record; neither polls it.
  expect(lookups).toBeLessThanOrEqual(3);
});
