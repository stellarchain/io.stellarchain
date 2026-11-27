import { expect, test, type Page } from "@playwright/test";
import { installScopedRowFixtures } from "./scoped-row-fixtures";

async function simulateVisibility(page: Page) {
  // Headless Chrome keeps tabs visible; dispatch the actual browser lifecycle
  // event against deterministic responses instead of waiting for a real tab switch.
  await page.addInitScript(() => {
    let hidden = false;
    Object.defineProperty(document, "hidden", { get: () => hidden });
    Object.defineProperty(document, "visibilityState", { get: () => hidden ? "hidden" : "visible" });
    Object.assign(window, {
      queryVisibility(value: boolean) {
        hidden = value;
        document.dispatchEvent(new Event("visibilitychange"));
      },
    });
  });
}

const visibility = (page: Page, hidden: boolean) => page.evaluate(value => {
  (window as unknown as { queryVisibility: (hidden: boolean) => void }).queryVisibility(value);
}, hidden);

test("queries preserve their snapshot while paused or hidden and resume once", async ({ page }) => {
  await installScopedRowFixtures(page);
  await simulateVisibility(page);
  await page.clock.install();
  let reads = 0;
  await page.route("**/api/horizon/claimable_balances?**", route => {
    reads++;
    const records = Array.from({ length: reads }, (_, index) => ({
      id: "00000000" + (index + 1).toString(16).padStart(64, "0"),
      paging_token: String(index + 1), asset: "native", amount: "1.0000001",
      sponsor: "GBFJ5TMQINXXKN2CO3NFT2ESI4RZONHHBQ65CFWSWYUWUDSIPU6HWET2",
      last_modified_ledger: 65361580, last_modified_time: "2026-11-07T23:25:42Z",
      claimants: [{ destination: "GDUY7J7A33TQWOSOQGDO776GGLM3UQERL4J3SPT56F6YS4ID7MLDERI4", predicate: { unconditional: true } }],
    }));
    return route.fulfill({ json: { _embedded: { records }, _links: {} } });
  });
  await page.goto("/claimable-balances?view=overview");
  const metrics = page.getByLabel("Claimable balance metrics", { exact: true });
  await expect(metrics).toBeVisible();
  await expect(metrics.locator('[data-slot="skeleton"]')).toHaveCount(0);
  const count = metrics.locator('[data-slot="card"]').filter({ hasText: "Sampled balances" }).locator('[data-slot="card-content"] > p').first();
  await expect(count).toHaveText("1");
  expect(reads).toBe(1);
  const snapshot = await metrics.textContent();

  await page.getByRole("switch", { name: "Live updates", exact: true }).click();
  await page.clock.runFor(50);
  expect(reads).toBe(1); // Pausing must not initiate an extra fresh read.
  await page.clock.fastForward(60_001);
  expect(reads).toBe(1);
  // Read the same way the snapshot was: rolling digits sit in shadow roots, which `toHaveText` pierces and `textContent` does not.
  await expect.poll(() => metrics.textContent()).toBe(snapshot);
  await expect(metrics.locator('[data-slot="skeleton"]')).toHaveCount(0);

  await page.getByRole("switch", { name: "Live updates", exact: true }).click();
  await expect.poll(() => reads).toBe(2);
  await expect(count).toHaveText("2");
  await page.clock.fastForward(30_001);
  await expect.poll(() => reads).toBe(3);
  await expect(count).toHaveText("3");
  await expect(metrics.locator('[data-slot="skeleton"]')).toHaveCount(0);

  await visibility(page, true);
  const hiddenReads = reads, hiddenSnapshot = await metrics.textContent();
  await page.clock.fastForward(60_001);
  expect(reads).toBe(hiddenReads);
  await expect.poll(() => metrics.textContent()).toBe(hiddenSnapshot);
  await visibility(page, false);
  await expect.poll(() => reads).toBe(hiddenReads + 1);
  await expect(count).toHaveText("4");
});

test("paused queries allow explicit failure recovery and initial reads in a new workspace", async ({ page }) => {
  await installScopedRowFixtures(page);
  await page.clock.install();
  let failed = true, reads = 0, recordReads = 0;
  await page.route("**/api/horizon/claimable_balances?**", route => {
    if (new URL(route.request().url()).searchParams.get("limit") === "100") recordReads++;
    else reads++;
    return failed
      ? route.fulfill({ status: 503, json: { title: "Unavailable fixture" } })
      : route.fulfill({ json: { _embedded: { records: [] }, _links: {} } });
  });
  await page.goto("/claimable-balances?view=overview");
  await expect(page.getByText("Data unavailable", { exact: true })).toBeVisible();
  const initialReads = reads;
  await page.getByRole("switch", { name: "Live updates", exact: true }).click();
  await page.clock.runFor(50);
  expect(reads).toBe(initialReads);
  failed = false;
  await page.getByRole("button", { name: "Try again", exact: true }).click();
  await expect.poll(() => reads).toBe(initialReads + 1);
  await expect(page.getByText("Data unavailable", { exact: true })).toHaveCount(0);
  await expect(page.getByRole("switch", { name: "Live updates", exact: true })).not.toBeChecked();

  await page.getByRole("tab", { name: "Records", exact: true }).click();
  await expect.poll(() => recordReads).toBe(1);
  await expect(page.getByText("No claimable balances yet", { exact: true })).toBeVisible();
  await expect(page.getByRole("switch", { name: "Live updates", exact: true })).not.toBeChecked();
  const currentReads = recordReads;
  await page.clock.fastForward(60_001);
  expect(recordReads).toBe(currentReads);
});
