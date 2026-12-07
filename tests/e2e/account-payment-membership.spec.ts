import { expect, test } from "@playwright/test";
import { installScopedRowFixtures, scopedRowIds } from "./scoped-row-fixtures";

const { account, ledger } = scopedRowIds;
const sender = "GDUY7J7A33TQWOSOQGDO776GGLM3UQERL4J3SPT56F6YS4ID7MLDERI4";
const foreignRecipient = "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN";
const path = `/accounts/${account}`;
const payment = (order: number, to: string, amount: string) => {
  const id = (BigInt(ledger) * BigInt(4294967296) + BigInt(order * 4096 + 1)).toString();
  return { id, paging_token: id, type: "payment", type_i: 1, transaction_successful: true,
    source_account: sender, from: sender, to, amount, asset_type: "native", transaction_hash: "b".repeat(64),
    created_at: "2026-11-07T23:25:42Z" };
};
const own = payment(100, account, "12.5000000");
const foreign = payment(99, foreignRecipient, "765.4321000");
const older = payment(98, account, "7.0000000");

for (const continuation of [false, true]) {
  test(`Account Payments rejects an unrelated ${continuation ? "continuation" : "head"} and retries the same request`, async ({ page, baseURL }) => {
    await installScopedRowFixtures(page, { activityOrigin: new URL(baseURL!).origin });
    await page.clock.install();
    const paths: (string | null)[] = [];
    let continued = 0;
    await page.route(url => url.pathname === `/api/orion${path}/payments`, route => {
      const cursor = new URL(route.request().url()).searchParams.get("cursor");
      paths.push(cursor);
      const records = continuation
        ? cursor === null ? [own] : [++continued === 1 ? foreign : older]
        : [paths.length === 1 ? foreign : own];
      return route.fulfill({ json: { _embedded: { records }, has_more: continuation && cursor === null } });
    });

    await page.goto(path + "?tab=payments");
    const list = page.getByRole("region", { name: "Payment operations", exact: true });
    const chart = page.getByRole("article", { name: "Recent payment activity", exact: true });
    const row = (id: string) => list.locator(`[data-operation-id="${id}"]`);
    const error = list.getByText("The source returned payments outside this account. Please try again.", { exact: true });
    // Let the streamed page hydrate before pausing the browser clock: React reveals it on timers.
    await expect(continuation ? row(own.id) : error.or(row(foreign.id))).toBeVisible();
    await page.clock.pauseAt(await page.evaluate(() => Date.now() + 1000));
    if (continuation)
      await list.evaluate(element => element.querySelector('[data-slot="infinite-scroll"]')?.scrollIntoView({ block: "center" }));
    await expect(error.or(row(foreign.id))).toBeVisible();
    await expect(row(foreign.id)).toHaveCount(0, { timeout: 1000 });
    if (continuation) {
      await expect(row(own.id)).toBeVisible();
      await expect(chart.getByText("payment loaded", { exact: true })).toBeVisible();
    } else {
      await expect(chart).toHaveCount(0);
    }
    await list.getByRole("button", { name: "Try again", exact: true }).click();
    await expect(row(continuation ? older.id : own.id)).toBeVisible();
    await expect(error).toHaveCount(0);
    expect(paths).toEqual(continuation ? [null, own.id, own.id] : [null, null]);
  });
}

test("a sponsored payment stays inspectable without inventing counterparties", async ({ page, baseURL }) => {
  await installScopedRowFixtures(page, { activityOrigin: new URL(baseURL!).origin });
  await page.route(url => url.pathname === `/api/orion${path}/payments`, route =>
    route.fulfill({ json: { _embedded: { records: [{ ...foreign, sponsor: account }] }, has_more: false } }));
  await page.goto(path + "?tab=payments");
  const list = page.getByRole("region", { name: "Payment operations", exact: true });
  await expect(list.locator(`[data-operation-id="${foreign.id}"]`)).toBeVisible();
  await expect(page.getByRole("article", { name: "Recent payment activity", exact: true })
    .getByText("payment loaded", { exact: true })).toBeVisible();
  await expect(page.getByRole("article", { name: "Observed counterparties", exact: true })).toHaveCount(0);
});
