import { expect, test } from "@playwright/test";
import { installScopedRowFixtures } from "./scoped-row-fixtures";

const id = "ffffe478b19c0d27c19fecdf36b6b60fefc563e1806109a58b86b4138abd085a";
const path = `/liquidity_pools/${id}`;
const assets = [
  "LIBRE:GAYCCWKECNGDRHYU3UTREBD2XLC3CUQN6FV22TKM4WCQER3IWR7TF5CY",
  "NFIUM:GD76B36XOOH432PICDIVEOD4RU7TEFJ5DZVA2C5MW5LKTSCARK45V3DB",
];
const now = "2026-11-29T12:00:00Z";

test("pool fee yield follows scoped coverage and keeps exact unpriced fees in each pool unit", async ({ page }) => {
  await installScopedRowFixtures(page);
  await page.clock.setFixedTime(new Date(now));
  await page.route(`**/api/horizon${path}`, route => route.fulfill({ json: {
    id, type: "constant_product", fee_bp: 30, total_trustlines: "1", total_shares: "10.0000000",
    reserves: assets.map(asset => ({ asset, amount: "100.0000000" })), last_modified_time: now,
  } }));

  const records = Array.from({ length: 30 }, (_, i) => {
    const timestamp = new Date(Date.UTC(2026, 9, 30 + i)).toISOString();
    const date = timestamp.slice(0, 10);
    return {
      date, timestamp, paging_token: date, complete: false, provisional: false,
      swaps: null, volume: null, fees: null, fees_usd: null, liquidity_usd: null,
    };
  });
  let observed: URL | undefined;
  let indexed = false;
  await page.route(`**/api/horizon${path}/statistics?**`, route => {
    observed = new URL(route.request().url());
    const self = new URL(observed.pathname.replace("/api/horizon", "") + observed.search, "https://pubnet.stellarchain.io");
    self.searchParams.set("granularity", "1d");
    const measured = records.map(row => ({
      ...row,
      complete: true,
      swaps: "1",
      fees: assets.map((asset, i) => ({ asset, amount: i === 0 ? "0.0000001" : "0.0000000" })),
      volume: assets.map(asset => ({ asset, amount: "1.0000000" })),
    }));
    return route.fulfill({ json: {
      from: "2026-10-30", to: "2026-11-28", network: "public", pool_id: id, liquidity_pool_id: id,
      resolution: "1d", granularity: "1d", order: "asc", as_of: now, has_more: false,
      coverage: { complete: indexed, reason: indexed ? null : "unindexed_pool_history", source: "measured_pool_trades_and_operations" },
      price_reference: { source: "none", quote: "USD", pricing_window: "daily_or_live_spot" },
      _links: { self: { href: self.href }, liquidity_pool: { href: `https://pubnet.stellarchain.io${path}` } },
      _embedded: { records: indexed ? measured : records },
    } });
  });

  await page.goto(`/liquidity-pools/${id}`);
  const fees = page.getByRole("article", { name: "Pool fees and yield" });
  await expect(fees.getByText("0 of 30 days confirmed", { exact: true })).toBeVisible();
  await expect(fees.getByText("Pool history is unindexed for this window.")).toBeVisible();
  await expect(fees.getByText("3.2%", { exact: true })).toHaveCount(0);
  expect([...observed!.searchParams.entries()]).toEqual([
    ["resolution", "1d"], ["from", "2026-10-30"], ["to", "2026-11-28"], ["limit", "30"], ["order", "asc"],
  ]);

  indexed = true;
  await page.getByRole("button", { name: "Refresh snapshot" }).click();
  await expect(fees.getByText("30 of 30 days confirmed", { exact: true })).toBeVisible();
  await expect(fees.getByText("30 swaps")).toBeVisible();
  await expect(fees.getByTitle(`0.0000030 ${assets[0]} in fees`)).toBeVisible();
  await expect(fees.getByTitle(`0.0000000 ${assets[1]} in fees`)).toBeVisible();
  await expect(fees.getByText("Yield unavailable", { exact: true })).toBeVisible();
});
