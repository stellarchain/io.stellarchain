import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";
import { verifyEvidenceBundle } from "../../src/lib/evidence-bundle.mjs";
import { watchedContract, watchFirst, watchPage, watchThrough } from "../fixtures/watch-changes";
import { installScopedRowFixtures } from "./scoped-row-fixtures";

test("replays a watched contract with unverified coverage and reported gaps", async ({ page }) => {
  await installScopedRowFixtures(page);
  await page.addInitScript(contract => {
    localStorage.setItem("stellarchain:investigations:v1", JSON.stringify({
      entities: [{ ref: { kind: "contract", id: contract }, label: "", addedAt: "2026-11-30T00:00:00Z" }], labels: {},
    }));
  }, watchedContract);
  let reads = 0, partial = true;
  await page.route("**/api/horizon/watch/changes?**", async route => {
    const query = new URL(route.request().url()).searchParams;
    expect(query.get("entities")).toBe(`contract:${watchedContract}`);
    expect(query.get("since_ledger")).toBe(String(watchFirst - 1));
    expect(query.get("through_ledger")).toBe(String(watchThrough));
    reads++;
    return route.fulfill({ json: partial ? watchPage({ status: "unindexed", validThrough: 116,
      gaps: [{ from_ledger: 117, to_ledger: 120 }] }) : watchPage() });
  });

  await page.goto("/watchlist");
  await page.getByRole("article", { name: "Since you last looked", exact: true }).getByRole("button", { name: "Details", exact: true }).click();
  const replay = page.getByRole("region", { name: "Recorded contract changes" });
  await expect(replay).toBeVisible();
  expect(reads).toBe(0);
  await replay.getByLabel("First ledger").fill(String(watchFirst));
  await replay.getByLabel("Last ledger").fill(String(watchThrough));
  await replay.getByRole("button", { name: "Replay window" }).click();
  await expect(replay.getByText("Orion reports missing ledgers 117–120.")).toBeVisible();
  await expect(replay.getByText("No recorded changes in the covered window.")).toHaveCount(0);
  const [download] = await Promise.all([
    page.waitForEvent("download"), replay.getByRole("button", { name: "Download evidence" }).click(),
  ]);
  const bundle = await verifyEvidenceBundle(await readFile(await download.path(), "utf8"));
  expect(bundle.payload.kind).toBe("watch");
  expect(bundle.payload.subject).toBe(watchedContract);
  expect(bundle.payload.sections[0]).toMatchObject({ state: "partial", data: {
    gaps: [{ first: 117, through: 120 }], coverage: "partial", hasMore: false, records: [],
  } });
  partial = false;
  await replay.getByRole("button", { name: "Replay window" }).click();
  await expect(replay.getByText("Orion reported no changes in this window.")).toBeVisible();
  await expect(replay.getByText("Complete ledger coverage and the order of changes within a ledger are unverified.")).toBeVisible();
  expect(reads).toBe(2);
});
