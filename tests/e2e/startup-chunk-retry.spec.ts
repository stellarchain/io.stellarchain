import { expect, test } from "@playwright/test";
import { installScopedRowFixtures } from "./scoped-row-fixtures";

for (const kind of ["runtime", "application chunk"]) {
  test(`a transient startup ${kind} failure still hydrates the transactions page`, async ({ page, baseURL }) => {
    await installScopedRowFixtures(page);
    const origin = new URL(baseURL ?? "http://localhost:3000").origin;
    const document = await page.request.get("/transactions");
    expect(document.ok()).toBe(true);
    const paths = [...(await document.text()).matchAll(/<script src="(\/_next\/static\/chunks\/[\w-]+\.js)" async=""><\/script>/g)]
      .map(match => match[1]);
    const runtime = paths.findIndex(path => path.includes("/turbopack-"));
    expect(runtime).toBeGreaterThanOrEqual(0);
    const target = paths[kind === "runtime" ? runtime : runtime + 1];
    expect(target).toBeDefined();

    let attempts = 0;
    await page.route(url => url.origin === origin && url.pathname === target, route => {
      if (++attempts > 1) return route.continue();
      return route.fulfill({ status: 503, headers: { "cache-control": "no-store" } });
    });
    const [, retry] = await Promise.all([
      page.goto("/transactions"),
      page.waitForResponse(response => response.ok() && new URL(response.url()).pathname === target, { timeout: 8_000 }),
    ]);
    await retry.finished();
    // The page opens on its records; switching to the overview proves the retried chunk runs.
    const overview = page.getByRole("tab", { name: "Overview", exact: true });
    await expect(async () => {
      await overview.click({ timeout: 2_000 });
      await expect(page).toHaveURL(/view=overview/, { timeout: 1_000 });
    }).toPass({ timeout: 8_000 });
    expect(attempts).toBe(2);
    await expect(page.locator(`script[src="${target}"]`)).toHaveCount(1);
  });
}
