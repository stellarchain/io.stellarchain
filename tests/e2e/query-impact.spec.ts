import { expect, test, type Page } from "@playwright/test";
import { installScopedRowFixtures, scopedRowIds } from "./scoped-row-fixtures";

const mainnet = "https://stellarchain.io";
const ledgerPage = `/ledgers/${scopedRowIds.ledger}`;
const ledgerRead = (url: URL) => url.origin === mainnet && url.pathname === `/api/orion${ledgerPage}`;
const unavailable = { status: 503, json: { detail: "private-query-impact-fixture" } };

test.skip(!process.env.PLAYWRIGHT_OUTAGE_PROXY ||
  (process.env.NEXT_PUBLIC_EXPLORER_NETWORK ?? "mainnet") !== "mainnet" ||
  (process.env.SITE_URL?.trim() || process.env.NEXT_PUBLIC_EXPLORER_MAINNET_URL?.trim()) !== mainnet,
  "Run the provider-outage suite against a Mainnet production build configured for https://stellarchain.io.");

async function observeImpact(page: Page, baseURL?: string) {
  const loopback = new URL(baseURL ?? "http://127.0.0.1:3042");
  if (loopback.protocol !== "http:" || loopback.hostname !== "127.0.0.1") {
    throw Error("Use the loopback provider-outage server for query impact tests.");
  }
  const reports: Record<string, string>[] = [];
  await page.context().route(() => true, route => route.abort());
  await page.context().route(url => url.origin === mainnet, async route => {
    const source = new URL(route.request().url());
    if (source.pathname === "/api/telemetry/browser") {
      reports.push(...route.request().postDataJSON().reports);
      return route.fulfill({ status: 204 });
    }
    const target = new URL(loopback);
    target.pathname = source.pathname;
    target.search = source.search;
    const response = await route.fetch({ url: target.href, maxRedirects: 0 });
    return route.fulfill({ response });
  });
  await installScopedRowFixtures(page);
  await page.clock.install();
  return {
    reports,
    impact: () => reports.filter(report => report.name === "query_impact"),
  };
}

test("query telemetry distinguishes blocked, recovered and retained-data failures", async ({ page, baseURL }) => {
  const { impact, reports } = await observeImpact(page, baseURL);
  let fail = true;
  await page.route(ledgerRead, route => fail ? route.fulfill(unavailable) : route.fallback());
  await page.goto(`${mainnet}${ledgerPage}?private=private-query-parameter`);

  const error = page.getByText("Data unavailable", { exact: true });
  const heading = page.getByRole("heading", { name: /^Ledger [\d,]+$/ });
  const retry = page.getByRole("button", { name: "Try again", exact: true });
  await expect(error).toBeVisible();
  await expect.poll(impact).toEqual([expect.objectContaining({
    state: "blocked", page: `${mainnet}/ledgers`, resource: "ledgers", http_status: "503",
  })]);

  await page.clock.runFor(3_000);
  fail = false;
  await retry.click();
  await expect(heading).toBeVisible();
  await expect(error).toHaveCount(0);
  await expect.poll(() => impact().map(report => report.state)).toEqual(["blocked", "recovered"]);
  expect(Number(impact()[1].duration_ms)).toBeGreaterThanOrEqual(3_000);

  fail = true;
  await page.clock.fastForward(61_000);
  await expect(error).toBeVisible();
  await expect(heading).toBeVisible();
  await expect.poll(impact).toEqual([
    expect.objectContaining({ state: "blocked" }),
    expect.objectContaining({ state: "recovered", resource: "ledgers" }),
    expect.objectContaining({ state: "stale", resource: "ledgers", http_status: "503" }),
  ]);

  fail = false;
  await retry.click();
  await expect(error).toHaveCount(0);
  await expect.poll(() => impact().map(report => report.state)).toEqual(["blocked", "recovered", "stale", "recovered"]);
  const wire = JSON.stringify(reports);
  for (const privateValue of [String(scopedRowIds.ledger), "private-query-impact-fixture", "private-query-parameter"]) {
    expect(wire).not.toContain(privateValue);
  }
});

test("an ordinary missing record stays silent before a successful slow read", async ({ page, baseURL }) => {
  const { impact } = await observeImpact(page, baseURL);
  let missing = true;
  let release = () => {};
  const delayed = new Promise<void>(resolve => { release = resolve; });
  await page.route(ledgerRead, async route => {
    if (missing) return route.fulfill({ status: 404, json: { detail: "Expected record absence" } });
    await delayed;
    return route.fallback();
  });
  await page.goto(`${mainnet}${ledgerPage}`);
  await expect(page.getByText("Record not found", { exact: true })).toBeVisible();
  await page.clock.runFor(500);
  expect(impact()).toEqual([]);

  missing = false;
  const request = page.waitForRequest(candidate => ledgerRead(new URL(candidate.url())));
  await page.getByRole("button", { name: "Try again", exact: true }).click();
  await request;
  await page.clock.runFor(2_600);
  release();
  await expect(page.getByRole("heading", { name: /^Ledger [\d,]+$/ })).toBeVisible();
  await expect.poll(impact).toEqual([expect.objectContaining({
    state: "slow", page: `${mainnet}/ledgers`, resource: "ledgers", duration_ms: expect.any(String),
  })]);
  expect(Number(impact()[0].duration_ms)).toBeGreaterThanOrEqual(2_500);
});

test("a composite query remains outside query impact telemetry", async ({ page, baseURL }) => {
  const { impact, reports } = await observeImpact(page, baseURL);
  await page.route(url => url.origin === mainnet && url.pathname === "/api/orion/claimable_balances" &&
    url.searchParams.get("limit") === "200", route => route.fulfill(unavailable));
  await page.goto(`${mainnet}/claimable-balances?view=overview`);
  await expect(page.getByText("Data unavailable", { exact: true })).toBeVisible();
  await expect.poll(() => reports).toContainEqual(expect.objectContaining({
    name: "orion_read_failed", resource: "claimable_balances", http_status: "503",
  }));
  expect(impact()).toEqual([]);
});
