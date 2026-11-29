import { expect, test } from "@playwright/test";
import axe from "axe-core";
import { installScopedRowFixtures } from "./scoped-row-fixtures";

const sponsor = "GBFJ5TMQINXXKN2CO3NFT2ESI4RZONHHBQ65CFWSWYUWUDSIPU6HWET2";
const claimant = "GDUY7J7A33TQWOSOQGDO776GGLM3UQERL4J3SPT56F6YS4ID7MLDERI4";
const balances = [
  {
    id: "00000000" + "1".repeat(64), paging_token: "2", asset: "native", amount: "12.0000001",
    sponsor, last_modified_ledger: 65361580, last_modified_time: "2026-11-07T23:25:42Z",
    claimants: [{ destination: claimant, predicate: { unconditional: true } }],
  },
  {
    id: "00000000" + "2".repeat(64), paging_token: "1", asset: "native", amount: "7.0000000",
    sponsor, last_modified_ledger: 65361579, last_modified_time: "2020-01-01T00:00:00Z",
    claimants: [{ destination: claimant, predicate: { abs_before: "2021-01-01T00:00:00Z" } }],
  },
];

test("claimable balances default to Overview and only read the active view", async ({ page }) => {
  await installScopedRowFixtures(page);
  const requests: number[] = [];
  await page.route("**/api/horizon/claimable_balances?**", async route => {
    requests.push(Number(new URL(route.request().url()).searchParams.get("limit")));
    await route.fulfill({ json: { _embedded: { records: balances } } });
  });
  await page.clock.install();
  await page.goto("/claimable-balances");
  const main = page.getByRole("main");
  await expect(main.getByRole("tab", { name: "Overview", exact: true })).toHaveAttribute("aria-selected", "true", { timeout: 3000 });
  await expect(main.getByText("Sampled balances", { exact: true })).toBeVisible();
  await expect(main.getByText("2 open ledger entries", { exact: true })).toBeVisible();
  await expect(main.getByRole("heading", { name: "Last ledger updates", exact: true })).toBeVisible();
  await expect(main.getByText("Sponsor can claim", { exact: true })).toBeVisible();
  await expect(main.getByText("No upcoming recipient deadlines in this sample.", { exact: true })).toBeVisible();
  await expect(main).not.toContainText(/created over the last|Reclaimable by sender|sponsors created|\/h\b/);
  expect(requests).toEqual([200]);
  await page.clock.fastForward(30_001);
  await expect.poll(() => requests.filter(limit => limit === 200).length).toBe(2);
  expect(requests).not.toContain(100);

  await page.addScriptTag({ content: axe.source });
  const violations = await page.evaluate(async () => {
    const browserAxe = (window as unknown as { axe: typeof axe }).axe;
    const result = await browserAxe.run(document.querySelector("main")!, {
      runOnly: { type: "rule", values: ["definition-list", "dlitem"] },
    });
    return result.violations.map(v => ({ id: v.id, targets: v.nodes.map(n => n.target) }));
  });
  expect(violations).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize()!.width);

  const overviewReads = requests.filter(limit => limit === 200).length;
  await page.getByRole("tab", { name: "Records", exact: true }).click();
  await expect(page).toHaveURL("/claimable-balances?view=records");
  await expect(main.getByRole("list", { name: "Claimable balances", exact: true })).toBeVisible();
  await expect.poll(() => requests.filter(limit => limit === 100).length).toBeGreaterThan(0);
  await page.clock.fastForward(30_001);
  expect(requests.filter(limit => limit === 200)).toHaveLength(overviewReads);

  await page.getByRole("tab", { name: "Overview", exact: true }).click();
  await expect(page).toHaveURL("/claimable-balances");
});

test("claimable search links open Records and clearing the query keeps the list open", async ({ page }) => {
  await installScopedRowFixtures(page);
  await page.route("**/api/horizon/claimable_balances?**", route => route.fulfill({ json: { _embedded: { records: balances } } }));
  await page.goto("/claimable-balances?q=none");
  await expect(page.getByRole("tab", { name: "Records", exact: true })).toHaveAttribute("aria-selected", "true");
  await expect(page.getByText("No matching balances", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Clear search", exact: true }).click();
  await expect(page).toHaveURL("/claimable-balances?view=records");
  await expect(page.getByRole("list", { name: "Claimable balances", exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("tab", { name: "Records", exact: true })).toHaveAttribute("aria-selected", "true");
});


test("unknown claim conditions show verification recovery instead of claimability", async ({ page }) => {
  await installScopedRowFixtures(page);
  let valid = false;
  await page.route("**/api/horizon/claimable_balances?**", route => route.fulfill({ json: {
    _embedded: { records: [{ ...balances[0], claimants: [{ destination: claimant, predicate: valid ? { unconditional: true } : { not: {} } }] }] },
  } }));
  await page.goto("/claimable-balances?view=overview");
  await expect(page.getByText(/claim conditions could not be verified/i)).toBeVisible();
  await expect(page.getByLabel("Claimable balance metrics", { exact: true }).getByText("100%", { exact: true })).toHaveCount(0);
  valid = true;
  await page.getByRole("button", { name: "Try again", exact: true }).click();
  await expect(page.getByLabel("Claimable balance metrics", { exact: true })).toContainText("100%");
  await expect(page.getByText(/claim conditions could not be verified/i)).toHaveCount(0);
});

test("distant valid claim deadlines retain their status without invalid calendar dates", async ({ page }) => {
  await installScopedRowFixtures(page);
  await page.route("**/api/horizon/claimable_balances?**", route => route.fulfill({ json: {
    _embedded: { records: [{ ...balances[0], claimants: [{ destination: claimant, predicate: { abs_before: "+292277026596-12-04T15:30:07Z", abs_before_epoch: "9223372036854775807" } }] }] },
  } }));
  await page.goto("/claimable-balances?view=overview");
  await expect(page.getByLabel("Claimable balance metrics", { exact: true })).toContainText("100%");
  await expect(page.getByText("Distant future", { exact: true })).toBeVisible();
  await expect(page.getByText(/Invalid Date|claim conditions could not be verified/)).toHaveCount(0);
});

test("claimable detail rejects a foreign balance and retries its exact ID", async ({ page }) => {
  await installScopedRowFixtures(page);
  const id = "00000000" + "ab".repeat(32);
  const alias = id.toUpperCase();
  let exact = false;
  await page.route("**/api/horizon/claimable_balances/" + alias, route => route.fulfill({
    json: exact ? { ...balances[0], id, sponsor: undefined, last_modified_time: null } : balances[1],
  }));

  await page.goto("/claimable-balances/" + alias);
  await expect(page.getByText(/valid record for this claimable balance/i)).toBeVisible({ timeout: 5000 });
  await expect(page.getByRole("region", { name: "On-chain details", exact: true })).toHaveCount(0);

  exact = true;
  await page.getByRole("button", { name: "Try again", exact: true }).click();
  const details = page.getByRole("region", { name: "On-chain details", exact: true });
  await expect(details).toContainText(id);
  await expect(details).toContainText("12.0000001 XLM");
  await expect(details).not.toContainText("1970");
});

test("a confirmed claimable 404 replaces an earlier balance while transient failures keep it", async ({ page }) => {
  await installScopedRowFixtures(page);
  await page.clock.install({ time: new Date("2026-11-27T12:00:00Z") });
  const detailPath = "/claimable-balances/" + balances[0].id;
  const readPath = "/api/horizon/claimable_balances/" + balances[0].id;
  let status = 200;
  await page.route("**" + readPath, route => route.fulfill(
    status === 200 ? { json: balances[0] } : { status, json: { detail: "Unavailable" } },
  ));
  await page.goto(detailPath);

  const main = page.getByRole("main");
  const details = main.getByRole("region", { name: "On-chain details", exact: true });
  const notFound = main.getByText("Record not found", { exact: true });
  const poll = async (nextStatus: number) => {
    status = nextStatus;
    const settled = page.waitForResponse(response =>
      new URL(response.url()).pathname === readPath && response.status() === nextStatus,
    );
    await page.clock.fastForward(61_000);
    await settled;
  };

  await expect(details).toContainText("12.0000001 XLM");
  await expect(main.getByText("Claimable now", { exact: true })).toBeVisible();
  await poll(502);
  await expect(main.getByText(/temporarily unavailable \(502\)/i)).toBeVisible();
  await expect(details).toContainText("12.0000001 XLM");

  await poll(404);
  await expect(notFound).toBeVisible();
  await expect(details).toHaveCount(0, { timeout: 4000 });
  await expect(main.getByText("Claimable now", { exact: true })).toHaveCount(0);

  await poll(200);
  await expect(details).toContainText("12.0000001 XLM");
  await expect(notFound).toHaveCount(0);
  await expect(page).toHaveURL(detailPath);
});

for (const evidence of ["partial ledger", "unavailable transaction list"] as const) {
  test(`ledger preview keeps a verified close with a ${evidence}`, async ({ page }) => {
    await installScopedRowFixtures(page);
    const balance = balances[0];
    const sequence = balance.last_modified_ledger;
    const ledgerPath = "/ledgers/" + sequence;
    const providerHash = evidence === "partial ledger" ? "provider hash unavailable" : "f".repeat(64);
    const closed = { sequence, paging_token: String(sequence), closed_at: balance.last_modified_time, hash: providerHash };
    const ledger = evidence === "partial ledger" ? closed : {
      ...closed, successful_transaction_count: 1, failed_transaction_count: 0, operation_count: 1,
      base_fee_in_stroops: 100, base_reserve_in_stroops: 5000000, protocol_version: 24,
    };
    await page.route("**/api/horizon/claimable_balances/" + balance.id, route => route.fulfill({ json: balance }));
    let ledgerReads = 0, listReads = 0;
    await page.route("**/api/horizon" + ledgerPath, route => {
      ledgerReads++;
      return route.fulfill({ json: ledger });
    });
    await page.route("**/api/horizon" + ledgerPath + "/transactions?**", route => {
      listReads++;
      return route.fulfill(evidence === "partial ledger"
        ? { json: { _embedded: { records: [] } } }
        : { status: 503, json: { detail: "Transaction list unavailable" } });
    });

    await page.goto("/claimable-balances/" + balance.id);
    const details = page.getByRole("region", { name: "On-chain details", exact: true });
    const trigger = details.getByRole("link", { name: "#65,361,580", exact: true });
    await expect(trigger).toHaveAttribute("href", ledgerPath);
    await trigger.focus();

    const preview = page.locator('[data-slot="hover-card-content"]');
    await expect(preview.getByRole("link", { name: "Open record", exact: true })).toHaveAttribute("href", ledgerPath);
    await expect(preview.getByText("Finalized", { exact: true })).toBeVisible({ timeout: 4000 });
    await expect(preview.getByText("7 Nov 2026, 23:25:42 UTC", { exact: true })).toBeVisible();
    const hash = evidence === "partial ledger" ? "—" : providerHash;
    await expect(preview.getByText(hash, { exact: true })).toBeVisible({ timeout: 4000 });
    expect(ledgerReads).toBe(1);
    expect(listReads).toBe(0);
  });
}
