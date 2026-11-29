import { expect, test, type Page } from "@playwright/test";
import { installScopedRowFixtures, scopedRowIds } from "./scoped-row-fixtures";

const { account, ledger } = scopedRowIds;
const sender = "GDUY7J7A33TQWOSOQGDO776GGLM3UQERL4J3SPT56F6YS4ID7MLDERI4";
const path = `/accounts/${account}`;
const from = "2026-11-07", to = "2026-11-08";
const filters = `?tab=activity&activity_range=30&spam=show&op_ledger=${ledger}`;

function payment(sequence: number, created_at: string, order = 1) {
  const transaction = (BigInt(sequence) << BigInt(32)) + BigInt(order * 4096);
  const id = (transaction + BigInt(1)).toString();
  return {
    id, paging_token: id, transaction_hash: transaction.toString(16).padStart(64, "0"),
    type: "payment", source_account: sender, from: sender, to: account,
    created_at, transaction_successful: true, asset_type: "native", amount: "10.0000001",
  };
}

const withinHour = payment(ledger, "2026-11-08T01:25:42+02:00");
const previousHour = payment(ledger - 1, "2026-11-07T23:25:37+01:00");
const nextDay = payment(ledger, "2026-11-07T23:59:59-01:00", 2);
const beyondSnapshot = payment(ledger + 1, "2026-11-07T23:59:59Z");

async function datedReads(page: Page, origin: string, records: () => ReturnType<typeof payment>[]) {
  await installScopedRowFixtures(page, { activityOrigin: origin });
  const queries: URLSearchParams[] = [];
  await page.route(url => url.pathname === `/api/horizon${path}/operations` && url.searchParams.get("limit") === "200", route => {
    queries.push(new URL(route.request().url()).searchParams);
    return route.fulfill({ json: { _embedded: { records: records() }, has_more: false, through_ledger: ledger } });
  });
  return queries;
}

const activity = (page: Page) => page.getByRole("region", { name: "Recent activity", exact: true });
const operation = (page: Page, id: string) => activity(page).locator(`[data-operation-id="${id}"]`);

for (const hour of [false, true]) {
  test(`Activity displays offset timestamps in the selected UTC ${hour ? "hour" : "day"}`, async ({ page, baseURL }) => {
    const queries = await datedReads(page, new URL(baseURL!).origin, () => [withinHour, previousHour]);
    const date = hour ? `op_day=&op_hour=${from}T23` : `op_day=${from}`;
    await page.goto(`${path}${filters}&${date}`);
    await expect(operation(page, withinHour.id)).toBeVisible({ timeout: 3000 });
    if (hour) await expect(operation(page, previousHour.id)).toHaveCount(0);
    else await expect(operation(page, previousHour.id)).toBeVisible();
    await expect(activity(page).getByRole("alert")).toHaveCount(0);
    expect(Object.fromEntries(queries[0])).toMatchObject({ from, to, through_ledger: String(ledger) });
  });
}

for (const [name, rejected] of [["outside the UTC day", nextDay], ["after the pinned ledger", beyondSnapshot]] as const) {
  test(`Activity rejects a dated response ${name} before rendering and retries the same snapshot`, async ({ page, baseURL }) => {
    let corrected = false;
    const queries = await datedReads(page, new URL(baseURL!).origin, () => corrected ? [withinHour] : [rejected, withinHour]);
    await page.goto(`${path}${filters}&op_day=${from}`);
    const alert = activity(page).getByRole("alert");
    await expect(alert.or(operation(page, rejected.id))).toBeVisible();
    await expect(operation(page, rejected.id)).toHaveCount(0, { timeout: 1000 });
    await expect(operation(page, withinHour.id)).toHaveCount(0);
    await expect(alert).toBeVisible();
    corrected = true;
    await alert.getByRole("button", { name: "Try again", exact: true }).click();
    await expect(operation(page, withinHour.id)).toBeVisible();
    await expect(alert).toHaveCount(0);
    expect(queries.map(params => params.toString())).toEqual([
      `limit=200&order=desc&include_failed=true&from=${from}&to=${to}&through_ledger=${ledger}`,
      `limit=200&order=desc&include_failed=true&from=${from}&to=${to}&through_ledger=${ledger}`,
    ]);
  });
}
