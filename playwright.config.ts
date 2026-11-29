import { defineConfig } from "@playwright/test";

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
