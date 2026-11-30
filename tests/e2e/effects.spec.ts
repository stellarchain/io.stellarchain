import { expect, test } from "@playwright/test";
import { classicPoolId } from "../fixtures/classic-pool";
import { installScopedRowFixtures } from "./scoped-row-fixtures";

const ledger = 65492753, firstOp = (BigInt(ledger) << BigInt("32")) + BigInt("4097");
const account = "GAUA7XL5K54CC2DDGP77FJ2YBHRJLT36CPZDXWPM6MP7MANOGG77PNJU";
const issuer = "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN";
const asset = "USDC:" + issuer, pool = classicPoolId("native", asset), hash = "b".repeat(64);
const rows = Array.from({ length: 60 }, (_, i) => {
  const op = String(firstOp + BigInt(i) * BigInt("4096"));
  const extra = i === 1 ? { type: "account_debited", asset_type: "native", amount: "0.0000001" }
    : i === 2 ? { type: "trade", sold_amount: "12.0000001", sold_asset_type: "credit_alphanum4", sold_asset_code: "USDC", sold_asset_issuer: issuer, bought_amount: "5.0000001", bought_asset_type: "native", seller: account, offer_id: "9007199254740993" }
    : i === 3 ? { type: "liquidity_pool_trade", liquidity_pool: { id: pool, reserves: [{ asset, amount: "1042.0000001" }, { asset_type: "native", amount: "99.0000001" }] }, sold: { asset, amount: "12.0000001" }, bought: { asset: "native", amount: "5.0000001" } }
    : i === 4 ? { type: "trustline_created", asset_type: "credit_alphanum4", asset_code: "USDC", asset_issuer: issuer, limit: "922337203685.4775807" }
    : i === 5 ? { type: "signer_created", public_key: issuer, weight: 0 }
    : { type: "account_credited", asset_type: "credit_alphanum4", asset_code: "USDC", asset_issuer: issuer, amount: i === 0 ? "9007199254740993.0000001" : String(i) + ".0000001" };
  return { id: op.padStart(19, "0") + "-0000000001", paging_token: op + "-1", account, created_at: "2026-11-15T13:36:47Z", ...extra, _links: { operation: { href: "https://pubnet.stellarchain.io/operations/" + op } } };
});

test.beforeEach(async ({ page }) => {
  await installScopedRowFixtures(page);
  await page.route("**/api/horizon/ledgers/" + ledger, route => route.fulfill({ json: {
    id: "c".repeat(64), hash: "c".repeat(64), sequence: ledger, closed_at: "2026-11-15T13:36:47Z", successful_transaction_count: 20, failed_transaction_count: 0, operation_count: 60, base_fee_in_stroops: 100, base_reserve_in_stroops: 5000000, max_tx_set_size: 1000, protocol_version: 23,
  } }));
  await page.route("**/api/horizon/operations/*", route => {
    const id = new URL(route.request().url()).pathname.split("/").at(-1)!;
    return route.fulfill({ json: { id, type: "payment", source_account: account, transaction_hash: hash, transaction_successful: true, created_at: "2026-11-15T13:36:47Z", asset_type: "native", amount: "1.0000000", to: issuer, from: account } });
  });
  await page.route("**/api/horizon/**/effects?**", route => {
    const url = new URL(route.request().url()), operation = url.pathname.match(/\/operations\/(\d+)\/effects$/)?.[1], cursor = url.searchParams.get("cursor"), limit = Number(url.searchParams.get("limit"));
    const available = operation ? rows.filter(row => row.paging_token.split("-")[0] === operation) : rows;
    const start = cursor ? available.findIndex(row => row.paging_token === cursor) + 1 : 0;
    const records = operation && limit === 1 ? available.filter(row => BigInt(row.paging_token.split("-")[1]) > BigInt(cursor!.split("-")[1])).slice(0, 1) : available.slice(start, start + limit);
    return route.fulfill({ json: { _embedded: { records }, has_more: !operation && start + records.length < available.length, coverage: { complete: true } } });
  });
});

test("ledger effects use compact linked rows with precise changes, filters and continuation", async ({ page }) => {
  await page.goto(`/ledgers/${ledger}?tab=effects`);
  const table = page.getByRole("region", { name: "Effects", exact: true });
  const preview = table.getByRole("button", { name: "Preview effect " + rows[0].id, exact: true });
  await expect(preview).toBeVisible();
  if (page.viewportSize()!.width >= 1024) expect((await table.locator('[data-slot="effect-record"]').first().boundingBox())!.height).toBeLessThanOrEqual(48);
  await preview.focus(); await page.keyboard.press("Enter");
  await expect(table.getByRole("region", { name: "Effect " + rows[0].id + " details", exact: true })).toContainText("9007199254740993.0000001");
  await preview.click();
  await expect(table.getByRole("link", { name: "Open effect " + rows[0].id + ": Credit", exact: true })).toHaveAttribute("href", "/effects/" + rows[0].id);
  await expect(table).toContainText("9,007,199,254,740,993.0000001");
  await expect(table).toContainText("0.0000001");
  await expect(table.getByRole("link", { name: "Pool", exact: true }).first()).toHaveAttribute("href", "/liquidity-pools/" + pool);
  await page.getByRole("searchbox", { name: "Search effects", exact: true }).fill("9007199254740993.0000001");
  await expect(table.locator('[data-slot="effect-record"]')).toHaveCount(1);
  await page.keyboard.press("Escape");
  await expect(page).not.toHaveURL(/effect_query=/);
  await page.getByRole("button", { name: "Filter effects", exact: true }).click();
  await page.getByRole("combobox", { name: "Effect group", exact: true }).click();
  await page.getByRole("option", { name: "Trustlines", exact: true }).click();
  await expect(table.locator('[data-slot="effect-record"]')).toHaveCount(1);
  await expect(table).toContainText("922,337,203,685.4775807");
  await page.getByRole("button", { name: "Reset filters", exact: true }).click();
  await page.keyboard.press("Escape");
  await table.getByRole("link", { name: "Open effect " + rows[0].id + ": Credit", exact: true }).click();
  await expect(page).toHaveURL("/effects/" + rows[0].id);
  await expect(page.getByRole("heading", { name: "Account credited", exact: true })).toBeVisible();
  await page.goBack();
  await expect(table).toBeVisible();
  await table.locator('[data-slot="effect-record"]').last().scrollIntoViewIfNeeded();
  await expect(table.locator('[data-slot="effect-record"]')).toHaveCount(60);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize()!.width);
});

test("scoped effects surface explicit gaps from a loaded continuation", async ({ page }) => {
  await page.route("**/api/horizon/ledgers/" + ledger + "/effects?**", route => {
    const continued = new URL(route.request().url()).searchParams.has("cursor");
    return route.fulfill({ json: {
      _embedded: { records: [continued ? rows[1] : rows[0]] },
      has_more: !continued,
      coverage: continued
        ? { complete: true, missing_ranges: [{ from_ledger: ledger, to_ledger: ledger }] }
        : { complete: true },
    } });
  });
  await page.goto(`/ledgers/${ledger}?tab=effects`);
  const table = page.getByRole("region", { name: "Effects", exact: true });
  await table.locator('[data-slot="effect-record"]').first().scrollIntoViewIfNeeded();
  await expect(table.locator('[data-slot="effect-record"]')).toHaveCount(2);
  await expect(table.getByText("Some effects may be unavailable in Orion’s history.", { exact: true })).toBeVisible({ timeout: 3000 });
});

test("effect detail resolves its exact source record and preserves links and raw inspection on reload", async ({ page }) => {
  await page.goto("/effects/" + rows[2].id);
  await expect(page).toHaveTitle(/Effect .*StellarChain/);
  await expect(page.getByRole("heading", { name: "Trade", exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: String(firstOp + BigInt("8192")), exact: true })).toHaveAttribute("href", "/operations/" + String(firstOp + BigInt("8192")));
  await expect(page.getByRole("link", { name: hash, exact: true })).toHaveAttribute("href", "/transactions/" + hash);
  await expect(page.getByRole("region", { name: "Recorded changes", exact: true })).toContainText("9007199254740993");
  await page.getByRole("tab", { name: "Raw JSON", exact: true }).click();
  await expect(page.getByRole("region", { name: "Effect source record JSON", exact: true })).toContainText(rows[2].id);
  await page.reload();
  await expect(page.getByRole("region", { name: "Effect source record JSON", exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize()!.width);
});

test("pool effect details keep recorded movements and link only committed reserve members", async ({ page }) => {
  const foreignAsset = `USDC:${account}`;
  const alternate = rows[6], alternateOperation = alternate.paging_token.split("-")[0];
  await page.route(`**/api/horizon/operations/${alternateOperation}/effects?**`, route => route.fulfill({ json: {
    _embedded: { records: [{ ...rows[3], id: alternate.id, paging_token: alternate.paging_token, _links: alternate._links,
      liquidity_pool: { id: pool, reserves: [{ asset: foreignAsset, amount: "77.0000001" }, { asset: "native", amount: "99.0000001" }] },
    }] },
  } }));
  const changes = page.getByRole("region", { name: "Recorded changes", exact: true });
  const poolField = changes.locator('[data-slot="fact"]').filter({ has: page.getByRole("term").getByText("Liquidity pool", { exact: true }) });
  await page.goto(`/effects/${rows[3].id}`);
  await expect(poolField.getByRole("link", { name: pool, exact: true })).toHaveAttribute("href", `/liquidity-pools/${pool}`);
  await expect(poolField.getByRole("link", { name: "USDC", exact: true })).toHaveAttribute("href", `/assets/${encodeURIComponent(asset)}`);
  await expect(poolField.getByRole("link", { name: "XLM", exact: true })).toHaveAttribute("href", "/assets/XLM");
  await expect(poolField).toContainText("1,042.0000001");
  await expect(poolField).toContainText("99.0000001");

  await page.goto(`/effects/${alternate.id}`);
  await expect(poolField.getByRole("link", { name: pool, exact: true })).toHaveAttribute("href", `/liquidity-pools/${pool}`);
  await expect(poolField.getByRole("link")).toHaveCount(1);
  await expect(poolField).not.toContainText("77.0000001");
  await expect(poolField).not.toContainText("99.0000001");
  await expect(changes).toContainText("12.0000001");
  await expect(changes).toContainText("5.0000001");
  await page.getByRole("tab", { name: "Raw JSON", exact: true }).click();
  const raw = page.getByRole("region", { name: "Effect source record JSON", exact: true });
  await expect(raw).toContainText(foreignAsset);
  await expect(raw).toContainText("77.0000001");
});

test("a compact effect link keeps Raw JSON through canonicalization", async ({ page }) => {
  const effect = rows[2], canonical = "/effects/" + effect.id, compact = "/effects/" + effect.paging_token;
  await page.goto(compact + "?tab=technical&tab=overview");
  await expect(page).toHaveURL(canonical + "?tab=technical");
  await expect(page.getByRole("tab", { name: "Raw JSON", exact: true })).toHaveAttribute("aria-selected", "true");
  await expect(page.getByRole("region", { name: "Effect source record JSON", exact: true })).toContainText(effect.id);

  await page.goto(compact + "?tab=overview&tab=technical");
  await expect(page).toHaveURL(canonical);
  await expect(page.getByRole("tab", { name: "Recorded changes", exact: true })).toHaveAttribute("aria-selected", "true");
});

test("a missing effect never substitutes the next record", async ({ page }) => {
  const missing = rows[0].id.replace(/1$/, "2");
  let available = false;
  await page.route("**/api/horizon/operations/*/effects?**", route => route.fulfill({ json: { _embedded: { records: [available ? { ...rows[0], id: missing, paging_token: String(firstOp) + "-2" } : rows[0]] } } }));
  await page.goto("/effects/" + missing);
  await expect(page.getByRole("main").getByRole("alert")).toContainText("requested effect");
  await expect(page.getByRole("heading", { name: "Account credited", exact: true })).toHaveCount(0);
  available = true;
  await page.getByRole("button", { name: "Try again", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Account credited", exact: true })).toBeVisible();
});

test("conflicting effect assets stay readable without linking either identity", async ({ page }) => {
  const conflict = { ...rows[0], asset: "XLM" };
  await page.route("**/api/horizon/operations/*/effects?**", route => route.fulfill({ json: { _embedded: { records: [conflict] } } }));
  await page.goto("/effects/" + conflict.id);
  await expect(page.getByRole("heading", { name: "Account credited", exact: true })).toBeVisible();
  await expect(page.getByText("Unknown asset", { exact: true })).toBeVisible();
  const changes = page.getByRole("region", { name: "Recorded changes", exact: true });
  await expect(changes).toContainText("XLM");
  await expect(changes).toContainText("USDC");
  await expect(changes.locator('a[href^="/assets/"]')).toHaveCount(0);
  await expect(page.getByRole("link", { name: String(firstOp), exact: true })).toHaveAttribute("href", "/operations/" + String(firstOp));
  await expect(page.getByRole("link", { name: hash, exact: true })).toHaveAttribute("href", "/transactions/" + hash);
  await page.getByRole("tab", { name: "Raw JSON", exact: true }).click();
  const raw = page.getByRole("region", { name: "Effect source record JSON", exact: true });
  await expect(raw).toContainText(conflict.asset);
  await expect(raw).toContainText(issuer);
  await expect(raw).toContainText("9007199254740993.0000001");
});

test("operation effects share the linked layout and invalid effect routes make no lookup", async ({ page }) => {
  await page.route(`**/api/horizon/transactions/${hash}?operation_parent=1`, route => route.fulfill({ json: { hash, ledger, source_account: account, operation_count: 1, successful: true, fee_charged: "100", created_at: "2026-11-15T13:36:47Z" } }));
  await page.goto(`/operations/${firstOp}?tab=effects`);
  const table = page.getByRole("region", { name: "Effects", exact: true });
  await expect(table.locator('[data-slot="effect-record"]')).toHaveCount(1);
  await expect(table.getByRole("link", { name: "Open effect " + rows[0].id + ": Credit", exact: true })).toBeVisible();
  let reads = 0;
  page.on("request", request => { if (request.url().includes("/effects?")) reads++; });
  await page.goto("/effects/not-an-effect");
  await expect(page.getByText("Page not found", { exact: true })).toBeVisible();
  expect(reads).toBe(0);
});

test("transaction balances reject foreign effects and retry the same request", async ({ page }) => {
  const txPath = "**/api/horizon/transactions/" + hash;
  const tx = { hash, ledger, paging_token: String(firstOp - BigInt(1)), source_account: account,
    operation_count: 1, successful: true, fee_charged: "100", created_at: rows[0].created_at };
  await page.route(txPath, route => route.fulfill({ json: tx }));
  await page.route(txPath + "/operations?**", route => route.fulfill({ json: { _embedded: { records: [{
    id: String(firstOp), type: "manage_data", source_account: account, transaction_hash: hash,
    transaction_successful: true, created_at: tx.created_at,
  }] } } }));
  const reads: string[] = [];
  await page.route(txPath + "/effects?**", route => {
    reads.push(new URL(route.request().url()).search);
    const row = reads.length === 1 ? rows[5] : rows[0];
    const { id, paging_token, created_at, _links } = row;
    const effect = { id, paging_token, created_at, _links, account, type: "account_credited", asset_type: "native",
      amount: reads.length === 1 ? "765.4321000" : "12.5000000" };
    return route.fulfill({ json: { _embedded: { records: [effect] }, has_more: false, coverage: { complete: true } } });
  });
  await page.goto("/transactions/" + hash);
  const balances = page.locator("#balances");
  const wrong = balances.getByText("+765.4321000", { exact: true });
  const error = balances.getByText("The source returned effects outside this transaction. Please try again.", { exact: true });
  await expect(wrong.or(error)).toBeVisible();
  await expect(wrong).toHaveCount(0);
  await balances.getByRole("button", { name: "Try again", exact: true }).click();
  await expect(balances.getByText("+12.5000000", { exact: true })).toBeVisible();
  expect(reads).toEqual(["?limit=200&order=asc", "?limit=200&order=asc"]);
});

test("transaction effects reject duplicate aliases on a continuation", async ({ page }) => {
  const txPath = "**/api/horizon/transactions/" + hash;
  const tx = { hash, ledger, paging_token: String(firstOp - BigInt(1)), source_account: account,
    operation_count: 1, successful: true, fee_charged: "100", created_at: rows[0].created_at };
  await page.route(txPath, route => route.fulfill({ json: tx }));
  await page.route(txPath + "/operations?**", route => route.fulfill({ json: { _embedded: { records: [{
    id: String(firstOp), type: "manage_data", source_account: account, transaction_hash: hash,
    transaction_successful: true, created_at: tx.created_at,
  }] } } }));
  const first = { ...rows[0], amount: "10.0000001" };
  const cursors: (string | null)[] = [];
  await page.route(txPath + "/effects?**", route => {
    const cursor = new URL(route.request().url()).searchParams.get("cursor");
    cursors.push(cursor);
    const effect = cursor === null ? first : cursors.length === 2
      ? { ...first, id: String(firstOp) + "-00001", paging_token: undefined }
      : { ...first, id: first.id.slice(0, -1) + "2", paging_token: String(firstOp) + "-2", amount: "7.0000000" };
    return route.fulfill({ json: { _embedded: { records: [effect] }, has_more: cursor === null, coverage: { complete: true } } });
  });
  await page.goto("/transactions/" + hash);
  const balances = page.locator("#balances");
  await balances.getByRole("button", { name: "Load remaining effects", exact: true }).click();
  const wrong = balances.getByText("+20.0000002", { exact: true });
  const error = balances.getByText("The source repeated effects from this transaction. Please try again.", { exact: true });
  await expect(wrong.or(error)).toBeVisible();
  await expect(wrong).toHaveCount(0);
  await balances.getByRole("button", { name: "Try again", exact: true }).click();
  await expect(balances.getByText("+17.0000001", { exact: true })).toBeVisible();
  expect(cursors).toEqual([null, first.paging_token, first.paging_token]);
});

for (const coverage of ["complete", "partial head", "partial continuation", "truncated head", "missing-range continuation"] as const) {
  test(`transaction balances respect ${coverage} effects coverage`, async ({ page }) => {
    const txPath = "**/api/horizon/transactions/" + hash;
    const tx = { hash, ledger, source_account: account, operation_count: 1, successful: true, fee_charged: "100", created_at: rows[0].created_at };
    const first = { ...rows[0], amount: "10.0000001" };
    const last = { ...first, id: first.id.slice(0, -1) + "2", paging_token: String(firstOp) + "-2", amount: "7.0000000" };
    await page.route(txPath, route => route.fulfill({ json: tx }));
    await page.route(txPath + "/operations?**", route => route.fulfill({ json: { _embedded: { records: [{
      id: String(firstOp), type: "manage_data", source_account: account, transaction_hash: hash, transaction_successful: true, created_at: tx.created_at,
    }] } } }));
    const nextPage = coverage !== "partial head" && coverage !== "truncated head";
    await page.route(txPath + "/effects?**", route => {
      const continued = new URL(route.request().url()).searchParams.has("cursor");
      const declared = coverage === "truncated head"
        ? { complete: true, truncated: true }
        : coverage === "missing-range continuation" && continued
          ? { complete: true, missing_ranges: [{ from_ledger: ledger, to_ledger: ledger }] }
          : { complete: coverage === "complete" || (nextPage && !continued) };
      return route.fulfill({ json: {
        _embedded: { records: [continued ? last : first] },
        has_more: !continued && nextPage,
        coverage: declared,
      } });
    });
    await page.goto("/transactions/" + hash);
    const balances = page.locator("#balances");
    const loadMore = balances.getByRole("button", { name: "Load remaining effects" });
    if (nextPage) {
      await loadMore.click();
      await expect(loadMore).toHaveCount(0);
    }
    if (coverage === "complete") {
      await expect(balances.getByText("+17.0000001", { exact: true })).toBeVisible();
      return;
    }
    await expect(balances.getByText("Balance changes incomplete", { exact: true })).toBeVisible({ timeout: 5000 });
    await expect(balances).not.toContainText(nextPage ? "+17.0000001" : "+10.0000001");
    await balances.getByRole("button", { name: "Raw effects", exact: true }).click();
    await expect(balances.locator("pre")).toContainText(nextPage ? last.id : first.id);
  });
}

test("effect detail retains cleared fields and distinguishes a pool reference from pool shares", async ({ page }) => {
  await page.route("**/api/horizon/operations/*/effects?**", route => {
    const op = new URL(route.request().url()).pathname.split("/").at(-2);
    const common = { id: op === String(firstOp) ? rows[0].id : rows[1].id, paging_token: op + "-1", account, created_at: rows[0].created_at };
    const record = op === String(firstOp) ? { ...common, type: "account_home_domain_updated", home_domain: "" } : { ...common, type: "liquidity_pool_removed", liquidity_pool_id: pool };
    return route.fulfill({ json: { _embedded: { records: [record] } } });
  });
  await page.goto("/effects/" + rows[0].id);
  const changes = page.getByRole("region", { name: "Recorded changes", exact: true });
  await expect(changes).toContainText("Home domain"); await expect(changes).toContainText("Cleared");
  await page.goto("/effects/" + rows[1].id);
  await expect(changes).toContainText("Liquidity pool ID");
  await expect(changes.getByRole("link", { name: pool, exact: true })).toHaveAttribute("href", "/liquidity-pools/" + pool);
  await expect(changes).not.toContainText("Pool shares");
});
