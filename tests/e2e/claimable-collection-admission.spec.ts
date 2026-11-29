import { expect, test } from "@playwright/test";
import { installScopedRowFixtures, scopedRowIds } from "./scoped-row-fixtures";

const account = scopedRowIds.account;
const other = "GDUY7J7A33TQWOSOQGDO776GGLM3UQERL4J3SPT56F6YS4ID7MLDERI4";
const endpoint = (url: URL) => url.pathname === "/api/horizon/claimable_balances";
const endpointPath = "/claimable_balances";

function balance(index: number, ledger: number, claimant = account) {
  const id = "00000000" + index.toString(16).padStart(64, "0");
  return {
    id, asset: "native", amount: "12.0000001", paging_token: ledger + "-" + id,
    sponsor: account, last_modified_ledger: ledger, last_modified_time: "2026-11-07T23:25:42Z",
    claimants: [{ destination: claimant, predicate: { unconditional: true } }],
  };
}

function collection(records: unknown[], next?: string) {
  return {
    _embedded: { records }, has_more: next !== undefined,
    ...(next === undefined ? {} : { _links: { next: { href: next } } }),
  };
}

test("Account Claims retries an opaque cursor and retains a raw predicate on the admitted claimant", async ({ page, baseURL }) => {
  await installScopedRowFixtures(page, { activityOrigin: new URL(baseURL!).origin });
  const cursor = "older + account / claims?";
  const foreign = balance(3, scopedRowIds.ledger, other);
  const predicate = { future_condition: ["raw", 0, false] };
  const admitted = {
    ...balance(4, scopedRowIds.ledger), sponsor: null, last_modified_time: null,
    claimants: [{ destination: account, predicate }],
  };
  const reads: (string | null)[] = [];
  let corrected = false;
  await page.route(endpoint, route => {
    const query = new URL(route.request().url()).searchParams;
    expect(query.get("limit")).toBe("50");
    expect(query.get("order")).toBe("desc");
    expect(query.get("claimant")).toBe(account);
    reads.push(query.get("cursor"));
    return route.fulfill({ json: collection([corrected ? admitted : foreign]) });
  });

  await page.goto(`/accounts/${account}?tab=claimable&resource_cursor=${encodeURIComponent(cursor)}`);
  const claims = page.getByRole("region", { name: "Claimable balances", exact: true });
  const retry = claims.getByRole("button", { name: "Try again", exact: true });
  const foreignLink = claims.locator(`a[href="/claimable-balances/${foreign.id}"]`);
  await expect(retry.or(foreignLink)).toBeVisible();
  await expect(foreignLink).toHaveCount(0);
  await expect(retry).toBeVisible();
  expect(reads).toEqual([cursor]);

  corrected = true;
  await retry.press("Enter");
  const row = claims.getByRole("row").filter({
    has: page.locator(`a[href="/claimable-balances/${admitted.id}"]`),
  });
  const raw = JSON.stringify(predicate);
  await expect(row.getByText(raw, { exact: true })).toBeVisible();
  await expect(row.getByRole("cell").filter({ hasText: raw })).toHaveAttribute("title", "Exact predicate: " + raw);
  await expect(row.getByText("Claimable", { exact: true })).toHaveCount(0);
  await expect(claims.getByRole("button", { name: "Back to latest", exact: true })).toBeVisible();
  await expect(retry).toHaveCount(0);
  expect(reads).toEqual([cursor, cursor]);
  expect(new URL(page.url()).searchParams.get("resource_cursor")).toBe(cursor);
});

test("filtered Claimable Records retain their loaded row while a foreign continuation is retried", async ({ page }) => {
  await installScopedRowFixtures(page);
  await page.clock.install();
  const path = endpointPath + "?limit=100&order=desc&asset=native";
  const admitted = balance(5, scopedRowIds.ledger);
  const older = balance(4, scopedRowIds.ledger - 1);
  const reads: (string | null)[] = [];
  let corrected = false;
  const rejectOlder = Promise.withResolvers<void>();
  await page.route(endpoint, async route => {
    const query = new URL(route.request().url()).searchParams;
    expect(query.get("limit")).toBe("100");
    expect(query.get("order")).toBe("desc");
    expect(query.get("asset")).toBe("native");
    const cursor = query.get("cursor");
    reads.push(cursor);
    if (cursor === null) return route.fulfill({ json: collection([admitted], path + "&cursor=" + admitted.paging_token) });
    if (cursor !== admitted.paging_token) return route.fulfill({ json: collection([]) });
    if (!corrected) await rejectOlder.promise;
    return route.fulfill({ json: collection([older],
      corrected ? undefined : endpointPath + "?limit=100&order=desc&cursor=" + older.paging_token) });
  });

  try {
    await page.goto("/claimable-balances?view=records&q=XLM");
    const feed = page.getByRole("region", { name: "Claimable balances", exact: true });
    const priorLink = feed.locator(`a[href="/claimable-balances/${admitted.id}"]`);
    const olderLink = feed.locator(`a[href="/claimable-balances/${older.id}"]`);
    const footer = feed.locator('[data-slot="infinite-scroll"]');
    await expect(priorLink).toBeVisible();
    await page.clock.pauseAt(await page.evaluate(() => Date.now() + 1000));
    await priorLink.focus();
    await footer.scrollIntoViewIfNeeded();
    await expect.poll(() => reads).toEqual([null, admitted.paging_token]);
    rejectOlder.resolve();
    const retry = footer.getByRole("button", { name: "Try again", exact: true });
    await expect(retry.or(olderLink)).toBeVisible();
    await expect(olderLink).toHaveCount(0);
    await expect(priorLink).toBeFocused();
    await expect(retry).toBeVisible();

    corrected = true;
    await retry.press("Enter");
    await expect(olderLink).toBeVisible();
    await expect(priorLink).toHaveCount(1);
    await expect(retry).toHaveCount(0);
    expect(reads).toEqual([null, admitted.paging_token, admitted.paging_token]);
  } finally {
    rejectOlder.resolve();
  }
});
