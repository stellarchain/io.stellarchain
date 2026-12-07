import { defineConfig } from "@playwright/test";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import standard from "./playwright.config";
import { IS_MAINNET } from "./src/lib/orion-origin.mjs";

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
const sandboxFixtures = process.env.PLAYWRIGHT_SANDBOX_FIXTURES === "1";
if (sandboxFixtures && IS_MAINNET) throw new Error("Orion sandbox fixtures require a sandbox build.");
// A sandbox run stands in for its provider; a Mainnet run is given the closed records recorded from Orion.
const preload = sandboxFixtures ? pathToFileURL(resolve("tests/fixtures/orion-sandbox-preload.mjs"))
  : IS_MAINNET ? pathToFileURL(resolve("tests/fixtures/orion-records-preload.mjs")) : null;

export default defineConfig({
  ...standard,
  testDir: "./tests",
  testMatch: "**/{e2e,outage}/**/*.@(spec|test).?(c|m)[jt]s?(x)",
  use: { ...standard.use, baseURL, proxy: { server: proxy, bypass: "localhost,127.0.0.1" } },
  webServer: {
    command: `node node_modules/next/dist/bin/next start --hostname 127.0.0.1 --port ${app.port}`,
    ...(preload && { env: { NODE_OPTIONS: `${process.env.NODE_OPTIONS ?? ""} --import=${preload.href}`.trim() } }),
    url: baseURL,
    reuseExistingServer: false,
    timeout: 30_000,
  },
});
