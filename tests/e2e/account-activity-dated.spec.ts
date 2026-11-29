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

type DatedPage = { records: ReturnType<typeof payment>[]; hasMore?: boolean };

async function datedReads(page: Page, origin: string, read: (cursor: string | null) => DatedPage | Promise<DatedPage>) {
  await installScopedRowFixtures(page, { activityOrigin: origin });
  const queries: URLSearchParams[] = [];
  await page.route(url => url.pathname === `/api/horizon${path}/operations` && url.searchParams.get("limit") === "200", async route => {
    const query = new URL(route.request().url()).searchParams;
    queries.push(query);
    const { records, hasMore = false } = await read(query.get("cursor"));
    return route.fulfill({ json: { _embedded: { records }, has_more: hasMore, through_ledger: ledger } });
  });
  return queries;
}

const activity = (page: Page) => page.getByRole("region", { name: "Recent activity", exact: true });
const operation = (page: Page, id: string) => activity(page).locator(`[data-operation-id="${id}"]`);

for (const hour of [false, true]) {
  test(`Activity displays offset timestamps in the selected UTC ${hour ? "hour" : "day"}`, async ({ page, baseURL }) => {
    const queries = await datedReads(page, new URL(baseURL!).origin, () => ({ records: [withinHour, previousHour] }));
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
    const queries = await datedReads(page, new URL(baseURL!).origin, () => ({ records: corrected ? [withinHour] : [rejected, withinHour] }));
    await page.goto(`${path}${filters}&op_day=${from}`);
    const alert = activity(page).getByRole("alert");
    await expect(alert.or(operation(page, rejected.id))).toBeVisible();
    await expect(operation(page, rejected.id)).toHaveCount(0, { timeout: 1000 });
    await expect(operation(page, withinHour.id)).toHaveCount(0);
    await expect(alert).toBeVisible();
    await expect.soft(activity(page).getByRole("button", { name: "Try again", exact: true })).toHaveCount(1, { timeout: 1000 });
    await alert.getByRole("button", { name: "Try again", exact: true }).focus();
    corrected = true;
    await page.keyboard.press("Enter");
    await expect(operation(page, withinHour.id)).toBeVisible();
    await expect(alert).toHaveCount(0);
    await expect(activity(page)).toBeFocused({ timeout: 1000 });
    expect(queries.map(params => params.toString())).toEqual([
      `limit=200&order=desc&include_failed=true&from=${from}&to=${to}&through_ledger=${ledger}`,
      `limit=200&order=desc&include_failed=true&from=${from}&to=${to}&through_ledger=${ledger}`,
    ]);
  });
}

test("Activity keeps one continuation Retry focused through recovery", async ({ page, baseURL }) => {
  const rejected = payment(ledger - 1, nextDay.created_at);
  let corrected = false;
  let release!: () => void;
  const repair = new Promise<void>(resolve => { release = resolve; });
  const queries = await datedReads(page, new URL(baseURL!).origin, async cursor => {
    if (cursor === null) return { records: [withinHour], hasMore: true };
    if (!corrected) return { records: [rejected] };
    await repair;
    return { records: [previousHour] };
  });

  await page.goto(`${path}${filters}&op_day=${from}`);
  const history = activity(page);
  await expect(operation(page, withinHour.id)).toBeVisible();
  await history.evaluate(element => element.querySelector('[data-slot="infinite-scroll"]')?.scrollIntoView({ block: "center" }));
  const retries = history.getByRole("button", { name: "Try again", exact: true });
  await expect(retries.last()).toBeVisible();
  await expect.soft(retries).toHaveCount(1, { timeout: 1000 });
  await expect.soft(history.locator('[data-slot="card-footer"]').getByRole("alert")).toBeVisible({ timeout: 1000 });
  await expect(operation(page, withinHour.id)).toBeVisible();
  await expect(operation(page, rejected.id)).toHaveCount(0);

  await retries.last().focus();
  corrected = true;
  await page.keyboard.press("Enter");
  try {
    await expect.poll(() => queries.length).toBe(3);
    await expect.soft(retries.last()).toBeFocused({ timeout: 1000 });
  } finally {
    release();
  }
  await expect(operation(page, previousHour.id)).toBeVisible();
  await expect(retries).toHaveCount(0);
  await expect(history).toBeFocused({ timeout: 1000 });
  expect(queries.map(query => query.get("cursor"))).toEqual([null, withinHour.id, withinHour.id]);
});

test("Activity resumes automatic paging when a continuation retry adds a match", async ({ page, baseURL }) => {
  const query = "fade1122ab";
  const failedPage = 5;
  // Four empty matches and a rejected continuation reach the auto-paging limit.
  const pages = Array.from({ length: failedPage + 2 }, (_, index) => {
    const row = payment(ledger - index, `${from}T${23 - index}:15:00Z`);
    return index === 0 || index >= failedPage
      ? { ...row, transaction_hash: query + row.transaction_hash.slice(query.length) }
      : row;
  });
  let corrected = false;
  const queries = await datedReads(page, new URL(baseURL!).origin, cursor => {
    const index = pages.findIndex(row => row.id === cursor) + 1;
    const row = index === failedPage && !corrected ? { ...pages[index], created_at: nextDay.created_at } : pages[index];
    return { records: [row], hasMore: index < pages.length - 1 };
  });

  await page.goto(`${path}${filters}&op_day=${from}&op_query=${query}`);
  const history = activity(page);
  const reveal = () => history.evaluate(element => element.querySelector('[data-slot="infinite-scroll"]')?.scrollIntoView({ block: "center" }));
  const cursors = () => queries.map(params => params.get("cursor"));
  await expect(operation(page, pages[0].id)).toBeVisible();
  await reveal();
  const retry = history.getByRole("button", { name: "Try again", exact: true });
  await expect(retry).toBeVisible();
  const initial = [null, ...pages.slice(0, failedPage).map(row => row.id)];
  expect(cursors()).toEqual(initial);

  corrected = true;
  await retry.click();
  await expect(operation(page, pages[failedPage].id)).toBeVisible();
  await reveal();
  await expect(operation(page, pages[failedPage + 1].id)).toBeVisible();
  expect(cursors()).toEqual([...initial, pages[failedPage - 1].id, pages[failedPage].id]);
});
