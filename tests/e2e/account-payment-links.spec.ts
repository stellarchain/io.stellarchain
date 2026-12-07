import { expect, test } from "@playwright/test";
import { installScopedRowFixtures, scopedRowIds } from "./scoped-row-fixtures";

const { account, ledger } = scopedRowIds;
const other = "GDUY7J7A33TQWOSOQGDO776GGLM3UQERL4J3SPT56F6YS4ID7MLDERI4";
const path = `/accounts/${account}/payments`;
const firstCursor = "older + exact", nextCursor = "one more / exact", foreignCursor = "266265949329491969";

function payment(order: number, paging_token: string, amount: string) {
  const id = ((BigInt(ledger) << BigInt(32)) + BigInt(order * 4096 + 1)).toString();
  return {
    id, paging_token, amount, type: "payment", asset_type: "native", transaction_successful: true,
    source_account: other, from: other, to: account, transaction_hash: "b".repeat(64), created_at: "2026-11-07T23:25:42Z",
  };
}

const first = payment(100, firstCursor, "12.5000000");
const older = payment(99, nextCursor, "7.0000000");
const last = payment(98, "last", "1.0000000");
const next = (owner: string, cursor: string, limit = 50) => ({ href: `https://pubnet.stellarchain.io/accounts/${owner}/payments?limit=${limit}&order=desc&cursor=${encodeURIComponent(cursor)}` });

test("Account Payments rejects a foreign next link and retries the exact continuation", async ({ page, baseURL }) => {
  await installScopedRowFixtures(page, { activityOrigin: new URL(baseURL!).origin });
  await page.clock.install();
  const received: (string | null)[] = [];
  let correct = false;
  await page.route(url => url.pathname === `/api/orion${path}`, route => {
    const cursor = new URL(route.request().url()).searchParams.get("cursor");
    received.push(cursor);
    if (cursor === null)
      return route.fulfill({ json: { _embedded: { records: [first] }, _links: { next: next(account, firstCursor) } } });
    if (cursor === firstCursor)
      return route.fulfill({ json: { _embedded: { records: [older] }, _links: { next: correct ? next(account, nextCursor) : next(other, foreignCursor) } } });
    return route.fulfill({ json: { _embedded: { records: cursor === nextCursor ? [last] : [] }, has_more: false } });
  });
  await page.goto(`/accounts/${account}?tab=payments`);
  const list = page.getByRole("region", { name: "Payment operations", exact: true });
  const row = (id: string) => list.locator(`[data-operation-id="${id}"]`);
  const retry = list.getByRole("button", { name: "Try again", exact: true });
  const scrollToContinuation = () => list.evaluate(element => element.querySelector('[data-slot="infinite-scroll"]')?.scrollIntoView({ block: "center" }));
  await expect(row(first.id)).toBeVisible();
  // Let the streamed page hydrate before pausing the browser clock: React reveals it on timers.
  await page.clock.pauseAt(await page.evaluate(() => Date.now() + 1000));
  await scrollToContinuation();
  await expect(retry.or(row(older.id))).toBeVisible();
  await expect(row(older.id)).toHaveCount(0, { timeout: 1000 });
  await expect(row(first.id)).toBeVisible();
  expect(received).toEqual([null, firstCursor]);

  correct = true;
  await retry.click();
  await expect(row(older.id)).toBeVisible();
  await scrollToContinuation();
  await expect(row(last.id)).toBeVisible();
  await expect(retry).toHaveCount(0);
  expect(received).toEqual([null, firstCursor, firstCursor, nextCursor]);
});

for (const tab of ["payments", "flow"] as const) {
  test(`${tab} holds verified evidence when an opaque continuation returns a newer payment`, async ({ page, baseURL }) => {
    await installScopedRowFixtures(page, { activityOrigin: new URL(baseURL!).origin });
    await page.clock.install();
    const requests: (string | null)[] = [];
    const newer = payment(101, "different opaque token", "765.4321000");
    const limit = tab === "flow" ? 200 : 50;
    await page.route(url => url.pathname === `/api/orion${path}`, route => {
      const { searchParams } = new URL(route.request().url());
      const cursor = searchParams.get("cursor");
      expect(searchParams.get("limit")).toBe(String(limit));
      requests.push(cursor);
      return route.fulfill({ json: cursor === null
        ? { _embedded: { records: [first] }, _links: { next: next(account, firstCursor, limit) } }
        : { _embedded: { records: [requests.length === 2 ? newer : older] }, has_more: false } });
    });

    await page.goto(`/accounts/${account}?tab=${tab}`);
    // Each tab pauses the browser clock once its streamed page has hydrated.
    const pauseClock = async () => page.clock.pauseAt(await page.evaluate(() => Date.now() + 1000));
    const outOfOrder = /The payment continuation is out of order/;
    if (tab === "payments") {
      const list = page.getByRole("region", { name: "Payment operations", exact: true });
      const row = (id: string) => list.locator(`[data-operation-id="${id}"]`);
      await expect(row(first.id)).toBeVisible();
      await pauseClock();
      await list.evaluate(element => element.querySelector('[data-slot="infinite-scroll"]')?.scrollIntoView({ block: "center" }));
      await expect(list.getByText(outOfOrder)).toBeVisible();
      await expect(row(first.id)).toBeVisible();
      await expect(row(newer.id)).toHaveCount(0);
      await list.getByRole("button", { name: "Try again", exact: true }).click();
      await expect(row(older.id)).toBeVisible();
      await expect(list.getByText(outOfOrder)).toHaveCount(0);
    } else {
      const flow = page.getByRole("article", { name: "Payment flow", exact: true });
      const scope = flow.locator('[data-slot="flow-scope"]');
      const graph = flow.getByRole("region", { name: "Received from 1 address", exact: true });
      await expect(graph).toContainText("12.5 XLM");
      await pauseClock();
      const load = flow.getByRole("button", { name: "Load older", exact: true });
      await load.click();
      await expect(scope).toContainText(outOfOrder);
      await expect(scope).toContainText("From the one payment record loaded");
      await expect(graph).toContainText("12.5 XLM");
      await load.click();
      await expect(graph).toContainText("19.5 XLM");
      await expect(scope).toContainText("From the last 2 payment records loaded");
      await expect(scope).not.toContainText(outOfOrder);
    }
    expect(requests).toEqual([null, firstCursor, firstCursor]);
  });
}
