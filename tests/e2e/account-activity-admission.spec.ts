import { expect, test, type Page } from "@playwright/test";
import { installScopedRowFixtures, scopedRowIds } from "./scoped-row-fixtures";

const { account, ledger } = scopedRowIds;
const sender = "GDUY7J7A33TQWOSOQGDO776GGLM3UQERL4J3SPT56F6YS4ID7MLDERI4";
const unrelated = "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN";
const path = `/accounts/${account}`, operations = `/api/orion${path}/operations`;
const routePath = path + "?tab=activity&activity_range=30&spam=show";
const clockStart = Date.parse("2026-11-29T12:00:00Z");

function payment(sequence: number, to: string, created_at: string) {
  const token = (BigInt(sequence) << BigInt(32)) + BigInt(8192);
  const id = (token + BigInt(1)).toString();
  return {
    id, paging_token: id, transaction_hash: token.toString(16).padStart(64, "0"),
    type: "payment", source_account: sender, from: sender, to, created_at,
    transaction_successful: true, asset_type: "native", amount: "10.0000001",
  };
}

const own = payment(ledger, account, "2026-11-07T23:25:42Z");
const foreign = payment(ledger + 1, unrelated, "2026-11-08T00:25:47Z");
const older = payment(ledger - 1, account, "2026-11-07T22:25:37Z");
const relatedNewer = { ...foreign, to: account };

async function installActivityFixtures(page: Page, origin: string) {
  await installScopedRowFixtures(page, { activityOrigin: origin });
  await page.clock.install({ time: clockStart });
  await page.addInitScript(path => {
    const sources = new Set<(record: unknown) => void>();
    const fetchOther = window.fetch.bind(window);
    window.fetch = (input, init) => {
      const url = new URL(input instanceof Request ? input.url : input, location.href);
      if (url.pathname !== path || new Headers(init?.headers).get("accept") !== "text/event-stream") return fetchOther(input, init);
      return Promise.resolve(new Response(new ReadableStream({
        start(controller) {
          const publish = (record: unknown) => controller.enqueue(new TextEncoder().encode("data: " + JSON.stringify(record) + "\n\n"));
          sources.add(publish);
          init?.signal?.addEventListener("abort", () => {
            sources.delete(publish);
            controller.error(init.signal?.reason);
          }, { once: true });
        },
      }), { headers: { "Content-Type": "text/event-stream" } }));
    };
    Object.assign(window, {
      activitySourceCount: () => sources.size,
      publishActivity: (record: unknown) => { for (const publish of sources) publish(record); },
    });
  }, operations);
}

async function pauseActivityClock(page: Page) {
  await page.clock.pauseAt(clockStart + 45_000);
}

const feed = (page: Page) => page.getByRole("region", { name: "Recent activity", exact: true });
const row = (page: Page, id: string) => feed(page).locator(`[data-operation-id="${id}"]`);
const recency = (page: Page) => page.getByRole("article", { name: "Last activity", exact: true }).locator("time");
const activityRead = (url: URL) => url.pathname === operations && url.searchParams.get("limit") === "200";

for (const continuation of [false, true]) {
  test(`Account Activity rejects a foreign ${continuation ? "continuation" : "head"} before merging`, async ({ page, baseURL }) => {
    await installActivityFixtures(page, new URL(baseURL!).origin);
    let corrected = false;
    const rejected = continuation ? { ...older, to: unrelated } : foreign;
    const requests: (string | null)[] = [];
    await page.route(activityRead, route => {
      const cursor = new URL(route.request().url()).searchParams.get("cursor");
      requests.push(cursor);
      const records = continuation ? cursor === null ? [own] : [corrected ? older : rejected] : corrected ? [own] : [rejected, own];
      return route.fulfill({ json: { _embedded: { records }, has_more: continuation && cursor === null } });
    });
    await page.goto(routePath);
    const error = feed(page).getByText("The source returned operations outside this account. Please try again.", { exact: true }).first();
    const result = error.or(row(page, rejected.id));
    await expect(continuation ? row(page, own.id) : result).toBeVisible();
    await pauseActivityClock(page);
    if (continuation) {
      await feed(page).evaluate(element => element.querySelector('[data-slot="infinite-scroll"]')?.scrollIntoView({ block: "center" }));
      await expect(result).toBeVisible();
    }
    await expect(row(page, rejected.id)).toHaveCount(0, { timeout: 1000 });
    if (continuation) {
      await expect(row(page, own.id)).toBeVisible();
      await expect(recency(page)).toHaveAttribute("datetime", new Date(own.created_at).toISOString());
    }
    corrected = true;
    await feed(page).getByRole("button", { name: "Try again", exact: true }).first().click();
    await expect(row(page, continuation ? older.id : own.id)).toBeVisible();
    await expect(recency(page)).toHaveAttribute("datetime", new Date(own.created_at).toISOString());
    expect(requests).toEqual(continuation ? [null, own.id, own.id] : [null, null]);
  });
}

test("Account Activity preserves admitted rows and explains a before-history continuation", async ({ page, baseURL, context }) => {
  const origin = new URL(baseURL!).origin;
  await installActivityFixtures(page, origin);
  await context.grantPermissions(["clipboard-read", "clipboard-write"], { origin });
  const providerNode = "orion-nyc3-replica";
  const requests: (string | null)[] = [];
  let recovered = false;
  await page.route(activityRead, route => {
    const request = new URL(route.request().url());
    const cursor = request.searchParams.get("cursor");
    requests.push(cursor);
    if (cursor === null) {
      return route.fulfill({ json: { _embedded: { records: [own] }, has_more: true } });
    }
    expect(cursor).toBe(own.id);
    if (recovered) {
      return route.fulfill({ json: { _embedded: { records: [older] }, has_more: false } });
    }
    return route.fulfill({
      status: 410,
      contentType: "application/problem+json",
      headers: { "x-orion-node": providerNode },
      json: {
        status: 410,
        type: "https://orion.stellarchain.io/horizon-errors/before_history",
        title: "Data Requested Is Before Recorded History",
        detail: "The requested cursor predates retained history.",
      },
    });
  });

  await page.goto(routePath);
  await page.clock.pauseAt(await page.evaluate(() => Date.now() + 1000));
  await expect(row(page, own.id)).toBeVisible();
  await feed(page).evaluate(element => element.querySelector('[data-slot="infinite-scroll"]')?.scrollIntoView({ block: "center" }));
  const alert = feed(page).getByRole("alert").filter({ hasText: "Older history unavailable" });
  await expect(alert.getByRole("heading", { name: "Older history unavailable", exact: true })).toBeVisible({ timeout: 5000 });
  await expect(row(page, own.id)).toBeVisible();
  await expect(row(page, older.id)).toHaveCount(0);
  expect(requests).toEqual([null, own.id]);

  const details = alert.getByText("Request details", { exact: true });
  const copy = alert.getByRole("button", { name: "Copy diagnostics", exact: true });
  await expect(details).toBeVisible();
  await expect(copy).toBeHidden();
  await details.focus();
  await expect(details).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(copy).toBeVisible();
  for (const value of [own.id, String(ledger), providerNode]) {
    await expect(alert.getByText(value, { exact: true })).toBeVisible();
    await expect(alert.getByRole("link", { name: value, exact: true })).toHaveCount(0);
  }
  await copy.click();
  await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toContain(own.id);
  const diagnostics = await page.evaluate(() => navigator.clipboard.readText());
  expect(diagnostics).toContain(String(ledger));
  expect(diagnostics).toContain(providerNode);

  recovered = true;
  await alert.getByRole("button", { name: "Retry older history", exact: true }).click();
  await expect(row(page, older.id)).toBeVisible();
  await expect(row(page, own.id)).toBeVisible();
  await expect(alert).toHaveCount(0);
  expect(requests).toEqual([null, own.id, own.id]);
});

test("Account Activity stages only admitted classic SDK announcements", async ({ page, baseURL }) => {
  await installActivityFixtures(page, new URL(baseURL!).origin);
  let reads = 0, changed = false;
  await page.route(activityRead, route => {
    reads++;
    return route.fulfill({ json: { _embedded: { records: changed ? [relatedNewer, own] : [own] }, has_more: false } });
  });
  await page.goto(routePath);
  await expect(row(page, own.id)).toBeVisible();
  await expect.poll(() => page.evaluate(() => (window as unknown as { activitySourceCount: () => number }).activitySourceCount())).toBe(1);
  const publish = (record: unknown) => page.evaluate(value => (window as unknown as { publishActivity: (record: unknown) => void }).publishActivity(value), record);
  await publish({ id: "control-record" });
  await page.clock.runFor(2600);
  expect(reads).toBe(1);
  await publish(foreign);
  await page.clock.runFor(2600);
  expect(reads).toBe(1);
  await expect(recency(page)).toHaveAttribute("datetime", new Date(own.created_at).toISOString());
  changed = true;
  const refreshed = page.waitForResponse(response => activityRead(new URL(response.url())));
  await publish(relatedNewer);
  await page.clock.runFor(2600);
  await (await refreshed).finished();
  await expect(row(page, relatedNewer.id)).toBeVisible();
  await expect(recency(page)).toHaveAttribute("datetime", new Date(relatedNewer.created_at).toISOString());
  expect(reads).toBe(2);
});

for (const fault of ["a repeated operation", "an earlier cursor", "a newer operation"] as const) {
  test(`Account Activity retries an opaque continuation with ${fault}`, async ({ page, baseURL }) => {
    await installActivityFixtures(page, new URL(baseURL!).origin);
    const first = "first + page", second = "older / page";
    const tail = payment(ledger - 2, account, "2026-11-07T21:25:37Z");
    const rejected = fault === "an earlier cursor" ? { ...tail, paging_token: first }
      : fault === "a newer operation" ? { ...relatedNewer, paging_token: "later token" }
      : { ...own, paging_token: "unused token", created_at: tail.created_at };
    const requests: (string | null)[] = [];
    let corrected = false;
    await page.route(activityRead, route => {
      const cursor = new URL(route.request().url()).searchParams.get("cursor");
      requests.push(cursor);
      if (cursor === null || cursor === first) {
        const record = cursor === null ? { ...own, paging_token: first } : { ...older, paging_token: second };
        return route.fulfill({ json: { _embedded: { records: [record] }, has_more: true } });
      }
      return route.fulfill({ json: { _embedded: { records: [corrected ? tail : rejected] }, has_more: fault === "an earlier cursor" && !corrected } });
    });

    await page.goto(routePath);
    await expect(row(page, own.id)).toBeVisible();
    await pauseActivityClock(page);
    const reveal = () => feed(page).evaluate(element => element.querySelector('[data-slot="infinite-scroll"]')?.scrollIntoView({ block: "center" }));
    await reveal();
    await expect(row(page, older.id)).toBeVisible();
    await reveal();
    await expect.poll(() => requests.includes(second)).toBe(true);
    const message = fault === "a newer operation" ? "The account activity continuation returned a newer operation. Please try again."
      : "The account activity continuation repeated an earlier operation or cursor. Please try again.";
    const error = feed(page).getByText(message, { exact: true }).first();
    await expect(error).toBeVisible({ timeout: 5000 });
    await expect(row(page, tail.id)).toHaveCount(0);
    if (fault === "a newer operation") await expect(row(page, relatedNewer.id)).toHaveCount(0);
    await expect(row(page, own.id)).toBeVisible();
    await expect(row(page, older.id)).toBeVisible();

    corrected = true;
    await feed(page).getByRole("button", { name: "Try again", exact: true }).first().click();
    await expect(row(page, tail.id)).toBeVisible();
    await expect(error).toHaveCount(0);
    expect(requests).toEqual([null, first, second, second]);
  });
}

test("Account Activity carries the first position witness through a staged head update", async ({ page, baseURL }) => {
  await installActivityFixtures(page, new URL(baseURL!).origin);
  await page.addInitScript(() => {
    // Keep the automatic continuation below the viewport until the staged head settles.
    document.addEventListener("DOMContentLoaded", () => {
      const style = document.createElement("style");
      style.textContent = '[data-slot="infinite-scroll"] { margin-top: 1600px !important; }';
      document.head.append(style);
    }, { once: true });
  });
  const held = "held + opaque", legacy = { ...older, id: "8", paging_token: held };
  const tail = payment(ledger - 2, account, "2026-11-07T21:25:37Z");
  const requests: (string | null)[] = [];
  let staged = false, corrected = false;
  await page.route(activityRead, route => {
    const cursor = new URL(route.request().url()).searchParams.get("cursor");
    requests.push(cursor);
    const records = cursor === null ? staged ? [own, legacy] : [legacy]
      : [corrected ? tail : { ...relatedNewer, paging_token: "newer token" }];
    return route.fulfill({ json: { _embedded: { records }, has_more: cursor === null } });
  });

  await page.goto(routePath);
  await expect(row(page, legacy.id)).toBeVisible();
  await expect.poll(() => page.evaluate(() => (window as unknown as { activitySourceCount: () => number }).activitySourceCount())).toBe(1);
  staged = true;
  await page.evaluate(value => (window as unknown as { publishActivity: (record: unknown) => void }).publishActivity(value), own);
  await page.clock.runFor(2600);
  await expect(row(page, own.id)).toBeVisible();
  await expect(row(page, legacy.id)).toBeVisible();
  expect(requests).toEqual([null, null]);

  await feed(page).evaluate(element => element.querySelector('[data-slot="infinite-scroll"]')?.scrollIntoView({ block: "center" }));
  await expect.poll(() => requests).toEqual([null, null, held]);
  const error = feed(page).getByText("The account activity continuation returned a newer operation. Please try again.", { exact: true }).first();
  await expect(error.or(row(page, relatedNewer.id))).toBeVisible();
  await expect(row(page, relatedNewer.id)).toHaveCount(0, { timeout: 1000 });
  await expect(error).toBeVisible();
  corrected = true;
  await feed(page).getByRole("button", { name: "Try again", exact: true }).first().click();
  await expect(row(page, tail.id)).toBeVisible();
  expect(requests).toEqual([null, null, held, held]);
});

for (const continuation of [false, true]) {
  test(`Transactions keeps spam checks pending and retries rejected Activity ${continuation ? "continuation" : "evidence"}`, async ({ page, baseURL }) => {
    await installActivityFixtures(page, new URL(baseURL!).origin);
    const dust = { ...older, amount: "0.0000001" };
    const tx = {
      id: dust.transaction_hash, hash: dust.transaction_hash, paging_token: String(BigInt(dust.id) - BigInt(1)),
      ledger: ledger - 1, source_account: sender, successful: true, fee_charged: "100",
      operation_count: 1, created_at: dust.created_at, memo_type: "none",
    };
    await page.route(url => url.pathname === `/api/orion${path}/transactions` && url.searchParams.get("limit") === "25", route =>
      route.fulfill({ json: { _embedded: { records: [tx] }, has_more: false } }));
    let corrected = false;
    const requests: (string | null)[] = [];
    await page.route(activityRead, route => {
      const cursor = new URL(route.request().url()).searchParams.get("cursor");
      requests.push(cursor);
      const rejected = { ...dust, to: unrelated };
      const records = continuation
        ? cursor === null ? [own] : [corrected ? dust : rejected]
        : [own, corrected ? dust : rejected];
      return route.fulfill({ json: { _embedded: { records }, has_more: continuation && cursor === null } });
    });

    await page.goto(path + "?tab=transactions");
    const transactions = page.getByRole("region", { name: "Transactions", exact: true });
    const listed = transactions.locator(`[data-transaction-hash="${tx.hash}"]`);
    const context = transactions.getByText("Activity for spam checks is unavailable. The source returned operations outside this account. Please try again.", { exact: true });
    const retry = transactions.getByRole("button", { name: "Try again", exact: true });
    const noMatches = transactions.getByText("No matching transactions", { exact: true });
    const cursor = continuation ? own.id : null;
    const initialRequests = continuation ? [null, cursor] : [null];
    await expect.poll(() => requests).toEqual(initialRequests);
    await expect(context.or(listed).first()).toBeVisible({ timeout: 5000 });
    await pauseActivityClock(page);
    await expect(listed).toHaveCount(0, { timeout: 1000 });
    await expect(context).toBeVisible();
    await expect(noMatches).toHaveCount(0);

    if (continuation) {
      await transactions.locator('[data-origin="self"]').click();
      await expect(page).toHaveURL(/tx_origin=self/);
      await expect(noMatches).toBeVisible();
      await transactions.locator('[data-origin="all"]').click();
      await expect(page).not.toHaveURL(/tx_origin=/);
      await expect(noMatches).toHaveCount(0);
    }
    corrected = true;
    await retry.click();
    await expect(transactions.getByText("Only likely spam so far", { exact: true })).toBeVisible();
    await expect(context).toHaveCount(0);
    await expect(listed).toHaveCount(0);
    expect(requests).toEqual([...initialRequests, cursor]);
  });
}
