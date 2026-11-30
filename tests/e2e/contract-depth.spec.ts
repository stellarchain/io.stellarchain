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
const observedAt = "2026-11-29T12:00:00Z";
const snapshot = (ledger: number) => ({ id: String(ledger), through_ledger: String(ledger), closed_at: observedAt });
const expiryRecord = (id: string, code: Buffer) => ({
  network: "public", definition_version: "1", contract_id: id, executable_type: "wasm",
  as_of: observedAt, as_of_ledger: String(HEAD), snapshot: snapshot(HEAD),
  coverage: { complete: false, through_ledger: String(HEAD), tracked_entries_count: "1" },
  instance: { live_until_ledger: String(HEAD + 500000) },
  code: { wasm_hash: sha256(code), live_until_ledger: String(HEAD + 260000) },
});
const rentSettings = {
  network: "public", definition_version: "1", as_of: observedAt, as_of_ledger: String(HEAD + 1),
  snapshot: snapshot(HEAD + 1),
  coverage: { complete: true, through_ledger: String(HEAD + 1), settings_count: 1, source: "soroban_rpc_getLedgerEntries" },
  settings: [{ setting_id: "ConfigSettingIdConfigSettingStateArchival", last_modified_ledger: String(HEAD - 1000) }],
  rent_model: { max_entry_ttl: "3110400", fee_write_1kb_stroops: "437" },
};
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
  await page.route(at("/expiry"), route => route.fulfill({ status: 503, json: { detail: "Storage expiry is unavailable." } }));
  await page.route(url => url.pathname === "/api/horizon/network/soroban_settings", route =>
    route.fulfill({ status: 503, json: { detail: "Soroban settings are unavailable." } }));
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
  let expiryReads = 0, settingsReads = 0;
  await page.route(url => url.pathname === `/api/horizon/contracts/${ID}/expiry`, route => {
    expiryReads++;
    return route.fulfill({ json: expiryRecord(ID, SWAP) });
  });
  await page.route(url => url.pathname === "/api/horizon/network/soroban_settings", route => {
    settingsReads++;
    return route.fulfill({ json: rentSettings });
  });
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
  await expect(rows.filter({ hasText: "Deployed WASM" })).toContainText("#65,621,580");
  await expect(timeline).toContainText("4 lifetimes between the latest ledger and ledger 66,561,580.");
  const classes = page.getByRole("article", { name: "Storage entries by class" });
  await expect(classes).toContainText("Instance2");
  await expect(classes).toContainText("Persistent2");
  await expect(classes).toContainText("Temporary1");
  await expect(classes).toContainText("Entries reported by Orion");
  const rent = page.getByRole("article", { name: "Contract storage rent", exact: true });
  await expect(rent).toContainText("1 · ledger #65,361,580");
  await expect(rent).toContainText("Ledger #65,361,581");
  await expect(rent).toContainText("3,110,400 ledgers");
  await expect(rent).toContainText("Orion reports expiry for tracked entries only.");
  await expect(rent).toContainText("Whole-contract quote unavailable");
  await expect(rent).not.toContainText(/XLM|sample/i);
  await expect(rent.locator("[data-preview]")).toHaveCount(0);
  // The storage table is still there, under the board.
  await expect(page.getByRole("table", { name: "Contract storage entries" })).toBeVisible();
  expect(await noSidewaysScroll(page)).toBe(true);
  expect(codeRequests).toEqual([]);
  expect([expiryReads, settingsReads]).toEqual([1, 1]);

  await page.goto(`/contracts/${ID}/code?artifact=wasm`);
  await expect(page.getByRole("button", { name: "Download WASM", exact: true })).toBeVisible();
  expect(codeRequests).toEqual(["true"]);
  expect([expiryReads, settingsReads]).toEqual([1, 1]);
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
  const rent = page.getByRole("article", { name: "Contract storage rent", exact: true });
  await expect(rent).toContainText("Whole-contract quote unavailable");
  await expect(rent.getByText("Unavailable", { exact: true })).toHaveCount(2);
  await expect(rent).not.toContainText(/0 ledgers|XLM|sample/i);
});

test("storage omits the code lifetime when the code hash conflicts with the contract summary", async ({ page }) => {
  await serve(page, ID, SWAP);
  await page.route(url => url.pathname === `/api/horizon/contracts/${ID}/expiry`, route =>
    route.fulfill({ json: expiryRecord(ID, SWAP_IF) }));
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

test("storage preserves newer instance evidence and reports empty rent settings unavailable", async ({ page }) => {
  await serve(page, ID, SWAP, { last_modified_ledger: HEAD - 10, live_until_ledger: HEAD + 520 });
  await page.route(url => url.pathname === `/api/horizon/contracts/${ID}/expiry`, route => {
    const earlier = HEAD - 20;
    const expiry = expiryRecord(ID, SWAP);
    return route.fulfill({ json: {
      ...expiry, as_of_ledger: String(earlier), snapshot: snapshot(earlier),
      coverage: { ...expiry.coverage, through_ledger: String(earlier) },
    } });
  });
  await page.route(url => url.pathname === "/api/horizon/network/soroban_settings", route =>
    route.fulfill({ json: { ...rentSettings, rent_model: {} } }));
  await page.goto(`/contracts/${ID}/storage`);

  const timeline = page.getByRole("article", { name: "Storage expiry timeline", exact: true });
  const instance = timeline.locator("li").filter({ hasText: "With 2 instance entries" });
  await expect(instance).toContainText("#65,362,100");
  const rent = page.getByRole("article", { name: "Contract storage rent", exact: true });
  await expect(rent.getByText("Unavailable", { exact: true })).toBeVisible();
  await expect(rent).toContainText("Whole-contract quote unavailable");
  await expect(rent).not.toContainText("Maximum lifetime");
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

test("a generic token keeps unavailable holder and movement evidence distinct from reported token facts", async ({ page }) => {
  await serve(page, ID, SWAP, { functions: SEP41, token: { standard: "sep41", name: "Test Dollar", symbol: "TUSD", decimals: 7, total_supply: null, holders: null, as_of_ledger: HEAD } });
  const assetReads: string[] = [];
  page.on("request", request => {
    const path = new URL(request.url()).pathname;
    if (/^\/api\/horizon\/assets\/[^/]+\/(holders|statistics\/transfers)$/.test(path)) assetReads.push(path);
  });
  await page.goto(`/contracts/${ID}`);
  const token = page.getByRole("article", { name: "Token", exact: true });
  await expect(token).toContainText("TUSD");
  await expect(token).toContainText("Test Dollar");
  await expect(token).toContainText("Exposes the SEP-41 token interface");
  // Supply and holders are not reported: a dash, never a zero.
  await expect(token.locator("dd", { hasText: "—" })).toHaveCount(2);
  await expect(page.getByText("Token · TUSD")).toBeVisible();
  const holders = page.getByRole("article", { name: "Token holders", exact: true });
  const transfers = page.getByRole("article", { name: "Token transfers", exact: true });
  await expect(holders).toContainText("Indexed holder balances are unavailable.");
  await expect(transfers).toContainText("Indexed daily token movements are unavailable.");
  await expect(holders.or(transfers).locator("[data-preview]")).toHaveCount(0);
  expect(assetReads).toEqual([]);
  expect(await noSidewaysScroll(page)).toBe(true);
});

test("the verified USDC SAC shares exact balances and covered daily movements with its underlying asset", async ({ page }) => {
  await page.clock.install({ time: new Date(observedAt) });
  const issuer = "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN";
  const asset = `USDC:${issuer}`;
  const base = `/api/horizon/assets/USDC-${issuer}`;
  await serve(page, OTHER, SWAP, {
    executable_type: "stellar_asset", wasm_hash: undefined, asset,
    token: { standard: "sac", asset, asset_type: "credit_alphanum4", asset_code: "USDC", asset_issuer: issuer },
  });
  let holderReads = 0, transferReads = 0;
  await page.route(url => url.pathname === base + "/holders", route => {
    holderReads++;
    expect(new URL(route.request().url()).searchParams.get("limit")).toBe("50");
    return route.fulfill({ json: {
      asset_key: asset, has_more: true, coverage: { complete: false, source: "leaderboard_top_holders_fallback" },
      total_holders: 80000, _embedded: { records: [{ contract_id: ID, balance: "12345.6789012", rank: 1 }] },
    } });
  });
  await page.route(url => url.pathname === base + "/statistics/transfers", route => {
    transferReads++;
    const params = new URL(route.request().url()).searchParams;
    expect(params.get("interval")).toBe("day");
    expect(params.get("from")).toBe("2026-10-30");
    expect(params.get("to")).toBe("2026-11-28");
    return route.fulfill({ json: {
      network: "public", asset, snapshot: snapshot(HEAD), interval: "day",
      from: "2026-10-30T00:00:00Z", to: "2026-11-29T00:00:00Z",
      coverage: { complete: false, source: "asset_transfer_segment_archive" },
      _embedded: { records: [{
        start: "2026-11-28T00:00:00Z", complete: true, provisional: false,
        transfers: "9007199254740993", amount: "50.0000000", senders: null, recipients: null,
        by_kind: { payment: { transfers: "9007199254740983" }, sac_transfer: { transfers: "7" }, mint: { transfers: "3" }, burn: { transfers: "0" } },
      }] },
    } });
  });

  await page.goto(`/contracts/${OTHER}`);
  const holders = page.getByRole("article", { name: "Token holders", exact: true });
  const transfers = page.getByRole("article", { name: "Token transfers", exact: true });
  await expect(holders).toContainText("Orion ranked sample");
  await expect(holders).toContainText("12,345.6789012");
  await expect(holders).not.toContainText("80,000");
  await expect(holders.getByRole("link", { name: "Open asset holder balances" })).toHaveAttribute("href", `/assets/${encodeURIComponent(asset)}/holders`);
  await expect(transfers).toContainText("1/30 UTC days · partial");
  await expect(transfers).toContainText("9,007,199,254,740,993");
  await expect(transfers).toContainText("7 SAC transfers · 3 mints · 0 burns");
  const day = transfers.getByRole("slider", { name: "Token transfer day" });
  await day.press("ArrowLeft");
  await expect(day).toHaveAttribute("aria-valuetext", "2026-11-27 UTC · coverage unavailable");
  await expect(transfers).not.toContainText("3 mints");
  expect([holderReads, transferReads]).toEqual([1, 1]);
  expect(await noSidewaysScroll(page)).toBe(true);
});

test("a WASM contract has no token widgets and links to current deployed code comparison", async ({ page }) => {
  await serve(page, ID, SWAP);
  await page.goto(`/contracts/${ID}`);
  await expect(page.getByRole("article", { name: "Token", exact: true })).toHaveCount(0);
  await expect(page.getByRole("article", { name: "Token holders", exact: true })).toHaveCount(0);
  await page.getByRole("link", { name: "Compare deployed code", exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/contracts/${ID}/compare#versions$`));
  const compare = page.getByRole("region", { name: "Compare with another contract", exact: true });
  await expect(compare).toHaveAttribute("id", "versions");
  await expect(compare).toContainText("Historical executable changes are unavailable.");
  await expect(compare.getByLabel("Contract address to compare with")).toBeEnabled();
});

test("a Stellar Asset Contract supports explicit typed reads with exact results and retry", async ({ page }) => {
  const holder = "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN";
  const asset = `USDC:${holder}`;
  await serve(page, OTHER, SWAP, {
    executable_type: "stellar_asset",
    token: { standard: "sac", asset_type: "credit_alphanum4", asset_code: "USDC", asset_issuer: holder },
  });
  const sent: unknown[] = [];
  const provenance = { contractId: OTHER, ledger: HEAD, observedAt: "2026-11-07T23:25:42Z" };
  const cost = { minResourceFee: "811", cpuInstructions: null, memoryBytes: null };
  await page.route("**/api/contracts/read", route => {
    expect(route.request().method()).toBe("POST");
    sent.push(route.request().postDataJSON());
    if (sent.length === 1)
      return route.fulfill({ json: { ...provenance, ...cost, function: "decimals", status: "succeeded", value: "7", valueType: "u32", resultXdr: "AAAAAwAAAAc=" } });
    if (sent.length === 2)
      return route.fulfill({ json: { ...provenance, function: "balance", status: "failed" } });
    return route.fulfill({ json: { ...provenance, ...cost, function: "balance", status: "succeeded", value: "90071992547409930001", valueType: "i128", resultXdr: "AAAACgAAAAAAAAAE4gAAAAAAJxE=" } });
  });

  await page.goto(`/contracts/${OTHER}/read`);
  const read = page.getByRole("region", { name: "Read contract", exact: true });
  const simulate = read.getByRole("button", { name: "Simulate" });
  await expect(simulate).toBeEnabled();
  expect(sent).toEqual([]);
  await simulate.click();
  await expect(read.getByLabel("Typed result")).toHaveText("7");
  await expect(read).toContainText("Ledger #65,361,580");
  await expect(read.getByText("Unavailable", { exact: true })).toHaveCount(2);

  await read.getByText("Balance", { exact: true }).click();
  await expect(read.getByLabel("Typed result")).toHaveCount(0);
  const address = read.getByLabel("Holder address");
  await address.fill("GABC");
  await simulate.click();
  await expect(read.getByRole("alert")).toContainText("Enter a valid Stellar account or contract address");
  expect(sent).toHaveLength(1);
  await address.fill(holder);
  await simulate.click();
  await expect(read.getByRole("alert")).toContainText("The simulated call failed");
  await expect(read.getByRole("alert")).toContainText("Ledger #65,361,580");
  await simulate.click();
  await expect(read.getByLabel("Typed result")).toHaveText("90071992547409930001");
  expect(sent).toEqual([
    { contractId: OTHER, asset, function: "decimals" },
    { contractId: OTHER, asset, function: "balance", address: holder },
    { contractId: OTHER, asset, function: "balance", address: holder },
  ]);
  // The Read tab sits with the other ways of inspecting the contract.
  await expect(page.locator('[data-section-value="read"]').first()).toContainText("Read");
  expect(await noSidewaysScroll(page)).toBe(true);
});

test("a WASM contract's function names alone do not enable simulation", async ({ page }) => {
  await serve(page, ID, SWAP, { functions: SEP41 });
  await page.goto(`/contracts/${ID}/read`);
  const read = page.getByRole("region", { name: "Read contract", exact: true });
  await expect(read).toContainText("standard decimals and balance reads on Stellar Asset Contracts");
  await expect(read.getByRole("button", { name: "Simulate" })).toHaveCount(0);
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

test("a built-in asset contract has no deployed code comparison", async ({ page }) => {
  await serve(page, ID, SWAP, { executable_type: "stellar_asset", wasm_hash: undefined, functions: SEP41, token: { standard: "sac", name: "USD Coin", symbol: "USDC", decimals: 7, asset_code: "USDC", asset_issuer: "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN", asset_type: "credit_alphanum4" } });
  await page.goto(`/contracts/${ID}/compare`);
  const compare = page.getByRole("region", { name: "Compare with another contract" });
  await expect(compare).toContainText("no deployed WASM to compare");
  await expect(compare.getByLabel("Contract address to compare with")).toBeDisabled();
  await expect(compare.getByText("Historical executable changes are unavailable.", { exact: false })).toHaveCount(0);
  await page.goto(`/contracts/${ID}`);
  const token = page.getByRole("article", { name: "Token", exact: true });
  await expect(token).toContainText("Stellar Asset Contract");
  await expect(token.getByRole("link", { name: "Open asset USDC" })).toHaveAttribute("href", /\/assets\/USDC%3AGA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN$/);
  await expect(page.getByRole("link", { name: "Compare deployed code", exact: true })).toHaveCount(0);
});
