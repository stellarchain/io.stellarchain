// Renders the home-screen icons from src/app/icon.svg with the browser the
// Playwright tests already install: `node scripts/generate-app-icons.mjs`.
// Phones mask icons with their own corner shape, so the square variant drops
// the rounded rectangle.
import { readFileSync } from "node:fs";
import { chromium } from "@playwright/test";

const svg = readFileSync("src/app/icon.svg", "utf8").replace(' rx="20"', "");
const browser = await chromium.launch();
const page = await browser.newPage();
for (const [size, file] of [[180, "src/app/apple-icon.png"], [192, "public/icon-192.png"], [512, "public/icon-512.png"]]) {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(`<style>html,body{margin:0}svg{display:block;width:${size}px;height:${size}px}</style>${svg}`);
  await page.screenshot({ path: file });
}
await browser.close();
