import { expect, test } from "@playwright/test";
import { ORION_EPOCH_HEADER, ORION_EPOCH_PATH, ORION_EPOCH_QUERY } from "../../src/lib/network-epoch";
import { EXPLORER_NETWORK, IS_MAINNET } from "../../src/lib/orion-origin.mjs";
import { installScopedRowFixtures, scopedRowIds } from "./scoped-row-fixtures";

const first = `128.${"a".repeat(64)}`;
const second = `2.${"b".repeat(64)}`;

test("sandbox history stays scoped through an outage and a change of retained history", async ({ page }) => {
  test.skip(IS_MAINNET, "This check requires a sandbox Explorer build.");
  const oldKey = `stellarchain:watchlist:v1:${EXPLORER_NETWORK.id}:${first}`;
  const requests: string[] = [];
  let witness: string | null = null;

  await installScopedRowFixtures(page);
  await page.addInitScript(key => {
    if (sessionStorage.getItem(key)) return;
    localStorage.setItem(key, JSON.stringify(["XLM"]));
    sessionStorage.setItem(key, "seeded");
  }, oldKey);
  await page.route(`**${ORION_EPOCH_PATH}`, route => witness === null
    ? route.fulfill({ status: 503, json: { detail: "Test outage" } })
    : route.fulfill({ json: { epoch: witness } }));
  page.on("request", request => {
    if (new URL(request.url()).pathname.startsWith("/api/horizon")) requests.push(request.headers()[ORION_EPOCH_HEADER] ?? "unscoped");
  });

  await page.goto("/watchlist");
  const unavailable = page.getByRole("alert").filter({ hasText: `${EXPLORER_NETWORK.label} retained history could not be verified.` });
  await expect(unavailable).toBeVisible();
  expect(requests).toEqual([]);

  const networkSwitcher = page.getByRole("banner").getByRole("button", { name: `Network: Stellar ${EXPLORER_NETWORK.label}`, exact: true });
  await expect(networkSwitcher).toBeInViewport({ ratio: 1 });

  witness = first;
  await unavailable.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByRole("button", { name: "Remove from watchlist", exact: true })).toBeVisible();

  witness = second;
  await Promise.all([
    page.waitForEvent("domcontentloaded"),
    page.evaluate(() => window.dispatchEvent(new Event("online"))),
  ]);
  await expect(page.getByText("No watched entities yet", { exact: true })).toBeVisible();
  expect(requests).not.toContain("unscoped");
  expect(await page.evaluate(key => localStorage.getItem(key), oldKey)).toBe('["XLM"]');
});

test("sandbox Activity uses its history identity for JSON and every SDK stream connection", async ({ page, baseURL }) => {
  test.skip(IS_MAINNET, "This check requires a sandbox Explorer build.");
  const path = `/accounts/${scopedRowIds.account}`;
  const historyReads: string[] = [];
  const streams: { epoch: string | null; cursor: string | null }[] = [];
  await installScopedRowFixtures(page, { activityOrigin: new URL(baseURL!).origin });
  await page.route(`**${ORION_EPOCH_PATH}`, route => route.fulfill({ json: { epoch: first } }));
  await page.route(url => url.pathname === `/api/horizon${path}/operations`, route => {
    const request = route.request();
    if (!request.headers().accept?.includes("text/event-stream")) {
      historyReads.push(request.headers()[ORION_EPOCH_HEADER] ?? "unscoped");
      return route.fallback();
    }
    const { searchParams } = new URL(request.url());
    streams.push({ epoch: searchParams.get(ORION_EPOCH_QUERY), cursor: searchParams.get("cursor") });
    // Orion may ask the SDK to reconnect with the exact cursor.
    return streams.length === 1
      ? route.fulfill({ contentType: "text/event-stream", body: "event: close\ndata: reconnect\n\n" })
      : route.fulfill({ status: 204 });
  });

  await page.goto(path);
  await expect.poll(() => historyReads).toContain(first);
  await expect.poll(() => streams.length).toBeGreaterThanOrEqual(2);
  expect(historyReads).not.toContain("unscoped");
  expect(streams[0]).toEqual({ epoch: first, cursor: expect.stringMatching(/^\d+$/) });
  expect(streams[1]).toEqual(streams[0]);
});

test("browser tools stay usable during a history outage and ledger lookups wait for recovery", async ({ page }) => {
  const historyReads: string[] = [];
  let epoch: string | null = null;
  await page.route(`**${ORION_EPOCH_PATH}`, route => epoch
    ? route.fulfill({ json: { epoch } })
    : route.fulfill({ status: 503, json: { detail: "Test history outage" } }));
  await page.route(url => url.pathname.startsWith("/api/horizon"), route => {
    historyReads.push(new URL(route.request().url()).pathname);
    return route.fulfill({ status: 503, json: { detail: "Test provider outage" } });
  });

  await page.goto("/tools?tool=evidence");
  await page.locator("[data-tool-ready]").waitFor();
  await expect(page.getByRole("button", { name: "Choose evidence file" })).toBeVisible();
  await page.getByLabel("Evidence file").setInputFiles({ name: "invalid.json", mimeType: "application/json", buffer: Buffer.from("{") });
  await expect(page.getByText("File verification failed", { exact: true })).toBeVisible();

  const account = "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN";
  await page.goto(`/tools?tool=address#q=${account}`);
  await expect(page.getByRole("textbox", { name: "Address, hex id or asset" })).toHaveValue(account);
  await expect(page.getByRole("heading", { name: "Account", exact: true })).toBeVisible();

  await page.goto("/tools");
  await expect(page.getByRole("textbox", { name: "Base64 XDR" })).toBeVisible();
  const tools = page.getByRole("navigation", { name: "Tools" });
  await expect(page.locator("[data-slot='section-tabs']").filter({ has: tools })).toHaveAttribute("data-measured", "true");
  const ledgerTab = tools.getByRole("link", { name: "Ledger time" });
  if (await ledgerTab.isVisible()) {
    await ledgerTab.press("Enter");
  } else {
    await page.getByRole("button", { name: "More tools" }).press("Enter");
    await page.getByRole("menuitem", { name: "Ledger time" }).press("Enter");
  }
  await expect(page).toHaveURL(/\/tools\?tool=ledger$/);
  const ledgerInput = page.getByRole("textbox", { name: "Ledger sequence" });
  if (IS_MAINNET) {
    await expect(ledgerInput).toBeVisible();
    return;
  }

  const unavailable = page.getByRole("alert").filter({ hasText: `${EXPLORER_NETWORK.label} retained history could not be verified.` });
  await expect(unavailable).toBeVisible();
  await expect(ledgerTab).toHaveAttribute("aria-current", "page");
  await expect(ledgerInput).toHaveCount(0);
  expect(historyReads).toEqual([]);

  epoch = `1.${"a".repeat(64)}`;
  await unavailable.getByRole("button", { name: "Try again" }).click();
  await expect(ledgerInput).toBeVisible();
  await expect(unavailable).toHaveCount(0);
});
