import { test, expect } from "@playwright/test";
import { installScopedRowFixtures } from "./scoped-row-fixtures";

const issuer = "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN";
const id = `USDC:${issuer}`;
const url = `/assets/${encodeURIComponent(id)}/transfers`;
const records = Array.from({ length: 60 }, (_, index) => ({
  id: String(BigInt("281245784371527681") - BigInt(index)),
  paging_token: String(BigInt("281245784371527681") - BigInt(index)),
  operation_id: String(BigInt("281245784371527681") - BigInt(index)),
  kind: index % 2 ? "payment" : "sac_transfer",
  asset: id,
  from: issuer,
  to: "CAJJZSGMMM3PD7N33TAPHGBUGTB43OC73HVIK2L2G6BNGGGYOSSYBXBD",
  amount: `${BigInt("9007199254740993") - BigInt(index)}.0000001`,
  transaction_hash: index.toString(16).padStart(64, "a"),
  successful: true,
  created_at: "2026-11-14T23:33:47Z",
}));

test.beforeEach(async ({ page }) => {
  await installScopedRowFixtures(page);
  await page.route("**/api/horizon/assets**", async (route) => {
    const request = new URL(route.request().url());
    if (request.pathname.endsWith("/transfers")) {
      const cursor = request.searchParams.get("cursor");
      const start = cursor
        ? records.findIndex((row) => row.paging_token === cursor) + 1
        : 0;
      await route.fulfill({
        json: {
          asset: id,
          _embedded: { records: records.slice(start, start + 50) },
          has_more: start === 0,
          coverage: {
            complete: false,
            source: "asset_transfer_index",
            retained_from_ledger: 65482609,
            retained_through_ledger: 65482647,
          },
        },
      });
    } else {
      // Transfer loading must not depend on an optional SAC reference.
      await route.fulfill({
        json: {
          _embedded: {
            records: [{ asset_code: "USDC", asset_issuer: issuer }],
          },
        },
      });
    }
  });
});

test("asset transfers load without a contract reference and preserve search and pagination", async ({ page }) => {
  const errors: string[] = [];
  const contractReads: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("request", (request) => {
    if (/\/contracts\/.*\/payments/.test(request.url()))
      contractReads.push(request.url());
  });
  await page.goto(url);
  const feed = page.getByRole("region", { name: "Recorded asset transfers", exact: true });
  const rows = feed.locator("tbody tr");
  await expect(rows).toHaveCount(50);
  await expect(rows.first()).toContainText("9007199254740993.0000001");
  await expect(rows.first()).toContainText("Soroban transfer");
  await expect(rows.first().getByRole("link", { name: "Soroban transfer", exact: true }))
    .toHaveAttribute("href", `/operations/${records[0].operation_id}`);
  await expect(feed.getByText(/Partial transfer history/)).toBeVisible();
  await expect(feed.getByRole("link", { name: "#65,482,609", exact: true }))
    .toHaveAttribute("href", "/ledgers/65482609");

  await feed.locator('[data-slot="infinite-scroll"]').scrollIntoViewIfNeeded();
  await expect(rows).toHaveCount(60);
  await expect(rows.last()).toContainText(records[59].amount);
  const search = page.getByRole("searchbox", { name: "Search transfers", exact: true });
  await search.fill(records[59].transaction_hash);
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText(records[59].amount);
  await search.fill("no-match");
  await expect(feed.getByText("No matching transfers", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Clear search", exact: true }).click();
  await expect(rows).toHaveCount(60);
  expect(await page.evaluate(() => document.documentElement.scrollWidth))
    .toBeLessThanOrEqual(page.viewportSize()!.width + 1);
  expect(contractReads).toEqual([]);
  expect(errors).toEqual([]);
});

test("unavailable asset transfer index offers retry instead of reporting no activity", async ({ page }) => {
  let attempts = 0;
  await page.route("**/api/horizon/assets/*/transfers?**", async (route) => {
    if (attempts++ === 0)
      await route.fulfill({ status: 409, json: { detail: "Asset transfer index unavailable" } });
    else await route.fallback();
  });
  await page.goto(url);
  await expect(page.getByText(/Historical data is incomplete for this resource/).first()).toBeVisible();
  await expect(page.getByRole("button", { name: "Try again", exact: true })).toBeVisible();
  await expect(page.getByText("No transfers found", { exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "Try again", exact: true }).click();
  await expect(page.getByRole("region", { name: "Recorded asset transfers", exact: true }).locator("tbody tr")).toHaveCount(50);
});

for (const gap of ["truncated head", "missing-range continuation"] as const) {
  test(`asset transfers report a ${gap} alongside admitted rows`, async ({ page }) => {
    const acrossPages = gap === "missing-range continuation";
    await page.route("**/api/horizon/assets/*/transfers?**", route => {
      const older = new URL(route.request().url()).searchParams.has("cursor");
      return route.fulfill({ json: {
        asset: id,
        _embedded: { records: older ? records.slice(50) : records.slice(0, 50) },
        has_more: acrossPages && !older,
        coverage: {
          complete: true,
          ...(!acrossPages && { retained_from_ledger: 65482648 }),
          retained_through_ledger: 65482647,
          ...(acrossPages
            ? older && { missing_ranges: [{ from_ledger: 65482616, to_ledger: 65482620 }] }
            : { truncated: true }),
        },
      } });
    });
    await page.goto(url);
    const feed = page.getByRole("region", { name: "Recorded asset transfers", exact: true });
    const rows = feed.locator("tbody tr");
    const notice = feed.getByText(/Partial transfer history/);
    await expect(rows).toHaveCount(50);
    if (acrossPages) {
      await expect(notice).toHaveCount(0);
      await feed.locator('[data-slot="infinite-scroll"]').scrollIntoViewIfNeeded();
      await expect(rows).toHaveCount(60);
      await expect(rows.last()).toContainText(records[59].amount);
    }
    await expect(notice).toBeVisible();
    if (acrossPages) await expect(notice).toContainText("first page reports coverage through #65,482,647");
    else await expect(notice).not.toContainText("first page reports coverage");
    await expect(rows.first()).toContainText(records[0].amount);
    await expect(page.getByRole("region", { name: "Loaded transfers overview" }).getByText(/By evidence · partial history/)).toBeVisible();
  });
}

test("native empty transfer index still shows its incomplete coverage", async ({ page }) => {
  await page.route("**/api/horizon/assets/native/transfers?**", (route) =>
    route.fulfill({
      json: {
        asset: "native",
        _embedded: { records: [] },
        has_more: false,
        coverage: {
          complete: false,
          source: "asset_transfer_index",
          retained_from_ledger: 65482609,
          retained_through_ledger: 65482647,
        },
      },
    }),
  );
  await page.goto("/assets/XLM/transfers");
  await expect(page.getByText(/Partial transfer history/)).toBeVisible();
  await expect(page.getByText("No transfers found", { exact: true })).toBeVisible();
  await expect(page.getByText(/not proof of zero activity/)).toBeVisible();
});

test("asset transfers retry a rejected continuation without replacing verified rows", async ({ page }) => {
  const requested = records[49].paging_token;
  const continuations: string[] = [];
  await page.route("**/api/horizon/assets/*/transfers?**", route => {
    const cursor = new URL(route.request().url()).searchParams.get("cursor");
    if (!cursor) return route.fulfill({ json: { asset: id, _embedded: { records: records.slice(0, 50) }, has_more: true } });
    continuations.push(cursor);
    const good = { asset: id, _embedded: { records: records.slice(50) }, has_more: false };
    return route.fulfill({ json: continuations.length === 1 ? {
      ...good,
      has_more: true,
      _links: { next: { href: `/assets/native/transfers?limit=50&order=desc&cursor=${records[59].paging_token}` } },
    } : good });
  });
  await page.goto(url);
  const feed = page.getByRole("region", { name: "Recorded asset transfers", exact: true });
  const rows = feed.locator("tbody tr");
  await expect(rows).toHaveCount(50);
  await feed.locator('[data-slot="infinite-scroll"]').scrollIntoViewIfNeeded();
  const retry = feed.getByRole("button", { name: "Try again", exact: true });
  await expect(retry).toBeVisible({ timeout: 5000 });
  await expect(rows).toHaveCount(50);
  await expect(rows.last()).toContainText(records[49].amount);
  await retry.focus();
  await retry.press("Enter");
  await expect(rows).toHaveCount(60);
  await expect(rows.last()).toContainText(records[59].amount);
  expect(continuations).toEqual([requested, requested]);
});

for (const pinned of [false, true]) {
  test(`asset transfers reject a continuation cycle ${pinned ? "to the pinned start" : "within the loaded window"}`, async ({ page }) => {
    const start = pinned ? "retained / first" : null;
    const first = "opaque A / +";
    const second = "opaque B / +";
    const reads: (string | null)[] = [];
    let retrying = false;
    await page.route("**/api/horizon/assets/*/transfers?**", route => {
      const cursor = new URL(route.request().url()).searchParams.get("cursor");
      reads.push(cursor);
      const endingAt = (from: number, through: number, token: string) => [
        ...records.slice(from, through - 1),
        { ...records[through - 1], paging_token: token },
      ];
      const pageRecords = cursor === start ? endingAt(0, 50, first)
        : cursor === first ? endingAt(50, 55, second)
        : retrying ? records.slice(55) : endingAt(55, 60, start ?? first);
      return route.fulfill({ json: { asset: id, _embedded: { records: pageRecords }, has_more: !retrying } });
    });
    await page.goto(start === null ? url : `${url}?${new URLSearchParams({ cursor: start })}`);
    const feed = page.getByRole("region", { name: "Recorded asset transfers", exact: true });
    const rows = feed.locator("tbody tr");
    const footer = feed.locator('[data-slot="infinite-scroll"]');
    await expect(rows).toHaveCount(50);
    if (!pinned) await page.getByRole("switch", { name: "Live updates" }).click();
    await footer.scrollIntoViewIfNeeded();
    const retry = feed.getByRole("button", { name: "Try again", exact: true });
    await expect.poll(() => reads.includes(second)).toBe(true);
    await expect(retry).toBeVisible({ timeout: 5000 });
    await expect(rows).toHaveCount(55);
    await expect(rows.last()).toContainText(records[54].amount);
    expect(reads).toEqual([start, first, second]);
    retrying = true;
    await retry.press("Enter");
    await expect(rows).toHaveCount(60);
    await expect(rows.last()).toContainText(records[59].amount);
    expect(reads).toEqual([start, first, second, second]);
  });
}


test("unverified transfer outcomes show recovery instead of an empty successful list", async ({ page }) => {
  let known = false;
  await page.route("**/api/horizon/assets/*/transfers?**", route => route.fulfill({ json: {
    asset: id, coverage: { complete: true }, has_more: false,
    _embedded: { records: [{ ...records[0], successful: known ? true : undefined }] },
  } }));
  await page.goto(url);
  await expect(page.getByText(/transfer index could not be verified/i)).toBeVisible();
  await expect(page.getByText("No transfers found", { exact: true })).toHaveCount(0);
  known = true;
  await page.getByRole("button", { name: "Try again", exact: true }).click();
  await expect(page.getByRole("region", { name: "Recorded asset transfers", exact: true }).locator("tbody tr")).toHaveCount(1);
});
