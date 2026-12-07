import { test, expect, type Locator, type Page, type TestInfo } from "@playwright/test";
import { installScopedRowFixtures, scopedRowIds } from "./scoped-row-fixtures";

const liveAccount = "GC7OR3GHBTAAWFNLBH52RPLSVKARSH24CAG2XON3H6YPGYLVAP64BUQ4";
const liveContract = "CCW67TSZV3SSS2HXMBQ5JFGCKJNXKZM7UQUWUZPUTHXSTZLEO7SJMI75";
const transactionRows = '[data-slot="transaction-activity-row"]';
const operationRows = '[data-slot="operation-activity-row"]';
const errors = new WeakMap<Page, string[]>();

test.beforeEach(({ page }) => {
  const messages: string[] = [];
  errors.set(page, messages);
  page.on("pageerror", (error) => messages.push(error.message));
});
test.afterEach(({ page }) => {
  expect(errors.get(page)).toEqual([]);
});

async function fits(page: Page, selector: string) {
  const width = page.viewportSize()!.width;
  await expect(page.locator(selector).first()).toBeVisible();
  const bounds = await page.locator(selector).first().boundingBox();
  expect(bounds!.x).toBeGreaterThanOrEqual(0);
  expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(width + 1);
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(width + 1);
  expect(await page.locator(selector).first().locator("button a").count()).toBe(
    0,
  );
}

async function capture(page: Page, name: string, info: TestInfo) {
  await page.screenshot({
    path: info.outputPath(`shared-rows-${name}.png`),
    fullPage: false,
    animations: "disabled",
  });
}

async function latest(page: Page, resource: "ledgers" | "transactions") {
  const response = await page.request.get(
    `/api/orion/${resource}?order=desc&limit=1`,
  );
  expect(response.ok()).toBe(true);
  return (await response.json())._embedded.records[0];
}

async function ledgerOperations(page: Page) {
  const tab = page.getByRole("tab", { name: "Operations", exact: true });
  if (await tab.isVisible()) await tab.click();
  else {
    await page.getByRole("button", { name: "More ledger sections" }).click();
    await page.getByRole("menuitem", { name: "Operations", exact: true }).click();
  }
}

async function expandOperation(row: Locator) {
  const trigger = row.locator('[data-slot="accordion-trigger"]');
  await trigger.evaluate(element => element.scrollIntoView({ block: "center", behavior: "instant" }));
  // Address and asset links intentionally sit above the stretched trigger.
  // Click its visible disclosure affordance, not a data-dependent row center.
  const position = await trigger.evaluate(element => {
    const icon = [...element.querySelectorAll<SVGElement>('[data-slot="accordion-trigger-icon"]')]
      .find(node => getComputedStyle(node).display !== "none");
    if (!icon) throw new Error("Operation disclosure icon is missing");
    const row = element.getBoundingClientRect(), bounds = icon.getBoundingClientRect();
    return { x: bounds.x - row.x + bounds.width / 2, y: bounds.y - row.y + bounds.height / 2 };
  });
  await trigger.click({ position });
}

function activityRowJourneys(liveOrion: boolean) {
  const account = liveOrion ? liveAccount : scopedRowIds.account;
  const contract = liveOrion ? liveContract : scopedRowIds.contract;

  test("account transactions retain search, navigation and operation previews", async ({
    page,
  }, info) => {
    await page.goto(`/accounts/${account}?tab=transactions`);
    const row = page.locator(transactionRows).first();
    await expect(row).toBeVisible();
    const hash = await row.getAttribute("data-transaction-hash");
    // Search is an inline field in the tab row.
    await page
      .getByRole("searchbox", { name: "Search transactions", exact: true })
      .fill(hash!.slice(0, 12));
    await expect(page.locator(transactionRows)).toHaveCount(1);
    await page
      .getByRole("searchbox", { name: "Search transactions", exact: true })
      .fill("");
    await fits(page, transactionRows);
    await row.scrollIntoViewIfNeeded();
    await capture(page, "account-transactions", info);
    await row.getByRole("button", { name: /^Preview transaction/ }).click();
    await expect(
      row.getByRole("region", { name: "Transaction details", exact: true }),
    ).toBeVisible();
    await expect(row.locator(operationRows).first()).toBeVisible();
    await expect(
      row.getByRole("link", { name: "Full transaction" }),
    ).toHaveAttribute("href", `/transactions/${hash}`);
    await row.getByRole("button", { name: /^Preview transaction/ }).click();
    const source = row.locator('[data-slot="activity-source"]');
    const href = await source.getAttribute("href");
    await source.click();
    await expect(page).toHaveURL(new URL(href!, page.url()).toString());
  });

  test("account activity and payments use the same operation rows", async ({
    page,
  }, info) => {
    await page.goto(`/accounts/${account}`);
    await fits(page, operationRows);
    const row = page.locator(operationRows).first();
    await expandOperation(row);
    await expect(
      row.locator('[data-slot="account-operation-details"]'),
    ).toBeVisible();
    await capture(page, "account-operations", info);
    await page.goto(`/accounts/${account}?tab=payments`);
    await fits(page, operationRows);
  });

  test("global records and homepage share transaction rows", async ({
    page,
  }, info) => {
    await page.goto("/transactions?view=records");
    await fits(page, transactionRows);
    const row = page.locator(transactionRows).first();
    await row.getByRole("button", { name: /^Preview transaction/ }).click();
    await expect(row.locator(operationRows).first()).toBeVisible();
    await expect(
      row.getByRole("region", { name: "Transaction details", exact: true }),
    ).toBeVisible();
    await capture(page, "global-transactions", info);
    await page.goto("/");
    await fits(page, transactionRows);
    await expect(page.locator(transactionRows)).toHaveCount(7);
  });

  test("global operations and transaction details preserve decoded inspection", async ({
    page,
  }, info) => {
    await page.goto("/operations?view=records");
    await fits(page, operationRows);
    const row = page.locator(operationRows).first();
    await expandOperation(row);
    await expect(
      row.locator('[data-slot="account-operation-details"]'),
    ).toBeVisible();
    await capture(page, "global-operations", info);
    const hash = liveOrion ? (await latest(page, "transactions")).hash : scopedRowIds.transaction;
    await page.goto(`/transactions/${hash}`);
    await fits(page, operationRows);
    const action = page.locator(operationRows).first();
    await expandOperation(action);
    await expect(
      action.locator('[data-slot="account-operation-details"]'),
    ).toBeVisible();
    await action
      .getByRole("button", { name: "Operation JSON", exact: true })
      .click();
    await expect(action.getByRole("region", { name: /^Operation \d+ JSON$/ })).toBeVisible();
  });

  test("ledger scopes and operation history render shared rows", async ({
    page,
  }) => {
    const sequence = liveOrion ? (await latest(page, "ledgers")).sequence : scopedRowIds.ledger;
    await page.goto(`/ledgers/${sequence}`);
    await fits(page, transactionRows);
    await ledgerOperations(page);
    await fits(page, operationRows);
    await page.goto("/operations?history=1");
    await fits(page, operationRows);
  });

  test("contract calls preserve their parameter inspector", async ({
    page,
  }, info) => {
    await page.goto(`/contracts/${contract}/activity`);
    await fits(page, operationRows);
    const row = page.locator(operationRows).first();
    await expandOperation(row);
    await expect(
      row.getByRole("region", { name: "Call inspector" }),
    ).toBeVisible();
    await expect(
      row.getByRole("button", { name: "Copy operation ID" }),
    ).toBeVisible();
    await capture(page, "contract-calls", info);
  });

  test("pool activity keeps address links separate from its operation inspector", async ({ page }) => {
    await page.goto(`/liquidity-pools/${scopedRowIds.pool}`);
    await page.getByRole("tab", { name: "Activity", exact: true }).click();
    await fits(page, operationRows);
    const row = page.locator(operationRows).first();
    await expandOperation(row);
    await expect(
      row.locator('[data-slot="account-operation-details"]'),
    ).toBeVisible();
    const address = row.locator('[data-slot="activity-sentence"] a[href^="/accounts/"]').first();
    await expect(address).toBeVisible();
    const href = await address.getAttribute("href");
    await address.click();
    await expect(page).toHaveURL(new URL(href!, page.url()).toString());
  });

  for (const scope of [
    {
      name: "contract",
      path: `/contracts/${scopedRowIds.contract}/transactions`,
    },
    { name: "ledger", path: `/ledgers/${scopedRowIds.ledger}` },
  ]) {
    test(`${scope.name} ${liveOrion ? "scoped" : "isolated"} transaction controls match account lists`, async ({
      page,
    }, info) => {
      const loadedHashes = new Set<string>();
      const resource = new URL(scope.path, "http://localhost").pathname;
      const apiPath = "/api/orion" + resource + (scope.name === "ledger" ? "/transactions" : "");
      page.on("response", async response => {
        const url = new URL(response.url());
        // The list's own pages: a ledger's transactions are read 200 at a time, a contract's 50.
        if (url.pathname !== apiPath || url.searchParams.get("limit") !== (scope.name === "ledger" ? "200" : "50") ||
            !response.headers()["content-type"]?.includes("json")) return;
        // A body still streaming when the test ends cannot be read; it holds no rows this test checks.
        const body = await response.json().catch(() => null);
        for (const tx of body?._embedded?.records ?? []) loadedHashes.add(tx.hash);
      });
      await page.goto(scope.path);
      await fits(page, transactionRows);
      const rows = page.locator(transactionRows);
      const hash = await rows.first().getAttribute("data-transaction-hash");
      const search = page.getByRole("searchbox", {
        name: "Search transactions",
        exact: true,
      });
      expect(await search.count()).toBe(1);
      await search.fill(hash!.slice(0, 12));
      await expect(rows).toHaveCount(1);
      await page.getByRole("button", { name: /^Filter/ }).click();
      await page
        .getByRole("combobox", { name: "Execution result", exact: true })
        .click();
      await page
        .getByRole("option", { name: "Successful", exact: true })
        .click();
      await expect(page).toHaveURL(/result=success/);
      await page
        .getByRole("dialog", { name: "Transaction filters" })
        .getByRole("button", { name: "Reset filters", exact: true })
        .click();
      await expect(page).not.toHaveURL(/[?&]tx_query=/);
      await expect(search).toHaveValue("");
      // Searching can legitimately load older cursor pages. Reset must show
      // every loaded record, including those fetched while a filter was active.
      await expect.poll(async () => {
        const visible = await rows.evaluateAll(elements => elements.map(element => element.getAttribute("data-transaction-hash")));
        return {
          missing: [...loadedHashes].filter(hash => !visible.includes(hash)),
          unexpected: visible.filter(hash => !hash || !loadedHashes.has(hash)),
        };
      }).toEqual({ missing: [], unexpected: [] });
      await page.keyboard.press("Escape");
      await fits(page, transactionRows);
      await rows.first().scrollIntoViewIfNeeded();
      await capture(
        page,
        `${scope.name}${liveOrion ? "" : "-isolated"}-transactions`,
        info,
      );
      await rows
        .first()
        .getByRole("button", { name: /^Preview transaction/ })
        .click();
      await expect(
        rows.first().getByRole("region", { name: "Transaction details", exact: true }),
      ).toBeVisible();
      await expect(rows.first().locator(operationRows).first()).toBeVisible();
      if (scope.name === "ledger") {
        await ledgerOperations(page);
        await expect(page.getByRole("tabpanel", { name: "Operations", exact: true })).toBeVisible();
        await fits(page, operationRows);
        const operation = page.locator(operationRows).first();
        await expandOperation(operation);
        await expect(
          operation.locator('[data-slot="account-operation-details"]'),
        ).toBeVisible();
      }
    });
  }
}

const unhandled = new WeakMap<Page, string[]>();
test.describe("deterministic", () => {
  test.use({ serviceWorkers: "block" });
  test.beforeEach(async ({ page, baseURL }) => {
    const origin = new URL(baseURL ?? "http://localhost:3000").origin;
    const requests: string[] = [];
    unhandled.set(page, requests);
    // Playwright checks newer routes first. Any data request falling through
    // the fixtures is reported and blocked before it can reach the network.
    await page.route(url => (url.protocol === "http:" || url.protocol === "https:") && (
      url.origin !== origin || /^\/api\/(?:directory|orion)(?:\/|$)/.test(url.pathname)
    ), route => {
      const url = new URL(route.request().url());
      requests.push(url.origin + url.pathname);
      return route.abort();
    });
    await page.clock.setFixedTime(new Date("2026-11-07T23:26:00Z"));
    await installScopedRowFixtures(page, { activityOrigin: origin });
  });
  test.afterEach(({ page }) => {
    expect(unhandled.get(page)).toEqual([]);
  });

  test("clearing a legacy operation family keeps Records open", async ({ page }) => {
    await page.goto("/operations?family=payments");
    const records = page.getByRole("tab", { name: "Records", exact: true });
    const rows = page.locator(operationRows);
    await expect(records).toHaveAttribute("aria-selected", "true");
    await expect(rows).toHaveCount(1);

    await page.getByRole("radiogroup", { name: "Operation family", exact: true })
      .getByRole("radio", { name: /^All operations/ }).click();

    // All operations on the default view: the address a fresh visit has.
    await expect(page).toHaveURL("/operations");
    await expect(records).toHaveAttribute("aria-selected", "true");
    await expect(rows.nth(1)).toBeVisible();
  });

  activityRowJourneys(false);
});

test.describe("live Orion", { tag: "@live" }, () => activityRowJourneys(true));
