import { defineConfig } from "@playwright/test";
import standard from "./playwright.config";

if (process.env.PLAYWRIGHT_LIVE_ORION !== "1" || process.env.PLAYWRIGHT_OUTAGE_PROXY || process.env.PLAYWRIGHT_SANDBOX_FIXTURES) {
  throw new Error("Use PLAYWRIGHT_LIVE_ORION=1 for the separate live Orion check.");
}

const port = Number(process.env.PLAYWRIGHT_LIVE_PORT ?? "3050");
if (!Number.isInteger(port) || port < 1024 || port > 65535) throw new Error("Choose a valid live check port.");
const baseURL = `http://127.0.0.1:${port}`;
export default defineConfig({
  ...standard,
  testMatch: "**/network-live.spec.ts",
  use: { ...standard.use, baseURL },
  webServer: {
    command: `node node_modules/next/dist/bin/next start --hostname 127.0.0.1 --port ${port}`,
    url: baseURL,
    reuseExistingServer: false,
    timeout: 30_000,
  },
});
