import { defineConfig } from "@playwright/test";
import { BROWSER_READS_COOKIE } from "./src/lib/finalized-record";

// Journeys answer the browser's reads with fixtures, so they ask for record pages without the
// record the server would put in them. tests/outage/seeded-records.spec.ts covers pages that arrive with it.
const browserReads = ["localhost", "127.0.0.1"].map(domain => ({
  ...BROWSER_READS_COOKIE, domain, path: "/", expires: -1, httpOnly: false, secure: false, sameSite: "Lax" as const,
}));

export default defineConfig({
  testDir: "./tests/e2e",
  grepInvert: process.env.PLAYWRIGHT_LIVE_ORION === "1" ? undefined : /@live\b/,
  fullyParallel: true,
  workers: 2,
  timeout: 45000,
  expect: { timeout: 15000 },
  reporter: [["list"], ["html", { open: "never" }]],
  use: {
    baseURL: process.env.PLAYWRIGHT_BASE_URL ?? "http://localhost:3000",
    channel: "chrome",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    locale: "en-GB",
    timezoneId: "UTC",
    storageState: { cookies: browserReads, origins: [] },
    // Widgets and sheets fade, blur and scale in. Journeys measure sizes and
    // contrast as soon as content appears, so they run under reduced motion,
    // which the app honours, instead of racing an entrance.
    contextOptions: { reducedMotion: "reduce" },
  },
  projects: [
    { name: "desktop", use: { viewport: { width: 1440, height: 1000 } } },
    { name: "mobile", use: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } },
  ],
});
