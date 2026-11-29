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

test("truncated rolling contract activity retains observed counts without a success rate", async ({ page }) => {
  await installScopedRowFixtures(page);
  await page.route(`**/api/horizon/contracts/${contract}`, route => route.fulfill({ json: {
    contract_id: contract, executable_type: "wasm", functions: [],
    invocations_24h: 100, failed_invocations_24h: 10, unique_callers_24h: 30,
    activity_coverage: { complete: true, window: "rolling_24h", truncated: true },
  } }));
  await page.goto(`/contracts/${contract}`);
  const summary = page.getByRole("region", { name: "Contract activity summary", exact: true });
  const success = summary.getByRole("article", { name: "Execution success", exact: true });
  await expect(summary.getByRole("article", { name: "Calls, 24H", exact: true })).toContainText("10 failed");
  await expect(success.getByText("—", { exact: true })).toBeVisible();
  await expect(summary.getByText("Partial coverage · counts cover indexed history", { exact: true })).toBeVisible();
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

for (const clear of ["Reset filters", "All functions"] as const) {
  test(`${clear} keeps Calls selected from a legacy function link`, async ({ page }) => {
    await installScopedRowFixtures(page);
    const reads: (string | null)[] = [];
    const swap = { ...calls[0], function_name: "swap" };
    await page.route(`**/api/horizon/contracts/${contract}/invocations?**`, route => {
      const request = route.request();
      if (request.headers().accept?.includes("text/event-stream"))
        return route.fulfill({ contentType: "text/event-stream", body: ": fixture\n\n" });
      const filter = new URL(request.url()).searchParams.get("function");
      reads.push(filter);
      return route.fulfill({ json: { _embedded: { records: filter ? [swap] : [swap, calls[1]] }, has_more: false } });
    });

    const query = "fn=swap&fn=harvest&stats=30d&extra=a&extra=b";
    await page.goto(`/contracts/${contract}?${query}`);
    const navigation = page.getByRole("navigation", { name: "Contract sections", exact: true });
    const callsLink = navigation.getByRole("link", { name: "Calls", exact: true });
    const chart = page.getByRole("region", { name: "Observed contract activity", exact: true });
    await expect(callsLink).toHaveAttribute("aria-current", "page");
    await expect(callsLink).toHaveAttribute("href", activity);
    await expect(chart.getByText(/^1 loaded call/)).toBeVisible();
    expect([...new Set(reads.filter(Boolean))]).toEqual(["swap"]);
    expect(new URL(page.url()).searchParams.getAll("fn")).toEqual(["swap", "harvest"]);

    await page.getByRole("button", { name: "Filter calls · 1 active", exact: true }).press("Enter");
    if (clear === "Reset filters") {
      await page.getByRole("button", { name: clear, exact: true }).press("Enter");
    } else {
      await page.getByRole("combobox", { name: "Function", exact: true }).press("Enter");
      await page.getByRole("option", { name: clear, exact: true }).click();
    }

    await expect(callsLink).toHaveAttribute("aria-current", "page");
    await expect(chart.getByText(/^2 loaded calls/)).toBeVisible();
    const unfiltered = activity + "?stats=30d&extra=a&extra=b";
    await expect(page).toHaveURL(unfiltered);

    if (clear === "Reset filters") {
      await page.keyboard.press("Escape");
      const overview = navigation.getByRole("link", { name: "Overview", exact: true });
      if (await overview.isVisible()) await overview.press("Enter");
      else {
        await page.getByRole("button", { name: "More contract sections", exact: true }).click();
        await page.getByRole("menuitem", { name: "Overview", exact: true }).press("Enter");
      }
      await expect(page).toHaveURL(`/contracts/${contract}`);
      await expect(page.getByRole("region", { name: "Contract activity summary", exact: true })).toBeVisible();
      await page.goBack();
      await expect(page).toHaveURL(unfiltered);
      await expect(callsLink).toHaveAttribute("aria-current", "page");
      await expect(chart.getByText(/^2 loaded calls/)).toBeVisible();
    }
  });
}

for (const gapPage of ["head", "continuation"] as const) {
  test(`the contract leaderboard shows explicit collection gaps from the ${gapPage}`, async ({ page }) => {
    await installScopedRowFixtures(page);
    const nextContract = "CDL74RF5BLYR2YBLCCI7F5FB6TPSCLKEJUBSD2RSVWZ4YHF3VMFAIGWA";
    const hasContinuation = gapPage === "continuation";
    const first = {
      contract_id: contract, paging_token: contract, executable_type: "wasm",
      rank: 1, invocations: 12, successful_invocations: 10, failed_invocations: 2, complete: true,
    };
    await page.route("**/api/horizon/contracts/rankings?**", route => {
      const tail = new URL(route.request().url()).searchParams.has("cursor");
      const coverage = tail
        ? { complete: true, missing_ranges: [{ from_ledger: 65361570, to_ledger: 65361575 }] }
        : gapPage === "head" ? { complete: true, truncated: true } : { complete: true };
      const row = tail
        ? { ...first, rank: 2, contract_id: nextContract, paging_token: nextContract, invocations: 6, successful_invocations: 4 }
        : first;
      return route.fulfill({
        json: {
          period: "7d", total_count: hasContinuation ? 2 : 1, coverage,
          _embedded: { records: [row] }, has_more: hasContinuation && !tail,
        },
      });
    });

    await page.goto("/contracts?period=7d");
    const table = page.getByRole("table", { name: "Stellar contracts", exact: true });
    await expect(table.locator(`a[href="/contracts/${contract}"]`)).toBeVisible();
    if (hasContinuation) {
      await table.scrollIntoViewIfNeeded();
      await expect(table.locator(`a[href="/contracts/${nextContract}"]`)).toBeVisible();
    }

    const total = page.getByText(new RegExp(`^${hasContinuation ? 2 : 1} ranked contracts`));
    const leaders = page.getByRole("article", { name: "Most used contracts", exact: true });
    await expect.soft(total).toContainText("partial coverage", { timeout: 3000 });
    await expect.soft(leaders.getByText("Partial", { exact: true })).toBeVisible({ timeout: 3000 });
  });
}
