import { expect, test } from "@playwright/test";
import { installScopedRowFixtures } from "./scoped-row-fixtures";

const issuer = "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN";
const firstCursor = "first/opaque+90071992547409931:%2F";
const secondCursor = "second/opaque+90071992547409933:%2F";

function pair(code: string, volume: number) {
  const counter = `${code}:${issuer}`;
  return { id: `native/${counter}`, base_asset: "native", counter_asset: counter, venue: "sdex", volume_xlm_24h: volume };
}

test("market directory keeps its verified window and retries the same cursor after an opaque loop", async ({ page }) => {
  await installScopedRowFixtures(page);
  const cursors: (string | null)[] = [];
  let secondPageReads = 0;
  await page.route("**/api/horizon/markets?**", route => {
    const cursor = new URL(route.request().url()).searchParams.get("cursor");
    cursors.push(cursor);
    if (cursor !== null && cursor !== firstCursor && cursor !== secondCursor) return route.abort();
    const [row, next] = cursor === null ? [pair("HEAD", 3), firstCursor]
      : cursor === firstCursor ? [pair("OLDER", 2), secondCursor]
      : ++secondPageReads === 1 ? [pair("REJECTED", 1), firstCursor]
      : [pair("RECOVERED", 1), null];
    return route.fulfill({ json: {
      _embedded: { records: [row] }, has_more: next !== null, next_cursor: next, total_markets: 3,
      coverage: { complete: true, source_bundle_id: "same-market-window" },
    } });
  });

  await page.goto("/markets");
  const feed = page.getByRole("region", { name: "Stellar trading pairs", exact: true });
  const rows = feed.locator('[data-slot="asset-market-row"]');
  const more = feed.getByRole("button", { name: "Load more markets", exact: true });
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText("HEAD");
  await more.click();
  await expect(rows).toHaveCount(2);
  await expect(rows.last()).toContainText("OLDER");
  await more.click();

  const retry = feed.getByRole("button", { name: "Try again", exact: true });
  await expect(retry).toBeVisible({ timeout: 5000 });
  await expect(rows).toHaveCount(2);
  await expect(rows.first()).toContainText("HEAD");
  await expect(rows.last()).toContainText("OLDER");
  await expect(feed.getByText("REJECTED", { exact: true })).toHaveCount(0);
  expect(cursors).toEqual([null, firstCursor, secondCursor]);

  await retry.focus();
  await retry.press("Enter");
  await expect(rows).toHaveCount(3);
  await expect(rows.last()).toContainText("RECOVERED");
  await expect(retry).toHaveCount(0);
  expect(cursors).toEqual([null, firstCursor, secondCursor, secondCursor]);
});
