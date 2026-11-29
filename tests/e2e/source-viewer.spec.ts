import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { installScopedRowFixtures } from "./scoped-row-fixtures";

// Requirements:
// 1. The reconstruction is one file in one scrolling pane: every line is reachable by scrolling, there are no
//    pages, and only the lines in view are drawn.
// 2. The outline lists every function; choosing one brings its signature to the top and records it in the URL,
//    and the outline marks the function being read as the pane scrolls.
// 3. Inside a function's body its signature stays pinned at the top of the pane.
// 4. Find searches every line, not only the drawn ones, and steps through matches with Enter and Shift+Enter.
// 5. A link to a line opens with that line highlighted and in view.
// 6. The whole file can be downloaded and copied.
// 7. On a phone the outline is a jump menu.

const HEAD = 65361580;
const ID = "CDL74RF5BLYR2YBLCCI7F5FB6TPSCLKEJUBSD2RSVWZ4YHF3VMFAIGWA";
const SWAP = readFileSync(join(process.cwd(), "tests/fixtures/decompiler/2026-11-07/swap/original.wasm"));
const sha256 = (bytes: Buffer) => createHash("sha256").update(bytes).digest("hex");

async function serve(page: Page) {
  await installScopedRowFixtures(page);
  const at = (suffix: string) => (url: URL) => url.pathname === `/api/horizon/contracts/${ID}${suffix}`;
  await page.route(at(""), (route) => route.fulfill({ json: { contract_id: ID, id: ID, executable_type: "wasm", wasm_hash: sha256(SWAP), wasm_size_bytes: SWAP.length, archived: false, state_observed: true, live_until_ledger: HEAD + 500000, last_modified_ledger: HEAD - 1000 } }));
  await page.route(at("/code"), (route) => route.fulfill({ json: { contract_id: ID, executable_type: "wasm", wasm_base64: SWAP.toString("base64"), wasm_hash: sha256(SWAP), wasm_size_bytes: SWAP.length, live_until_ledger: HEAD + 250000 } }));
  await page.route(at("/data"), (route) => route.fulfill({ json: { _embedded: { records: [] }, total_count: 0, has_more: false } }));
}

const pane = (page: Page) => page.getByRole("region", { name: "Decompiled Rust code" });
/** The pane's line count, its first fully visible line, and what it draws. */
const measure = (page: Page) => pane(page).evaluate((element) => {
  const rows = [...element.querySelectorAll("[data-line]")].map((row) => Number(row.getAttribute("data-line")));
  const footer = document.querySelector('[data-slot="code-position"]')?.textContent ?? "";
  return { total: Number(footer.replace(/,/g, "").match(/(\d+) lines/)?.[1] ?? 0), top: Math.floor(element.scrollTop / 24) + 1, drawn: rows.length, last: Math.max(...rows) };
});

async function open(page: Page, query = "") {
  test.setTimeout(150000);
  await serve(page);
  await page.goto(`/contracts/${ID}/code?codeview=instructions${query}`);
  await expect(pane(page)).toBeVisible({ timeout: 120000 });
  await expect.poll(async () => (await measure(page)).total, { timeout: 30000 }).toBeGreaterThan(0);
}

test("the reconstruction is one scrolling file, drawn a window at a time, with no pages", async ({ page }) => {
  await open(page);
  const start = await measure(page);
  expect(start.total).toBeGreaterThan(300);
  expect(start.drawn).toBeLessThan(start.total);
  await expect(page.getByRole("button", { name: /code page/ })).toHaveCount(0);
  await pane(page).evaluate((element) => (element.scrollTop = element.scrollHeight));
  await expect.poll(async () => (await measure(page)).last).toBe(start.total);
  expect((await measure(page)).drawn).toBeLessThan(start.total);
});

test("the outline jumps within the file, records the function in the URL and follows the scroll", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "The outline is a desktop rail");
  await open(page);
  const outline = page.getByRole("navigation", { name: "Reconstructed functions" });
  const entries = outline.getByRole("button");
  expect(await entries.count()).toBeGreaterThan(2);
  const target = entries.nth(2);
  const [name, line] = ((await target.textContent()) ?? "").match(/^(.+)\(\)(\d+)$/)!.slice(1);
  await target.click();
  await expect(page).toHaveURL(new RegExp(`codefn=${name}`));
  await expect(page).toHaveURL(new RegExp(`line=${line}`));
  await expect(target).toHaveAttribute("aria-current", "location");
  const { top } = await measure(page);
  expect(Math.abs(top - Number(line))).toBeLessThanOrEqual(2);
  await expect(pane(page).locator(`[data-line="${line}"]`)).toBeInViewport();
  // Scrolling back to the top marks the first function instead, without touching the URL.
  await pane(page).evaluate((element) => (element.scrollTop = 0));
  await expect(target).not.toHaveAttribute("aria-current", "location");
  await expect(page).toHaveURL(new RegExp(`codefn=${name}`));
});

test("inside a function's body its signature stays pinned at the top", async ({ page }) => {
  await open(page);
  const outline = await pane(page).evaluate(() => [...document.querySelectorAll('nav[aria-label="Reconstructed functions"] button')].map((b) => b.textContent ?? ""));
  const [name, line] = outline.map((text) => text.match(/^(.+)\(\)(\d+)$/)).find((m) => m && Number(m[2]) > 20)!.slice(1);
  await pane(page).evaluate((element, start) => (element.scrollTop = (start + 4) * 24), Number(line));
  const pinned = page.locator('[data-slot="code-sticky-scope"]');
  await expect(pinned).toBeVisible();
  await expect(pinned).toContainText(name);
  await expect(pinned).toContainText(line);
  await pinned.click();
  await expect.poll(async () => Math.abs((await measure(page)).top - Number(line))).toBeLessThanOrEqual(2);
});

test("find searches every line and steps through the matches", async ({ page }) => {
  await open(page);
  const find = page.getByRole("textbox", { name: "Find in decompiled code" });
  await find.fill("fn ");
  const count = page.locator('[data-slot="find-count"]');
  await expect(count).toHaveText(/^1 of \d+$/);
  const total = Number((await count.textContent())!.match(/of (\d+)/)![1]);
  expect(total).toBeGreaterThan(2);
  const current = pane(page).locator('[data-match="current"]');
  await expect(current).toBeInViewport();
  const first = await current.getAttribute("data-line");
  await find.press("Enter");
  await expect(count).toHaveText(`2 of ${total}`);
  await expect(current).not.toHaveAttribute("data-line", first!);
  await find.press("Shift+Enter");
  await expect(count).toHaveText(`1 of ${total}`);
  await find.press("Shift+Enter");
  await expect(count).toHaveText(`${total} of ${total}`);
  await expect(current).toBeInViewport();
  await find.press("Escape");
  await expect(find).toHaveValue("");
  await expect(count).toHaveCount(0);
});

test("a link to a line opens it highlighted and in view", async ({ page }) => {
  await open(page, "&line=240");
  const row = pane(page).locator('[data-line="240"]');
  await expect(row).toBeInViewport();
  await expect(page.locator('[data-slot="code-position"]')).toContainText("line 240");
  await expect(row.getByRole("button", { name: "Select code line 240" })).toHaveClass(/font-semibold/);
});

test("the whole file downloads as one .rs file", async ({ page }) => {
  await open(page);
  const { total } = await measure(page);
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Download reconstructed_instructions.rs" }).click()]);
  expect(download.suggestedFilename()).toBe("reconstructed_instructions.rs");
  const text = readFileSync((await download.path())!, "utf8");
  expect(text.replace(/\n$/, "").split("\n")).toHaveLength(total);
});

test("on a phone the outline is a jump menu", async ({ page }, info) => {
  test.skip(info.project.name !== "mobile", "The jump menu replaces the rail on phones");
  await open(page);
  await page.getByRole("combobox", { name: "Jump to reconstructed function" }).click();
  const option = page.getByRole("option").nth(2);
  const line = ((await option.textContent()) ?? "").match(/L(\d+)$/)![1];
  await option.click();
  await expect(page).toHaveURL(new RegExp(`line=${line}`));
  await expect(pane(page).locator(`[data-line="${line}"]`)).toBeInViewport();
});
