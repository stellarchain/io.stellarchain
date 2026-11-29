import { expect, test } from "@playwright/test";
import { installScopedRowFixtures } from "./scoped-row-fixtures";

const contract = "CBGSBKYMYO6OMGHQXXNOBRGVUDFUDVC2XLC3SXON5R2SNXILR7XCKKY3";
const source = "GBFJ5TMQINXXKN2CO3NFT2ESI4RZONHHBQ65CFWSWYUWUDSIPU6HWET2";
const activity = `/contracts/${contract}/activity`;
const ledger = 65361580;
const callId = (transaction: number) => (BigInt(ledger) * BigInt(4294967296) + BigInt(transaction * 4096 + 1)).toString();
const calls = [true, false, undefined].map((successful, index) => {
  const id = callId(100 - index);
  return {
    id, paging_token: id, contract_id: contract, function_name: "harvest",
    source_account: source, successful, closed_at: `2026-11-07T23:25:${[57, 51, 42][index]}Z`,
    transaction_hash: String(index).repeat(64), ledger_sequence: ledger, parameters: [],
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

test("Contract Calls reject inconsistent ledger evidence and retry the exact page", async ({ page }) => {
  await installScopedRowFixtures(page);
  const call = calls[0], params: string[] = [];
  await page.route(`**/api/horizon/contracts/${contract}/invocations?**`, route => {
    const request = route.request();
    if (request.headers().accept?.includes("text/event-stream"))
      return route.fulfill({ contentType: "text/event-stream", body: ": fixture\n\n" });
    params.push(new URL(request.url()).search);
    const reported = params.length === 1 ? ledger + 23 : ledger;
    return route.fulfill({ json: {
      _embedded: { records: [{ ...call, ledger_sequence: reported, ledger: reported, operation_index: 1, transaction_index: 100 }] },
      has_more: false, coverage: { complete: false, truncated: true },
    } });
  });
  await page.goto(activity);
  const list = page.getByRole("region", { name: "Calls", exact: true });
  const row = list.locator(`[data-operation-id="${call.id}"]`);
  const error = list.getByText("The source returned inconsistent contract calls. Please try again.", { exact: true });
  await expect(error.or(row)).toBeVisible();
  await expect(row).toHaveCount(0);
  await error.locator("..").getByRole("button", { name: "Try again", exact: true }).click();
  await row.getByRole("button", { name: "Invoke contract · operation " + call.id, exact: true }).click();
  const inspector = list.getByRole("region", { name: "Call inspector", exact: true });
  await expect(inspector.getByRole("link", { name: "#65,361,580" })).toHaveAttribute("href", `/ledgers/${ledger}`);
  await expect(inspector.getByRole("link", { name: "Operation details", exact: true })).toHaveAttribute("href", `/operations/${call.id}`);
  expect(params).toEqual(["?limit=200&order=desc", "?limit=200&order=desc"]);
});

for (const token of ["decimal", "opaque", "omitted"] as const) {
  test(`the live Calls head keeps loaded and focused calls with ${token} cursors`, async ({ page }) => {
    await installScopedRowFixtures(page);
    await page.clock.install({ time: new Date("2026-11-07T23:26:00Z") });
    const head = calls[0];
    const id = callId(101);
    const rows = [{ ...head, id, function_name: "new_head" }, ...calls].map(call => ({
      ...call,
      paging_token: token === "decimal" ? call.id : token === "opaque" ? `token / + ${call.id}` : undefined,
    }));
    const focusedId = rows[2].id;
    const initialCursor = rows[2].paging_token ?? focusedId;
    const requestPath = `/api/horizon/contracts/${contract}/invocations`;
    const reads: (string | null)[] = [];
    const releaseTail = Promise.withResolvers<void>();
    let refreshed = false;
    await page.route("**" + requestPath + "?**", async route => {
      const request = route.request();
      if (request.headers().accept?.includes("text/event-stream"))
        return route.fulfill({ contentType: "text/event-stream", body: ": fixture\n\n" });
      const cursor = new URL(request.url()).searchParams.get("cursor");
      reads.push(cursor);
      if (cursor) await releaseTail.promise;
      return route.fulfill({ json: {
        _embedded: { records: cursor ? rows.slice(3) : refreshed ? rows.slice(0, 2) : rows.slice(1, 3) },
        has_more: cursor === null,
      } });
    });
    const chart = page.getByRole("region", { name: "Observed contract activity", exact: true });
    const list = page.getByRole("region", { name: "Calls", exact: true });
    const focused = list.getByRole("button", { name: "Invoke contract · operation " + focusedId, exact: true });
    try {
      await page.goto(activity);
      await expect(chart.getByText(/^2 loaded calls/)).toBeVisible();
      await list.locator('[data-slot="infinite-scroll"]').scrollIntoViewIfNeeded();
      await expect.poll(() => reads).toEqual([null, initialCursor]);
      releaseTail.resolve();
      await expect(chart.getByText(/^3 loaded calls/)).toBeVisible();
      await focused.focus();
      await expect(focused).toBeFocused();

      refreshed = true;
      const update = page.waitForResponse(response => {
        const url = new URL(response.url());
        return url.pathname === requestPath && !url.searchParams.has("cursor");
      });
      await page.clock.fastForward(11_000);
      await update;
      await expect(list.getByText("new_head()", { exact: true })).toBeVisible();
      await expect(focused).toBeFocused({ timeout: 1500 });
      await expect(chart.getByText(/^4 loaded calls/)).toBeVisible();
      await expect(list.locator("[data-operation-id]")).toHaveCount(4);
      expect(reads).toEqual([null, initialCursor, null]);
    } finally {
      releaseTail.resolve();
    }
  });
}

test("a retired Calls continuation cannot reveal rows in a replacement head", async ({ page }) => {
  await installScopedRowFixtures(page);
  await page.clock.install({ time: new Date("2026-11-07T23:26:00Z") });
  // The real marker normally follows viewport geometry. Deliver one explicit
  // intersection for the old continuation to distinguish it from a new request.
  await page.addInitScript(() => {
    let deliver: (() => void) | undefined;
    class CallsObserver extends IntersectionObserver {
      constructor(private readonly callbackForMarker: IntersectionObserverCallback, options?: IntersectionObserverInit) {
        super(callbackForMarker, options);
      }

      override observe(target: Element) {
        if (!target.matches('[data-slot="infinite-scroll"]')) {
          super.observe(target);
          return;
        }
        deliver = () => this.callbackForMarker([{ target, isIntersecting: true } as IntersectionObserverEntry], this);
      }
    }
    window.IntersectionObserver = CallsObserver;
    window.addEventListener("fixture-call-footer-intersection", () => deliver?.());
  });
  const requestPath = `/api/horizon/contracts/${contract}/invocations`;
  const latest = Array.from({ length: 25 }, (_, index) => {
    const id = callId(200 - index);
    return { ...calls[0], id, paging_token: id, function_name: "replacement_head" };
  });
  const gate = Promise.withResolvers<void>();
  let refreshed = false;
  await page.route("**" + requestPath + "?**", async route => {
    const request = route.request();
    if (request.headers().accept?.includes("text/event-stream"))
      return route.fulfill({ contentType: "text/event-stream", body: ": fixture\n\n" });
    const cursor = new URL(request.url()).searchParams.get("cursor");
    if (cursor) await gate.promise;
    return route.fulfill({ json: {
      _embedded: { records: cursor ? calls.slice(2) : refreshed ? latest : calls.slice(0, 2) },
      has_more: cursor === null && !refreshed,
    } });
  });
  const isOldPage = (request: { url(): string }) => {
    const url = new URL(request.url());
    return url.pathname === requestPath && url.searchParams.get("cursor") === calls[1].paging_token;
  };
  const chart = page.getByRole("region", { name: "Observed contract activity", exact: true });
  const list = page.getByRole("region", { name: "Calls", exact: true });
  try {
    await page.goto(activity);
    await expect(chart.getByText(/^2 loaded calls/)).toBeVisible();
    await expect(list.getByText("More calls load as you scroll", { exact: true })).toBeAttached();
    const pending = page.waitForRequest(isOldPage);
    await page.evaluate(() => window.dispatchEvent(new Event("fixture-call-footer-intersection")));
    await pending;

    refreshed = true;
    await page.clock.fastForward(11_000);
    await expect(chart.getByText(/^25 loaded calls/)).toBeVisible();
    const visible = list.locator("[data-operation-id]");
    await expect(visible).toHaveCount(20);
    const retired = page.waitForEvent("requestfinished", isOldPage);
    gate.resolve();
    await retired;
    await expect(visible.nth(20).waitFor({ state: "attached", timeout: 1500 })).rejects.toThrow("Timeout");
    await expect(visible).toHaveCount(20);

    await page.evaluate(() => window.dispatchEvent(new Event("fixture-call-footer-intersection")));
    await expect(visible).toHaveCount(25);
    expect(await visible.first().getAttribute("data-operation-id")).toBe(latest[0].id);
  } finally {
    gate.resolve();
  }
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
