import fs from "node:fs";
import { expect, test, type Download, type Page } from "@playwright/test";
import { installScopedRowFixtures, scopedRowIds } from "./scoped-row-fixtures";

// Monitoring (the watchlist's "since you last looked" and live alerts)
// and CSV exports (loaded rows of a list, and an account statement), on
// synthetic responses so every figure is known.
const investigations = "stellarchain:investigations:v1";
const digestKey = "stellarchain:watch-digest:v1";
const ACCOUNT = "GBFJ5TMQINXXKN2CO3NFT2ESI4RZONHHBQ65CFWSWYUWUDSIPU6HWET2";
const OTHER = "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN";
const LEDGER = "65361579";
const flagsFor = (required: boolean) => ({
  auth_required: required, auth_revocable: false, auth_immutable: false, auth_clawback_enabled: false,
});

const watched = (ids: string[], extra: unknown[] = []) => ({
  entities: [...ids.map((id) => ({ ref: { kind: "account", id }, label: "", addedAt: "2026-11-12T12:00:00Z" })), ...extra],
  labels: {},
});
const accountRecord = (id: string, fields: Record<string, unknown> = {}) => ({
  account_id: id,
  sequence: "10",
  subentry_count: 0,
  last_modified_ledger: 65361000,
  thresholds: { low_threshold: 0, med_threshold: 0, high_threshold: 0 },
  flags: flagsFor(false),
  signers: [{ key: id, weight: 1, type: "ed25519_public_key" }],
  balances: [{ asset_type: "native", balance: "100.0000000" }],
  ...fields,
});
/** Serves `/accounts/{id}` records from `respond`, and counts the reads per account. */
async function serveAccounts(page: Page, respond: (id: string) => { status?: number; body?: unknown; headers?: Record<string, string> }) {
  const reads: string[] = [];
  await page.route(/\/api\/orion\/accounts\/[A-Z0-9]+$/, async (route) => {
    const id = new URL(route.request().url()).pathname.split("/").at(-1)!;
    reads.push(id);
    const { status = 200, body, headers } = respond(id);
    await route.fulfill({ status, headers, contentType: "application/json", body: JSON.stringify(body ?? { detail: "unavailable" }) });
  });
  return reads;
}
const seed = (page: Page, values: Record<string, unknown>) =>
  page.addInitScript((entries) => {
    for (const [key, value] of Object.entries(entries)) if (localStorage.getItem(key) === null) localStorage.setItem(key, typeof value === "string" ? value : JSON.stringify(value));
  }, values);
const stored = (page: Page) => page.evaluate((key) => JSON.parse(localStorage.getItem(key) ?? "null"), digestKey);
const digest = (page: Page) => page.getByRole("article", { name: "Since you last looked", exact: true });
/** Opens a watchlist section, which a narrow tab row folds into its "More" menu. */
async function openSection(page: Page, name: string) {
  const tab = page.getByRole("tab", { name: new RegExp(`^${name}`) }).filter({ visible: true });
  const more = page.getByRole("button", { name: "More watchlist sections", exact: true }).filter({ visible: true });
  await expect(tab.or(more).first()).toBeVisible();
  if (await tab.isVisible()) await tab.click();
  else {
    await more.click();
    await page.getByRole("menuitem", { name: new RegExp(`^${name}`) }).click();
  }
}
async function readDownload(download: Download) {
  const path = await download.path();
  return fs.readFileSync(path, "utf8");
}
/** The file as lines: `# ` notes, then the header and the rows. */
function parts(csv: string) {
  expect(csv.charCodeAt(0), "the file opens with a byte-order mark").toBe(0xfeff);
  expect(csv.endsWith("\r\n")).toBe(true);
  const lines = csv.slice(1, -2).split("\r\n");
  const notes = lines.filter((line) => line.startsWith("# "));
  return { notes, header: lines[notes.length], rows: lines.slice(notes.length + 1) };
}

test.describe("since you last looked", () => {
  test("tracks from the first visit, reports exact changes, and forgets them only when marked as seen", async ({ page }) => {
    await installScopedRowFixtures(page);
    let current = accountRecord(ACCOUNT);
    const reads = await serveAccounts(page, () => ({ body: current }));
    const ledgerReads: string[] = [];
    page.on("request", (request) => {
      if (new URL(request.url()).pathname === `/api/orion/ledgers/${LEDGER}`) ledgerReads.push(request.url());
    });
    await seed(page, { [investigations]: watched([ACCOUNT], [{ ref: { kind: "ledger", id: LEDGER }, label: "", addedAt: "2026-11-12T12:00:00Z" }]) });

    // First visit: nothing to compare with, and the browser starts remembering.
    await page.goto("/watchlist");
    await expect(digest(page)).toContainText("Tracking starts with this visit");
    await expect(digest(page)).toContainText("1 tracked from now");
    await expect(digest(page)).toContainText("Tracking from now");
    await expect.poll(async () => (await stored(page))?.entries[`account:${ACCOUNT}`]?.facts["balance:XLM"]).toBe("100.0000000");
    expect((await stored(page)).reviewedAt).toBeNull();
    // A finalized record is never read for the comparison.
    expect(ledgerReads).toEqual([]);
    expect(reads).toEqual([ACCOUNT]);

    // The account changes between visits.
    current = accountRecord(ACCOUNT, { sequence: "11", home_domain: "example.org", balances: [{ asset_type: "native", balance: "75.5000000" }] });
    for (const visit of [1, 2]) {
      await page.reload();
      await expect(digest(page).getByText("XLM balance: 100.0000000 → 75.5000000 · +2 more"), `visit ${visit}: the change stays until it is marked as seen`).toBeVisible();
      await expect(digest(page)).toContainText("of 1 compared");
    }
    await openSection(page, "Changes");
    const row = page.locator('[data-slot="watch-changes"] > li[data-status="changed"]');
    await expect(row).toHaveCount(1);
    await expect(row).toContainText("XLM balance100.0000000→ changed to 75.5000000");
    await expect(row).toContainText("Home domainnone→ changed to example.org");
    await expect(row).toContainText("Sequence number10→ changed to 11");
    await expect(page.locator('[data-slot="watch-changes"] > li[data-status="untracked"]')).toContainText("A finalized record: it cannot change.");

    // Marking as seen moves the baseline; the change is gone and stays gone.
    await digest(page).getByRole("button", { name: "Mark all as seen", exact: true }).click();
    await expect(digest(page)).toContainText("No change");
    const after = await stored(page);
    expect(after.entries[`account:${ACCOUNT}`].facts["balance:XLM"]).toBe("75.5000000");
    expect(typeof after.reviewedAt).toBe("string");
    await expect(row).toHaveCount(0);
    await page.reload();
    await expect(digest(page)).toContainText("No change");
    await expect(digest(page)).toContainText("Last marked as seen");
    await expect(digest(page).getByRole("button", { name: "Mark all as seen", exact: true })).toBeDisabled();
  });

  test("a partial account read acknowledges a balance change without replacing saved signers or flags", async ({ page }) => {
    await installScopedRowFixtures(page);
    const key = `account:${ACCOUNT}`;
    const signers = "1 · f8dd1bba", flags = "auth_required";
    const amount = "74.0000001";
    const balances = [{ asset_type: "native", balance: amount }];
    const complete = accountRecord(ACCOUNT, { flags: flagsFor(true) });
    let current = complete;
    await serveAccounts(page, () => ({ body: current }));
    await seed(page, { [investigations]: watched([ACCOUNT]) });
    await page.goto("/watchlist");
    await expect.poll(async () => (await stored(page))?.entries[key]?.facts).toMatchObject({ "balance:XLM": "100.0000000", signers, flags });

    current = accountRecord(ACCOUNT, { balances, signers: undefined, flags: undefined });
    await page.reload();
    await openSection(page, "Changes");
    const list = page.locator('[data-slot="watch-changes"]');
    const row = list.locator('li[data-status="changed"]');
    await expect(row).toContainText(`XLM balance100.0000000→ changed to ${amount}`);
    await expect(row.locator("dt").filter({ hasText: /^(?:Signers|Flags)/ })).toHaveCount(0, { timeout: 3000 });
    await expect(row).toContainText("Some saved values could not be read");
    const panel = page.getByRole("tabpanel").filter({ has: list });
    await panel.getByRole("button", { name: "Mark all as seen", exact: true }).click();
    await expect.poll(async () => (await stored(page)).entries[key].facts).toMatchObject({ "balance:XLM": amount, signers, flags });
    await expect(list.locator('li[data-status="unchanged"]')).toContainText("Limited comparison");

    current = { ...complete, balances };
    await page.reload();
    await openSection(page, "Changes");
    await expect(list.locator('li[data-status="unchanged"]')).toHaveCount(1);
    await expect(row).toHaveCount(0);
  });

  test("a partial issuer read preserves saved pool holdings while acknowledging changed supply", async ({ page }) => {
    await installScopedRowFixtures(page);
    const id = `ACTV:${OTHER}`, key = `asset:${id}`;
    const poolAmount = "7.5000001", supply = "199.1234567";
    const complete = {
      asset_code: "ACTV", asset_type: "credit_alphanum4", asset_issuer: OTHER,
      balances: { authorized: "200.0000000" }, accounts: { authorized: 6, unauthorized: 0 },
      liquidity_pools_amount: poolAmount, flags: flagsFor(true),
    };
    let current: Record<string, unknown> = complete;
    await page.route(url => url.pathname === "/api/orion/assets" && url.searchParams.get("asset_code") === "ACTV"
      && url.searchParams.get("asset_issuer") === OTHER && url.searchParams.get("limit") === "1", route =>
      route.fulfill({ json: { _embedded: { records: [current] }, has_more: false } }));
    await seed(page, { [investigations]: watched([], [{ ref: { kind: "asset", id }, label: "", addedAt: "2026-11-20T10:00:00.000Z" }]) });
    await page.goto("/watchlist");
    await expect.poll(async () => (await stored(page))?.entries[key]?.facts).toMatchObject({ supply: "200.0000000", pools_amount: poolAmount });

    const balances = { authorized: supply };
    current = { ...complete, balances, liquidity_pools_amount: undefined };
    await page.reload();
    await openSection(page, "Changes");
    const list = page.locator('[data-slot="watch-changes"]');
    const row = list.locator('li[data-status="changed"]');
    await expect(row).toContainText(`Authorized supply200.0000000→ changed to ${supply}`);
    await expect(row.locator("dt").filter({ hasText: /^Held in liquidity pools$/ })).toHaveCount(0, { timeout: 3000 });
    await expect(row).toContainText("Some saved values could not be read");
    const panel = page.getByRole("tabpanel").filter({ has: list });
    await panel.getByRole("button", { name: "Mark all as seen", exact: true }).click();
    await expect.poll(async () => (await stored(page)).entries[key].facts).toMatchObject({ supply, pools_amount: poolAmount });

    current = { ...complete, balances };
    await page.reload();
    await openSection(page, "Changes");
    await expect(list.locator('li[data-status="unchanged"]')).toHaveCount(1);
    await expect(row).toHaveCount(0);
  });

  test("legacy empty Watch facts need one review and later observed flags still compare", async ({ page }) => {
    await installScopedRowFixtures(page);
    const key = `account:${ACCOUNT}`;
    const at = "2026-11-20T10:00:00.000Z";
    const amount = "74.0000001", signers = "1 · f8dd1bba";
    // Older versions could save these placeholders when the response omitted both fields.
    const baseline = { at, facts: {
      sequence: "10", "balance:XLM": "100.0000000", trustlines: "0", signers: "0 · 811c9dc5",
      thresholds: "0 / 0 / 0", home_domain: "", flags: "none", last_modified_ledger: "65361000",
    } };
    const complete = accountRecord(ACCOUNT, { balances: [{ asset_type: "native", balance: amount }], flags: flagsFor(true) });
    let current = complete;
    await serveAccounts(page, () => ({ body: current }));
    await seed(page, { [investigations]: watched([ACCOUNT]), [digestKey]: { reviewedAt: at, entries: { [key]: baseline } } });

    const board = digest(page);
    const details = board.getByRole("button", { name: "Details", exact: true });
    const list = page.locator('[data-slot="watch-changes"]');
    const changes = list.locator('li[data-status="changed"]');
    const panel = page.getByRole("tabpanel").filter({ has: list });
    const mark = panel.getByRole("button", { name: "Mark all as seen", exact: true });
    await page.goto("/watchlist");
    await details.click();
    await expect(changes).toContainText(`XLM balance100.0000000→ changed to ${amount}`);
    await expect(changes.locator("dt").filter({ hasText: /^(?:Signers|Flags)/ })).toHaveCount(0, { timeout: 3000 });
    await expect(changes).toContainText("Mark all as seen");
    await expect(board).toContainText("1 baseline to review");
    expect((await stored(page)).entries[key]).toEqual(baseline);
    await mark.click();
    await expect.poll(async () => (await stored(page)).entries[key].facts).toMatchObject({ "balance:XLM": amount, signers, flags: "auth_required" });
    await expect(list.locator('li[data-status="unchanged"]')).toHaveCount(1);
    await expect(board).not.toContainText("baseline to review");

    current = { ...complete, flags: flagsFor(false) };
    await page.reload();
    await details.click();
    await expect(changes).toContainText("Flagsauth_required→ changed to none");
    await expect(board).not.toContainText("baseline to review");
    await mark.click();
    await expect.poll(async () => (await stored(page)).entries[key].facts.flags).toBe("none");

    current = complete;
    await page.reload();
    await details.click();
    await expect(changes).toContainText("Flagsnone→ changed to auth_required");
    await expect(board).not.toContainText("baseline to review");
  });

  test("a verified account with a legacy pool share can update its baseline without a change", async ({ page }) => {
    await installScopedRowFixtures(page);
    const pool = scopedRowIds.pool;
    const key = `account:${ACCOUNT}`;
    const legacy = `balance:pool:${pool.slice(0, 12)}`;
    const exact = `balance:pool:${pool}`;
    const amount = "1.2300001";
    const baseline = { at: "2026-11-20T10:00:00.000Z", facts: {
      sequence: "10", "balance:XLM": "100.0000000", [legacy]: amount, trustlines: "1",
      signers: "1 · f8dd1bba", thresholds: "0 / 0 / 0", home_domain: "", flags: "none", last_modified_ledger: "65361000",
    } };
    const account = accountRecord(ACCOUNT, { balances: [
      { asset_type: "native", balance: "100.0000000" },
      { asset_type: "liquidity_pool_shares", liquidity_pool_id: pool, balance: amount },
    ] });
    await serveAccounts(page, () => ({ body: account }));
    await seed(page, { [investigations]: watched([ACCOUNT]), [digestKey]: { reviewedAt: baseline.at, entries: { [key]: baseline } } });
    await page.goto("/watchlist");
    const board = digest(page);
    await expect(board).toContainText("1 baseline to review", { timeout: 5000 });
    await expect(board).toContainText("of 0 compared");
    await expect(board).not.toContainText("unreadable");
    const boardMark = board.getByRole("button", { name: "Mark all as seen", exact: true });
    await expect(boardMark).toBeEnabled();
    expect((await stored(page)).entries[key]).toEqual(baseline);

    await openSection(page, "Changes");
    const changes = page.getByRole("tabpanel").filter({ has: page.locator('[data-slot="watch-changes"]') });
    const review = changes.locator('li[data-status="review"]');
    await expect(review).toContainText("Review baseline");
    await expect(review).toContainText("Mark all as seen");
    await expect(changes.locator('li[data-status="changed"]')).toHaveCount(0);
    const mark = changes.getByRole("button", { name: "Mark all as seen", exact: true });
    await expect(mark).toBeEnabled();
    await mark.press("Enter");

    await expect.poll(async () => (await stored(page)).entries[key].facts).toEqual({
      ...Object.fromEntries(Object.entries(baseline.facts).filter(([fact]) => fact !== legacy)),
      [exact]: amount,
    });
    await expect(review).toHaveCount(0);
    await expect(board).toContainText("No change");
    await expect(boardMark).toBeDisabled();
    await page.reload();
    await expect(board).toContainText("No change");
    await expect(board).not.toContainText("baseline to review");
  });

  test("a missing record and an unreadable one are reported as such, and the unreadable keeps its baseline", async ({ page }) => {
    await installScopedRowFixtures(page);
    const gone = OTHER,
      broken = ACCOUNT;
    await serveAccounts(page, (id) => (id === gone ? { status: 404 } : { status: 500 }));
    const baseline = { at: "2026-11-20T10:00:00.000Z", facts: { sequence: "10", "balance:XLM": "100.0000000" } };
    await seed(page, { [investigations]: watched([gone, broken]), [digestKey]: { reviewedAt: "2026-11-20T10:00:00.000Z", entries: { [`account:${gone}`]: baseline, [`account:${broken}`]: baseline } } });
    await page.goto("/watchlist");
    await expect(digest(page).getByText("No longer exists", { exact: true })).toBeVisible();
    await expect(digest(page).getByText(/^Could not be read: Data is temporarily unavailable \(500\)/)).toBeVisible();
    await expect(digest(page)).toContainText("1 unreadable");
    await digest(page).getByRole("button", { name: "Mark all as seen", exact: true }).click();
    const after = await stored(page);
    // The missing record is now remembered as missing; the unreadable one still has what was last seen.
    expect(after.entries[`account:${gone}`].gone).toBe(true);
    expect(after.entries[`account:${broken}`]).toEqual(baseline);
    await openSection(page, "Changes");
    await expect(page.locator('[data-slot="watch-changes"] > li[data-status="unreadable"]')).toContainText("Its baseline of 20 Nov 2026");
  });

  test("a Watch asset is gone only after a successful empty lookup", async ({ page }) => {
    await installScopedRowFixtures(page);
    const id = `USDC:${OTHER}`;
    const baseline = { at: "2026-11-20T10:00:00.000Z", facts: { supply: "100.0000000" } };
    let collectionAvailable = false;
    await page.route(url => url.pathname === "/api/orion/assets" && url.searchParams.get("asset_code") === "USDC"
      && url.searchParams.get("asset_issuer") === OTHER && url.searchParams.get("limit") === "1", route => collectionAvailable
      ? route.fulfill({ json: { _embedded: { records: [] }, has_more: false } })
      : route.fulfill({ status: 404, json: { detail: "Collection unavailable" } }));
    await seed(page, {
      [investigations]: watched([], [{ ref: { kind: "asset", id }, label: "", addedAt: baseline.at }]),
      [digestKey]: { reviewedAt: baseline.at, entries: { [`asset:${id}`]: baseline } },
    });
    await page.goto("/watchlist");
    await expect(digest(page)).toContainText("The issued-asset collection could not be read (404).", { timeout: 5000 });
    await expect(digest(page).getByText("No longer exists", { exact: true })).toHaveCount(0);
    expect((await stored(page)).entries[`asset:${id}`]).toEqual(baseline);
    await openSection(page, "Changes");

    collectionAvailable = true;
    const changes = page.getByRole("tabpanel").filter({ has: page.locator('[data-slot="watch-changes"]') });
    await changes.getByRole("button", { name: "Check again", exact: true }).click();
    await expect(changes.locator('li[data-status="gone"]')).toContainText("No longer exists");
    await changes.getByRole("button", { name: "Mark all as seen", exact: true }).click();
    await expect.poll(async () => (await stored(page)).entries[`asset:${id}`].gone).toBe(true);
  });

  for (const invalidFirst of [false, true]) {
    test(invalidFirst
      ? "a Watch asset lookup with the wrong issuer cannot satisfy asset detail"
      : "a Watch asset without comparison fields shares its metadata with asset detail", async ({ page }) => {
      await installScopedRowFixtures(page);
      const id = `CASE:${OTHER}`;
      const record = { asset_code: "CASE", asset_issuer: OTHER, asset_type: "credit_alphanum4", home_domain: "cache-witness.example" };
      let reads = 0;
      await page.route(url => url.pathname === "/api/orion/assets" && url.searchParams.get("asset_code") === "CASE"
        && url.searchParams.get("asset_issuer") === OTHER && url.searchParams.get("limit") === "1", route => {
        reads++;
        const asset = invalidFirst && reads === 1 ? { ...record, asset_issuer: ACCOUNT, home_domain: "wrong-issuer.example" } : record;
        return route.fulfill({ json: { _embedded: { records: [asset] }, has_more: false } });
      });
      await seed(page, {
        [investigations]: watched([], [{ ref: { kind: "asset", id }, label: "", addedAt: "2026-11-20T10:00:00.000Z" }]),
      });
      await page.goto("/watchlist");
      const unreadable = digest(page).getByRole("link", { name: /Could not be read:/ });
      await expect(unreadable).toBeVisible();
      expect(reads).toBe(1);
      const tab = await page.evaluate(() => performance.timeOrigin);

      await unreadable.click();
      await expect(page).toHaveURL(`/assets/${encodeURIComponent(id)}`);
      await expect(page.getByText(record.home_domain, { exact: true }).first()).toBeVisible();
      expect(await page.evaluate(() => performance.timeOrigin)).toBe(tab);
      expect(reads).toBe(invalidFirst ? 2 : 1);
    });
  }

  test("a visit reads at most twenty records, one at a time, and more only when asked", async ({ page }) => {
    await installScopedRowFixtures(page);
    const ids = Array.from({ length: 25 }, (_, index) => `G${String(index).padStart(2, "0")}${"A".repeat(53)}`);
    let inFlight = 0,
      overlap = 0;
    const reads: string[] = [];
    await page.route(/\/api\/orion\/accounts\/G\d\dA{53}$/, async (route) => {
      const id = new URL(route.request().url()).pathname.split("/").at(-1)!;
      reads.push(id);
      overlap = Math.max(overlap, ++inFlight);
      await new Promise((resolve) => setTimeout(resolve, 20));
      inFlight--;
      await route.fulfill({ contentType: "application/json", body: JSON.stringify(accountRecord(id)) });
    });
    await seed(page, { [investigations]: watched(ids) });
    await page.goto("/watchlist");
    await expect(digest(page)).toContainText("20 read just now", { timeout: 30000 });
    expect(reads).toEqual(ids.slice(0, 20));
    expect(overlap, "never two reads at once").toBe(1);
    await openSection(page, "Changes");
    await expect(page.getByText("5 more records were not read: a visit reads 20 at a time.")).toBeVisible();
    await expect(page.locator('[data-slot="watch-changes"] > li[data-status="pending"]')).toHaveCount(5);
    await page.getByRole("button", { name: "Check 5 more", exact: true }).click();
    await expect.poll(() => reads.length, { timeout: 20000 }).toBe(25);
    await expect(page.locator('[data-slot="watch-changes"] > li[data-status="pending"]')).toHaveCount(0);
    expect(new Set(reads).size, "no record is read twice").toBe(25);
  });

  test("a rate limit stops the walk until the reader resumes it", async ({ page }) => {
    await installScopedRowFixtures(page);
    const ids = [ACCOUNT, OTHER, `G02${"A".repeat(53)}`];
    let limited = true;
    const reads = await serveAccounts(page, (id) => (id === OTHER && limited ? { status: 429, headers: { "retry-after": "1" } } : { body: accountRecord(id) }));
    await seed(page, { [investigations]: watched(ids) });
    await page.goto("/watchlist");
    // The explorer's own notice explains the limit; the walk waits behind it.
    const notice = page.getByRole("dialog", { name: "Updates temporarily paused", exact: true });
    await notice.getByRole("button", { name: "Keep browsing", exact: true }).click();
    await expect(notice).toBeHidden();
    await expect(digest(page).getByText("Paused: too many requests", { exact: true })).toBeVisible();
    await page.waitForTimeout(1200);
    expect(reads, "nothing is read while paused").toEqual([ACCOUNT, OTHER]);
    limited = false;
    await digest(page).getByRole("button", { name: "Resume", exact: true }).click();
    await expect(digest(page)).toContainText("3 read just now");
    expect(reads).toEqual([ACCOUNT, OTHER, OTHER, ids[2]]);
  });

  test("a watch added in another tab stays queued until Resume after a rate limit", async ({ page }) => {
    await installScopedRowFixtures(page);
    await page.clock.install({ time: new Date("2026-11-12T12:00:00Z") });
    const added = "GDUY7J7A33TQWOSOQGDO776GGLM3UQERL4J3SPT56F6YS4ID7MLDERI4";
    let limited = true;
    const reads = await serveAccounts(page, id => id === OTHER && limited
      ? { status: 429, headers: { "retry-after": "1" } }
      : { body: accountRecord(id) });
    await seed(page, { [investigations]: watched([ACCOUNT, OTHER]) });
    await page.goto("/watchlist");
    const notice = page.getByRole("dialog", { name: "Updates temporarily paused", exact: true });
    await notice.getByRole("button", { name: "Keep browsing", exact: true }).click();
    await expect(digest(page).getByText("Paused: too many requests", { exact: true })).toBeVisible();
    expect(reads).toEqual([ACCOUNT, OTHER]);
    const retained = await stored(page);
    expect(retained.entries[`account:${ACCOUNT}`]).toBeTruthy();
    await openSection(page, "Changes");
    const rows = page.locator('[data-slot="watch-changes"] > li');

    const editor = await page.context().newPage();
    try {
      await editor.route("**/watch-storage-fixture", route => route.fulfill({ contentType: "text/html", body: "<title>Watch storage fixture</title>" }));
      await editor.goto(new URL("/watch-storage-fixture", page.url()).href);
      await page.bringToFront();
      await editor.evaluate(({ key, state }) => localStorage.setItem(key, JSON.stringify(state)), {
        key: investigations, state: watched([added, ACCOUNT, OTHER]),
      });
      await expect(rows).toHaveCount(3);
      await page.clock.runFor(1200);
      expect(reads, "a cross-tab addition must not restart the paused walk").toEqual([ACCOUNT, OTHER]);
      expect(await stored(page)).toEqual(retained);
      await expect(rows.filter({ has: page.locator(`a[href="/accounts/${added}"]`) })).toHaveAttribute("data-status", "pending");

      limited = false;
      await page.getByRole("button", { name: "Resume checking", exact: true }).click();
      await expect(digest(page)).toContainText("3 read just now");
      expect(reads).toEqual([ACCOUNT, OTHER, added, OTHER]);
    } finally {
      await editor.close();
    }
  });

  test("leaving Watchlist while hidden removes its pending visibility listener", async ({ page }) => {
    await page.addInitScript(() => {
      let hidden = true;
      Object.defineProperty(document, "hidden", { get: () => hidden });
      const listeners = new Map<EventListenerOrEventListenerObject, number>();
      let nextId = 0;
      const add = document.addEventListener.bind(document);
      const remove = document.removeEventListener.bind(document);
      document.addEventListener = (
        type: string, listener: EventListenerOrEventListenerObject, options?: boolean | AddEventListenerOptions,
      ) => {
        if (type === "visibilitychange" && listener && !listeners.has(listener)) listeners.set(listener, ++nextId);
        add(type, listener, options);
      };
      document.removeEventListener = (
        type: string, listener: EventListenerOrEventListenerObject, options?: boolean | EventListenerOptions,
      ) => {
        if (type === "visibilitychange" && listener) listeners.delete(listener);
        remove(type, listener, options);
      };
      Object.assign(window, {
        auditVisibilityListeners: () => [...listeners.values()],
        auditShow() {
          hidden = false;
          document.dispatchEvent(new Event("visibilitychange"));
        },
      });
    });
    await installScopedRowFixtures(page);
    const reads = await serveAccounts(page, id => ({ body: accountRecord(id) }));
    await seed(page, { [investigations]: watched([ACCOUNT]) });
    const visibilityListeners = () => page.evaluate(() => (window as unknown as { auditVisibilityListeners: () => number[] }).auditVisibilityListeners());
    const footer = page.getByRole("navigation", { name: "Footer workspace", exact: true });

    await page.goto("/tools");
    const tab = await page.evaluate(() => performance.timeOrigin);
    await expect.poll(visibilityListeners).not.toEqual([]);
    const baseline = new Set(await visibilityListeners());
    const addedListeners = async () => (await visibilityListeners()).filter(id => !baseline.has(id));
    await footer.getByRole("link", { name: "Watchlist", exact: true }).click();
    await expect(digest(page)).toBeVisible();
    // Watchlist may also start shared readers such as Directory. Track the
    // callbacks registered on entry without assuming how many readers there are.
    await expect.poll(addedListeners).not.toEqual([]);
    const watchlistListeners = new Set(await addedListeners());
    expect(reads).toEqual([]);

    await footer.getByRole("link", { name: "Tools", exact: true }).click();
    await expect(page).toHaveURL("/tools");
    await expect(digest(page)).toHaveCount(0);
    expect(await page.evaluate(() => performance.timeOrigin)).toBe(tab);
    await expect.poll(async () => (await visibilityListeners()).filter(id => watchlistListeners.has(id))).toEqual([]);
    await page.evaluate(() => (window as unknown as { auditShow: () => void }).auditShow());
    expect(reads).toEqual([]);
    await footer.getByRole("link", { name: "Watchlist", exact: true }).click();
    await expect(digest(page)).toContainText("1 tracked from now");
    expect(reads).toEqual([ACCOUNT]);
  });

  test("nothing is read while the tab is hidden, and broken storage starts over cleanly", async ({ page }) => {
    await page.addInitScript(() => {
      let hidden = true;
      Object.defineProperty(document, "hidden", { get: () => hidden });
      Object.defineProperty(document, "visibilityState", { get: () => (hidden ? "hidden" : "visible") });
      Object.assign(window, {
        auditShow() {
          hidden = false;
          document.dispatchEvent(new Event("visibilitychange"));
        },
      });
    });
    await installScopedRowFixtures(page);
    const reads = await serveAccounts(page, (id) => ({ body: accountRecord(id) }));
    await seed(page, { [investigations]: watched([ACCOUNT]), [digestKey]: '{"reviewedAt": 5, "entries": [not json' });
    await page.goto("/watchlist");
    await expect(digest(page)).toBeVisible();
    await page.waitForTimeout(1500);
    expect(reads).toEqual([]);
    await page.evaluate(() => (window as unknown as { auditShow: () => void }).auditShow());
    await expect(digest(page)).toContainText("1 tracked from now");
    expect(reads).toEqual([ACCOUNT]);
    expect((await stored(page)).entries[`account:${ACCOUNT}`].facts.sequence).toBe("10");
  });
});

test("an unavailable alerts engine leaves the composer closed and reads only its status", async ({ page }) => {
  await installScopedRowFixtures(page);
  const requests: string[] = [];
  await page.route(url => url.pathname.startsWith("/api/alerts/"), route => {
    const request = `${route.request().method()} ${new URL(route.request().url()).pathname}`;
    requests.push(request);
    if (request !== "GET /api/alerts/status") return route.abort();
    return route.fulfill({ json: {
      configured: true, reachable: false, status: "unreachable", channels: { webhook: false, email: false },
    } });
  });
  await page.goto("/watchlist");
  const rules = page.getByRole("article", { name: "Alert rules", exact: true });
  const delivery = page.getByRole("article", { name: "Alert delivery", exact: true });
  await expect(rules).toContainText("Alerts engine is unavailable for rule creation.");
  await expect(delivery).toContainText("Limited");
  for (const widget of [rules, delivery]) {
    await expect(widget.locator('[data-preview="R-MON-1"]')).toHaveCount(0);
    await expect(widget.locator("input, textarea, select, [contenteditable], [role=switch], [role=checkbox], a")).toHaveCount(0);
  }
  await expect(rules.getByRole("button", { name: "+ New rule", exact: true })).toBeDisabled();
  await expect(rules.getByRole("button")).toHaveCount(1);
  await expect(delivery.getByRole("button")).toHaveCount(0);
  expect(requests).toEqual(["GET /api/alerts/status"]);
});

test("live alerts show recorded deliveries and save a rule only after webhook consent", async ({ page }) => {
  await installScopedRowFixtures(page);
  const destination = "https://hooks.example.test/stellar";
  const rule = {
    id: "rule_1", name: "Treasury balance", entities: [ACCOUNT], kinds: ["account_balance_changed"],
    channel: "webhook", destination, enabled: true,
  };
  const writes: Array<{ path: string; body: unknown }> = [];
  let saved = false;
  await page.route(url => url.pathname.startsWith("/api/alerts/"), route => {
    const method = route.request().method();
    const request = `${method} ${new URL(route.request().url()).pathname}`;
    if (method !== "GET") writes.push({ path: request, body: route.request().postDataJSON() });
    switch (request) {
      case "GET /api/alerts/status":
        return route.fulfill({ json: {
          configured: true, reachable: true, status: "ok", channels: { webhook: true, email: false },
        } });
      case "GET /api/alerts/rules":
        return route.fulfill({ json: { rules: saved ? [rule] : [] } });
      case "GET /api/alerts/deliveries":
        return route.fulfill({ json: { deliveries: [{
          id: "delivery_1", rule_id: "previous_rule", rule_name: "Previous rule", kind: "account_balance_changed",
          status: "delivered", last_http_status: 202,
        }] } });
      case "POST /api/alerts/rules":
        saved = true;
        return route.fulfill({ status: 201, json: { rule } });
      default:
        return route.abort();
    }
  });
  await page.goto("/watchlist");
  const rules = page.getByRole("article", { name: "Alert rules", exact: true });
  const deliveries = page.getByRole("article", { name: "Alert delivery", exact: true });
  await expect(deliveries.getByRole("list", { name: "Recent alert deliveries" })).toContainText("Previous rule · account_balance_changed");
  await expect(deliveries).toContainText("delivered (202)");
  await rules.getByRole("button", { name: "+ New rule", exact: true }).click();
  await rules.getByRole("textbox", { name: "Rule name", exact: true }).fill(rule.name);
  await rules.getByRole("textbox", { name: "Entity identifier", exact: true }).fill(ACCOUNT);
  await rules.getByRole("textbox", { name: "Webhook HTTPS URL", exact: true }).fill(destination);
  await rules.getByRole("button", { name: "Signers & flags", exact: true }).click();
  const save = rules.getByRole("button", { name: "Save rule", exact: true });
  await save.click();
  await expect(rules).toContainText("Confirm webhook delivery consent before saving.");
  expect(writes).toEqual([]);

  await rules.getByRole("checkbox", { name: "Send webhook deliveries for matching ledger events to this URL" }).check();
  await save.click();
  await expect(rules.getByRole("list", { name: "Configured alert rules" })).toContainText(rule.name);
  await expect(save).toHaveCount(0);
  expect(writes).toEqual([{ path: "POST /api/alerts/rules", body: {
    name: rule.name, entities: [ACCOUNT], kinds: ["account_balance_changed"], channel: "webhook", destination,
    consent_given: true, consent_source: "stellarchain-watchlist",
  } }]);
});

test.describe("CSV export", () => {
  test("a list exports exactly its loaded rows and says the list is longer", async ({ page }) => {
    await installScopedRowFixtures(page);
    await page.goto("/transactions?history=1");
    const status = page.locator('[data-slot="list-status"]');
    await expect(status).toContainText("50 loaded · older transactions load below");
    const button = page.getByRole("button", { name: "Export loaded transactions as CSV", exact: true });
    expect((await button.boundingBox())!.height).toBeGreaterThanOrEqual(24);
    await button.click();
    const panel = page.getByRole("dialog", { name: "Export as CSV", exact: true });
    await expect(panel).toContainText("50 transactions loaded in this list.");
    await expect(panel.locator('[data-slot="export-incomplete"]')).toContainText("The list is longer than this file.");
    const [download] = await Promise.all([page.waitForEvent("download"), panel.getByRole("button", { name: "Download CSV", exact: true }).click()]);
    expect(download.suggestedFilename()).toMatch(/^stellar-mainnet_transactions_50-rows_\d{8}-\d{6}Z\.csv$/);
    const { notes, header, rows } = parts(await readDownload(download));
    expect(notes).toContain("# Network: Stellar Mainnet");
    expect(notes).toContain("# Content: Transaction history");
    expect(notes).toContain("# Filters: none");
    expect(notes).toContain("# Rows: 50 rows. INCOMPLETE: the list continues beyond these rows; only rows loaded in the page were exported.");
    expect(notes).toContain("# Source: Orion, https://pubnet.stellarchain.io/transactions");
    expect(notes.some((note) => /^# Generated at: \d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ \(UTC\)$/.test(note))).toBe(true);
    expect(header).toBe("transaction_hash,ledger,closed_at_utc,source_account,successful,operation_count,fee_charged_stroops,memo_type,memo");
    expect(rows).toHaveLength(50);
    expect(rows[0]).toBe(`00000001${"a".repeat(56)},65361580,2026-11-07T23:25:42Z,${ACCOUNT},true,1,100,none,`);
    await expect(panel).toBeHidden();
  });

  test("a complete list says so, keeps exact values and neutralises a formula in a memo", async ({ page }) => {
    await installScopedRowFixtures(page);
    const tx = (index: number, fields: Record<string, unknown>) => ({
      id: String(index).repeat(64).slice(0, 64),
      hash: String(index).repeat(64).slice(0, 64),
      paging_token: `28000000000000000${index}`,
      ledger: 65361580,
      successful: true,
      source_account: ACCOUNT,
      fee_charged: "9223372036854775807",
      operation_count: 1,
      created_at: "2026-11-07T23:25:42Z",
      memo_type: "text",
      ...fields,
    });
    await page.route(/\/api\/orion\/transactions\?/, (route) =>
      route.fulfill({
        contentType: "application/json",
        body: JSON.stringify({ _embedded: { records: [tx(1, { memo: '=HYPERLINK("http://evil.example","pay, now")' }), tx(2, { memo: "-2+3", successful: false }), tx(3, { memo: "plain" })] }, has_more: false, _links: {} }),
      }),
    );
    await page.goto("/transactions?history=1");
    await expect(page.locator('[data-slot="list-status"]')).toContainText("3 loaded · the list ends here");
    await page.getByRole("button", { name: "Export loaded transactions as CSV", exact: true }).click();
    const panel = page.getByRole("dialog", { name: "Export as CSV", exact: true });
    await expect(panel.locator('[data-slot="export-incomplete"]')).toHaveCount(0);
    const [download] = await Promise.all([page.waitForEvent("download"), panel.getByRole("button", { name: "Download CSV", exact: true }).click()]);
    const { notes, rows } = parts(await readDownload(download));
    expect(notes).toContain("# Rows: 3 rows. The list ends here.");
    expect(rows).toEqual([
      `${"1".repeat(64)},65361580,2026-11-07T23:25:42Z,${ACCOUNT},true,1,9223372036854775807,text,"'=HYPERLINK(""http://evil.example"",""pay, now"")"`,
      `${"2".repeat(64)},65361580,2026-11-07T23:25:42Z,${ACCOUNT},false,1,9223372036854775807,text,'-2+3`,
      `${"3".repeat(64)},65361580,2026-11-07T23:25:42Z,${ACCOUNT},true,1,9223372036854775807,text,plain`,
    ]);
  });

  test("the history toolbar exports loaded ledgers from a 32px control", async ({ page }) => {
    await installScopedRowFixtures(page);
    await page.goto("/ledgers?history=1");
    const button = page.getByRole("button", { name: "Export loaded ledgers as CSV", exact: true });
    await expect(button).toBeEnabled();
    expect(Math.round((await button.boundingBox())!.height)).toBe(32);
    await button.click();
    const panel = page.getByRole("dialog", { name: "Export as CSV", exact: true });
    await expect(panel).toContainText("1 ledger loaded in this list.");
    const [download] = await Promise.all([page.waitForEvent("download"), panel.getByRole("button", { name: "Download CSV", exact: true }).click()]);
    expect(download.suggestedFilename()).toMatch(/^stellar-mainnet_ledger-history_1-rows_/);
    const { header, rows } = parts(await readDownload(download));
    expect(header).toBe("ledger,closed_at_utc,successful_transactions,failed_transactions,operations,base_fee_stroops,protocol_version,ledger_hash");
    expect(rows).toEqual([`65361580,2026-11-07T23:25:42Z,99,1,100,100,23,${"f".repeat(64)}`]);
  });

  test("scoped operations export with their filters named in the file", async ({ page }) => {
    await installScopedRowFixtures(page);
    await page.goto("/operations?history=1");
    const button = page.getByRole("button", { name: "Export loaded operations as CSV", exact: true });
    await button.click();
    const panel = page.getByRole("dialog", { name: "Export as CSV", exact: true });
    await expect(panel).toContainText("50 operations loaded in this list.");
    const [download] = await Promise.all([page.waitForEvent("download"), panel.getByRole("button", { name: "Download CSV", exact: true }).click()]);
    const { notes, header, rows } = parts(await readDownload(download));
    expect(notes).toContain("# Content: Operation history");
    expect(header).toBe("operation_id,ledger,closed_at_utc,type,summary,source_account,transaction_successful,transaction_hash");
    expect(rows).toHaveLength(50);
    expect(rows[0]).toMatch(new RegExp(`^\\d+,65361580,2026-11-07T23:25:42Z,invoke_host_function,harvest\\(\\),${ACCOUNT},true,00000001a{56}$`));
  });
});

test.describe("account statement", () => {
  const payment = (index: number, at: string, fields: Record<string, unknown> = {}) => {
    const id = (BigInt(65361580 - index) * BigInt(4294967296) + BigInt(1)).toString();
    return { id, paging_token: id, type: "payment", created_at: at, transaction_hash: index.toString(16).padStart(64, "0"), transaction_successful: true, source_account: OTHER, from: OTHER, to: ACCOUNT, amount: "1.0000000", asset_type: "native", transaction: { memo_type: "none" }, ...fields };
  };
  /** Fixtures first: a route registered later answers first, so each test adds its payments after this. */
  async function prepare(page: Page, advanceClock = false) {
    const time = new Date("2026-11-27T12:00:00Z");
    if (advanceClock) await page.clock.install({ time });
    else await page.clock.setFixedTime(time);
    await installScopedRowFixtures(page);
    await serveAccounts(page, (id) => ({ body: accountRecord(id) }));
    await seed(page, { [investigations]: watched([ACCOUNT]) });
  }
  async function openStatement(page: Page, isMobile = false) {
    await page.goto(isMobile ? `/accounts/${ACCOUNT}` : "/watchlist");
    await page.getByRole("button", { name: /^Download a statement for account / }).click();
    const dialog = page.getByRole("dialog", { name: "Account statement (CSV)", exact: true });
    await expect(dialog).toBeVisible();
    return dialog;
  }

  test("collects a period, stops at its start, and downloads exact rows", async ({ page, isMobile }) => {
    test.skip(!!isMobile, "The watchlist's statement control is desktop-only.");
    await prepare(page);
    const paths: string[] = [];
    await page.route(/\/api\/orion\/accounts\/[A-Z0-9]+\/payments\?/, (route) => {
      paths.push(new URL(route.request().url()).search);
      route.fulfill({
        contentType: "application/json",
        body: JSON.stringify({
          _embedded: {
            records: [
              payment(1, "2026-11-07T10:00:00Z", { amount: "922337203685.4775807", transaction: { memo_type: "text", memo: "@SUM(A1:A9)" } }),
              payment(2, "2026-11-05T10:00:00Z", { from: ACCOUNT, to: OTHER, source_account: ACCOUNT, amount: "2.5000000", asset_type: "credit_alphanum4", asset_code: "USDC", asset_issuer: OTHER }),
              payment(3, "2026-11-01T00:00:00Z"),
              payment(4, "2026-10-31T23:59:59Z"),
              payment(5, "2026-10-01T00:00:00Z"),
            ],
          },
        }),
      });
    });
    const dialog = await openStatement(page);
    await expect(dialog.locator('[data-slot="statement-status"]')).toContainText("Reads at most 5,000 records");
    await dialog.getByLabel("From (UTC)").fill("2026-11-01");
    await dialog.getByLabel("To (UTC)").fill("2026-11-30");
    await dialog.getByRole("button", { name: "Prepare statement", exact: true }).click();
    await expect(dialog.locator('[data-slot="statement-status"]')).toHaveAttribute("data-state", "unconfirmed");
    await expect(dialog.locator('[data-slot="statement-status"]')).toContainText("3 records from 2026-11-01 to 2026-11-30");
    // The period reaches past the newest ledger, so it reads from the newest record: no cursor, 200 a request.
    expect(paths).toEqual(["?limit=200&order=desc&join=transactions"]);
    const [download] = await Promise.all([page.waitForEvent("download"), dialog.getByRole("button", { name: "Download CSV", exact: true }).click()]);
    expect(download.suggestedFilename()).toMatch(/^stellar-mainnet_account-GBFJ5T-6HWET2_payments_2026-11-01-to-2026-11-30_unconfirmed_\d{8}-\d{6}Z\.csv$/);
    const { notes, header, rows } = parts(await readDownload(download));
    expect(notes).toContain(`# Entity: Account ${ACCOUNT}`);
    expect(notes).toContain("# Coverage: Unconfirmed");
    expect(notes).toContain("# Covered UTC interval: unconfirmed");
    expect(notes.some((note) => note.startsWith("# Filters: period 2026-11-01 to 2026-11-30 (UTC days, both included)"))).toBe(true);
    expect(notes.some((note) => note.startsWith("# Not a reconciled ledger:"))).toBe(true);
    expect(header).toBe("closed_at_utc,ledger,type,direction,from,to,amount,asset_code,asset_issuer,source_amount,source_asset_code,source_asset_issuer,memo_type,memo,transaction_hash,operation_id");
    expect(rows).toHaveLength(3);
    expect(rows[0]).toBe(`2026-11-07T10:00:00Z,65361579,payment,in,${OTHER},${ACCOUNT},922337203685.4775807,XLM,,,,,text,'@SUM(A1:A9),${"1".padStart(64, "0")},${(BigInt(65361579) * BigInt(4294967296) + BigInt(1)).toString()}`);
    expect(rows[1]).toContain(`,payment,out,${ACCOUNT},${OTHER},2.5000000,USDC,${OTHER},`);
    expect(rows[2].startsWith("2026-11-01T00:00:00Z,")).toBe(true);
  });

  test("a short continuing response is paged and both dialog and CSV show partial coverage", async ({ page, isMobile }) => {
    await prepare(page);
    const first = payment(1, "2026-11-07T10:00:00Z");
    const paths: string[] = [];
    await page.route(/\/api\/orion\/accounts\/[A-Z0-9]+\/payments\?/, async (route) => {
      const cursor = new URL(route.request().url()).searchParams.get("cursor");
      paths.push(cursor ?? "first");
      await route.fulfill({ json: {
        _embedded: { records: [cursor ? payment(2, "2026-11-06T10:00:00Z") : first] },
        has_more: !cursor, coverage: { complete: false },
      } });
    });
    const dialog = await openStatement(page, isMobile);
    await dialog.getByLabel("From (UTC)").fill("2026-11-01");
    await dialog.getByLabel("To (UTC)").fill("2026-11-30");
    await dialog.getByRole("button", { name: "Prepare statement", exact: true }).click();
    const status = dialog.locator('[data-slot="statement-status"]');
    await expect(status).toHaveAttribute("data-state", "partial");
    await expect(status).toContainText("2 records from 2026-11-01 to 2026-11-30");
    await expect(status).toContainText("Covered UTC interval: unconfirmed");
    expect(paths).toEqual(["first", first.paging_token]);
    const [download] = await Promise.all([page.waitForEvent("download"), dialog.getByRole("button", { name: "Download CSV", exact: true }).click()]);
    const { notes, rows } = parts(await readDownload(download));
    expect(notes).toContain("# Coverage: Partial");
    expect(notes).toContain("# Covered UTC interval: unconfirmed");
    expect(rows).toHaveLength(2);
  });

  test("a period busier than the cap is cut short and the file says where", async ({ page, isMobile }) => {
    test.skip(!!isMobile, "The watchlist's statement control is desktop-only.");
    await prepare(page);
    let pages = 0;
    await page.route(/\/api\/orion\/accounts\/[A-Z0-9]+\/payments\?/, (route) => {
      const start = pages++ * 200;
      route.fulfill({ contentType: "application/json", body: JSON.stringify({ _embedded: { records: Array.from({ length: 200 }, (_, index) => payment(start + index + 1, new Date(Date.parse("2026-11-07T10:00:00Z") - (start + index) * 1000).toISOString().replace(".000Z", "Z"))) } }) });
    });
    const dialog = await openStatement(page);
    await dialog.getByLabel("From (UTC)").fill("2026-11-01");
    await dialog.getByLabel("To (UTC)").fill("2026-11-30");
    await dialog.getByRole("button", { name: "Prepare statement", exact: true }).click();
    await expect(dialog.getByRole("progressbar", { name: "Preparing statement" })).toBeVisible();
    await expect(dialog.getByRole("button", { name: "Cancel", exact: true })).toBeVisible();
    const status = dialog.locator('[data-slot="statement-status"]');
    await expect(status).toHaveAttribute("data-state", "partial", { timeout: 40000 });
    expect(pages).toBe(25);
    await expect(status.locator('[data-slot="statement-incomplete"]')).toContainText("stopped at the browser limit of 25 pages (up to 5,000 records).");
    await expect(status).toContainText("Covered UTC interval: unconfirmed");
    await expect(status).toContainText("Observed record timestamps: 2026-11-07T08:36:41Z to 2026-11-07T10:00:00Z.");
    const [download] = await Promise.all([page.waitForEvent("download"), dialog.getByRole("button", { name: "Download CSV", exact: true }).click()]);
    expect(download.suggestedFilename()).toContain("_incomplete_");
    const { notes, rows } = parts(await readDownload(download));
    expect(rows).toHaveLength(5000);
    expect(notes).toContain("# Rows: 5000 rows. INCOMPLETE: stopped at the browser limit of 25 pages (up to 5,000 records).");
    expect(notes).toContain("# Observed record timestamps: 2026-11-07T08:36:41Z to 2026-11-07T10:00:00Z.");
  });

  test("a long statement retry keeps its deadline and can be canceled", async ({ page, isMobile }) => {
    await prepare(page, true);
    let reads = 0;
    await page.route(url => url.pathname === "/api/orion/ledgers" && url.searchParams.get("limit") === "1", route => {
      reads++;
      return route.fulfill({ status: 429, headers: { "Retry-After": "2147791" }, json: { detail: "Fixture rate limit" } });
    });
    const dialog = await openStatement(page, isMobile);
    await page.evaluate(() => {
      const schedule = window.setTimeout.bind(window);
      const clear = window.clearTimeout.bind(window);
      const timers = new Set<number>();
      Object.assign(window, {
        setTimeout(task: TimerHandler, delay?: number, ...args: unknown[]) {
          const id = schedule(task, delay, ...args);
          if (typeof delay === "number" && delay >= 300_000) {
            timers.add(id);
            document.documentElement.dataset.statementDelay = String(delay);
          }
          return id;
        },
        clearTimeout(id?: number) {
          if (id !== undefined && timers.delete(id)) document.documentElement.dataset.statementWaitCleared = "true";
          clear(id);
        },
      });
    });
    const root = page.locator("html");
    const status = dialog.locator('[data-slot="statement-status"]');
    await dialog.getByRole("button", { name: "Prepare statement", exact: true }).click();
    await expect(root).toHaveAttribute("data-statement-delay", "2147483647", { timeout: 3000 });
    await page.clock.fastForward(2_147_483_647);
    await expect(root).toHaveAttribute("data-statement-delay", /^30[0-7]\d{3}$/);
    await expect(status).toHaveAttribute("data-state", "running");
    expect(reads).toBe(1);

    await page.getByRole("dialog", { name: "Updates temporarily paused", exact: true })
      .getByRole("button", { name: "Keep browsing", exact: true }).click();
    await dialog.getByRole("button", { name: "Cancel", exact: true }).click();
    await expect(root).toHaveAttribute("data-statement-wait-cleared", "true");
    await page.clock.fastForward(308_000);
    await page.clock.runFor(1000);
    await expect(status).toHaveAttribute("data-state", "idle");
    expect(reads).toBe(1);
  });

  test("cancelling stops the reads, and an unusable period cannot start", async ({ page, isMobile }) => {
    test.skip(!!isMobile, "The watchlist's statement control is desktop-only.");
    await prepare(page);
    let reads = 0;
    await page.route(/\/api\/orion\/accounts\/[A-Z0-9]+\/payments\?/, async (route) => {
      reads++;
      await new Promise((resolve) => setTimeout(resolve, 400));
      await route.fulfill({ contentType: "application/json", body: JSON.stringify({ _embedded: { records: Array.from({ length: 200 }, (_, index) => payment(reads * 200 + index, "2026-11-07T10:00:00Z")) } }) }).catch(() => {});
    });
    const dialog = await openStatement(page);
    await dialog.getByLabel("From (UTC)").fill("2026-11-30");
    await dialog.getByLabel("To (UTC)").fill("2026-11-01");
    await expect(dialog.getByRole("alert")).toHaveText("The end date is before the start date.");
    await expect(dialog.getByRole("button", { name: "Prepare statement", exact: true })).toBeDisabled();
    await dialog.getByLabel("From (UTC)").fill("2026-11-01");
    await dialog.getByLabel("To (UTC)").fill("2026-11-30");
    await dialog.getByRole("button", { name: "Prepare statement", exact: true }).click();
    await expect.poll(() => reads).toBeGreaterThan(0);
    await dialog.getByRole("button", { name: "Cancel", exact: true }).click();
    await expect(dialog.locator('[data-slot="statement-status"]')).toHaveAttribute("data-state", "idle");
    const seen = reads;
    await page.waitForTimeout(1500);
    expect(reads, "no request after cancelling").toBeLessThanOrEqual(seen + 1);
    await expect(dialog.getByRole("button", { name: "Download CSV", exact: true })).toHaveCount(0);
  });
});
