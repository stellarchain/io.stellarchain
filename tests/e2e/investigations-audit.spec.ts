import { errors, expect, test, type Page, type Request } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { installScopedRowFixtures } from "./scoped-row-fixtures";

const key = "stellarchain:investigations:v1";
const ledger = { kind: "ledger", id: "65361580" };
const other = { kind: "ledger", id: "65361579" };
const entity = (ref: typeof ledger) => ({ ref, label: "", addedAt: "2026-11-12T12:00:00Z" });

test("investigation backups preview and explicitly merge browser-local watches, views and labels", async ({ page }) => {
  await installScopedRowFixtures(page);
  await page.addInitScript(({ key, initial }) => {
    if (localStorage.getItem(key) === null) localStorage.setItem(key, JSON.stringify(initial));
  }, { key, initial: { entities: [entity(ledger)], labels: { "ledger:65361580": "Local label" }, recent: [{ ref: ledger, query: "Private search" }] } });
  await page.goto("/watchlist");
  const tablist = page.getByRole("tablist", { name: "Watchlist sections" });
  await expect(page.locator('[data-slot="section-tabs"][data-measured="true"]').filter({ has: tablist })).toBeVisible();
  const views = page.getByRole("tab", { name: /^Saved views/ }).filter({ visible: true });
  const more = page.getByRole("button", { name: "More watchlist sections", exact: true });
  if (await views.isVisible()) await views.click();
  else {
    await more.click();
    await page.getByRole("menuitem", { name: /^Saved views/ }).click();
  }
  const section = page.getByRole("region", { name: "Investigation backup", exact: true });
  const downloaded = page.waitForEvent("download");
  await section.getByRole("button", { name: "Download backup", exact: true }).click();
  const original = await readFile(await (await downloaded).path(), "utf8");
  expect(original).not.toContain("Private search");
  const parsed = JSON.parse(original);
  expect(parsed.scope).toEqual({ network: "mainnet", epoch: null });
  expect(parsed.labels).toEqual({ "ledger:65361580": "Local label" });
  const backup = {
    ...parsed,
    watches: [...parsed.watches, { ref: other, addedAt: null }],
    views: [{ name: "Imported view", url: "/analytics?range=7d", createdAt: "2026-11-30T12:00:00Z" }],
    labels: { "ledger:65361580": "Keep local", "ledger:65361579": "New label" },
  };
  const loadFile = (value: unknown) => section.locator("input[type=file]").setInputFiles({
    name: "backup.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(value)),
  });
  await loadFile({ ...backup, scope: { network: "testnet", epoch: `128.${"a".repeat(64)}` } });
  await expect(section.getByRole("alert")).toContainText("different Stellar network");
  await loadFile(backup);
  await expect(section).toContainText("Ready to add 1 watched record, 1 saved view, and 1 personal label.");
  expect(await page.evaluate(key => JSON.parse(localStorage.getItem(key)!).labels, key)).toEqual({ "ledger:65361580": "Local label" });
  await section.getByRole("button", { name: "Import backup", exact: true }).click();
  await expect(section.getByRole("status")).toContainText("Imported 1 watched record, 1 saved view, and 1 personal label.");
  await expect(page.getByRole("link", { name: "Imported view", exact: true })).toHaveAttribute("href", "/analytics?range=7d");
  const state = await page.evaluate(key => JSON.parse(localStorage.getItem(key)!), key);
  expect(state.entities.map((entry: { ref: typeof ledger }) => entry.ref)).toEqual([ledger, other]);
  expect(state.labels).toEqual({ "ledger:65361580": "Local label", "ledger:65361579": "New label" });
  expect(state.recent[0].query).toBe("Private search");
  await loadFile(backup);
  await expect(section.getByText("This backup has no new entries.", { exact: true })).toBeVisible();
  await expect(section.getByRole("button", { name: "Import backup", exact: true })).toBeDisabled();
});

for (const initiallyWatched of [false, true]) {
  test(`a stale non-asset ${initiallyWatched ? "Remove" : "Add"} preserves its displayed intent`, async ({ page }) => {
    await installScopedRowFixtures(page);
    await page.addInitScript(({ key, state }) => localStorage.setItem(key, JSON.stringify(state)), {
      key, state: { entities: initiallyWatched ? [entity(ledger)] : [] },
    });
    await page.goto("/ledgers/65361580");
    const action = `${initiallyWatched ? "Remove from" : "Add to"} watchlist`;
    await expect(page.getByRole("button", { name: action, exact: true })).toBeVisible();
    await page.evaluate(({ key, state, action }) => {
      // An intervening write whose storage event has not reached React yet.
      localStorage.setItem(key, JSON.stringify(state));
      document.querySelector<HTMLButtonElement>(`button[aria-label="${action}"]`)!.click();
    }, { key, state: { entities: initiallyWatched ? [entity(other)] : [entity(ledger), entity(other)], labels: { "ledger:65361579": "Keep this label" } }, action });
    const state = await page.evaluate(key => JSON.parse(localStorage.getItem(key)!), key);
    expect(state.entities.map((e: { ref: typeof ledger }) => e.ref)).toEqual(initiallyWatched ? [other] : [ledger, other]);
    expect(state.labels).toEqual({ "ledger:65361579": "Keep this label" });
  });
}

test("non-asset watches synchronize between two actual tabs", async ({ page, context }) => {
  await installScopedRowFixtures(page);
  await page.goto("/ledgers/65361580");
  const second = await context.newPage();
  await installScopedRowFixtures(second);
  await second.goto("/ledgers/65361580");
  await page.getByRole("button", { name: "Add to watchlist", exact: true }).click();
  await expect(second.getByRole("button", { name: "Remove from watchlist", exact: true })).toBeVisible();
  await second.getByRole("button", { name: "Remove from watchlist", exact: true }).click();
  await expect(page.getByRole("button", { name: "Add to watchlist", exact: true })).toBeVisible();
});

// Page actions live in the tab row's ⋯ menu; its save item reports whether
// the exact current URL is saved.
async function expectSaveItem(page: Page, name: "Save this view" | "View saved") {
  await page.getByRole("button", { name: "Page actions", exact: true }).click();
  await expect(page.getByRole("menuitem", { name, exact: true })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("menu")).toBeHidden();
}

async function saveAccountView(page: Page, name: string) {
  await page.getByRole("button", { name: "Page actions", exact: true }).click();
  await page.getByRole("menuitem", { name: "Save this view", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Save this investigation", exact: true });
  await dialog.getByLabel("View name").fill(name);
  await dialog.getByLabel("View name").press("Enter");
  await expect(dialog).toBeHidden();
}

test("closing the save view dialog returns keyboard focus to page actions", async ({ page }) => {
  await installScopedRowFixtures(page);
  await page.goto("/accounts?view=recent");
  const actions = page.getByRole("button", { name: "Page actions", exact: true });
  const menu = page.getByRole("menu", { includeHidden: true });
  const saveItem = page.getByRole("menuitem", { name: "Save this view", exact: true });
  const dialog = page.getByRole("dialog", { name: "Save this investigation", exact: true });
  const name = dialog.getByRole("textbox", { name: "View name", exact: true });

  for (const closeKey of ["Escape", "Enter"]) {
    await actions.press("Enter");
    await expect(saveItem).toBeVisible();
    await page.keyboard.press("End");
    await expect(saveItem).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(menu).toHaveCount(0);
    await expect(name).toBeFocused();
    await page.keyboard.press(closeKey);
    await expect(dialog).toBeHidden();
    await expect(actions).toBeFocused({ timeout: 3000 });
  }
});

test("saved status follows the persisted URL, reloads and deletion in another tab", async ({ page, context }) => {
  await installScopedRowFixtures(page);
  await page.goto("/accounts?view=recent&q=first");
  await expectSaveItem(page, "Save this view");
  await saveAccountView(page, "First review");
  await expectSaveItem(page, "View saved");
  await page.reload();
  await expectSaveItem(page, "View saved");
  await page.evaluate(() => history.replaceState(null, "", "/accounts?view=recent&q=second"));
  await expectSaveItem(page, "Save this view");
  await saveAccountView(page, "Second review");
  const second = await context.newPage();
  await installScopedRowFixtures(second);
  await second.goto("/watchlist");
  await second.getByRole("tab", { name: /^Saved views/ }).click();
  await expect(second.getByRole("link", { name: "Second review", exact: true })).toHaveAttribute("href", "/accounts?view=recent&q=second");
  await second.getByRole("button", { name: "Delete Second review", exact: true }).click();
  await expectSaveItem(page, "Save this view");
  await expect(second.getByRole("link", { name: "First review", exact: true })).toBeVisible();
  await second.getByRole("link", { name: "First review", exact: true }).click();
  await expect(second).toHaveURL(/\/accounts\?view=recent&q=first$/);
});

for (const control of ["directory menu", "records menu", "label"] as const) {
  test(`${control} keeps the form and input available when browser storage rejects a save`, async ({ page }) => {
    await installScopedRowFixtures(page);
    const initial = { entities: control === "label" ? [entity(ledger)] : [] };
    await page.addInitScript(({ key, state }) => {
      localStorage.setItem(key, JSON.stringify(state));
      const setItem = Storage.prototype.setItem;
      Object.assign(window, { auditAllowStorage: false });
      Storage.prototype.setItem = function (name, value) {
        if (name === key && !(window as unknown as { auditAllowStorage: boolean }).auditAllowStorage)
          throw new DOMException("Storage unavailable", "QuotaExceededError");
        setItem.call(this, name, value);
      };
    }, { key, state: initial });
    await page.goto(control === "directory menu" ? "/accounts?view=recent" : control === "records menu" ? "/claimable-balances?view=records" : "/watchlist");
    if (control === "label") await page.getByRole("button", { name: "Add personal label", exact: true }).click();
    else {
      await page.getByRole("button", { name: "Page actions", exact: true }).click();
      await page.getByRole("menuitem", { name: "Save this view", exact: true }).click();
    }
    const dialog = page.getByRole("dialog");
    const input = dialog.getByRole("textbox");
    await input.fill("Keep my work");
    await input.press("Enter");
    await expect(dialog).toBeVisible();
    await expect(input).toHaveValue("Keep my work");
    await expect(input).toBeFocused();
    await expect(dialog.getByRole("alert")).toContainText("Could not save in this browser");
    // Nothing may be persisted, or reported as saved, while storage rejects writes.
    expect(await page.evaluate(key => JSON.parse(localStorage.getItem(key)!), key)).toEqual(initial);
    await page.evaluate(() => Object.assign(window, { auditAllowStorage: true }));
    await input.press("Enter");
    await expect(dialog).toBeHidden();
    const state = await page.evaluate(key => JSON.parse(localStorage.getItem(key)!), key);
    if (control === "label") expect(state.labels["ledger:65361580"]).toBe("Keep my work");
    else expect(state.views[0].name).toBe("Keep my work");
  });
}

test("watchlist consumers share one parsed snapshot after a storage update", async ({ page }) => {
  await installScopedRowFixtures(page);
  await page.addInitScript(({ key }) => localStorage.setItem(key, JSON.stringify({
    entities: Array.from({ length: 200 }, (_, i) => ({ ref: { kind: "ledger", id: String(65000000 + i) }, label: "", addedAt: "2026-11-12T12:00:00Z" })),
  })), { key });
  await page.goto("/watchlist");
  await expect(page.locator("main tbody tr")).toHaveCount(200);
  await page.evaluate(key => {
    const state = JSON.parse(localStorage.getItem(key)!);
    state.labels = { "ledger:65000000": "Shared label" };
    const next = JSON.stringify(state), parse = JSON.parse;
    Object.assign(window, { auditParseCount: 0 });
    JSON.parse = (...args: Parameters<typeof JSON.parse>) => {
      if (args[0] === next) (window as unknown as { auditParseCount: number }).auditParseCount++;
      return parse(...args);
    };
    localStorage.setItem(key, next);
    window.dispatchEvent(new Event("stellarchain-investigations"));
  }, key);
  await expect(page.getByRole("button", { name: "Shared label", exact: true })).toBeVisible();
  const parses = await page.evaluate(() => (window as unknown as { auditParseCount: number }).auditParseCount);
  await test.info().attach("snapshot-parses", { body: JSON.stringify({ entities: 200, parses }), contentType: "application/json" });
  expect(parses).toBeLessThanOrEqual(3);
});

test("watchlist links warm directories on navigation intent", async ({ page }) => {
  await installScopedRowFixtures(page);
  const directories = new Set(["/assets", "/accounts", "/contracts", "/transactions"]);
  const opensDirectory = (request: Request) => directories.has(new URL(request.url()).pathname);
  const reads: string[] = [];
  page.on("request", request => {
    if (opensDirectory(request)) reads.push(new URL(request.url()).pathname);
  });

  await page.goto("/watchlist");
  const shortcuts = page.getByRole("article", { name: "Find something to watch", exact: true });
  const assets = shortcuts.getByRole("link", { name: "Assets", exact: true });
  await assets.scrollIntoViewIfNeeded();
  await expect(assets).toBeInViewport();
  // Give production Link's viewport scheduler a chance to run.
  const idleRead = await page.waitForRequest(opensDirectory, { timeout: 1000 }).catch((error: unknown) => {
    if (error instanceof errors.TimeoutError) return null;
    throw error;
  });
  expect(idleRead).toBeNull();
  expect(reads).toEqual([]);

  const warm = page.waitForRequest(request => new URL(request.url()).pathname === "/assets");
  await assets.focus();
  await warm;
  expect(reads.every(path => path === "/assets")).toBe(true);
  await assets.press("Enter");
  await expect(page).toHaveURL("/assets");

  await page.goto("/watchlist");
  await shortcuts.getByRole("link", { name: "Accounts", exact: true }).click();
  await expect(page).toHaveURL("/accounts");
});
