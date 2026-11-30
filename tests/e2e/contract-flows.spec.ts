import { expect, test } from "@playwright/test";
import { ORION_EPOCH_HEADER, ORION_EPOCH_PATH, ORION_EPOCH_QUERY } from "../../src/lib/network-epoch";
import { IS_MAINNET } from "../../src/lib/orion-origin.mjs";
import { contract, flowResponse, last, movement, observed, query } from "../fixtures/contract-flows";
import { installScopedRowFixtures, scopedRowIds } from "./scoped-row-fixtures";

test("contract movements keep scopes separate and recover from conflicting evidence", async ({ page }) => {
  await page.clock.setFixedTime(new Date(observed));
  await installScopedRowFixtures(page);
  const epoch = "3." + "a".repeat(64);
  if (!IS_MAINNET) {
    await page.route(url => url.pathname === ORION_EPOCH_PATH, route => route.fulfill({ json: { epoch } }));
  }
  const participant = movement(2);
  const execution = movement(1, {
    to: scopedRowIds.account, is_participant: false, is_caused_by_contract: true, direction: "caused_transfer",
    amount: "1.0000001", amount_atomic: "10000001",
    usd_valuation: { available: true, price_usd: "0.1219371", price_timestamp: last + "T00:00:00Z",
      value_usd: "0.12", provenance: "sdex_daily_close", reason: null },
  });
  const scopes: string[] = [];
  let rejectExecution = true;
  await page.route(url => url.pathname === `/api/horizon/contracts/${contract}/flows`, route => {
    if (!IS_MAINNET) expect(route.request().headers()[ORION_EPOCH_HEADER]).toBe(epoch);
    const params = new URL(route.request().url()).searchParams;
    const scope = params.get("scope")!;
    scopes.push(scope);
    const expected = new URLSearchParams(query);
    expected.set("scope", scope);
    expect(Object.fromEntries(params)).toEqual(Object.fromEntries(expected));
    const records = scope === "participant" ? [participant] : scope === "caused" ? [execution] : [participant, execution];
    const data = flowResponse(records);
    return route.fulfill({ json: { ...data, scope: scope === "caused" && rejectExecution ? "participant" : scope } });
  });
  await page.goto("/contracts/" + contract);
  const box = page.getByRole("article", { name: "Value moved through this contract" });
  await expect(box.getByText("0/14 complete UTC days · Partial history")).toBeVisible();
  await expect(box.getByText("Inbound", { exact: true })).toBeVisible();
  await expect(box.getByText("Execution transfer", { exact: true })).toBeVisible();
  if (IS_MAINNET) {
    await expect(box.getByText("USD unavailable", { exact: true })).toBeVisible();
    await expect(box.getByText("$0.12 est.", { exact: true })).toBeVisible();
  } else {
    await expect(box.getByText("1.0000001", { exact: false })).toBeVisible();
    await expect(box.getByText(/USD|\$0\.12/)).toHaveCount(0);
  }
  await expect(box.getByRole("link", { name: /Open operation/ }).first()).toHaveAttribute("href", "/operations/" + participant.operation_id);
  const source = box.getByRole("link", { name: "Open recorded contract movements" });
  await expect(source).toHaveAttribute("target", "_blank");
  const sourceUrl = new URL((await source.getAttribute("href"))!, page.url());
  const sourceParams = new URLSearchParams(query);
  if (!IS_MAINNET) sourceParams.set(ORION_EPOCH_QUERY, epoch);
  expect(sourceUrl.origin).toBe(new URL(page.url()).origin);
  expect(sourceUrl.pathname).toBe(`/api/horizon/contracts/${contract}/flows`);
  expect(Object.fromEntries(sourceUrl.searchParams)).toEqual(Object.fromEntries(sourceParams));

  await box.getByText("Participant", { exact: true }).click();
  await expect(box.getByText("Inbound", { exact: true })).toBeVisible();
  await expect(box.getByText("Execution transfer", { exact: true })).toHaveCount(0);
  await box.getByText("Execution", { exact: true }).click();
  await expect(box.getByText("Contract movements unavailable.", { exact: true })).toBeVisible();
  rejectExecution = false;
  await box.getByRole("button", { name: "Refresh contract movements" }).click();
  await expect(box.getByText("Execution transfer", { exact: true })).toBeVisible();
  await expect(box.getByText("Inbound", { exact: true })).toHaveCount(0);
  expect(scopes).toEqual(["both", "participant", "caused", "caused"]);
});
