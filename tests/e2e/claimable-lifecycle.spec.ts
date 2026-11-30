import { expect, test } from "@playwright/test";
import { installScopedRowFixtures } from "./scoped-row-fixtures";

const id = "00000000" + "ab".repeat(32);
const sponsor = "GAKR45J2KB5K7UNGOUNQDVOZWWZXKFD3NYWVIHUQQLH3QHU55D2PQGVJ";
const claimant = "GAIFADSM66LPIZNYTIPC52G2BR27U3347FZR2HKLQOZR3AKJSAT7RZXV";
const origin = "https://pubnet.stellarchain.io";
const route = `/claimable_balances/${id}`;
const history = `${route}/operations?limit=50&order=asc`;
const original = {
  id: "282354955380084737", paging_token: "282354955380084737", type: "create_claimable_balance",
  transaction_successful: true, source_account: sponsor, sponsor, asset: "native", amount: "0.1547986",
  created_at: "2026-11-29T22:15:28Z", transaction_hash: "a".repeat(64),
};
const removed = {
  id: "282355041279864852", paging_token: "282355041279864852", type: "claim_claimable_balance",
  transaction_successful: true, source_account: claimant, claimant, balance_id: id,
  created_at: "2026-11-29T22:17:08Z", transaction_hash: "b".repeat(64),
};
const balance = { asset: "native", amount: "0.1547986", sponsor, claimants: [{ destination: claimant, predicate: { unconditional: true } }] };

test("a removed balance keeps verified removal visible while retrying an invalid history page", async ({ page }) => {
  await installScopedRowFixtures(page);
  await page.route(`**/api/horizon${route}`, intercepted => intercepted.fulfill({ json: {
    id, state: "claimed", last_known: balance, operation_id: removed.id, removed_ledger: "65740906",
    removed_at: removed.created_at, removed_by: claimant, transaction_hash: removed.transaction_hash,
    created_at: original.created_at, created_by: sponsor, created_ledger: "65740886",
    snapshot: { through_ledger: "65740926" },
  } }));
  const reads: string[] = [];
  await page.route(`**/api/horizon${route}/operations?**`, intercepted => {
    const url = new URL(intercepted.request().url());
    reads.push(url.pathname + url.search);
    return intercepted.fulfill({ json: {
      _embedded: { records: reads.length === 1 ? [{ ...original, balance_id: "00000000" + "ba".repeat(32) }] : [original, removed] },
      _links: { self: { href: origin + history } }, has_more: false,
    } });
  });
  await page.goto(`/claimable-balances/${id}`);
  const timeline = page.getByRole("article", { name: "Balance history", exact: true });
  await expect(timeline.getByRole("alert")).toContainText("inconsistent claimable balance history");
  await expect(timeline.getByRole("link", { name: "Claimed", exact: true })).toHaveAttribute("href", `/operations/${removed.id}`);
  await expect(page.getByRole("region", { name: "Claimants", exact: true })).toHaveCount(0);
  await expect(page.getByText("Last recorded 0.1547986 XLM", { exact: true })).toBeVisible();
  const retry = timeline.getByRole("button", { name: "Try again", exact: true });
  await retry.focus();
  await retry.press("Enter");
  await expect(timeline.getByRole("link", { name: "Created", exact: true })).toHaveAttribute("href", `/operations/${original.id}`);
  await expect(timeline.getByRole("alert")).toHaveCount(0);
  await expect(timeline.getByRole("link", { name: "Claimed", exact: true })).toHaveCount(1);
  await expect(timeline.getByRole("region", { name: "Recorded balance operations", exact: true })).toBeFocused();
  expect(reads).toEqual([`/api/horizon${history}`, `/api/horizon${history}`]);
});

test("an older open balance keeps current claimants alongside explicitly partial history", async ({ page }) => {
  await installScopedRowFixtures(page);
  await page.route(`**/api/horizon${route}`, intercepted => intercepted.fulfill({ json: {
    ...balance, id, state: "open", last_modified_ledger: 32747318, last_modified_time: null,
    created_at: null, created_ledger: null, created_by: null,
  } }));
  await page.route(`**/api/horizon${route}/operations?**`, intercepted => intercepted.fulfill({ json: {
    _embedded: { records: [] }, _links: { self: { href: origin + history } },
    coverage: { complete: false, reason: "claimable_balance_last_modified_ledger_window" },
  } }));
  await page.goto(`/claimable-balances/${id}`);
  await expect(page.getByRole("region", { name: "Claimants", exact: true })).toBeVisible();
  const timeline = page.getByRole("article", { name: "Balance history", exact: true });
  await expect(timeline).toContainText("Orion reports partial archive coverage");
  await expect(timeline).toContainText("No lifecycle operations were returned.");
  await expect(timeline.getByRole("link", { name: "Created", exact: true })).toHaveCount(0);
});
