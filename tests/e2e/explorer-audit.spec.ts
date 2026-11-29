import { test, expect } from "@playwright/test";
import axe from "axe-core";
import { StrKey } from "@stellar/stellar-sdk/base";
import { installScopedRowFixtures } from "./scoped-row-fixtures";

const contract = "CBGSBKYMYO6OMGHQXXNOBRGVUDFUDVC2XLC3SXON5R2SNXILR7XCKKY3";

test("entity tabs identify the record and section", async ({ page }) => {
  await installScopedRowFixtures(page);
  await page.goto(`/contracts/${contract}/transactions`);
  await expect(page).toHaveTitle(/CBGSBKYM.*XCKKY3.*Transactions/);
  await page.goto("/ledgers/65361580");
  await expect(page).toHaveTitle(/Ledger 65,361,580/);
  await page.goto("/assets/XLM/holders");
  await expect(page).toHaveTitle(/XLM.*Holders/);
});

test("native asset headers use the official asset icon", async ({ page }) => {
  await installScopedRowFixtures(page);
  await page.goto("/assets/XLM/holders");
  const header = page.locator("main header").first();
  await expect(header).toBeVisible();
  expect(await header.locator('[data-asset-icon="XLM"]').count()).toBe(1);
  await expect(header.locator("img")).toHaveAttribute("src", "/assets/stellar-xlm.svg");
  await expect.poll(() => header.locator("img").evaluate(image => (image as HTMLImageElement).naturalWidth)).toBe(256);
});

test("scrolled record controls remain clear of the sticky context bar", async ({ page }) => {
  await installScopedRowFixtures(page);
  await page.goto("/ledgers/65361580");
  const row = page.locator('[data-slot="transaction-activity-row"]').nth(7);
  await expect(row).toBeVisible();
  await row.evaluate(element => element.scrollIntoView({ block: "start", behavior: "instant" }));
  const trigger = row.getByRole("button", { name: /^Preview transaction/ });
  const uncovered = await trigger.evaluate(element => {
    const bounds = element.getBoundingClientRect();
    const hit = document.elementFromPoint(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2);
    return !!hit && (hit === element || element.contains(hit));
  });
  expect(uncovered).toBe(true);
  await trigger.click();
  await expect(row.getByRole("region", { name: "Transaction details", exact: true })).toBeVisible();
});

test("hidden lists suspend polling and close scoped streams, then catch up on return", async ({ page }) => {
  // Deliberate visibility/stream simulation: headless Chrome keeps its tabs
  // visible. Test the browser events directly, with deterministic API fixtures.
  await page.addInitScript(() => {
    let hidden = false;
    Object.defineProperty(document, "hidden", { get: () => hidden });
    Object.defineProperty(document, "visibilityState", { get: () => hidden ? "hidden" : "visible" });
    Object.assign(window, {
      SharedWorker: undefined,
      auditVisibility(value: boolean) {
        hidden = value;
        document.dispatchEvent(new Event("visibilitychange"));
      },
      auditStreams: [] as { url: string; closed: boolean }[],
      EventSource: class {
        record: { url: string; closed: boolean };
        constructor(url: string) {
          this.record = { url, closed: false };
          (window as unknown as { auditStreams: { url: string; closed: boolean }[] }).auditStreams.push(this.record);
        }
        close() { this.record.closed = true; }
      },
    });
  });
  await page.clock.install();
  await installScopedRowFixtures(page);
  let reads = 0;
  page.on("request", request => {
    const url = new URL(request.url());
    if (url.pathname === `/api/horizon/contracts/${contract}/transactions`) reads++;
  });
  await page.goto(`/contracts/${contract}/transactions`);
  await expect(page.locator('[data-slot="transaction-activity-row"]').first()).toBeVisible();
  const streams = () => page.evaluate(() => (window as unknown as {
    auditStreams: { closed: boolean }[];
  }).auditStreams.filter(stream => !stream.closed).length);
  await expect.poll(streams).toBe(1);
  await page.clock.fastForward(10_001);
  await expect.poll(() => reads).toBeGreaterThan(1);
  await page.evaluate(() => (window as unknown as { auditVisibility: (value: boolean) => void }).auditVisibility(true));
  const before = reads;
  await page.clock.fastForward(30_001);
  expect(reads).toBe(before);
  await expect.poll(streams).toBe(0);
  await page.evaluate(() => (window as unknown as { auditVisibility: (value: boolean) => void }).auditVisibility(false));
  await expect.poll(() => reads).toBeGreaterThan(before);
  await expect.poll(streams).toBe(1);
  await page.getByRole("switch", { name: "Live updates" }).click();
  await expect.poll(streams).toBe(0);
  const paused = reads;
  await page.clock.fastForward(30_001);
  expect(reads).toBe(paused);
});

test("the contract directory reserves its initial rows while data loads", async ({ page }) => {
  await installScopedRowFixtures(page);
  let release!: () => void;
  const ready = new Promise<void>(resolve => { release = resolve; });
  await page.route("**/api/horizon/contracts?**", async route => {
    await ready;
    await route.fulfill({ json: {
      _embedded: {
        total_indexed: 20,
        records: Array.from({ length: 20 }, (_, index) => ({
          contract_id: StrKey.encodeContract(Buffer.alloc(32, index)),
          executable_type: "wasm", invocations_24h: 20 - index,
        })),
      },
    } });
  });
  await page.goto("/contracts");
  const table = page.getByRole("table", { name: "Stellar contracts" });
  await expect(table.locator('[data-slot="skeleton"]').first()).toBeVisible();
  const loadingHeight = (await table.boundingBox())!.height;
  release();
  await expect(table.locator('tbody tr')).toHaveCount(20);
  await expect(table.locator('[data-slot="skeleton"]')).toHaveCount(0);
  const loadedHeight = (await table.boundingBox())!.height;
  expect(Math.abs(loadedHeight - loadingHeight)).toBeLessThan(64);
});

test("a legacy directory marker preserves the typed contract watchlist", async ({ page }) => {
  await installScopedRowFixtures(page);
  const saved = [
    { contract_id: StrKey.encodeContract(Buffer.alloc(32, 1)), executable_type: "wasm", invocations_24h: 90 },
    { contract_id: StrKey.encodeContract(Buffer.alloc(32, 2)), executable_type: "stellar_asset", invocations_24h: 40 },
    { contract_id: StrKey.encodeContract(Buffer.alloc(32, 3)), executable_type: "wasm", invocations_24h: 10 },
  ];
  await page.addInitScript(entities => {
    localStorage.setItem("stellarchain:investigations:v1", JSON.stringify({ entities }));
  }, saved.map(row => ({
    ref: { kind: "contract", id: row.contract_id },
    label: "",
    addedAt: "2026-11-12T12:00:00Z",
  })));
  await page.route("**/api/horizon/contracts?**", route =>
    route.fulfill({ json: { _embedded: { records: [], total_indexed: 0 } } }),
  );
  await page.route("**/api/horizon/contracts/C*", route => {
    const id = new URL(route.request().url()).pathname.split("/").at(-1);
    const record = saved.find(row => row.contract_id === id);
    return record ? route.fulfill({ json: record }) : route.fallback();
  });
  let rankingReads = 0;
  await page.route("**/api/horizon/contracts/rankings?**", route => {
    rankingReads++;
    return route.fulfill({ json: { _embedded: { records: [] }, total_count: 0 } });
  });

  await page.goto("/contracts?panel=directory&view=saved&type=wasm&order=asc&period=7d");
  const collections = page.getByRole("tablist", { name: "Contract collections", exact: true });
  await expect(collections.getByRole("tab", { name: /^Watchlist/ })).toHaveAttribute("aria-selected", "true");
  const links = page.getByRole("table", { name: "Stellar contracts", exact: true })
    .locator('tbody a[href^="/contracts/"]:not([href$="/code"])');
  await expect(links).toHaveCount(2);
  await expect(links.nth(0)).toHaveAttribute("href", "/contracts/" + saved[2].contract_id);
  await expect(links.nth(1)).toHaveAttribute("href", "/contracts/" + saved[0].contract_id);
  await page.getByRole("button", { name: "Filter contracts · 1 active", exact: true }).click();
  await page.getByRole("button", { name: "Reset filters", exact: true }).click();
  await expect(collections.getByRole("tab", { name: /^Watchlist/ })).toHaveAttribute("aria-selected", "true");
  await expect(links).toHaveCount(3);
  expect(rankingReads).toBe(0);
});

test("the archived contract directory and explicit Function mix remain available", async ({ page }) => {
  await installScopedRowFixtures(page);
  await page.route("**/api/horizon/contracts?**", route => route.fulfill({ json: { _embedded: {
    records: [],
    invocations_24h: 5,
    top_functions_24h: [{ function_name: "swap", calls_24h: 5 }],
  } } }));
  const workspace = page.getByRole("tablist", { name: "Contract workspace", exact: true });

  await page.goto("/contracts?panel=directory");
  await expect(workspace.getByRole("tab", { name: "Contracts", exact: true })).toHaveAttribute("aria-selected", "true");
  await expect(page.getByRole("table", { name: "Stellar contracts", exact: true })).toBeVisible();

  await page.goto("/contracts?panel=functions&view=saved&type=wasm&order=asc");
  await expect(workspace.getByRole("tab", { name: "Function mix", exact: true })).toHaveAttribute("aria-selected", "true");
  await expect(page.getByText("swap()", { exact: true })).toBeVisible();
});

test("live ledger labels meet text contrast requirements in both themes", async ({ page }) => {
  await installScopedRowFixtures(page);
  await page.goto("/");
  const network = page.getByRole("region", { name: "Live network", exact: true });
  await expect(network.locator('dl[aria-live="polite"]')).toBeVisible();
  await page.addScriptTag({ content: axe.source });
  for (const dark of [false, true]) {
    await page.evaluate(value => document.documentElement.classList.toggle("dark", value), dark);
    await page.waitForTimeout(250); // Allow the existing color transitions to finish.
    const result = await page.evaluate(async () => {
      const engine = (window as unknown as { axe: typeof axe }).axe;
      return engine.run('[aria-label="Live network"]', { runOnly: ["color-contrast"] });
    });
    expect(result.violations.map(violation => ({ id: violation.id, nodes: violation.nodes.map(node => node.target) }))).toEqual([]);
  }
});

test("workspace navigation keeps the same active colors across main sections", async ({ page }) => {
  await installScopedRowFixtures(page);
  let colors: { background: string; foreground: string } | undefined;
  for (const [path, name] of [["/", "Overview"], ["/analytics", "Analytics"], ["/watchlist", "Watchlist"]]) {
    await page.goto(path);
    const link = page.getByRole("navigation", { name: "Footer workspace", exact: true }).getByRole("link", { name, exact: true });
    await expect(link).toHaveAttribute("aria-current", "page");
    if (!colors) colors = await link.evaluate(element => ({ background: getComputedStyle(element).backgroundColor, foreground: getComputedStyle(element).color }));
    else {
      await expect(link).toHaveCSS("background-color", colors.background);
      await expect(link).toHaveCSS("color", colors.foreground);
    }
  }
});

test("dense record links keep usable hit areas and XDR tabs own their panel", async ({ page }) => {
  await installScopedRowFixtures(page);
  await page.goto("/ledgers/65361580");
  const row = page.locator('[data-slot="transaction-activity-row"]').first();
  for (const slot of ["activity-hash", "activity-source"]) {
    const link = row.locator(`[data-slot="${slot}"]`);
    await expect(link).toBeVisible();
    expect((await link.boundingBox())!.height).toBeGreaterThanOrEqual(24);
  }
  await row.getByRole("link", { name: /^Open transaction/ }).click();
  const tabs = page.getByRole("tablist", { name: "Transaction data", exact: true });
  await expect(tabs).toBeVisible();
  for (const tab of await tabs.getByRole("tab").all()) {
    await tab.click();
    const target = await tab.getAttribute("aria-controls");
    expect(target).toBeTruthy();
    await expect(page.locator(`[id="${target}"]`)).toHaveRole("tabpanel");
    await expect(page.locator(`[id="${target}"]`)).toBeVisible();
  }
});
