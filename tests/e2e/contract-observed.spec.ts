import { expect, test } from "@playwright/test";
import { installScopedRowFixtures } from "./scoped-row-fixtures";

const contract = "CBGSBKYMYO6OMGHQXXNOBRGVUDFUDVC2XLC3SXON5R2SNXILR7XCKKY3";
const source = "GBFJ5TMQINXXKN2CO3NFT2ESI4RZONHHBQ65CFWSWYUWUDSIPU6HWET2";
const activity = `/contracts/${contract}/activity`;
const calls = [true, false, undefined].map((successful, index) => {
  const id = (BigInt("280729119215149057") - BigInt(index)).toString();
  return {
    id, paging_token: id, contract_id: contract, function_name: "harvest",
    source_account: source, successful, closed_at: `2026-11-07T23:25:${[57, 51, 42][index]}Z`,
    transaction_hash: String(index).repeat(64), ledger_sequence: 65361580, parameters: [],
  };
});

test("observed contract activity preserves call outcomes and source states", async ({ page }) => {
  await installScopedRowFixtures(page);
  const release = Promise.withResolvers<void>();
  await page.route(`**/api/horizon/contracts/${contract}/invocations?**`, async route => {
    const request = route.request();
    if (request.headers().accept?.includes("text/event-stream")) {
      return route.fulfill({ contentType: "text/event-stream", body: ": fixture\n\n" });
    }
    const filter = new URL(request.url()).searchParams.get("function");
    if (filter === "unavailable") return route.fulfill({ status: 400, json: { detail: "Fixture unavailable" } });
    if (filter !== "empty") await release.promise;
    return route.fulfill({ json: { _embedded: { records: filter === "empty" ? [] : calls }, _links: {}, has_more: false } });
  });

  await page.goto(activity);
  const chart = page.getByRole("region", { name: "Observed contract activity", exact: true });
  try {
    await expect(chart.getByRole("status", { name: "Loading contract activity" })).toBeVisible();
    await expect(chart).toHaveAttribute("aria-busy", "true");
  } finally {
    release.resolve();
  }
  await expect(chart.getByText(/^3 loaded calls/)).toBeVisible();
  await expect(chart.getByText("Unknown outcome", { exact: true })).toBeVisible();
  await chart.getByLabel("Activity line", { exact: true }).click();
  await expect(page).toHaveURL(/chart=area/);
  await expect(chart.getByText("All observed calls", { exact: true })).toBeVisible();

  await page.goto(activity + "?fn=empty");
  await expect(chart.getByText("No retained calls match this view.", { exact: true })).toBeVisible();
  await expect(chart.getByText("0 loaded calls", { exact: true })).toBeVisible();

  await page.goto(activity + "?fn=unavailable");
  await expect(chart.getByText("Observed calls are unavailable right now.", { exact: true })).toBeVisible();
  await expect(chart.getByText("— loaded calls", { exact: true })).toBeVisible();
});
