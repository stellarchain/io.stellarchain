import { expect, test } from "@playwright/test";
import { ORION_ORIGIN } from "../../src/lib/orion-origin.mjs";
import { installScopedRowFixtures, scopedRowIds } from "./scoped-row-fixtures";

const account = scopedRowIds.account;
const other = "GDUY7J7A33TQWOSOQGDO776GGLM3UQERL4J3SPT56F6YS4ID7MLDERI4";
const endpoint = (url: URL, limit: string) => url.pathname === "/api/horizon/assets" && url.searchParams.get("limit") === limit;
const pathToAsset = (code: string, issuer: string) => "/assets/" + encodeURIComponent(code + ":" + issuer);

function asset(asset_code: string, asset_issuer = account) {
  return { asset_code, asset_issuer, asset_type: "credit_alphanum4" };
}

function page(records: unknown[], next?: string) {
  return {
    _embedded: { records }, has_more: next !== undefined,
    ...(next === undefined ? {} : { _links: { next: { href: next } } }),
  };
}

test("asset Search rejects a different code spelling and retries with unknown statistics", async ({ page: browser }) => {
  await installScopedRowFixtures(browser);
  const requested = "uSdC";
  let corrected = false, calls = 0;
  await browser.route(url => endpoint(url, "50"), route => {
    const query = new URL(route.request().url()).searchParams;
    expect(query.get("asset_code")).toBe(requested);
    expect(query.get("order")).toBe("desc");
    expect(query.get("cursor")).toBeNull();
    calls++;
    return route.fulfill({ json: page([asset(corrected ? requested : "USDC")]) });
  });

  await browser.goto("/search?q=" + requested);
  const main = browser.getByRole("main");
  const wrong = main.locator(`a[href="${pathToAsset("USDC", account)}"]`);
  const retry = main.getByRole("button", { name: "Try again", exact: true });
  await expect(retry.or(wrong).first()).toBeVisible();
  await expect(wrong).toHaveCount(0);
  await expect(retry).toBeVisible();
  expect(calls).toBe(1);

  corrected = true;
  await retry.press("Enter");
  const result = main.getByRole("table", { name: "Assets matching " + requested, exact: true }).locator("tbody tr");
  await expect(result.getByRole("link", { name: "Open asset", exact: true })).toHaveAttribute("href", pathToAsset(requested, account));
  await expect(result.getByRole("cell").nth(2)).toHaveText("—");
  await expect(retry).toHaveCount(0);
  expect(calls).toBe(2);
});

test("Account Issued rejects a foreign issuer and retries the exact opaque cursor", async ({ page: browser, baseURL }) => {
  await installScopedRowFixtures(browser, { activityOrigin: new URL(baseURL!).origin });
  const cursor = "older + account / assets?";
  const code = "BANK";
  const requests: (string | null)[] = [];
  let corrected = false;
  await browser.route(url => endpoint(url, "50"), route => {
    const query = new URL(route.request().url()).searchParams;
    expect(query.get("asset_issuer")).toBe(account);
    expect(query.get("order")).toBe("desc");
    requests.push(query.get("cursor"));
    const foreign = {
      ...asset(code, other),
      balances: { authorized: "1.0000001", unauthorized: "0", authorized_to_maintain_liabilities: "0" },
    };
    return route.fulfill({ json: page([corrected ? asset(code) : foreign]) });
  });

  await browser.goto(`/accounts/${account}?tab=issued&resource_cursor=${encodeURIComponent(cursor)}`);
  const issued = browser.getByRole("region", { name: "Issued assets", exact: true });
  const foreign = issued.locator(`a[href="${pathToAsset(code, other)}"]`);
  const retry = issued.getByRole("button", { name: "Try again", exact: true });
  await expect(retry.or(foreign)).toBeVisible();
  await expect(foreign).toHaveCount(0);
  await expect(retry).toBeVisible();
  expect(requests).toEqual([cursor]);

  corrected = true;
  await retry.press("Enter");
  const assetAnchor = `a[href="${pathToAsset(code, account)}"]`;
  const row = issued.getByRole("row").filter({ has: browser.locator(assetAnchor) });
  await expect(row.locator(assetAnchor)).toBeVisible();
  await expect(row).not.toContainText("0.0000000");
  await expect(issued.getByRole("button", { name: "Back to latest", exact: true })).toBeVisible();
  await expect(retry).toHaveCount(0);
  expect(requests).toEqual([cursor, cursor]);
  expect(new URL(browser.url()).searchParams.get("resource_cursor")).toBe(cursor);
});

test("All Assets retains its focused row and retries with the same provider sort and search", async ({ page: browser }) => {
  await installScopedRowFixtures(browser);
  const query = "Blue Bank";
  const cursor = "older + Blue Bank / cursor?";
  const path = "/assets?sort=liquidity_pools&order=asc&limit=30&search=" + encodeURIComponent(query);
  const next = (scope: string, token: string) => new URL(scope + "&cursor=" + encodeURIComponent(token), ORION_ORIGIN).href;
  const accepted = { ...asset("BLUE"), paging_token: cursor, name: query };
  const older = { ...asset("BANK", other), paging_token: "next Blue Bank", name: query };
  const requests: (string | null)[] = [];
  const rejectOlder = Promise.withResolvers<void>();
  let corrected = false;
  await browser.route(url => endpoint(url, "30"), async route => {
    const params = new URL(route.request().url()).searchParams;
    expect(params.get("sort")).toBe("liquidity_pools");
    expect(params.get("order")).toBe("asc");
    expect(params.get("search")).toBe(query);
    const token = params.get("cursor");
    requests.push(token);
    if (!token) return route.fulfill({ json: page([accepted], next(path, cursor)) });
    if (token !== cursor) return route.fulfill({ json: page([]) });
    if (!corrected) await rejectOlder.promise;
    const wrong = "/assets?sort=trusted_accounts&order=asc&limit=30&search=" + encodeURIComponent(query);
    return route.fulfill({ json: page([older], corrected ? undefined : next(wrong, older.paging_token)) });
  });

  try {
    await browser.goto("/assets?view=all&sort=liquidity_pools&order=asc&q=" + encodeURIComponent(query));
    const markets = browser.getByRole("region", { name: "Asset markets", exact: true });
    const before = markets.locator(`a[title="BLUE:${account}"][href="${pathToAsset("BLUE", account)}"]`);
    const after = markets.locator(`a[title="BANK:${other}"][href="${pathToAsset("BANK", other)}"]`);
    const footer = markets.locator('[data-slot="infinite-scroll"]');
    await expect(before).toBeVisible();
    await before.focus();
    await footer.scrollIntoViewIfNeeded();
    await expect.poll(() => requests).toEqual([null, cursor]);
    rejectOlder.resolve();
    const retry = footer.getByRole("button", { name: "Try again", exact: true });
    await expect(retry.or(after)).toBeVisible();
    await expect(after).toHaveCount(0);
    await expect(before).toBeFocused();
    await expect(retry).toBeVisible();

    corrected = true;
    await retry.press("Enter");
    await expect(after).toBeVisible();
    await expect(before).toHaveCount(1);
    await expect(retry).toHaveCount(0);
    expect(requests).toEqual([null, cursor, cursor]);
  } finally {
    rejectOlder.resolve();
  }
});
