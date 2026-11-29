import { expect, test, type Page } from "@playwright/test";
import { StrKey } from "@stellar/stellar-sdk/base";
import { installScopedRowFixtures } from "./scoped-row-fixtures";

const cohort = Array.from({ length: 10 }, (_, index) => StrKey.encodeContract(Buffer.alloc(32, index + 1)));
const requestId = (url: string) => new URL(url).pathname.match(/^\/api\/horizon\/contracts\/([A-Z2-7]+)$/)?.[1];
const record = (id: string) => ({ contract_id: id, executable_type: "wasm", invocations_24h: 4 });
const table = (page: Page) => page.getByRole("table", { name: "Stellar contracts", exact: true });
const contractLink = (page: Page, id: string) => table(page).locator(`tbody a[href="/contracts/${id}"]`);

async function watch(page: Page, ids: string[]) {
  await installScopedRowFixtures(page);
  await page.addInitScript(entities => {
    localStorage.setItem("stellarchain:investigations:v1", JSON.stringify({ entities }));
  }, ids.map(id => ({ ref: { kind: "contract", id }, label: "", addedAt: "2026-11-29T12:00:00Z" })));
}

for (const [name, path, other] of [
  ["leaderboard Watchlist", "/contracts?view=saved", "Most used"],
  ["archived Saved directory", "/contracts?panel=directory&view=saved", "Function mix"],
] as const) {
  test(`${name} stops queued contract reads when leaving`, async ({ page }) => {
    const ids = cohort.slice(0, 9);
    await watch(page, ids);
    const gate = Promise.withResolvers<void>();
    const requested: string[] = [];
    const settled: string[] = [];
    await page.route("**/api/horizon/contracts/C*", async route => {
      const id = requestId(route.request().url());
      if (!id || !ids.includes(id)) return route.fallback();
      requested.push(id);
      if (ids.indexOf(id) < 4) await gate.promise;
      await route.fulfill({ json: record(id) });
      settled.push(id);
    });
    try {
      await page.goto(path);
      await expect.poll(() => [...requested].sort()).toEqual(ids.slice(0, 4).sort());
      const tab = page.getByRole("tab", { name: other, exact: true });
      await tab.click();
      await expect(tab).toHaveAttribute("aria-selected", "true");
      const lateRequest = page.waitForRequest(request => {
        const id = requestId(request.url());
        return !!id && ids.indexOf(id) >= 4;
      }, { timeout: 1000 });
      gate.resolve();
      await expect(lateRequest).rejects.toThrow("Timeout");
      await expect.poll(() => settled.length).toBe(4);
      expect(requested).toHaveLength(4);

      // Reattach without recreating the browser cache or replaying the old canceled walk.
      await page.evaluate(savedPath => history.replaceState(null, "", savedPath), path);
      await expect(table(page)).toBeVisible();
      for (const id of ids) await expect(contractLink(page, id)).toBeVisible();
      expect([...requested].sort()).toEqual([...ids].sort());
    } finally {
      gate.resolve();
    }
  });
}

test("a saved contract 429 registers shared retry while a sibling response is pending", async ({ page }) => {
  const ids = cohort.slice(0, 5);
  await watch(page, ids);
  await page.clock.install({ time: new Date("2026-11-29T12:00:00Z") });
  const pending = Promise.withResolvers<void>();
  const counts = new Map<string, number>();
  await page.route("**/api/horizon/contracts/C*", async route => {
    const id = requestId(route.request().url());
    if (!id || !ids.includes(id)) return route.fallback();
    const attempt = (counts.get(id) ?? 0) + 1;
    counts.set(id, attempt);
    if (id === ids[0] && attempt === 1) return route.fulfill({
      status: 429, headers: { "Retry-After": "7" }, json: { detail: "Fixture cooldown" },
    });
    if (id === ids[1] && attempt === 1) await pending.promise;
    return route.fulfill({ json: record(id) });
  });
  try {
    await page.goto("/contracts?view=saved");
    const dialog = page.getByRole("dialog", { name: "Updates temporarily paused", exact: true });
    await expect(dialog.getByRole("button", { name: /^Retry in/ })).toBeDisabled();
    await expect.poll(() => counts.size).toBe(4);
    expect(counts.get(ids[0])).toBe(1);
    expect(counts.has(ids[4])).toBe(false);
    await page.clock.fastForward(8_000);
    await dialog.getByRole("button", { name: "Try again", exact: true }).click();
    await expect.poll(() => counts.get(ids[0]), { timeout: 3000 }).toBe(2);
    expect(counts.get(ids[1])).toBe(1);
    expect(counts.has(ids[4])).toBe(false);
    pending.resolve();
    for (const id of ids) await expect(contractLink(page, id)).toBeVisible();
    expect(counts.get(ids[4])).toBe(1);
  } finally {
    pending.resolve();
  }
});

test("saved contracts admit only the requested ID and preserve a matching legacy alias", async ({ page }) => {
  const [first, alias, conflict, foreign] = cohort;
  await watch(page, [first, alias, conflict]);
  await page.route("**/api/horizon/contracts/C*", route => {
    const id = requestId(route.request().url());
    if (id === first) return route.fulfill({ json: record(foreign) });
    if (id === alias) return route.fulfill({ json: { id: alias, executable_type: "wasm" } });
    if (id === conflict) return route.fulfill({ json: { ...record(conflict), id: foreign } });
    return route.fallback();
  });
  await page.goto("/contracts?view=saved");
  await expect(contractLink(page, alias)).toBeVisible();
  await expect(contractLink(page, foreign)).toHaveCount(0);
  await expect(contractLink(page, conflict)).toHaveCount(0);
  await expect(table(page).locator("tbody tr")).toHaveCount(1);
  await expect(page.getByText(/1 watched contracts.*2 unavailable/)).toBeVisible();
});
