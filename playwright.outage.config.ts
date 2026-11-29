import { defineConfig } from "@playwright/test";
import standard from "./playwright.config";

const proxy = process.env.PLAYWRIGHT_OUTAGE_PROXY;
const baseURL = process.env.PLAYWRIGHT_BASE_URL;
if (!proxy || !baseURL || process.env.NODE_USE_ENV_PROXY !== "1" ||
    process.env.HTTP_PROXY !== proxy || process.env.HTTPS_PROXY !== proxy ||
    process.env.PLAYWRIGHT_LIVE_ORION === "1")
  throw new Error("Run this config through node scripts/test-provider-outage.mjs.");
const app = new URL(baseURL), deny = new URL(proxy);
if ([app, deny].some(url => url.protocol !== "http:" || url.hostname !== "127.0.0.1" ||
    !url.port || url.href !== url.origin + "/") || app.port === deny.port)
  throw new Error("The outage server and proxy must use separate loopback HTTP ports.");

export default defineConfig({
  ...standard,
  testDir: "./tests",
  testMatch: "**/{e2e,outage}/**/*.@(spec|test).?(c|m)[jt]s?(x)",
  use: { ...standard.use, baseURL, proxy: { server: proxy, bypass: "localhost,127.0.0.1" } },
  webServer: {
    command: `node node_modules/next/dist/bin/next start --hostname 127.0.0.1 --port ${app.port}`,
    url: baseURL,
    reuseExistingServer: false,
    timeout: 30_000,
  },
});
