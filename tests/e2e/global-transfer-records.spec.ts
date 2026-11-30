import { expect, test } from "@playwright/test";
import { installScopedRowFixtures } from "./scoped-row-fixtures";

const source = "GBFJ5TMQINXXKN2CO3NFT2ESI4RZONHHBQ65CFWSWYUWUDSIPU6HWET2";
const recipient = "GDUY7J7A33TQWOSOQGDO776GGLM3UQERL4J3SPT56F6YS4ID7MLDERI4";
const operationId = "282197038023131138";
const olderId = "282197038023131137";
const time = "2026-11-27T19:11:07Z";
const payment = { id: operationId, paging_token: operationId, type: "payment", created_at: time, source_account: source, from: source, to: recipient, transaction_hash: "a".repeat(64), transaction_successful: true, asset_type: "credit_alphanum4", asset_code: "BLND", asset_issuer: source, amount: "134.1896514" };
const older = { id: olderId, paging_token: olderId, type: "invoke_host_function", created_at: time, source_account: recipient, transaction_hash: "b".repeat(64), transaction_successful: true, function: "invoke_contract", parameters: [] };
const effect = { id: operationId.padStart(19, "0") + "-0000000002", paging_token: operationId + "-2", account: source, type: "account_credited", created_at: time, asset_type: "native", amount: "0.0000001" };
const priorEffect = { id: olderId.padStart(19, "0") + "-0000000001", paging_token: olderId + "-1", account: recipient, type: "account_created", created_at: time, starting_balance: "1.0000000" };
const archive = { complete: true, minimum_ledger: 3, archive_through: 59423761, recent_from: 59423762, valid_through: 65731123, source: "hash_verified_archive_and_horizon", scope: "global_and_account_transactions_operations_payments_effects_and_ledger_pages" };

for (const { feed, first, previous, filter, target } of [
  { feed: "payments", first: payment, previous: older, filter: "invoke_host_function", target: "/operations/" + older.id },
  { feed: "effects", first: effect, previous: priorEffect, filter: "account_created", target: "/effects/" + priorEffect.id },
]) {
  test(`global ${feed} filter the loaded records and follow the exact Orion cursor`, async ({ page, isMobile }) => {
    await installScopedRowFixtures(page);
    const queries: URLSearchParams[] = [];
    await page.route(`**/api/horizon/${feed}?**`, route => {
      const url = new URL(route.request().url());
      queries.push(new URLSearchParams(url.search));
      const continuation = url.searchParams.has("cursor");
      const next = new URL(url.pathname.replace("/api/horizon", ""), "https://pubnet.stellarchain.io");
      next.search = url.search;
      next.searchParams.set("cursor", first.paging_token);
      return route.fulfill({ json: {
        _embedded: { records: continuation ? [previous] : [first] },
        _links: continuation ? {} : { next: { href: next.toString() } },
        has_more: !continuation,
        coverage: continuation ? { ...archive, complete: false } : archive,
      } });
    });

    const title = feed[0].toUpperCase() + feed.slice(1);
    expect((await page.goto(`/${feed}`))?.status()).toBe(200);
    await expect(page.getByRole("heading", { name: title, exact: true })).toBeVisible();
    const records = page.getByRole("region", { name: title, exact: true });
    await expect(records.getByText("1 of 1 loaded", { exact: false })).toBeVisible();
    await expect(records.getByText("Orion reports complete archive coverage", { exact: true })).toHaveCount(0);
    await expect(records.getByText(/Reported ledger bounds|Provider source|Provider scope/)).toHaveCount(0);
    if (isMobile) await page.getByRole("button", { name: "Open navigation", exact: true }).click();
    const nav = page.getByRole("navigation", { name: isMobile ? "Mobile navigation" : "Primary navigation", exact: true });
    await expect(nav.getByRole("link", { name: title, exact: true })).toHaveAttribute("aria-current", "page");
    if (isMobile) await page.getByRole("button", { name: "Close navigation", exact: true }).click();
    await expect(records).toContainText(/filters apply to loaded records/i);

    const text = page.getByRole("searchbox", { name: `Search ${feed}`, exact: true });
    await text.fill(filter);
    await expect(page).toHaveURL(new RegExp(`[?&]q=${filter}`));
    await expect(records.getByText(`No matching ${feed}`, { exact: true })).toBeVisible();
    expect(queries.map(query => Object.fromEntries(query))).toEqual([{ limit: "50", order: "desc" }]);

    await records.getByRole("button", { name: `Load more ${feed}`, exact: true }).click();
    await expect(records.getByText("1 of 2 loaded", { exact: false })).toBeVisible();
    expect(queries.map(query => Object.fromEntries(query))).toEqual([
      { limit: "50", order: "desc" }, { limit: "50", order: "desc", cursor: first.paging_token },
    ]);
    await expect(records).toContainText(/partial|incomplete/i);
    if (feed === "payments") {
      await records.getByRole("button", { name: new RegExp(older.id) }).click();
      const details = records.getByRole("region", { name: `Operation ${older.id} details`, exact: true });
      await expect(details.getByRole("link", { name: "Full operation", exact: true })).toHaveAttribute("href", target);
      await expect(details.getByText(/\bmovements\b/i)).toHaveCount(0);
      await text.fill("");
      await records.getByRole("button", { name: new RegExp(payment.id) }).click();
      await expect(records.getByText(payment.amount, { exact: true }).first()).toBeVisible();
    } else {
      await expect(records.getByRole("link", { name: `Open effect ${priorEffect.id}: Account created`, exact: true })).toHaveAttribute("href", target);
    }
  });
}

test("returning to payments can load a continuation whose earlier request was retired", async ({ page }) => {
  await installScopedRowFixtures(page);
  const alternateCursor = (BigInt(olderId) - BigInt(10)).toString();
  const retiredId = (BigInt(olderId) - BigInt(1)).toString();
  const allowRetired = Promise.withResolvers<void>();
  const allowAlternate = Promise.withResolvers<void>();
  const requests: (string | null)[] = [];
  let continuationRequests = 0;
  const cursorOf = (url: string) => new URL(url).searchParams.get("cursor");
  await page.route("**/api/horizon/payments?**", async route => {
    const cursor = cursorOf(route.request().url());
    requests.push(cursor);
    if (cursor === null) return route.fulfill({ json: { _embedded: { records: [payment] }, has_more: true } });
    if (cursor === alternateCursor) {
      await allowAlternate.promise;
      return route.fulfill({ json: { _embedded: { records: [] }, has_more: false } });
    }
    if (cursor !== operationId) return route.abort();
    if (++continuationRequests === 1) {
      await allowRetired.promise;
      return route.fulfill({ json: { _embedded: { records: [{ ...older, id: retiredId, paging_token: retiredId }] }, has_more: false } });
    }
    return route.fulfill({ json: { _embedded: { records: [older] }, has_more: false } });
  });

  try {
    await page.goto("/payments");
    const feed = page.getByRole("region", { name: "Payments", exact: true });
    const more = feed.getByRole("button", { name: "Load more payments", exact: true });
    await more.click();
    await expect.poll(() => continuationRequests).toBe(1);
    await page.evaluate(cursor => history.pushState(null, "", `/payments?cursor=${cursor}`), alternateCursor);
    await expect.poll(() => requests.includes(alternateCursor)).toBe(true);
    await page.goBack();
    await expect(page).toHaveURL("/payments");

    const retiredResponse = page.waitForResponse(response =>
      new URL(response.url()).pathname === "/api/horizon/payments" && cursorOf(response.url()) === operationId);
    allowRetired.resolve();
    const received = await retiredResponse;
    expect(await received.finished()).toBeNull();
    await expect(more).toBeEnabled({ timeout: 5000 });
    await expect(feed.getByText("1 of 1 loaded", { exact: false })).toBeVisible();
    await expect(feed.getByRole("button", { name: new RegExp(retiredId) })).toHaveCount(0);

    await more.focus();
    await more.press("Enter");
    await expect(feed.getByText("2 of 2 loaded", { exact: false })).toBeVisible();
    await expect(feed.getByRole("button", { name: new RegExp(olderId) })).toBeVisible();
    expect(requests.filter(cursor => cursor !== null)).toEqual([operationId, alternateCursor, operationId]);
  } finally {
    allowRetired.resolve();
    allowAlternate.resolve();
  }
});
