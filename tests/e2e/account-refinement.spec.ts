import { expect, test } from "@playwright/test";
import { installScopedRowFixtures } from "./scoped-row-fixtures";

const account = "GBFJ5TMQINXXKN2CO3NFT2ESI4RZONHHBQ65CFWSWYUWUDSIPU6HWET2";
const root = "/accounts/" + account;

test("account secondary workspaces start at their selected section and keep charts in Activity", async ({ page }) => {
  await installScopedRowFixtures(page);
  await page.route(`**/api/horizon/accounts/${account}`, route => route.fulfill({ json: {
    account_id: account, sequence: "9007199254740993", subentry_count: 0, last_modified_ledger: 65361580,
    last_modified_time: "2026-11-07T23:25:42Z", balances: [{ asset_type: "native", balance: "100.0000001" }],
    thresholds: { low_threshold: 1, med_threshold: 1, high_threshold: 1 },
    flags: {}, signers: [{ key: account, weight: 1, type: "ed25519_public_key" }], data: {}, num_sponsored: 0, num_sponsoring: 0,
  } }));
  const historyReads: string[] = [];
  page.on("request", request => {
    const path = new URL(request.url()).pathname;
    if (path === `/api/horizon/accounts/${account}/activity` || path === `/api/horizon/accounts/${account}/value-history`) historyReads.push(request.url());
  });
  for (const [tab, label] of [["technical", "Configuration"], ["holdings", "Balances"], ["offers", "Offers"], ["data", "Account data"], ["raw", "Raw JSON"]]) {
    await page.goto(root + "?tab=" + tab + "&activity_range=30&activity_chart=bars");
    await expect(page.getByRole("region", { name: "Account address", exact: true })).toBeVisible();
    await expect(page.getByRole("region", { name: "Account snapshot", exact: true })).toBeVisible();
    await expect(page.getByRole("tab", { name: label, exact: true })).toHaveAttribute("aria-selected", "true");
    await expect(page.getByRole("region", { name: "Account history", exact: true })).toHaveCount(0);
    const nav = page.locator('[data-slot="account-section-nav"]');
    expect((await nav.boundingBox())!.y).toBeLessThan(page.viewportSize()!.height - 80);
    await page.waitForLoadState("networkidle");
  }
  expect(historyReads).toEqual([]);
  await page.getByRole("tab", { name: "Activity", exact: true }).click();
  await expect(page).not.toHaveURL(/tab=/);
  await expect(page).toHaveURL(/activity_range=30/);
  await expect(page.getByRole("region", { name: "Account history", exact: true })).toBeVisible();
  await expect(page.getByRole("region", { name: "Account activity charts", exact: true })).toBeVisible();
  await expect(page.getByRole("region", { name: "Account value over time", exact: true })).toBeVisible();
  await expect(page.getByRole("radio", { name: "30D account history", exact: true })).toHaveAttribute("aria-checked", "true");
  const nav = (await page.locator('[data-slot="account-section-nav"]').boundingBox())!;
  const charts = (await page.getByRole("region", { name: "Account history", exact: true }).boundingBox())!;
  expect(charts.y).toBeGreaterThanOrEqual(nav.y + nav.height);
  const balances = page.getByRole("tab", { name: "Balances", exact: true });
  if (await balances.isVisible()) await balances.click();
  else {
    await page.getByRole("button", { name: "More account sections", exact: true }).click();
    await page.getByRole("menuitem", { name: "Balances", exact: true }).click();
  }
  await expect(page.getByRole("region", { name: "Account history", exact: true })).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize()!.width);
});

test("short account screens keep section controls above quick navigation", async ({ page, baseURL }) => {
  await page.setViewportSize({ width: 390, height: 664 });
  await installScopedRowFixtures(page, { activityOrigin: baseURL });
  await page.goto(root + "?tab=technical");

  const snapshot = page.getByRole("region", { name: "Account snapshot", exact: true });
  for (const name of ["Account value", "XLM balance", "Trustlines", "Last activity"])
    await expect(snapshot.getByRole("article", { name, exact: true })).toBeVisible();
  const selected = page.getByRole("tab", { name: "Configuration", exact: true });
  const more = page.getByRole("button", { name: "More account sections", exact: true });
  const footer = page.getByRole("navigation", { name: "Quick navigation", exact: true });
  const clearance = async () => {
    const [button, bar] = await Promise.all([more.boundingBox(), footer.boundingBox()]);
    return bar!.y - (button!.y + button!.height);
  };
  await expect(selected).toHaveAttribute("aria-selected", "true");
  await expect.poll(clearance).toBeGreaterThan(0);
  const widgetOverflows = () => snapshot.locator('[data-slot="widget-surface"]:visible').evaluateAll(surfaces =>
    surfaces.map(surface => surface.scrollHeight - surface.clientHeight));
  expect(await widgetOverflows()).toEqual([0, 0, 0, 0]);
  const notes = snapshot.locator('[data-slot="widget-surface"] :is(p, dd).truncate:visible');
  await expect(notes).toHaveCount(4);
  const notesFit = () => notes.evaluateAll(elements => elements.every(element =>
    element.clientHeight >= Number.parseFloat(getComputedStyle(element).lineHeight)));
  await expect.poll(notesFit).toBe(true);

  const snapshotHeight = (await snapshot.boundingBox())!.height;
  await more.focus();
  await page.keyboard.press("Enter");
  await page.getByRole("menuitem", { name: "Raw JSON", exact: true }).press("Enter");
  const raw = page.getByRole("tab", { name: "Raw JSON", exact: true });
  await expect(raw).toHaveAttribute("aria-selected", "true");
  await expect(raw).toBeFocused();
  await expect(page).toHaveURL(/tab=raw/);

  await page.setViewportSize({ width: 360, height: 640 });
  await page.evaluate(() => window.scrollTo(0, 0));
  await expect.poll(clearance).toBeGreaterThan(0);
  await expect(raw).toBeInViewport();
  expect(await widgetOverflows()).toEqual([0, 0, 0, 0]);
  await expect.poll(notesFit).toBe(true);
  await page.setViewportSize({ width: 390, height: 844 });
  await expect.poll(async () => (await snapshot.boundingBox())!.height).toBeGreaterThan(snapshotHeight);
  await expect(raw).toBeFocused();
});

test("focusing a section scrolls it clear of mobile quick navigation", async ({ page, baseURL }) => {
  await page.setViewportSize({ width: 320, height: 664 });
  await installScopedRowFixtures(page, { activityOrigin: baseURL });
  await page.goto(root + "?tab=technical");

  const section = page.getByRole("tab", { name: "Configuration", exact: true });
  await expect(section).toHaveAttribute("aria-selected", "true");
  await section.evaluate(element => {
    const button = element.getBoundingClientRect();
    const bar = document.querySelector('[data-slot="tab-bar"]')!.getBoundingClientRect();
    window.scrollBy(0, button.y + button.height / 2 - bar.y - 12);
  });
  const aboveBar = () => section.evaluate(element => {
    const { x, y, width, height } = element.getBoundingClientRect();
    return element.contains(document.elementFromPoint(x + width / 2, y + height / 2));
  });
  expect(await aboveBar()).toBe(false);
  await section.focus();
  await expect(section).toBeFocused();
  await expect.poll(aboveBar).toBe(true);
});

test("sparse account payments use one local state and populated summaries remain usable", async ({ page }) => {
  await installScopedRowFixtures(page);
  await page.route(`**/api/horizon/accounts/${account}`, route => route.fulfill({ json: {
    account_id: account, sequence: "1", subentry_count: 0, last_modified_ledger: 65361580,
    balances: [{ asset_type: "native", balance: "100.0000001" }],
    thresholds: { low_threshold: 1, med_threshold: 1, high_threshold: 1 }, flags: {}, signers: [], data: {},
  } }));
  let state: "empty" | "sparse" | "loading" | "error" | "populated" = "empty";
  let release!: () => void;
  const pending = new Promise<void>(resolve => { release = resolve; });
  const counterparty = "GC7OR3GHBTAAWFNLBH52RPLSVKARSH24CAG2XON3H6YPGYLVAP64BUQ4";
  const rows = [true, false].map((incoming, index) => ({
    id: String(BigInt("281277472639975420") + BigInt(index)), paging_token: String(BigInt("281277472639975420") + BigInt(index)),
    type: "payment", type_i: 1, transaction_successful: true, asset_type: "native", amount: "1.0000001",
    source_account: incoming ? counterparty : account, from: incoming ? counterparty : account, to: incoming ? account : counterparty,
    transaction_hash: String(index + 1).padStart(64, "a"), created_at: "2026-11-07T23:25:42Z", _links: {},
  }));
  await page.route(`**/api/horizon/accounts/${account}/payments?**`, async route => {
    if (state === "loading") await pending;
    if (state === "error") await route.fulfill({ status: 503, json: { detail: "Payment history unavailable" } });
    else {
      const sparse = state === "sparse" && !new URL(route.request().url()).searchParams.has("cursor");
      const records = sparse ? [{ ...rows[0], id: "281277472639975499", paging_token: "281277472639975499", type: "invoke_host_function", type_i: 24 }] : state === "populated" || state === "sparse" ? rows : [];
      await route.fulfill({ json: { _embedded: { records }, has_more: sparse } });
    }
  });
  const payments = page.getByRole("region", { name: "Payment operations", exact: true });
  const chart = page.getByText("Recent payment activity", { exact: true });
  const counterparties = page.getByText("Observed counterparties", { exact: true });
  try {
    await page.goto(root + "?tab=payments");
    await expect(payments.getByText("No payments returned", { exact: true })).toBeVisible();
    await expect(chart).toHaveCount(0);
    await expect(counterparties).toHaveCount(0);
    await page.screenshot({ path: "/tmp/stellarchain-refinement/account/payments-empty-" + page.viewportSize()!.width + ".png" });
    state = "sparse";
    await page.reload();
    await expect(payments.getByText("No payments returned", { exact: true })).toBeVisible();
    await expect(chart).toHaveCount(0);
    await expect(counterparties).toHaveCount(0);
    await payments.getByRole("button", { name: "Load more payments", exact: true }).click();
    await expect(payments.locator('[data-slot="operation-activity-row"]')).toHaveCount(2);
    await expect(chart).toBeVisible();
    await expect(counterparties).toBeVisible();
    state = "loading";
    await page.reload();
    await expect(payments.getByRole("status", { name: "Loading records", exact: true })).toBeVisible();
    await expect(chart).toHaveCount(0);
    await expect(counterparties).toHaveCount(0);
    state = "empty";
    release();
    await expect(payments.getByText("No payments returned", { exact: true })).toBeVisible();
    state = "error";
    await page.reload();
    await expect(payments.getByText("Data unavailable", { exact: true })).toBeVisible();
    await expect(payments.getByText("No payments returned", { exact: true })).toHaveCount(0);
    await expect(chart).toHaveCount(0);
    state = "populated";
    await payments.getByRole("button", { name: "Try again", exact: true }).click();
    await expect(payments.locator('[data-slot="operation-activity-row"]')).toHaveCount(2);
    await expect(chart).toBeVisible();
    await expect(counterparties).toBeVisible();
    await page.screenshot({ path: "/tmp/stellarchain-refinement/account/payments-populated-" + page.viewportSize()!.width + ".png" });
    await page.goto(root + "?tab=payments&asset=NOTHING");
    await expect(payments.getByText("No matching payments", { exact: true })).toBeVisible();
    await expect(chart).toHaveCount(0);
    await expect(counterparties).toHaveCount(0);
    await payments.getByRole("button", { name: "Clear filters", exact: true }).click();
    await expect(payments.locator('[data-slot="operation-activity-row"]')).toHaveCount(2);
    await expect(chart).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize()!.width);
  } finally { release(); }
});

test("account payment cutoffs and chart buckets use UTC days", async ({ page }) => {
  await installScopedRowFixtures(page);
  await page.clock.setFixedTime(new Date("2026-11-03T12:00:00Z"));
  await page.route(`**/api/horizon/accounts/${account}`, route => route.fulfill({ json: {
    account_id: account, sequence: "1", subentry_count: 0, last_modified_ledger: 65361580,
    balances: [{ asset_type: "native", balance: "100.0000001" }],
    thresholds: { low_threshold: 1, med_threshold: 1, high_threshold: 1 }, flags: {}, signers: [], data: {},
  } }));
  const recipient = "GDUY7J7A33TQWOSOQGDO776GGLM3UQERL4J3SPT56F6YS4ID7MLDERI4";
  const dates = ["2026-11-02T02:15:00Z", "2026-11-01T23:30:00-02:00", "2026-11-02T00:30:00+02:00"];
  const records = dates.map((created_at, index) => {
    const id = (BigInt("281277472639975423") - BigInt(index)).toString();
    return { id, paging_token: id, created_at, type: "payment", type_i: 1,
      source_account: account, from: account, to: recipient, amount: "1.0000000", asset_type: "native",
      transaction_hash: String(index + 1).padStart(64, "a"), transaction_successful: true, _links: {} };
  });
  await page.route(`**/api/horizon/accounts/${account}/payments?**`, route =>
    route.fulfill({ json: { _embedded: { records }, has_more: false } }));

  await page.goto(root + "?tab=payments&since=2026-11-02");
  const payments = page.getByRole("region", { name: "Payment operations", exact: true });
  await expect(payments.locator('[data-slot="operation-activity-row"]')).toHaveCount(2);
  await expect(payments.locator(`[data-operation-id="${records[1].id}"]`)).toBeVisible();
  await expect(payments.locator(`[data-operation-id="${records[2].id}"]`)).toHaveCount(0);

  const chart = page.getByRole("article", { name: "Recent payment activity", exact: true });
  await chart.locator("svg.recharts-surface").focus();
  await page.keyboard.press("ArrowRight");
  const tooltip = chart.locator(".recharts-tooltip-wrapper").filter({ hasText: "2 Nov · UTC" });
  await expect(tooltip.getByText("2", { exact: true })).toBeVisible();
});
