import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";
import { installScopedRowFixtures, scopedRowIds } from "./scoped-row-fixtures";

const ledger = scopedRowIds.ledger;
const path = `/ledgers/${ledger}/operations`;
const query = "limit=50&order=desc&include_failed=true";
const cursor = "legacy + operation cursor";
const cannotVerify = "The ledger operation page could not be verified. Please try again.";

function operation(owner: number, order: number, successful?: boolean) {
  const id = ((BigInt(owner) << BigInt(32)) + (BigInt(order) << BigInt(12)) + BigInt(1)).toString();
  return {
    id, paging_token: id, type: "bump_sequence", bump_to: "100001",
    source_account: scopedRowIds.account, transaction_hash: String(order).repeat(64),
    transaction_successful: successful, created_at: "2026-11-07T23:25:42Z",
  };
}

const newest = { ...operation(ledger, 3), paging_token: cursor };
const older = operation(ledger, 2, false);
const foreign = operation(ledger - 1, 1, false);

test("ledger Operations rejects foreign pages and exports only accepted operations", async ({ page }) => {
  await installScopedRowFixtures(page);
  let headReady = false, tailReady = false;
  const observedCursors: (string | null)[] = [];
  await page.route(url => url.pathname === `/api/horizon${path}`, route => {
    const url = new URL(route.request().url());
    const seen = url.searchParams.get("cursor");
    observedCursors.push(seen);
    for (const [name, value] of new URLSearchParams(query)) expect(url.searchParams.get(name)).toBe(value);
    if (seen) {
      expect(seen).toBe(cursor);
      return route.fulfill({ json: { _embedded: { records: [tailReady ? older : foreign] }, has_more: false } });
    }
    return route.fulfill({ json: {
      _embedded: { records: headReady ? [newest] : [newest, foreign] },
      has_more: headReady,
      _links: headReady ? { next: { href: `${path}?${query}&cursor=${encodeURIComponent(cursor)}` } } : {},
    } });
  });

  await page.goto(`/ledgers/${ledger}?tab=operations&spam=show`);
  const feed = page.getByRole("region", { name: "Ledger operations", exact: true });
  const rows = feed.locator('[data-slot="operation-activity-row"]');
  const exportRows = feed.getByRole("button", { name: "Export loaded operations as CSV", exact: true });
  const retry = feed.getByRole("button", { name: "Try again", exact: true });
  await expect(feed.getByText(cannotVerify, { exact: true })).toBeVisible();
  await expect(rows).toHaveCount(0);
  await expect(exportRows).toHaveCount(0);
  expect(observedCursors).toEqual([null]);

  headReady = true;
  await retry.click();
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toHaveAttribute("data-operation-id", newest.id);
  await expect(rows.first()).toContainText("Result unavailable");
  await feed.locator('[data-slot="infinite-scroll"]').scrollIntoViewIfNeeded();
  await expect(feed.getByText(cannotVerify, { exact: true })).toBeVisible();
  await expect(rows).toHaveCount(1);
  expect(observedCursors).toEqual([null, null, cursor]);

  tailReady = true;
  await retry.focus();
  await page.keyboard.press("Enter");
  await expect(rows).toHaveCount(2);
  await expect(rows.nth(1)).toHaveAttribute("data-operation-id", older.id);
  await expect(feed.getByText(cannotVerify, { exact: true })).toHaveCount(0);
  expect(observedCursors).toEqual([null, null, cursor, cursor]);
  await exportRows.click();
  const downloadEvent = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download CSV", exact: true }).click();
  const download = await downloadEvent;
  const csv = await readFile(await download.path(), "utf8");
  expect(csv).toContain(path);
  expect(csv).toContain(newest.id);
  expect(csv).toContain(older.id);
  expect(csv).not.toContain(foreign.id);
});
