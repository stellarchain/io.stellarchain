import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { installScopedRowFixtures } from "./scoped-row-fixtures";

// Synthetic responses: the page's figures are asserted against known inputs.
const LEVELS = ["min", "mode", "p10", "p20", "p30", "p40", "p50", "p60", "p70", "p80", "p90", "p95", "p99", "max"];
const ladder = (fee: string, tail: Record<string, string> = {}) => ({ ...Object.fromEntries(LEVELS.map((level) => [level, fee])), ...tail });
const feeStats = {
  last_ledger: "65361580",
  last_ledger_base_fee: "100",
  ledger_capacity_usage: "0.45",
  fee_charged: ladder("100", { p90: "5056", p95: "8610", p99: "20011", max: "747340" }),
  max_fee: ladder("101", { min: "100", p30: "1000", p40: "11000", p50: "20001", p60: "21009", p70: "100000", p80: "250005", p90: "1000000", p95: "2000001", p99: "41000001", max: "77770000" }),
};
const root = {
  core_supported_protocol_version: 31,
  core_version: "stellar-core 30.0.0 (0e49751aa9ddf892302cca02cea7f3f5d97df9f1)",
  current_protocol_version: 30,
  history_elder_ledger: 3,
  history_latest_ledger: 65361580,
  horizon_version: "30.0.1-6f7cff3903be1df4fb980a12910a1313c5d7d8dd",
  network_passphrase: "Public Global Stellar Network ; September 2015",
  orion_history: { complete: true },
};
const day = (date: string, complete: boolean, fields: Record<string, string>) => ({ timestamp: `${date}T00:00:00Z`, complete, ...fields });
// The 25th is absent: a day the source did not report.
const ledgerDays = [
  day("2026-11-27", false, { capacity_utilization: "0.9000", peak_capacity: "0.9900" }),
  day("2026-11-26", true, { capacity_utilization: "0.2730", peak_capacity: "0.4640" }),
  day("2026-11-24", true, { capacity_utilization: "0.3372", peak_capacity: "0.5600" }),
];
const feeDays = [day("2026-11-27", false, { p50: "999", p90: "9999", p99: "99999" }), day("2026-11-26", true, { p50: "300", p90: "14899", p99: "77557" })];
const dailyObservedAt = new Date("2026-11-27T12:00:00Z");
interface Overrides {
  fees?: unknown;
  root?: unknown;
  rootStatus?: number;
  ledgerDays?: unknown[];
  feeDays?: unknown[];
}
async function network(page: Page, overrides: Overrides = {}) {
  await installScopedRowFixtures(page);
  const records = (rows: unknown[]) => ({ _embedded: { records: rows }, _links: {} });
  await page.route((url) => url.pathname === "/api/orion", (route) => route.fulfill({ status: overrides.rootStatus ?? 200, json: overrides.root ?? root }));
  await page.route("**/api/orion/fee_stats", (route) => route.fulfill({ json: overrides.fees ?? feeStats }));
  await page.route("**/api/orion/statistics/ledgers?**", (route) => route.fulfill({ json: records(overrides.ledgerDays ?? ledgerDays) }));
  await page.route("**/api/orion/statistics/fees?**", (route) => route.fulfill({ json: records(overrides.feeDays ?? feeDays) }));
}
const widget = (page: Page, name: string) => page.getByRole("article", { name, exact: true });

test("the fee market shows the published fees exactly, how contested inclusion is, and a fee to bid", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await network(page);
  await page.goto("/network");
  await expect(page.getByRole("heading", { level: 1, name: "Stellar network", exact: true })).toBeVisible();

  const market = widget(page, "Fee market");
  await expect(market).toContainText("Calm");
  await expect(market).toContainText("0.00001 XLM · base fee 100 · through ledger 65,361,580");
  await expect(market).toContainText("Recent ledgers used 45% of their limit; the median fee charged is the base fee of 100 stroops.");
  await expect(market.getByRole("row", { name: "p50 100 20,001", exact: true })).toBeVisible();
  await expect(market.getByRole("row", { name: "p90 5,056 1,000,000", exact: true })).toBeVisible();
  await expect(market.getByRole("row", { name: "p99 20,011 41,000,001", exact: true })).toBeVisible();
  await expect(market).toContainText("Charged from 100 to 747,340 · most common 100");

  // Each urgency is the higher of the base fee and its percentile of charged fees, and the rule is stated.
  const suggested = widget(page, "Suggested fee").locator("dl > div");
  await expect(suggested).toHaveText([/^Economy · p50\s*100\s*the base fee$/, /^Standard · p90\s*5,056\s*0\.0005056 XLM$/, /^Urgent · p99\s*20,011\s*0\.0020011 XLM$/]);
  await expect(widget(page, "Suggested fee")).toContainText("The higher of the base fee and the fee charged at that percentile in recent ledgers. A bid is a ceiling, not the charge.");
  expect(errors).toEqual([]);
});

test("full ledgers and a median above the base fee are stated as such", async ({ page }) => {
  await network(page, { fees: { ...feeStats, ledger_capacity_usage: "0.97" } });
  await page.goto("/network");
  const market = widget(page, "Fee market");
  await expect(market).toContainText("Ledgers full");
  await expect(market).toContainText("Recent ledgers used 97% of their limit. When ledgers are full, inclusion goes to the highest bids.");

  const above = ladder("100", { p50: "250", p60: "250", p70: "250", p80: "250", p90: "5056", p95: "8610", p99: "20011", max: "747340" });
  await page.route("**/api/orion/fee_stats", (route) => route.fulfill({ json: { ...feeStats, fee_charged: above } }));
  await page.reload();
  await expect(market).toContainText("Above base fee");
  await expect(market).toContainText("The median fee charged, 250 stroops, is above the base fee of 100. Recent ledgers used 45% of their limit.");
  await expect(widget(page, "Suggested fee").locator("dl > div").first()).toHaveText(/^Economy · p50\s*250\s*0\.000025 XLM$/);
});

test("malformed recent ledger capacity is unavailable while reported fees remain visible", async ({ page }) => {
  await network(page, { fees: { ...feeStats, ledger_capacity_usage: null } });
  await page.goto("/network");
  const capacity = widget(page, "Ledger capacity");
  await expect(capacity.getByText("base 100 stroops", { exact: true })).toBeVisible();
  await expect(capacity.getByText("Usage unavailable", { exact: true })).toBeVisible({ timeout: 3000 });
  await expect(widget(page, "Fee market")).toContainText("The median fee charged is the base fee of 100 stroops.");
});

test("reported zero recent ledger capacity remains zero", async ({ page }) => {
  await network(page, { fees: { ...feeStats, ledger_capacity_usage: "0" } });
  await page.goto("/network");
  const capacity = widget(page, "Ledger capacity");
  await expect(capacity.getByText("of the ledger limit used", { exact: true })).toBeVisible();
  await expect(capacity).toMatchAriaSnapshot(`
    - article "Ledger capacity":
      - text: 0 %
  `, { timeout: 3000 });
  await expect(widget(page, "Fee market")).toContainText("Recent ledgers used 0% of their limit");
});

test("reported recent ledger capacity above 100% fills the track and keeps the source value", async ({ page }) => {
  await network(page, { fees: { ...feeStats, ledger_capacity_usage: "1.2" } });
  await page.goto("/network");
  const capacity = widget(page, "Ledger capacity");
  await expect(capacity).toMatchAriaSnapshot(`
    - article "Ledger capacity":
      - text: 1 2 0 %
  `, { timeout: 3000 });
  await expect(widget(page, "Fee market")).toContainText("Recent ledgers used 120% of their limit");

  await page.goto("/ledgers");
  const track = page.getByRole("progressbar", { name: "Ledger capacity used", exact: true });
  await expect(track).toHaveAttribute("aria-valuenow", "100");
  await expect(track).toHaveAttribute("aria-valuetext", "120.0% averaged over the last 5 ledgers");
});

test("fee percentiles the network did not publish read as unavailable, never as zero", async ({ page }) => {
  await network(page, { fees: { last_ledger: "65361580", last_ledger_base_fee: "100", ledger_capacity_usage: "0.45", fee_charged: { p50: "100" } } });
  await page.goto("/network");
  const market = widget(page, "Fee market");
  await expect(market).toContainText("The network did not report its fee percentiles.");
  await expect(market).toContainText("Fee statistics unavailable");
  await expect(market.getByRole("row")).toHaveCount(0);
  // Capacity alone is still a published fact.
  await expect(market).toContainText("Recent ledgers used 45% of their limit.");
  await expect(widget(page, "Suggested fee").locator("dl > div")).toHaveText([/^Economy · p50\s*—\s*Unavailable$/, /^Standard · p90\s*—\s*Unavailable$/, /^Urgent · p99\s*—\s*Unavailable$/]);
});

test("protocol, software and network identity come from the API's root document and the latest ledger", async ({ page }) => {
  await network(page);
  await page.goto("/network");
  const software = widget(page, "Node software");
  await expect(software).toContainText("30.0.0");
  await expect(software).toContainText("Ready for 31");
  await expect(software.getByRole("definition")).toHaveText(["up to 31", "30.0.1", "0e49751aa9"]);

  const identity = widget(page, "Network identity");
  await expect(identity).toContainText("Mainnet");
  await expect(identity.locator("code")).toHaveText("Public Global Stellar Network ; September 2015");
  await expect(identity.getByRole("button", { name: "Copy network passphrase", exact: true })).toBeVisible();
  await expect(identity.getByRole("definition")).toHaveText(["ledger 3", "Complete to the latest ledger"]);

  // The fixture ledger: protocol 23, base fee 100 stroops, reserve 0.5 XLM, a set limit of 1,000.
  await expect(widget(page, "Network parameters").getByRole("definition")).toHaveText(["100 stroops", "0.5 XLM", "1,000"]);
});

test("network identity copies the exact published passphrase and labels only exact Mainnet evidence", async ({ page }) => {
  const passphrase = `${root.network_passphrase} `;
  await page.addInitScript(() => {
    let copied = "";
    Object.defineProperty(navigator, "clipboard", { value: {
      writeText: async (value: string) => { copied = value; },
      readText: async () => copied,
    } });
  });
  await network(page, { root: { ...root, network_passphrase: passphrase } });
  await page.goto("/network");
  const identity = widget(page, "Network identity");
  await identity.getByRole("button", { name: "Copy network passphrase", exact: true }).click();
  await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe(passphrase);
  expect(await identity.locator("code").textContent()).toBe(passphrase);
  await expect(identity).not.toContainText("Mainnet");
  await expect(identity.getByRole("definition")).toHaveText(["ledger 3", "Complete to the latest ledger"]);
});

test("a root document that cannot be read leaves its facts blank instead of guessing", async ({ page }) => {
  await network(page, { rootStatus: 500, root: { detail: "unavailable" } });
  await page.goto("/network");
  await expect(widget(page, "Node software").getByRole("definition")).toHaveText(["—", "—", "—"]);
  const identity = widget(page, "Network identity");
  await expect(identity.getByRole("definition")).toHaveText(["—", "—"]);
  await expect(identity).not.toContainText("Mainnet");
  await expect(identity.locator("code")).toHaveCount(0);
  // The fee market does not depend on it.
  await expect(widget(page, "Fee market")).toContainText("Calm");
});

test("daily capacity and fees show the newest completed UTC day and keep unreported days as gaps", async ({ page }) => {
  await page.clock.install({ time: dailyObservedAt });
  await network(page);
  await page.goto("/network");
  const capacity = widget(page, "Ledger capacity by day");
  await expect(capacity).toContainText("26 Nov · completed UTC days");
  await expect(capacity).toContainText("fullest ledger 46%");
  // The day in progress (90%) is not counted; of thirty days ending the 26th, two were reported.
  await expect(capacity).toContainText("2 of 30 days reported");
  await expect(capacity.getByRole("img", { name: "Daily ledger capacity for 2 of 30 days ending 26 Nov", exact: true })).toBeVisible();
  await expect(capacity.getByRole("link", { name: "Open capacity analytics", exact: true })).toHaveAttribute("href", "/analytics/ledgers/capacity-utilization");

  const fees = widget(page, "Fees by day");
  await expect(fees).toContainText("300");
  await expect(fees).toContainText("p90 14,899 · p99 77,557");
  await expect(fees).toContainText("1 of 30 days reported");
  await expect(fees).not.toContainText("999");
  await expect(fees.getByRole("link", { name: "Open fee analytics", exact: true })).toHaveAttribute("href", "/analytics/fees/p50");
});

test("impossible daily measurements leave the valid network charts available", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.clock.install({ time: dailyObservedAt });
  await network(page, {
    ledgerDays: [day("2026-13-01", true, { capacity_utilization: "0.95" }), ...ledgerDays],
    feeDays: [day("2026-11-31", true, { p50: "9999" }), ...feeDays],
  });
  await page.goto("/network");
  await expect(widget(page, "Ledger capacity by day")).toContainText("26 Nov · completed UTC days", { timeout: 5000 });
  await expect(widget(page, "Fees by day")).toContainText("p90 14,899 · p99 77,557");
  await expect(widget(page, "Fees by day")).toContainText("1 of 30 days reported");
  expect(errors).toEqual([]);
});

test("current and future days cannot displace completed daily Network evidence", async ({ page }) => {
  await page.clock.install({ time: dailyObservedAt });
  await network(page, {
    ledgerDays: [
      day("2030-01-02", true, { capacity_utilization: "0.98", peak_capacity: "0.98" }),
      day("2026-11-27", true, { capacity_utilization: "0.99", peak_capacity: "0.99" }),
      ...ledgerDays.slice(1),
    ],
    feeDays: [
      day("2030-01-02", true, { p50: "8999" }),
      day("2026-11-27", true, { p50: "9999" }),
      ...feeDays.slice(1),
    ],
  });
  await page.goto("/network");
  const capacity = widget(page, "Ledger capacity by day"), fees = widget(page, "Fees by day");
  await expect(capacity.getByRole("img", { name: "Daily ledger capacity for 2 of 30 days ending 26 Nov", exact: true })).toBeVisible({ timeout: 5000 });
  await expect(capacity).toContainText("fullest ledger 46%");
  await expect(fees.getByRole("img", { name: "Daily fee percentiles for 1 of 30 days ending 26 Nov, in stroops on a log scale", exact: true })).toBeVisible();
  await expect(fees).toContainText("p90 14,899 · p99 77,557");
});

test("the validators widget states the configured validators, opens their page, and names no leader without a header", async ({ page }) => {
  await network(page);
  await page.goto("/network");
  const validators = widget(page, "Validators");
  await expect(validators).toContainText("30validators");
  await expect(validators).toContainText("10 organisations");
  // The fixture ledger carries no header, so nobody is named as its leader.
  await expect(validators).toContainText("Ledger headers unavailable");
  await expect(validators).not.toContainText("Latest:");
  await expect(validators.getByRole("link", { name: "Open validators", exact: true })).toHaveAttribute("href", "/validators");
});

test("Soroban settings match the active preview catalogue", async ({ page }) => {
  const catalogue = readFileSync(join(process.cwd(), "src/lib/preview/README.md"), "utf8");
  // A retired requirement may still be referenced in the catalogue's prose.
  const sorobanPreview = /^\| R-NET-5 \|/m.test(catalogue);
  const settingsRequests: [method: string, query: string][] = [];
  await network(page);
  await page.route((url) => url.pathname === "/api/orion/network/soroban_settings", (route) => {
    const request = route.request();
    settingsRequests.push([request.method(), new URL(request.url()).search]);
    return route.fulfill({ status: 503, json: { detail: "Unavailable" } });
  });
  await page.goto("/network");
  await expect(page.locator("[data-preview]")).toHaveCount(sorobanPreview ? 1 : 0);
  await expect(page.getByRole("region", { name: "Network now", exact: true }).locator("[data-preview]")).toHaveCount(0);
  const settings = page.getByRole("region", { name: "Soroban settings", exact: true });
  await expect(settings.getByRole("article")).toHaveCount(1);
  const limits = settings.getByRole("article", { name: sorobanPreview ? "Soroban limits (preview, sample data)" : "Soroban limits", exact: true });
  await expect(limits).toBeVisible();
  const sampleWarning = page.getByText("Every figure below is a sample.");
  if (sorobanPreview) {
    await expect(limits.locator('[data-preview="R-NET-5"]')).toBeVisible();
    await expect(sampleWarning).toBeVisible();
    // Wait for a client-fetched neighbor to settle before checking for hidden reads.
    await expect(widget(page, "Fee market")).toContainText("Calm");
    expect(settingsRequests).toEqual([]);
  } else {
    await expect(limits.getByText("Soroban settings unavailable.", { exact: true })).toBeVisible();
    await expect(sampleWarning).toHaveCount(0);
    expect(settingsRequests).toEqual([["GET", ""]]);
  }
});

test("the page fits its viewport and its boards have no empty cells, down to a 320px phone", async ({ page }) => {
  await network(page);
  for (const width of [page.viewportSize()!.width, 320]) {
    await page.setViewportSize({ width, height: page.viewportSize()!.height });
    await page.goto("/network");
    await expect(widget(page, "Validators")).toContainText("10 organisations");
    await expect(widget(page, "Fee market")).toContainText("Calm");
    const layout = await page.evaluate(() => {
      const GAP = 16;
      const holes = [...document.querySelectorAll<HTMLElement>("#explorer-main .bento")].map((board) => {
        const columns = getComputedStyle(board).gridTemplateColumns.split(" ").length;
        const frame = board.getBoundingClientRect();
        const cell = ((frame.width - (columns - 1) * GAP) / columns + GAP) * (196 + GAP);
        const covered = [...board.children].reduce((sum, item) => {
          const box = item.getBoundingClientRect();
          return sum + (box.width + GAP) * (box.height + GAP);
        }, 0);
        return Math.round(((frame.width + GAP) * (frame.height + GAP) - covered) / cell);
      });
      return { holes, overflow: document.documentElement.scrollWidth - window.innerWidth };
    });
    expect(layout.overflow, `sideways overflow at ${width}px`).toBeLessThanOrEqual(0);
    expect(layout.holes, `empty cells at ${width}px`).toEqual([0, 0]);
  }
});

test("the page's title and opening are in the server's response", async ({ request }) => {
  const html = await (await request.get("/network")).text();
  expect(html).toContain("<title>Stellar network — StellarChain</title>");
  expect(html).toMatch(/<h1[^>]*>Stellar network<\/h1>/);
  expect(html).toContain("Soroban settings");
});

test("daily fee history keeps its capture time across a cached midnight navigation", async ({ page }) => {
  const before = new Date("2026-11-27T23:59:55Z");
  const after = new Date("2026-11-28T00:00:05Z");
  await page.clock.setFixedTime(before);
  await network(page);
  let requests = 0;
  await page.route("**/api/orion/statistics/fees?**", route => {
    requests++;
    return route.fulfill({ json: { _embedded: { records: [
      day("2026-11-27", true, { p50: "9999" }),
      feeDays[1],
    ] } } });
  });

  const fees = widget(page, "Fees by day");
  // The transactions overview reads the history before midnight; the network page shows that read
  // again after midnight, in the same document, without reading it again.
  await page.goto("/transactions?view=overview");
  await expect(fees).toContainText("26 Nov · completed UTC days");
  await expect(fees.getByText("300", { exact: true })).toBeVisible();
  const initialDocument = await page.evaluate(() => performance.timeOrigin);

  await page.clock.setFixedTime(after);
  await page.locator('a[href="/network"]:visible').first().click();
  await expect(page).toHaveURL(/\/network$/);
  await expect(fees).toContainText("26 Nov · completed UTC days", { timeout: 5000 });
  await expect(fees.getByText("300", { exact: true })).toBeVisible();
  expect(await page.evaluate(() => performance.timeOrigin)).toBe(initialDocument);
  expect(requests).toBe(1);

  await page.reload();
  await expect(fees).toContainText("27 Nov · completed UTC days");
  await expect(fees.getByText("9,999", { exact: true })).toBeVisible();
  expect(requests).toBe(2);
});

test("daily fee history keeps the relay capture time on the first browser read", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-11-28T00:00:05Z"));
  await network(page);
  await page.route("**/api/orion/statistics/fees?**", route => route.fulfill({
    headers: { "x-orion-read-started-at": String(Date.parse("2026-11-27T23:59:55Z")) },
    json: { _embedded: { records: [day("2026-11-27", true, { p50: "9999" }), feeDays[1]] } },
  }));

  await page.goto("/network");
  const fees = widget(page, "Fees by day");
  await expect(fees).toContainText("26 Nov · completed UTC days", { timeout: 5000 });
  await expect(fees.getByText("300", { exact: true })).toBeVisible();
});

test("conflicting Network days keep neighboring observations and leave a gap", async ({ page }) => {
  await page.clock.setFixedTime(dailyObservedAt);
  await network(page, {
    ledgerDays: [
      ledgerDays[1],
      day("2026-11-26", true, { capacity_utilization: "0.99", peak_capacity: "0.99" }),
      ledgerDays[2],
    ],
    feeDays: [
      feeDays[1],
      day("2026-11-26", true, { p50: "9999" }),
      day("2026-11-25", true, { p50: "200" }),
    ],
  });
  await page.goto("/network");
  const capacity = widget(page, "Ledger capacity by day"), fees = widget(page, "Fees by day");
  await expect(capacity.getByRole("img", { name: "Daily ledger capacity for 1 of 30 days ending 26 Nov", exact: true })).toBeVisible({ timeout: 5000 });
  await expect(capacity).toContainText("Fullest ledger unavailable");
  await expect(fees.getByRole("img", { name: "Daily fee percentiles for 1 of 30 days ending 26 Nov, in stroops on a log scale", exact: true })).toBeVisible();
  await expect(fees).not.toContainText("9,999");
});

test("daily charts omit values contradicted within one observation", async ({ page }) => {
  await page.clock.setFixedTime(dailyObservedAt);
  await network(page, {
    ledgerDays: [
      day("2026-11-26", true, { capacity_utilization: "0.8", peak_capacity: "0.2" }),
      day("2026-11-25", true, { peak_capacity: "0.31" }),
      ledgerDays[2],
    ],
    feeDays: [
      day("2026-11-26", true, { p50: "900", p90: "300", p99: "1200" }),
      day("2026-11-25", true, { p50: "250", p90: "850" }),
    ],
  });

  await page.goto("/network");
  const capacity = widget(page, "Ledger capacity by day"), fees = widget(page, "Fees by day");
  await expect(capacity).toContainText("Fullest ledger unavailable", { timeout: 5000 });
  await expect(capacity.getByRole("img", { name: "Daily ledger capacity for 2 of 30 days ending 26 Nov", exact: true })).toBeVisible();
  await expect(fees.getByRole("img", { name: "Daily fee percentiles for 2 of 30 days ending 26 Nov, in stroops on a log scale", exact: true })).toBeVisible();
  await expect(fees).toContainText("p99 1,200");
  await expect(fees.getByText("900", { exact: true })).toHaveCount(0);
  await expect(fees).not.toContainText("p90 300");
});
