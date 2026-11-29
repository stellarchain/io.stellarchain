import { test, expect } from "@playwright/test";
import axe from "axe-core";
import { installScopedRowFixtures } from "./scoped-row-fixtures";

const contract = "CBGSBKYMYO6OMGHQXXNOBRGVUDFUDVC2XLC3SXON5R2SNXILR7XCKKY3";
const hash = "00000001" + "a".repeat(56);

test("contract summaries preserve unknown outcomes and fee components while retaining real zeros", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-11-15T12:00:00Z"));
  await installScopedRowFixtures(page);
  let zeros = false, tiny = false;
  await page.route(`**/api/horizon/contracts/${contract}/statistics?**`, route => route.fulfill({ json: {
    coverage: { complete: false }, _embedded: { records: [{ date: "2026-11-14", invocations: zeros ? 0 : 10, unique_callers: 0, ...(zeros ? { failed_invocations: 0 } : {}), complete: false }] },
  } }));
  await page.route(`**/api/horizon/contracts/${contract}/fees?**`, route => route.fulfill({ json: {
    coverage: { complete: false }, _embedded: { records: [{ date: "2026-11-14", compute_fee: "1.2", net_charged: "1.2", ...(zeros ? { inclusion_fee: "0", events_return_fee: "0", bandwidth_fee: "0", refunded: tiny ? "0.0000001" : "0" } : {}), complete: false }] },
  } }));
  await page.goto(`/contracts/${contract}/insights`);
  const calls = page.locator('[data-slot="card"]').filter({ has: page.locator('[data-slot="card-title"]', { hasText: "Calls & outcomes" }) });
  const fees = page.locator('[data-slot="card"]').filter({ has: page.locator('[data-slot="card-title"]', { hasText: "Where resource fees go" }) });
  await expect(calls).toContainText("Outcome unavailable");
  await expect(calls).not.toContainText("100.00% successful");
  await expect(fees).toContainText("Refunds unavailable");
  await expect(fees).not.toContainText("0.00 XLM refunded");
  zeros = true;
  await page.reload();
  await expect(calls).toContainText("No calls observed");
  await expect(fees).toContainText("0.00 XLM refunded");
  tiny = true;
  await page.reload();
  await expect(fees).toContainText("0.0000001 XLM refunded");
});

test("shared transaction links and value controls retain their visible labels in accessible names", async ({ page }) => {
  await installScopedRowFixtures(page);
  await page.goto("/ledgers/65361580");
  await expect(page.locator('[data-slot="transaction-activity-row"]').first()).toBeVisible();
  await page.addScriptTag({ content: axe.source });
  const violations = await page.evaluate(async () => {
    const engine = (window as unknown as { axe: typeof axe }).axe;
    return (await engine.run('main', { runOnly: ["label-content-name-mismatch"] })).violations;
  });
  expect(violations.map(v => ({ id: v.id, nodes: v.nodes.map(n => n.target) }))).toEqual([]);
});

test("tiny contract fees remain nonzero in the chart axis and keyboard inspection", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-11-15T12:00:00Z"));
  await installScopedRowFixtures(page);
  await page.route(`**/api/horizon/contracts/${contract}/fees?**`, route => route.fulfill({ json: {
    _embedded: { records: ["2026-11-13", "2026-11-14"].map(date => ({ date, compute_fee: "0.0000001", ledger_read_write_fee: "0", rent_fee: "0", inclusion_fee: "0", events_return_fee: "0", bandwidth_fee: "0", refunded: "0", net_charged: "0.0000001", complete: true })) },
  } }));
  await page.goto(`/contracts/${contract}/insights`);
  const fees = page.locator('[data-slot="card"]').filter({ has: page.locator('[data-slot="card-title"]', { hasText: "Where resource fees go" }) });
  await expect(fees).toContainText("0.0000002 XLM net charged");
  await fees.scrollIntoViewIfNeeded();
  await expect(fees.locator('svg.recharts-surface')).toContainText(/1\.0e-7/);
  await fees.locator('svg.recharts-surface').focus();
  await page.keyboard.press("ArrowRight");
  await expect(fees).toContainText("Compute · 0.0000001 XLM");
});

test("transaction loading keeps the header and first viewport stable as records arrive", async ({ page }) => {
  await installScopedRowFixtures(page);
  await page.addInitScript(() => {
    const shifts: number[] = [];
    Object.assign(window, { auditShifts: shifts });
    new PerformanceObserver(list => {
      for (const entry of list.getEntries() as (PerformanceEntry & { value: number; hadRecentInput: boolean })[])
        if (!entry.hadRecentInput) shifts.push(entry.value);
    }).observe({ type: "layout-shift", buffered: true });
  });
  let release!: () => void;
  const ready = new Promise<void>(resolve => { release = resolve; });
  await page.route(`**/api/horizon/transactions/${hash}`, async route => { await ready; await route.fallback(); });
  await page.goto(`/transactions/${hash}`);
  await expect(page.getByRole("status", { name: "Loading transaction", exact: true })).toBeVisible();
  release();
  await expect(page.locator('[data-slot="transaction-detail"]')).toBeVisible();
  await expect(page.getByRole("tablist", { name: "Transaction data", exact: true })).toBeVisible();
  await page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
  const cls = await page.evaluate(() => (window as unknown as { auditShifts: number[] }).auditShifts.reduce((n, v) => n + v, 0));
  expect(cls).toBeLessThan(0.1);
});
