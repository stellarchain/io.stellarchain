// Renders the home-screen icons from src/app/icon.svg with the same Chrome
// channel as the Playwright tests. Install it with `npx playwright install chrome`,
// then run `node scripts/generate-app-icons.mjs` from the repository root.
// Phones mask icons with their own corner shape, so the square variant drops
// the rounded rectangle.
import { accessSync, constants, lstatSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { chromium } from "@playwright/test";

if (process.argv.length !== 2) throw Error("Usage: node scripts/generate-app-icons.mjs");
const outputs = [[180, "src/app/apple-icon.png"], [192, "public/icon-192.png"], [512, "public/icon-512.png"]];

function checkOutputs() {
  for (const [, file] of outputs) {
    for (let directory = dirname(file); directory !== "."; directory = dirname(directory)) {
      if (!lstatSync(directory, { throwIfNoEntry: false })?.isDirectory())
        throw Error(`Invalid app icon output directory: ${directory}`);
    }
    const target = lstatSync(file, { throwIfNoEntry: false });
    if (target && !target.isFile()) throw Error(`Invalid app icon output: ${file}`);
    accessSync(target ? file : dirname(file), constants.W_OK);
  }
}

checkOutputs();
const svg = readFileSync("src/app/icon.svg", "utf8").replace(' rx="20"', "");
const browser = await chromium.launch({ channel: "chrome" });
const rendered = [];
try {
  const page = await browser.newPage();
  for (const [size, file] of outputs) {
    await page.setViewportSize({ width: size, height: size });
    await page.setContent(`<style>html,body{margin:0}svg{display:block;width:${size}px;height:${size}px}</style>${svg}`);
    rendered.push([file, await page.screenshot()]);
  }
} finally {
  await browser.close();
}

checkOutputs();
for (const [file, bytes] of rendered) writeFileSync(file, bytes);
