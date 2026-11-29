import { test, expect, type Locator, type Page } from "@playwright/test";
import { mkdir } from "node:fs/promises";
import { installScopedRowFixtures } from "./scoped-row-fixtures";

const account = "GC7OR3GHBTAAWFNLBH52RPLSVKARSH24CAG2XON3H6YPGYLVAP64BUQ4";
const contract = "CCW67TSZV3SSS2HXMBQ5JFGCKJNXKZM7UQUWUZPUTHXSTZLEO7SJMI75";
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

async function capture(page: Page, name: string, project: string) {
  await mkdir("docs/screenshots", { recursive: true });
  await page.screenshot({
    path: `docs/screenshots/shared-rows-${name}-${project}.png`,
    fullPage: false,
    animations: "disabled",
  });
}

async function latest(page: Page, resource: "ledgers" | "transactions") {
  const response = await page.request.get(
    `/api/horizon/${resource}?order=desc&limit=1`,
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
  await capture(page, "account-transactions", info.project.name);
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
  await capture(page, "account-operations", info.project.name);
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
  await capture(page, "global-transactions", info.project.name);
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
  await capture(page, "global-operations", info.project.name);
  const tx = await latest(page, "transactions");
  await page.goto(`/transactions/${tx.hash}`);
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
  const ledger = await latest(page, "ledgers");
  await page.goto(`/ledgers/${ledger.sequence}`);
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
  await capture(page, "contract-calls", info.project.name);
});

test("pool activity keeps address links separate from its operation inspector", async ({ page }) => {
  await page.goto(
    "/liquidity-pools/a468d41d8e9b8f3c7209651608b74b7db7ac9952dcae0cdf24871d1d9c7b0088",
  );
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
    path: "/contracts/CBGSBKYMYO6OMGHQXXNOBRGVUDFUDVC2XLC3SXON5R2SNXILR7XCKKY3/transactions",
  },
  { name: "ledger", path: "/ledgers/65361580" },
]) {
  for (const isolated of [false, true]) {
    test(`${scope.name} ${isolated ? "isolated" : "scoped"} transaction controls match account lists`, async ({
      page,
    }, info) => {
      if (isolated) await installScopedRowFixtures(page);
      const loadedHashes = new Set<string>();
      const resource = new URL(scope.path, "http://localhost").pathname;
      const apiPath = "/api/horizon" + resource + (scope.name === "ledger" ? "/transactions" : "");
      page.on("response", async response => {
        const url = new URL(response.url());
        if (url.pathname !== apiPath || url.searchParams.get("limit") !== "50" ||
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
        `${scope.name}${isolated ? "-isolated" : ""}-transactions`,
        info.project.name,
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
