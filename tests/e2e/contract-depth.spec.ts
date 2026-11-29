import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { installScopedRowFixtures } from "./scoped-row-fixtures";

// Synthetic contract records over the shared fixtures, whose latest ledger is 65,361,580.
const HEAD = 65361580;
const ID = "CDL74RF5BLYR2YBLCCI7F5FB6TPSCLKEJUBSD2RSVWZ4YHF3VMFAIGWA";
const OTHER = "CCW67TSZV3SSS2HXMBQ5JFGCKJNXKZM7UQUWUZPUTHXSTZLEO7SJMI75";
// Two real contracts from the decompiler's frozen fixtures: related code that differs.
const wasm = (name: string) => readFileSync(join(process.cwd(), "tests/fixtures/decompiler/2026-11-07", name, "original.wasm"));
const SWAP = wasm("swap"), SWAP_IF = wasm("swap-if");
const sha256 = (bytes: Buffer) => createHash("sha256").update(bytes).digest("hex");

const fn = (name: string, args: string[], returns = "void") => ({ name, args: args.map((arg) => ({ name: arg, type: "Address" })), return_type: returns });
const SEP41 = [fn("balance", ["id"], "i128"), fn("transfer", ["from", "to", "amount"]), fn("transfer_from", ["spender", "from", "to", "amount"]), fn("approve", ["from", "spender", "amount", "expiration_ledger"]), fn("allowance", ["from", "spender"], "i128"), fn("burn", ["from", "amount"]), fn("burn_from", ["spender", "from", "amount"]), fn("decimals", [], "u32"), fn("name", [], "String"), fn("symbol", [], "String")];

function detail(id: string, code: Buffer, extra: Record<string, unknown> = {}) {
  return { contract_id: id, id, executable_type: "wasm", wasm_hash: sha256(code), wasm_size_bytes: code.length, archived: false, state_observed: true, live_until_ledger: HEAD + 500000, last_modified_ledger: HEAD - 1000, functions: [fn("swap", ["a", "b"])], instance_storage: [], storage_entries_count: 5, token: null, ...extra };
}
const codeRecord = (id: string, code: Buffer, includeWasm: boolean) => ({
  contract_id: id,
  executable_type: "wasm",
  wasm_hash: sha256(code),
  wasm_size_bytes: code.length,
  live_until_ledger: HEAD + 250000,
  last_modified_ledger: HEAD - 90000,
  ...(includeWasm ? { wasm_base64: code.toString("base64") } : {}),
});
const entry = (key: unknown, durability: string, liveUntil: number) => ({ id: `${ID}:${durability}:${JSON.stringify(key)}`, key, val: "1", durability, live_until_ledger: liveUntil, last_modified_ledger: HEAD - 10 });
const ENTRIES = [
  entry(["Admin"], "instance", HEAD + 500000),
  entry(["Config"], "instance", HEAD + 500000),
  entry(["Balance", "GABC"], "persistent", HEAD + 1200000),
  entry(["Balance", "GOLD"], "persistent", HEAD - 40),
  entry(["Nonce", 7], "temporary", HEAD + 300),
];

/** Serves one contract's record, code and storage on top of the shared fixtures. */
async function serve(page: Page, id: string, code: Buffer, extra: Record<string, unknown> = {}) {
  const at = (suffix: string) => (url: URL) => url.pathname === `/api/horizon/contracts/${id}${suffix}`;
  await page.route(at(""), (route) => route.fulfill({ json: detail(id, code, extra) }));
  const codeRequests: (string | null)[] = [];
  await page.route(at("/code"), (route) => {
    const mode = new URL(route.request().url()).searchParams.get("include_wasm");
    codeRequests.push(mode);
    return route.fulfill({ json: codeRecord(id, code, mode === "true") });
  });
  await page.route(at("/data"), (route) => route.fulfill({ json: { _embedded: { records: ENTRIES }, total_count: ENTRIES.length, has_more: false } }));
  return codeRequests;
}
const noSidewaysScroll = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);

test.beforeEach(async ({ page }) => {
  await installScopedRowFixtures(page);
});

test("contract section links, breadcrumbs and admission agree", async ({ page }) => {
  await serve(page, ID, SWAP);
  await page.route((url) => url.pathname === `/api/horizon/contracts/${ID}/events`, (route) =>
    route.fulfill({ json: { _embedded: { records: [] }, has_more: false } }),
  );
  const base = `/contracts/${ID}`;
  const primary = page.getByRole("navigation", { name: "Contract sections", exact: true });
  const inspection = page.getByRole("navigation", { name: "Contract inspection", exact: true });
  const breadcrumb = page.getByRole("navigation", { name: "Breadcrumb", exact: true });

  await page.goto(base + "/functions");
  await expect(primary.getByRole("link", { name: "Contract", exact: true })).toHaveAttribute("aria-current", "page");
  await expect(inspection.getByRole("link", { name: "Interface", exact: true })).toHaveAttribute("aria-current", "page");
  await expect(breadcrumb.getByText("Interface", { exact: true })).toBeVisible();
  await expect(page.getByRole("region", { name: "Contract interface", exact: true })).toBeVisible();

  await page.goto(base + "/events");
  await expect(primary.getByRole("link", { name: "Events", exact: true })).toHaveAttribute("aria-current", "page");
  await expect(breadcrumb.getByText("Events", { exact: true })).toBeVisible();
  await expect(page.getByRole("region", { name: "Events & diagnostics", exact: true })).toBeVisible();
  await expect(inspection).toHaveCount(0);

  await page.goto(base + "/overview");
  await expect(page.getByRole("heading", { name: "Page not found", exact: true })).toBeVisible();
  await expect(primary).toHaveCount(0);
});

test("the storage view shows when the instance, code and entries expire, on live fields", async ({ page }) => {
  const codeRequests = await serve(page, ID, SWAP);
  await page.goto(`/contracts/${ID}/storage`);
  const timeline = page.getByRole("article", { name: "Storage expiry timeline" });
  await expect(timeline).toContainText(/ledgers (to the next expiry| left)/);
  const rows = timeline.getByRole("list", { name: "Lifetimes, soonest first" }).getByRole("listitem");
  // One persistent entry is past its lifetime at the latest ledger: it leads, marked expired.
  await expect(timeline).toContainText("1 expired");
  await expect(rows.first()).toContainText("Balance · GOLD");
  await expect(rows.first()).toContainText("Expired");
  await expect(rows.first()).toContainText("40 ledgers ago");
  // The soonest live lifetime follows: the temporary entry, 300 ledgers away.
  await expect(rows.nth(1)).toContainText("Nonce · 7");
  await expect(rows.nth(1)).toContainText("300");
  await expect(timeline).toContainText("4 lifetimes between the latest ledger and ledger 66,561,580.");
  const classes = page.getByRole("article", { name: "Storage entries by class" });
  await expect(classes).toContainText("Instance2");
  await expect(classes).toContainText("Persistent2");
  await expect(classes).toContainText("Temporary1");
  await expect(classes).toContainText("Every entry of this contract");
  // The cost of extending is a labelled preview, not a figure for this contract.
  const rent = page.getByRole("article", { name: "Rent to extend the contract (preview, sample data)" });
  await expect(rent.locator('[data-preview="R-CON-7"]')).toBeVisible();
  // The storage table is still there, under the board.
  await expect(page.getByRole("table", { name: "Contract storage entries" })).toBeVisible();
  expect(await noSidewaysScroll(page)).toBe(true);
  expect(codeRequests).toEqual(["false"]);

  await page.goto(`/contracts/${ID}/code?artifact=wasm`);
  await expect(page.getByRole("button", { name: "Download WASM", exact: true })).toBeVisible();
  expect(codeRequests).toEqual(["false", "true"]);
});

test("a contract with instance and code only still has a timeline; a failed storage read says so", async ({ page }) => {
  await serve(page, ID, SWAP);
  await page.route((url) => url.pathname === `/api/horizon/contracts/${ID}/data`, (route) => route.fulfill({ status: 503, json: { detail: "Storage is unavailable." } }));
  await page.goto(`/contracts/${ID}/storage`);
  const timeline = page.getByRole("article", { name: "Storage expiry timeline" });
  const rows = timeline.getByRole("list", { name: "Lifetimes, soonest first" }).getByRole("listitem");
  await expect(rows).toHaveCount(2);
  await expect(rows.first()).toContainText("Code");
  await expect(rows.first()).toContainText("250,000");
  await expect(rows.nth(1)).toContainText("Instance");
  await expect(page.getByRole("article", { name: "Storage entries by class" })).toContainText("Storage entries are unavailable");
});

test("storage omits the code lifetime when the code hash conflicts with the contract summary", async ({ page }) => {
  await serve(page, ID, SWAP);
  await page.route(
    (url) => url.pathname === `/api/horizon/contracts/${ID}/code`,
    (route) => route.fulfill({ json: codeRecord(ID, SWAP_IF, false) }),
  );
  await page.goto(`/contracts/${ID}/storage`);
  const timeline = page.getByRole("article", { name: "Storage expiry timeline" });
  await expect(timeline.getByText("Code lifetime is unavailable.", { exact: true })).toBeVisible();
  const rows = timeline.getByRole("list", { name: "Lifetimes, soonest first" });
  await expect(rows.getByText("Code", { exact: true })).toHaveCount(0);
  await expect(rows.getByText("Instance", { exact: true })).toBeAttached();
});

test("storage refreshes code lifetime for the same WASM and keeps the last observation on failure", async ({ page }) => {
  await page.clock.install({ time: new Date("2026-11-29T12:00:00Z") });
  await serve(page, ID, SWAP);
  await page.route(url => url.pathname === `/api/horizon/contracts/${ID}/data`, route =>
    route.fulfill({ json: { _embedded: { records: [] }, total_count: 0, has_more: false } }),
  );
  const path = `/api/horizon/contracts/${ID}/code`;
  const held = Promise.withResolvers<void>();
  const requests: (string | null)[] = [];
  let liveUntil = HEAD - 5, available = true;
  await page.route(url => url.pathname === path, async route => {
    requests.push(new URL(route.request().url()).searchParams.get("include_wasm"));
    if (requests.length === 2) await held.promise;
    return available
      ? route.fulfill({ json: { ...codeRecord(ID, SWAP, false), live_until_ledger: liveUntil } })
      : route.fulfill({ status: 503, json: { detail: "Code metadata temporarily unavailable" } });
  });
  try {
    await page.goto(`/contracts/${ID}/storage`);
    const timeline = page.getByRole("article", { name: "Storage expiry timeline", exact: true });
    const code = timeline.getByRole("listitem").filter({ hasText: "Deployed WASM" });
    const stale = timeline.getByText("Showing the last reported code lifetime.", { exact: true });
    await expect(code).toContainText("#65,361,575");
    await expect(code).toContainText("Expired");
    expect(requests).toEqual(["false"]);

    liveUntil = HEAD + 250000;
    await page.clock.fastForward(121000);
    await expect.poll(() => requests.slice(), { timeout: 3000 }).toEqual(["false", "false"]);
    await expect(code).toContainText("#65,361,575");
    await expect(stale).toHaveCount(0);
    held.resolve();
    await expect(code).toContainText("#65,611,580");
    await expect(code).not.toContainText("Expired");

    available = false;
    await page.clock.fastForward(121000);
    await expect(stale).toBeVisible();
    await expect(code).toContainText("#65,611,580");
    expect(requests).toEqual(["false", "false", "false"]);

    const live = page.getByRole("switch", { name: "Live updates", exact: true });
    await live.click();
    await expect(live).not.toBeChecked();
    available = true;
    liveUntil = HEAD + 260000;
    await Promise.all([
      expect(page.waitForRequest(request => new URL(request.url()).pathname === path, { timeout: 1200 })).rejects.toThrow("Timeout"),
      page.clock.fastForward(121000),
    ]);
    await expect(code).toContainText("#65,611,580");
    await live.click();
    await expect(code).toContainText("#65,621,580");
    await expect(stale).toHaveCount(0);
    expect(requests).toEqual(["false", "false", "false", "false"]);
  } finally {
    held.resolve();
  }
});

test("a contract that presents as a token shows its token facts and labelled previews of holders and transfers", async ({ page }) => {
  await serve(page, ID, SWAP, { functions: SEP41, token: { standard: "sep41", name: "Test Dollar", symbol: "TUSD", decimals: 7, total_supply: null, holders: null, as_of_ledger: HEAD } });
  await page.goto(`/contracts/${ID}`);
  const token = page.getByRole("article", { name: "Token", exact: true });
  await expect(token).toContainText("TUSD");
  await expect(token).toContainText("Test Dollar");
  await expect(token).toContainText("Exposes the SEP-41 token interface");
  // Supply and holders are not reported: a dash, never a zero.
  await expect(token.locator("dd", { hasText: "—" })).toHaveCount(2);
  await expect(page.getByText("Token · TUSD")).toBeVisible();
  await expect(page.getByRole("article", { name: "Token holders (preview, sample data)" }).locator('[data-preview="R-CON-5"]')).toBeVisible();
  await expect(page.getByRole("article", { name: "Token transfers (preview, sample data)" }).locator('[data-preview="R-CON-6"]')).toBeVisible();
  expect(await noSidewaysScroll(page)).toBe(true);
});

test("a contract that is not a token has no token widgets, and its versions preview opens the compare view", async ({ page }) => {
  await serve(page, ID, SWAP);
  await page.goto(`/contracts/${ID}`);
  const versions = page.getByRole("article", { name: "Contract versions (preview, sample data)" });
  await expect(versions.locator('[data-preview="R-CON-3"]')).toBeVisible();
  await expect(page.getByRole("article", { name: "Token", exact: true })).toHaveCount(0);
  await expect(page.getByRole("article", { name: "Token holders (preview, sample data)" })).toHaveCount(0);
  await versions.getByRole("link", { name: "Compare versions" }).click();
  await expect(page).toHaveURL(new RegExp(`/contracts/${ID}/compare#versions$`));
  await expect(page.getByRole("region", { name: "Version history (preview, sample data)" })).toBeVisible();
});

test("read contract is a labelled preview whose controls are switched off and send nothing", async ({ page }) => {
  await serve(page, ID, SWAP);
  const sent: string[] = [];
  page.on("request", (request) => {
    const url = request.url();
    // The app's own build files are not calls: a hashed chunk name can spell "rpc" by chance.
    if (new URL(url).pathname.startsWith("/_next/")) return;
    if (/simulat|soroban|rpc/i.test(url) || (request.method() !== "GET" && url.includes("/api/"))) sent.push(request.method() + " " + url);
  });
  await page.goto(`/contracts/${ID}/read`);
  const read = page.getByRole("region", { name: "Read contract (preview, sample data)" });
  await expect(read.locator('[data-preview="R-CON-4"]')).toBeVisible();
  await expect(read.getByRole("button", { name: "Simulate" })).toHaveCount(3);
  for (const button of await read.getByRole("button", { name: "Simulate" }).all()) await expect(button).toBeDisabled();
  for (const input of await read.locator("input").all()) await expect(input).toBeDisabled();
  await expect(read).toContainText("nothing is sent");
  // The Read tab sits with the other ways of inspecting the contract.
  await expect(page.locator('[data-section-value="read"]').first()).toContainText("Read");
  expect(sent).toEqual([]);
  expect(await noSidewaysScroll(page)).toBe(true);
});

test("compare validates the address, keeps it in the URL and recognises identical code by hash", async ({ page }) => {
  await serve(page, ID, SWAP);
  await serve(page, OTHER, SWAP);
  await page.goto(`/contracts/${ID}/compare`);
  const compare = page.getByRole("region", { name: "Compare with another contract" });
  const address = compare.getByLabel("Contract address to compare with");
  await address.fill("not a contract");
  await compare.getByRole("button", { name: "Compare" }).click();
  await expect(compare.getByRole("alert")).toContainText("Enter a contract address");
  await address.fill(ID);
  await address.press("Enter");
  await expect(compare.getByRole("alert")).toContainText("the contract on this page");
  await address.fill(OTHER.toLowerCase());
  await address.press("Enter");
  await expect(compare.locator('[data-compare="identical"]')).toContainText("Identical code");
  await expect(page).toHaveURL(new RegExp(`with=${OTHER}`));
  await expect(compare).toContainText(sha256(SWAP));
  await compare.getByRole("button", { name: "Clear" }).click();
  await expect(page).not.toHaveURL(/with=/);
  await expect(compare.locator('[data-compare="identical"]')).toHaveCount(0);
});

test("compare withholds an artifact contradicted by the active contract hash and retries only that side", async ({ page }) => {
  await page.clock.install({ time: new Date("2026-11-29T12:00:00Z") });
  const ownRequests = await serve(page, ID, SWAP);
  const otherRequests = await serve(page, OTHER, SWAP);
  let active = SWAP, replacementReady = false, refreshRequests = 0;
  await page.route(url => url.pathname === `/api/horizon/contracts/${ID}`, route =>
    route.fulfill({ json: detail(ID, active) }),
  );
  await page.route(url => url.pathname === `/api/horizon/contracts/${ID}/code`, route => {
    if (!replacementReady) return route.fallback();
    refreshRequests++;
    expect(new URL(route.request().url()).searchParams.get("include_wasm")).toBe("true");
    return route.fulfill({ json: codeRecord(ID, active, true) });
  });
  await page.goto(`/contracts/${ID}/compare?with=${OTHER}`);
  const compare = page.getByRole("region", { name: "Compare with another contract", exact: true });
  const identical = compare.locator('[data-compare="identical"]');
  await expect(identical).toBeVisible();
  expect(ownRequests).toEqual(["true"]);
  expect(otherRequests).toEqual(["true"]);

  active = SWAP_IF;
  await page.clock.fastForward(61000);
  await page.getByRole("button", { name: "Contract record", exact: true }).click();
  await expect(page.getByRole("dialog", { name: "Contract record", exact: true })).toContainText(sha256(SWAP_IF));
  await page.keyboard.press("Escape");
  const failure = compare.getByRole("alert");
  await expect(failure).toContainText("The contract summary and deployed artifact have different hashes.", { timeout: 3000 });
  await expect(identical).toHaveCount(0);
  expect(ownRequests).toEqual(["true"]);
  expect(otherRequests).toEqual(["true"]);

  replacementReady = true;
  await failure.getByRole("button", { name: "Retry", exact: true }).click();
  await expect(compare).toContainText(sha256(SWAP_IF));
  await expect(compare).toContainText(sha256(SWAP));
  await expect(identical).toHaveCount(0);
  expect(refreshRequests).toBe(1);
  expect(otherRequests).toEqual(["true"]);
});

test("compare retry re-reads the artifact after a warm cached digest failure", async ({ page }) => {
  await serve(page, ID, SWAP);
  const otherRequests = await serve(page, OTHER, SWAP);
  let recovered = false, requests = 0;
  await page.route(url => url.pathname === `/api/horizon/contracts/${ID}/code`, route => {
    requests++;
    const record = codeRecord(ID, SWAP, true);
    return route.fulfill({ json: recovered ? record : { ...record, wasm_hash: sha256(SWAP_IF) } });
  });
  await page.goto(`/contracts/${ID}/compare?with=${OTHER}`);
  const compare = page.getByRole("region", { name: "Compare with another contract", exact: true });
  const failure = compare.getByRole("alert");
  await expect(failure).toContainText("Deployed code hash does not match the contract record.");
  recovered = true;
  await failure.getByRole("button", { name: "Retry", exact: true }).click();
  await expect(compare.locator('[data-compare="identical"]')).toBeVisible({ timeout: 3000 });
  expect(requests).toBe(2);
  expect(otherRequests).toEqual(["true"]);
});

test("two different contracts are reconstructed locally and shown as a line diff", async ({ page }) => {
  test.setTimeout(120000);
  await serve(page, ID, SWAP);
  await serve(page, OTHER, SWAP_IF);
  await page.goto(`/contracts/${ID}/compare?with=${OTHER}`);
  const compare = page.getByRole("region", { name: "Compare with another contract" });
  await expect(compare).toContainText(sha256(SWAP));
  await expect(compare).toContainText(sha256(SWAP_IF));
  const diff = compare.getByRole("region", { name: "Differences between the two reconstructions" });
  await expect(diff).toBeVisible({ timeout: 90000 });
  // Lines only in one side are marked by a sign and a row tone, not by colour alone.
  expect(await diff.locator('tr[data-op="delete"]').count()).toBeGreaterThan(0);
  expect(await diff.locator('tr[data-op="insert"]').count()).toBeGreaterThan(0);
  await expect(compare.locator('[data-slot="source-diff"]').first()).toContainText("only in");
  await expect(compare).toContainText("Experimental reconstruction, not original or verified source");
  // The diff is a keyboard-reachable scroll region, and can be read side by side.
  await diff.focus();
  await expect(diff).toBeFocused();
  await compare.getByRole("radiogroup", { name: "Diff layout" }).getByText("Side by side").click();
  await expect(diff.locator('tr[data-op="change"]').first()).toBeVisible();
  expect(await noSidewaysScroll(page)).toBe(true);
});

test("the version history preview compares sample versions with the real diff engine", async ({ page }) => {
  await serve(page, ID, SWAP);
  await page.goto(`/contracts/${ID}/compare`);
  const history = page.getByRole("region", { name: "Version history (preview, sample data)" });
  await expect(history.locator('[data-preview="R-CON-3"]')).toBeVisible();
  await expect(history.getByRole("list", { name: "Sample versions, newest first" }).getByRole("listitem")).toHaveCount(3);
  const latest = history.getByRole("region", { name: "Sample differences between v2 and v3" });
  await expect(latest).toBeVisible();
  const before = await latest.locator('tr[data-op="insert"]').count();
  expect(before).toBeGreaterThan(0);
  // An unchanged run is folded until opened.
  const fold = latest.getByRole("button", { name: /Show \d+ unchanged lines/ }).first();
  const rows = await latest.locator("tbody tr").count();
  await fold.click();
  expect(await latest.locator("tbody tr").count()).toBeGreaterThan(rows);
  await history.getByRole("radiogroup", { name: "Sample versions to compare" }).getByText("v1 → v2").click();
  await expect(history.getByRole("region", { name: "Sample differences between v1 and v2" })).toBeVisible();
  expect(await noSidewaysScroll(page)).toBe(true);
});

test("a built-in asset contract has no code to compare and no version history", async ({ page }) => {
  await serve(page, ID, SWAP, { executable_type: "stellar_asset", wasm_hash: undefined, functions: SEP41, token: { standard: "sac", name: "USD Coin", symbol: "USDC", decimals: 7, asset_code: "USDC", asset_issuer: "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN", asset_type: "credit_alphanum4" } });
  await page.goto(`/contracts/${ID}/compare`);
  const compare = page.getByRole("region", { name: "Compare with another contract" });
  await expect(compare).toContainText("no deployed WASM to compare");
  await expect(compare.getByLabel("Contract address to compare with")).toBeDisabled();
  await expect(page.getByRole("region", { name: "Version history (preview, sample data)" })).toHaveCount(0);
  await page.goto(`/contracts/${ID}`);
  const token = page.getByRole("article", { name: "Token", exact: true });
  await expect(token).toContainText("Stellar Asset Contract");
  await expect(token.getByRole("link", { name: "Open asset USDC" })).toHaveAttribute("href", /\/assets\/USDC%3AGA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN$/);
  await expect(page.getByRole("article", { name: "Contract versions (preview, sample data)" })).toHaveCount(0);
});
