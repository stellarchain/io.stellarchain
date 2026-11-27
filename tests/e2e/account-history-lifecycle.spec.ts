import { expect, test, type Page } from "@playwright/test";
import { installScopedRowFixtures } from "./scoped-row-fixtures";

const account = "GBFJ5TMQINXXKN2CO3NFT2ESI4RZONHHBQ65CFWSWYUWUDSIPU6HWET2";
const path = "/accounts/" + account;

async function deferredHistory(page: Page) {
  await installScopedRowFixtures(page);
  await page.addInitScript(() => {
    let hidden = false;
    Object.defineProperty(document, "hidden", { get: () => hidden });
    Object.assign(window, { setHistoryHidden(value: boolean) { hidden = value; document.dispatchEvent(new Event("visibilitychange")); } });
  });
  await page.clock.install({ time: new Date("2026-11-15T12:00:00Z") });
  await page.route(`**/api/horizon/accounts/${account}`, route => route.fulfill({ json: {
    account_id: account, sequence: "1", subentry_count: 0, last_modified_ledger: 65361580,
    balances: [{ asset_type: "native", balance: "100.0000001" }], thresholds: { low_threshold: 1, med_threshold: 1, high_threshold: 1 }, flags: {}, signers: [], data: {},
  } }));
  await page.route(`**/api/horizon/accounts/${account}/operations?**`, route => new URL(route.request().url()).searchParams.get("order") === "asc"
    ? route.fulfill({ json: { coverage: { complete: true }, _embedded: { records: [{ created_at: "2022-01-01T12:00:00Z" }] } } }) : route.fallback());
  let release!: () => void;
  const waiting = new Promise<void>(resolve => { release = resolve; });
  const reads: { kind: string; from: string }[] = [];
  for (const kind of ["activity", "value-history"]) {
    await page.route(`**/api/horizon/accounts/${account}/${kind}?**`, async route => {
      const url = new URL(route.request().url()), from = url.searchParams.get("from")!, to = url.searchParams.get("to")!;
      reads.push({ kind, from });
      await waiting;
      const dates = Array.from({ length: (Date.parse(to) - Date.parse(from)) / 86400000 }, (_, i) => new Date(Date.parse(from) + i * 86400000).toISOString().slice(0, 10));
      const common = {
        account_id: account, network: "stellar-mainnet", definition_version: kind === "activity" ? "account-operations-v1" : "classic-account-value-v1",
        range: { from, to, timezone: "UTC", granularity: "day", ...(kind === "activity" ? { include_failed: true } : { quote: "USDC" }) },
        snapshot: { ledger: 65361580, closed_at: "2026-11-15T12:00:00Z", computed_at: "2026-11-15T12:00:01Z" },
        coverage: { status: "complete", gaps: [] },
      };
      const counts = { operation_count: 0, successful_operation_count: 0, failed_operation_count: 0, transaction_count: 0 };
      await route.fulfill({ json: kind === "activity" ? {
        ...common, summary: { ...counts, active_day_count: 0 },
        buckets: dates.map(date => ({ date, state: date === "2026-11-15" ? "open" : "complete", ...counts })),
      } : {
        ...common, quote_asset: "USDC:GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN", method: { holdings: "classic-account-balances", prices: "daily-dex-vwap", max_price_carry_days: 7 }, buckets: dates.map(date => ({ date, state: date === "2026-11-15" ? "open" : "complete", value: "1.000000000000000001", priced_value: "1.000000000000000001", balance_coverage: "complete", held_asset_count: 1, priced_asset_count: 1, carried_price_count: 0, oldest_price_date: date })),
      } });
    });
  }
  return { release, reads };
}

for (const mode of ["unmounted", "hidden", "paused"] as const) {
  test(`account reference history stops queued reads while ${mode}`, async ({ page }) => {
    const history = await deferredHistory(page);
    history.release();
    let release!: () => void;
    const waiting = new Promise<void>(resolve => { release = resolve; });
    const reads: string[] = [];
    await page.route("**/api/horizon/prices/cex/candles?**", route => route.fulfill({ json: {
      asset: { stellar_asset: "native", symbol: "XLM" },
      quote: { usd: { price: 0.2, last_updated_at: "2026-11-15T12:00:00Z" }, btc: { price: 0.000002, last_updated_at: "2026-11-15T12:00:00Z" } },
      sync: { stale: false }, coverage: { from: "2022-01-01T00:00:00Z", through: "2026-11-15T23:59:59Z", complete: false, interval: "1d", quote: "USD" },
      _embedded: { records: [] },
    } }));
    await page.route("**/api/horizon/statistics/markets/vwap?**", async route => {
      const before = new URL(route.request().url()).searchParams.get("before")!;
      if (!before) return route.fallback();
      reads.push(before);
      if (reads.length === 1) await waiting;
      await route.fulfill({ json: { has_more: before > "2024-01-01", _embedded: { records: [{ timestamp: before > "2024-01-01" ? "2024-01-01T00:00:00Z" : "2022-01-01T00:00:00Z", value: {} }] } } });
    });
    try {
      await page.goto(path + "?activity_range=all");
      await expect.poll(() => reads.length).toBe(1);
      const live = page.getByRole("switch", { name: "Live updates", exact: true });
      if (mode === "unmounted") {
        const balances = page.getByRole("tab", { name: "Balances", exact: true });
        if (await balances.isVisible()) await balances.click();
        else { await page.getByRole("button", { name: "More account sections", exact: true }).click(); await page.getByRole("menuitem", { name: "Balances", exact: true }).click(); }
        await expect(page.getByRole("region", { name: "Account history", exact: true })).toHaveCount(0);
      } else if (mode === "paused") await live.click();
      else await page.evaluate(() => (window as unknown as { setHistoryHidden(value: boolean): void }).setHistoryHidden(true));
      release();
      await page.waitForTimeout(350);
      expect(reads).toHaveLength(1);
      if (mode === "unmounted") return;
      if (mode === "paused") await live.click();
      else await page.evaluate(() => (window as unknown as { setHistoryHidden(value: boolean): void }).setHistoryHidden(false));
      await expect.poll(() => reads.length).toBe(2);
      expect(new Set(reads).size).toBe(2);
    } finally { release(); }
  });
}

for (const mode of ["unmounted", "hidden", "paused"] as const) {
  test(`account annual history stops queued reads while ${mode}`, async ({ page }) => {
    const { release, reads } = await deferredHistory(page);
    try {
      await page.goto(path + "?activity_range=all");
      for (const kind of ["activity", "value-history"]) await expect.poll(() => reads.filter(row => row.kind === kind).length).toBe(2);
      const live = page.getByRole("switch", { name: "Live updates", exact: true });
      if (mode === "unmounted") {
        const balances = page.getByRole("tab", { name: "Balances", exact: true });
        if (await balances.isVisible()) await balances.click();
        else { await page.getByRole("button", { name: "More account sections", exact: true }).click(); await page.getByRole("menuitem", { name: "Balances", exact: true }).click(); }
        await expect(page.getByRole("region", { name: "Account history", exact: true })).toHaveCount(0);
      } else if (mode === "paused") await live.click();
      else await page.evaluate(() => (window as unknown as { setHistoryHidden(value: boolean): void }).setHistoryHidden(true));
      release();
      await page.waitForTimeout(350);
      expect(reads).toHaveLength(4);
      if (mode === "unmounted") return;
      if (mode === "paused") await live.click();
      else await page.evaluate(() => (window as unknown as { setHistoryHidden(value: boolean): void }).setHistoryHidden(false));
      for (const kind of ["activity", "value-history"]) await expect.poll(() => reads.filter(row => row.kind === kind).length).toBe(5);
      expect(new Set(reads.map(row => row.kind + ":" + row.from)).size).toBe(10);
    } finally { release(); }
  });
}
