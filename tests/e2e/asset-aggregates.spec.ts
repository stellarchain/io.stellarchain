import { expect, test } from "@playwright/test";
import { installScopedRowFixtures } from "./scoped-row-fixtures";

const issuer = "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN";
const asset = `USDC:${issuer}`;
const assetPage = `/assets/${encodeURIComponent(asset)}`;
const relay = `**/api/horizon/assets/USDC-${issuer}`;
const snapshot = { id: "65728063", through_ledger: "65728063", closed_at: "2026-11-29T08:00:00Z" };
const distribution = {
  network: "public", asset, snapshot, as_of_ledger: snapshot.through_ledger,
  coverage: { complete: true, source: "holder_checkpoint", through_ledger: snapshot.through_ledger },
  positive_holders: { accounts: "1", contracts: "0", amount: "9007199254740993.0000001", amount_atomic: "90071992547409930000001" },
  buckets: [
    { min_atomic: "0", max_atomic: "0", label: "0", holders: "3", amount: "0", amount_atomic: "0" },
    { min_atomic: "1", max_atomic: null, label: "Positive", holders: "1", amount: "9007199254740993.0000001", amount_atomic: "90071992547409930000001" },
  ],
  top: [{ top_n: "1", measured_holders: "1", complete: true, amount: "9007199254740993.0000001", amount_atomic: "90071992547409930000001", pct_of_positive_balances: "100" }],
};

test.beforeEach(async ({ page }) => {
  await installScopedRowFixtures(page);
  await page.clock.install({ time: new Date("2026-11-29T08:00:00Z") });
  await page.route("**/api/horizon/assets?**", route => route.fulfill({
    json: { _embedded: { records: [{ asset_code: "USDC", asset_issuer: issuer }] } },
  }));
});

test("asset holders show the complete distribution and its positive-balance denominator", async ({ page }) => {
  await page.route(`${relay}/holders/distribution`, route => route.fulfill({ json: distribution }));
  await page.goto(`${assetPage}/holders`);
  const widget = page.getByRole("article", { name: "USDC holder distribution", exact: true });
  await expect(widget).toContainText("65,728,063");
  await expect(widget).toContainText("100% of positive balances");
  const ranges = widget.getByRole("slider", { name: "Holder balance range" });
  await ranges.press("End");
  await expect(ranges).toHaveAttribute("aria-valuetext", /9,007,199,254,740,993\.0000001 USDC/);
  await ranges.press("Home");
  await expect(ranges).toHaveAttribute("aria-valuetext", /3 zero-balance entries.*0 USDC/);
  await expect(widget.locator("[data-preview]")).toHaveCount(0);
});

test("holder concentration follows exact balances while the table can sort either way", async ({ page }) => {
  await page.route(`${relay}/holders?**`, route => route.fulfill({ json: {
    asset_key: asset,
    coverage: { complete: false },
    _embedded: { records: [
      { account_id: "GBFJ5TMQINXXKN2CO3NFT2ESI4RZONHHBQ65CFWSWYUWUDSIPU6HWET2", rank: 1, balance: "30.0000000" },
      { account_id: "GDUY7J7A33TQWOSOQGDO776GGLM3UQERL4J3SPT56F6YS4ID7MLDERI4", rank: 2, balance: "70.0000000" },
    ] },
  } }));
  await page.goto(`${assetPage}/holders`);
  const tiers = page.getByRole("list", { name: "Share of loaded balances by tier", exact: true });
  const table = page.getByRole("table", { name: "USDC holder balances", exact: true });
  const rows = table.locator('[data-slot="asset-holder-row"]');
  await expect(rows.first().locator('[data-slot="holder-exact-balance"]')).toHaveText("70.0000000");
  await expect(tiers.getByRole("listitem").first()).toHaveText(/Top 1\s*70\.0%/);
  const sort = table.getByRole("button", { name: /Sort loaded holders by balance/ });
  await sort.press("Enter");
  await expect(rows.first().locator('[data-slot="holder-exact-balance"]')).toHaveText("30.0000000");
  await expect(tiers.getByRole("listitem").first()).toHaveText(/Top 1\s*70\.0%/);
});

test("holder distribution rejects contradictory counts and can recover from a partial observation", async ({ page }) => {
  let phase: "contradictory" | "partial" | "complete" = "contradictory";
  let reads = 0;
  await page.route(`${relay}/holders/distribution`, route => {
    reads++;
    const positive = distribution.buckets[1];
    const json = phase === "contradictory" ? { ...distribution, buckets: [...distribution.buckets.slice(0, 1), { ...positive, holders: "99" }] }
      : phase === "partial" ? {
        ...distribution,
        coverage: { ...distribution.coverage, complete: false },
        positive_holders: { ...distribution.positive_holders, accounts: "99" },
        buckets: [{ ...positive, min_atomic: "0", label: "Observed" }],
      } : distribution;
    return route.fulfill({ json });
  });
  await page.goto(`${assetPage}/holders`);
  const widget = page.getByRole("article", { name: "USDC holder distribution", exact: true });
  const range = widget.getByRole("slider", { name: "Holder balance range" });
  await expect(widget.getByText("The holder distribution snapshot could not be verified.", { exact: true })).toBeVisible({ timeout: 5000 });
  await expect(range).toHaveCount(0);
  await expect(widget.getByText(/Largest holder/)).toHaveCount(0);

  phase = "partial";
  const refresh = widget.getByRole("button", { name: "Refresh holder distribution", exact: true });
  await refresh.focus();
  await page.keyboard.press("Enter");
  await expect(widget.getByText(/partial Orion coverage/i)).toBeVisible();
  await expect(range).toHaveAttribute("aria-valuetext", /1 entry.*9,007,199,254,740,993\.0000001 USDC/);
  await expect(widget.getByText(/Largest holder/)).toHaveCount(0);

  phase = "complete";
  await refresh.click();
  await expect(widget).toContainText("100% of positive balances");
  expect(reads).toBe(3);
});

test("holder distribution verifies the largest holder against occupied buckets and retries", async ({ page }) => {
  let corrected = false;
  let reads = 0;
  await page.route(`${relay}/holders/distribution`, route => {
    reads++;
    return route.fulfill({ json: {
      ...distribution,
      positive_holders: { accounts: "2", contracts: "0", amount: "0.0000400", amount_atomic: "400" },
      buckets: [
        { min_atomic: "1", max_atomic: "199", label: "Smaller", holders: "1", amount: "0.0000100", amount_atomic: "100" },
        { min_atomic: "200", max_atomic: null, label: "Larger", holders: "1", amount: "0.0000300", amount_atomic: "300" },
      ],
      top: [{
        ...distribution.top[0],
        amount: corrected ? "0.0000300" : "0.0000100",
        amount_atomic: corrected ? "300" : "100",
        pct_of_positive_balances: corrected ? "75" : "25",
      }],
    } });
  });

  await page.goto(`${assetPage}/holders`);
  const widget = page.getByRole("article", { name: "USDC holder distribution", exact: true });
  const range = widget.getByRole("slider", { name: "Holder balance range" });
  const error = widget.getByText("The holder distribution snapshot could not be verified.", { exact: true });
  await expect(error).toBeVisible({ timeout: 5000 });
  await expect(range).toHaveCount(0);
  await expect(widget.getByText(/Largest holder/)).toHaveCount(0);

  corrected = true;
  await widget.getByRole("button", { name: "Refresh holder distribution", exact: true }).click();
  await expect(widget.getByText("Largest holder · 75% of positive balances", { exact: true })).toBeVisible();
  await expect(error).toHaveCount(0);
  await range.press("End");
  await expect(range).toHaveAttribute("aria-valuetext", /1 holder.*0\.0000300 USDC held/);
  expect(reads).toBe(2);
});

test("asset transfer history distinguishes covered zeroes, provisional days and gaps", async ({ page }) => {
  await page.route(`${relay}/statistics/transfers?**`, route => {
    const query = new URL(route.request().url()).searchParams;
    expect(query.get("from")).toBe("2026-10-30");
    expect(query.get("to")).toBe("2026-11-28");
    expect(query.get("interval")).toBe("day");
    return route.fulfill({
      json: {
        network: "public", asset, snapshot, interval: "day",
        from: "2026-10-30T00:00:00Z", to: "2026-11-29T00:00:00Z",
        coverage: { complete: true, source: "asset_transfer_segment_archive", missing_ranges: [{ from_ledger: 65706000, to_ledger: 65707000 }] },
        _embedded: { records: [
          { start: "2026-11-25T00:00:00Z", complete: true, provisional: false, transfers: "0", amount: "0", senders: null, recipients: null },
          { start: "2026-11-26T00:00:00Z", complete: true, provisional: false, transfers: "9007199254740993", amount: "90.0000001", senders: null, recipients: null },
          { start: "2026-11-27T00:00:00Z", complete: false, provisional: true, transfers: "99", amount: null, senders: null, recipients: null },
        ] },
      },
    });
  });
  await page.goto(`${assetPage}/transfers`);
  const widget = page.getByRole("article", { name: "USDC daily transfer activity", exact: true });
  await expect(widget).toContainText("2 of 30 UTC days covered · partial Orion coverage");
  await expect(widget).toContainText("9,007,199,254,740,993");
  const days = widget.getByRole("slider", { name: "Transfer day" });
  await days.press("End");
  await expect(days).toHaveAttribute("aria-valuetext", /coverage unavailable/i);
  await days.press("ArrowLeft");
  await expect(days).toHaveAttribute("aria-valuetext", /provisional/i);
  await days.press("ArrowLeft");
  await expect(days).toHaveAttribute("aria-valuetext", /9,007,199,254,740,993 transfers.*90\.0000001 USDC/);
  await days.press("ArrowLeft");
  await expect(days).toHaveAttribute("aria-valuetext", /0 transfers/);
  await expect(widget.locator("[data-preview]")).toHaveCount(0);
});
