import { expect, test, type Page } from "@playwright/test";
import { installScopedRowFixtures } from "./scoped-row-fixtures";

const PINNED = {
  "strict-transport-security": /^max-age=\d{8,}$/,
  "x-content-type-options": /^nosniff$/,
  "x-frame-options": /^DENY$/,
  "referrer-policy": /^strict-origin-when-cross-origin$/,
  "cross-origin-opener-policy": /^same-origin$/,
};

async function recordViolations(page: Page) {
  await page.addInitScript(() => {
    const seen: string[] = [];
    (window as unknown as { __violations: string[] }).__violations = seen;
    document.addEventListener("securitypolicyviolation", event =>
      seen.push(`${event.effectiveDirective} ${event.blockedURI}`));
  });
  return () => page.evaluate(() => (window as unknown as { __violations: string[] }).__violations);
}

test("pages, API responses and static files all carry the security policy", async ({ page, request }) => {
  const document = await page.goto("/tools");
  const chunk = await page.locator("script[src*='/_next/static/']").first().getAttribute("src");
  expect(chunk).toBeTruthy();
  // The logo route is asked for a name it refuses, so the answer is its own and needs no upstream read.
  const refusedLogo = await request.get("/api/asset-logos/not-a-hash");
  expect(refusedLogo.status()).toBe(400);
  expect(refusedLogo.headers()["cache-control"]).toBe("no-store");
  const responses = [document!, await request.get(chunk!), await request.get("/api/network-epoch"), refusedLogo, await request.get("/stellar-live-worker.js")];
  for (const response of responses) {
    const headers = response.headers();
    const policy = headers["content-security-policy"] ?? "";
    expect(policy, response.url()).toContain("default-src 'self'");
    expect(policy, response.url()).toContain("frame-ancestors 'none'");
    expect(policy, response.url()).toContain("object-src 'none'");
    expect(policy, response.url()).not.toContain("'unsafe-eval'");
    for (const [name, value] of Object.entries(PINNED)) expect(headers[name], `${name} on ${response.url()}`).toMatch(value);
  }
});

test("a record page with live-shaped data runs without violating its policy", async ({ page }) => {
  await installScopedRowFixtures(page);
  const violations = await recordViolations(page);
  await page.goto("/ledgers/65361580");
  await expect(page.locator('[data-slot="transaction-activity-row"]').first()).toBeVisible();
  expect(await violations()).toEqual([]);
});

test("the policy is enforced: evaluating a string, reaching a foreign host and drawing a foreign image are refused and reported", async ({ page }) => {
  const violations = await recordViolations(page);
  await page.goto("/tools");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  // The probe runs as a script of the page: code evaluated through the debugger is exempt from the policy.
  await page.addScriptTag({ content: `
    window.__probe = new Promise(resolve => setTimeout(async () => {
      let evaluated = true;
      try { new Function("return 1")(); } catch { evaluated = false; }
      const fetched = await fetch("https://blocked.invalid/collect").then(() => true, () => false);
      const drawn = await new Promise(done => {
        const image = new Image();
        image.onload = () => done(true);
        image.onerror = () => done(false);
        image.src = "https://blocked.invalid/logo.png";
      });
      resolve({ evaluated, fetched, drawn });
    }, 50));
  ` });
  const outcome = await page.evaluate(() => (window as unknown as { __probe: Promise<unknown> }).__probe);
  expect(outcome).toEqual({ evaluated: false, fetched: false, drawn: false });
  const seen = await violations();
  expect(seen.some(entry => entry.startsWith("script-src"))).toBe(true);
  expect(seen).toContain("connect-src https://blocked.invalid/collect");
  expect(seen).toContain("img-src https://blocked.invalid/logo.png");
});
