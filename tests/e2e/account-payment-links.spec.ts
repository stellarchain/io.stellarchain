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
const next = (owner: string, cursor: string) => ({ href: `https://pubnet.stellarchain.io/accounts/${owner}/payments?limit=50&order=desc&cursor=${encodeURIComponent(cursor)}` });

test("Account Payments rejects a foreign next link and retries the exact continuation", async ({ page, baseURL }) => {
  await installScopedRowFixtures(page, { activityOrigin: new URL(baseURL!).origin });
  await page.clock.install();
  const received: (string | null)[] = [];
  let correct = false;
  await page.route(url => url.pathname === `/api/horizon${path}`, route => {
    const cursor = new URL(route.request().url()).searchParams.get("cursor");
    received.push(cursor);
    if (cursor === null)
      return route.fulfill({ json: { _embedded: { records: [first] }, _links: { next: next(account, firstCursor) } } });
    if (cursor === firstCursor)
      return route.fulfill({ json: { _embedded: { records: [older] }, _links: { next: correct ? next(account, nextCursor) : next(other, foreignCursor) } } });
    return route.fulfill({ json: { _embedded: { records: cursor === nextCursor ? [last] : [] }, has_more: false } });
  });
  await page.goto(`/accounts/${account}?tab=payments`);
  await page.clock.pauseAt(await page.evaluate(() => Date.now() + 1000));
  const list = page.getByRole("region", { name: "Payment operations", exact: true });
  const row = (id: string) => list.locator(`[data-operation-id="${id}"]`);
  const retry = list.getByRole("button", { name: "Try again", exact: true });
  const scrollToContinuation = () => list.evaluate(element => element.querySelector('[data-slot="infinite-scroll"]')?.scrollIntoView({ block: "center" }));
  await expect(row(first.id)).toBeVisible();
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
