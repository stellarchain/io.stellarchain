import { expect, test, type Page } from "@playwright/test";
import { installScopedRowFixtures, scopedRowIds } from "./scoped-row-fixtures";

const { account, ledger } = scopedRowIds;
const sender = "GDUY7J7A33TQWOSOQGDO776GGLM3UQERL4J3SPT56F6YS4ID7MLDERI4";
const accountPath = `/accounts/${account}`;
const operationsPath = `/api/horizon${accountPath}/operations`;
const isActivityHead = (url: URL) => url.pathname === operationsPath &&
  url.searchParams.get("limit") === "200" && !url.searchParams.has("cursor");
const isTransactionHead = (url: URL) => url.pathname === `/api/horizon${accountPath}/transactions` &&
  url.searchParams.get("limit") === "25" && !url.searchParams.has("cursor");

function payment(sequence: number, createdAt: string, amount: string, transactionIndex = 2) {
  const parent = (BigInt(sequence) << BigInt(32)) + (BigInt(transactionIndex) << BigInt(12));
  const id = String(parent + BigInt(1));
  const hash = parent.toString(16).padStart(64, "0");
  return {
    operation: {
      id, paging_token: id, transaction_hash: hash, type: "payment",
      source_account: sender, from: sender, to: account, created_at: createdAt,
      transaction_successful: true, asset_type: "native", amount,
    },
    transaction: {
      id: hash, hash, paging_token: String(parent), ledger: sequence, source_account: sender,
      created_at: createdAt, successful: true, fee_charged: "100", operation_count: 1, memo_type: "none",
    },
  };
}

const healthy = payment(ledger, "2026-11-07T23:25:42Z", "10.0000001");
const dust = payment(ledger + 1, "2026-11-07T23:25:47Z", "0.0000001");
const sameLedgerDust = payment(ledger, healthy.transaction.created_at, "0.0000001", 3);

interface BrowserFixture {
  activityAnnouncements: {
    count: () => number;
    publish: (record: unknown) => void;
  };
  dustRowAppeared: () => boolean;
  setActivityHidden: (hidden: boolean) => void;
}

async function fixture(page: Page, origin: string, incoming: typeof dust, reportCoverage = false) {
  await installScopedRowFixtures(page, { activityOrigin: origin });
  await page.clock.install();
  await page.addInitScript(path => {
    const sources = new Set<(record: unknown) => void>();
    const fetchOther = window.fetch.bind(window);
    window.fetch = (input, init) => {
      const url = new URL(input instanceof Request ? input.url : input, location.href);
      if (url.pathname !== path || new Headers(init?.headers).get("accept") !== "text/event-stream")
        return fetchOther(input, init);
      const stream = new ReadableStream({
        start(controller) {
          const publish = (record: unknown) =>
            controller.enqueue(new TextEncoder().encode("data: " + JSON.stringify(record) + "\n\n"));
          sources.add(publish);
          init?.signal?.addEventListener("abort", () => {
            sources.delete(publish);
            controller.error(init.signal?.reason);
          }, { once: true });
        },
      });
      return Promise.resolve(new Response(stream, { headers: { "Content-Type": "text/event-stream" } }));
    };
    let hidden = false;
    Object.defineProperty(document, "hidden", { get: () => hidden });
    Object.assign(window, {
      activityAnnouncements: {
        count: () => sources.size,
        publish: (record: unknown) => { for (const publish of sources) publish(record); },
      },
      setActivityHidden(value: boolean) {
        hidden = value;
        document.dispatchEvent(new Event("visibilitychange"));
      },
    });
  }, operationsPath);

  let transactionArrived = false, operationArrived = false;
  let transactionReads = 0, activityReads = 0, staleActivityReads = 0;
  // The first Activity page is already exhausted. A newly observed transaction
  // must not inherit that coverage from the older head.
  const collection = (records: unknown[]) => ({ _embedded: { records }, has_more: false });
  await page.route(isTransactionHead, route => {
    transactionReads++;
    return route.fulfill({ json: collection(
      transactionArrived ? [incoming.transaction, healthy.transaction] : [healthy.transaction],
    ) });
  });
  await page.route(isActivityHead, route => {
    activityReads++;
    if (transactionArrived && !operationArrived) staleActivityReads++;
    const coverage = reportCoverage ? {
      complete: true, minimum_ledger: ledger - 1, valid_through: operationArrived ? incoming.transaction.ledger : ledger,
    } : undefined;
    return route.fulfill({ json: {
      ...collection(operationArrived ? [incoming.operation, healthy.operation] : [healthy.operation]), coverage,
    } });
  });

  await page.goto(accountPath + "?tab=transactions");
  const panel = page.getByRole("region", { name: "Transactions", exact: true });
  const rowSelector = (hash: string) => `[data-transaction-hash="${hash}"]`;
  const healthyRow = panel.locator(rowSelector(healthy.transaction.hash));
  const dustRow = panel.locator(rowSelector(incoming.transaction.hash));
  const hideSpam = panel.getByRole("switch", { name: "Hide spam" });
  const spamCount = panel.locator('[data-slot="spam-count"]');
  const activeStreams = () => page.evaluate(() => (window as unknown as BrowserFixture).activityAnnouncements.count());
  await expect(healthyRow).toBeVisible();
  await expect(hideSpam).toBeChecked();
  await expect.poll(activeStreams).toBe(1);
  expect(activityReads).toBe(1);

  await page.evaluate(selector => {
    let appeared = document.querySelector(selector) !== null;
    new MutationObserver(records => {
      for (const record of records) {
        for (const node of record.addedNodes) {
          if (node instanceof Element && (node.matches(selector) || node.querySelector(selector))) appeared = true;
        }
      }
    }).observe(document.body, { childList: true, subtree: true });
    Object.assign(window, { dustRowAppeared: () => appeared });
  }, rowSelector(incoming.transaction.hash));

  return {
    healthyRow, dustRow, spamCount, hideSpam, activeStreams,
    checking: panel.getByText(/\b1 being checked\b/),
    transactionReads: () => transactionReads,
    activityReads: () => activityReads,
    staleActivityReads: () => staleActivityReads,
    setHidden: (hidden: boolean) => page.evaluate(hidden => (window as unknown as BrowserFixture).setActivityHidden(hidden), hidden),
    async deliverTransaction() {
      transactionArrived = true;
      const poll = page.waitForResponse(response => isTransactionHead(new URL(response.url())));
      await page.clock.runFor(12000);
      await (await poll).finished();
    },
    async deliverOperation(announce: boolean) {
      operationArrived = true;
      if (announce) {
        await page.evaluate(record => (window as unknown as BrowserFixture).activityAnnouncements.publish(record), incoming.operation);
      }
    },
    dustRowAppeared: () => page.evaluate(() => (window as unknown as BrowserFixture).dustRowAppeared()),
  };
}

for (const order of ["operation first", "transaction first", "polling without an announcement"] as const) {
  test(`Account Transactions classifies live dust without flashing the row with ${order}`, async ({ page, baseURL }) => {
    // A later parent can be outside the old head even when the ledger and close time match.
    const history = await fixture(page, new URL(baseURL!).origin,
      order === "transaction first" ? sameLedgerDust : dust, order !== "operation first");
    if (order === "operation first") {
      await history.deliverOperation(true);
      await page.clock.runFor(2600);
    }
    await history.deliverTransaction();
    await expect(history.healthyRow).toBeVisible();
    if (order !== "operation first") {
      // Give the current transaction render and the stale Activity head time to settle.
      await page.clock.runFor(2600);
      await expect.soft(history.checking).toBeVisible({ timeout: 2000 });
      await expect(history.healthyRow).toBeVisible();
      expect.soft(await history.dustRowAppeared()).toBe(false);
      await history.deliverOperation(order === "transaction first");
    }

    await page.clock.runFor(25000);
    await expect(history.spamCount).toHaveAttribute("data-count", "1", { timeout: 5000 });
    await expect(history.healthyRow).toBeVisible();
    await expect(history.dustRow).toHaveCount(0);
    expect(await history.dustRowAppeared()).toBe(false);
    expect(history.activityReads()).toBeGreaterThan(1);
    if (order !== "operation first") expect(history.staleActivityReads()).toBeGreaterThan(0);
    await history.hideSpam.click();
    await expect(history.dustRow).toHaveAttribute("data-spam", "dust");
  });
}

test("Account Transactions waits while paused or hidden and classifies new dust after resuming", async ({ page, baseURL }) => {
  const history = await fixture(page, new URL(baseURL!).origin, dust);
  const live = page.getByRole("switch", { name: "Live updates", exact: true });
  await live.click();
  await expect(live).not.toBeChecked();
  await expect.poll(history.activeStreams).toBe(0);
  const pausedReads = [history.activityReads(), history.transactionReads()];
  await history.deliverOperation(false);
  await page.clock.runFor(12000);
  expect([history.activityReads(), history.transactionReads()]).toEqual(pausedReads);
  await history.setHidden(true);
  await live.click();
  await expect(live).toBeChecked();
  await page.clock.runFor(12000);
  expect(await history.activeStreams()).toBe(0);
  expect([history.activityReads(), history.transactionReads()]).toEqual(pausedReads);

  await history.setHidden(false);
  await expect.poll(history.activeStreams).toBe(1);
  await history.deliverTransaction();
  await page.clock.runFor(12000);
  await expect(history.spamCount).toHaveAttribute("data-count", "1", { timeout: 5000 });
  await expect(history.healthyRow).toBeVisible();
  await expect(history.dustRow).toHaveCount(0);
  expect(await history.dustRowAppeared()).toBe(false);
});

test("pinned Account Transactions finishes older evidence while Live is paused", async ({ page, baseURL }) => {
  await installScopedRowFixtures(page, { activityOrigin: new URL(baseURL!).origin });
  await page.clock.install();
  const older = payment(ledger - 1, "2026-11-07T23:25:37Z", "10.0000001");
  const cursor = healthy.transaction.paging_token;
  const activityCursors: (string | null)[] = [];
  const transactionGate = Promise.withResolvers<void>();
  await page.route(url => url.pathname === `/api/horizon${accountPath}/transactions` &&
    url.searchParams.get("limit") === "25" && url.searchParams.get("cursor") === cursor, async route => {
    await transactionGate.promise;
    return route.fulfill({ json: { _embedded: { records: [older.transaction] }, has_more: false } });
  });
  await page.route(url => url.pathname === operationsPath && url.searchParams.get("limit") === "200", route => {
    const current = new URL(route.request().url()).searchParams.get("cursor");
    activityCursors.push(current);
    const record = current === null ? healthy.operation : older.operation;
    return route.fulfill({ json: { _embedded: { records: [record] }, has_more: current === null } });
  });

  try {
    await page.goto(`${accountPath}?tab=transactions&cursor=${cursor}`);
    const live = page.getByRole("switch", { name: "Live updates", exact: true });
    const panel = page.getByRole("region", { name: "Transactions", exact: true });
    const row = panel.locator(`[data-transaction-hash="${older.transaction.hash}"]`);
    await expect.poll(() => activityCursors).toEqual([null]);
    await live.click();
    await expect(live).not.toBeChecked();
    transactionGate.resolve();

    await expect(row).toBeVisible({ timeout: 5000 });
    await expect(live).not.toBeChecked();
    await expect(panel.locator('[data-slot="spam-count"]')).toHaveAttribute("data-count", "0");
    await page.clock.runFor(12000);
    expect(activityCursors).toEqual([null, healthy.operation.paging_token]);
  } finally {
    transactionGate.resolve();
  }
});
