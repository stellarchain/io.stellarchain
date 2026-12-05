import { expect, test, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { installScopedRowFixtures } from "./scoped-row-fixtures";

// Synthetic Horizon responses: the Flow section's own arithmetic and states, isolated from live data.
const account = "GBFJ5TMQINXXKN2CO3NFT2ESI4RZONHHBQ65CFWSWYUWUDSIPU6HWET2";
const payer = "GALAXYVOIDAOPZTDLHILAJQKCVVFMD4IKLXLSZV5YHO7VY74IWZILUTO";
const second = "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN";
const payee = "GCEQUY45QRSYUYHHFM5IAXLINJQ2PCWQ7CRMRO4RCOLTOGHUIRVDDSJG";
const creator = "GBAMSPIE6NRUVRV4ZIPI2ZFR3NAIAIXQHGCMVLPSVQCM46IPWTHEVOID";
const grandCreator = "GD7G45BP77GVWXLY3F6S5JVINLVGY7TTACMRVW7MXBJL6OMHU4YKNVP2";
const root = "/accounts/" + account;
const CREATED_LEDGER = 28000000;
const token = (ledger: number, order = 1) => ((BigInt(ledger) << BigInt(32)) + BigInt(order)).toString();

let serial = 0;
const record = (fields: Record<string, unknown>) => {
  const id = token(65000000, ++serial * 4096);
  return { id, paging_token: id, transaction_successful: true, transaction_hash: serial.toString(16).padStart(64, "b"), created_at: "2026-11-07T10:00:00Z", _links: {}, ...fields };
};
const pay = (from: string, to: string, amount: string, extra: Record<string, unknown> = { asset_type: "native" }) =>
  record({ type: "payment", type_i: 1, source_account: from, from, to, amount, ...extra });
const usdc = { asset_type: "credit_alphanum4", asset_code: "USDC", asset_issuer: second };

const payments = [
  pay(payer, account, "10.0000000", { asset_type: "native", created_at: "2026-11-07T12:00:00Z" }),
  pay(payer, account, "10.5000000"),
  pay(second, account, "5.0000000"),
  pay(account, payee, "7.2500000"),
  pay(payer, account, "3.0000000", usdc),
  { ...pay(payer, account, "999.0000000"), transaction_successful: false },
  record({ type: "account_merge", type_i: 8, source_account: payee, account: payee, into: account, created_at: "2026-11-01T08:00:00Z" }),
];
const payerPayments = [pay(payer, account, "10.0000000"), pay(payee, payer, "99.0000000"), pay(payer, second, "1.0000000")];
const creation = (created: string, funder: string, at: string, ledger: number, balance: string) => {
  const id = token(ledger, 4097); // Transaction 1, operation 1.
  return { id, paging_token: id, type: "create_account", type_i: 0, transaction_successful: true, source_account: funder, funder, account: created, starting_balance: balance, created_at: at, transaction_hash: "c".repeat(64), _links: {} };
};

const collection = (records: unknown[]) => ({ _embedded: { records }, has_more: false });
const accountRecord = (sequence: string) => ({
  account_id: account, sequence, subentry_count: 0, last_modified_ledger: 65361580, last_modified_time: "2026-11-07T23:25:42Z",
  balances: [{ asset_type: "native", balance: "100.0000001" }], thresholds: { low_threshold: 1, med_threshold: 1, high_threshold: 1 },
  flags: {}, signers: [{ key: account, weight: 1, type: "ed25519_public_key" }], data: {}, num_sponsored: 0, num_sponsoring: 0,
});

async function install(page: Page, options: { sequence: string; payments: () => unknown[] | number; first: Record<string, unknown[]> }) {
  await installScopedRowFixtures(page);
  await page.route(`**/api/orion/accounts/${account}`, route => route.fulfill({ json: accountRecord(options.sequence) }));
  await page.route("**/api/orion/accounts/*/payments?**", async route => {
    const who = new URL(route.request().url()).pathname.split("/")[4];
    const own = options.payments();
    if (who === account && typeof own === "number") await route.fulfill({ status: own, json: { detail: "Payment history unavailable" } });
    else await route.fulfill({ json: collection(who === account ? (own as unknown[]) : who === payer ? payerPayments : []) });
  });
  await page.route("**/api/orion/accounts/*/operations?**", async route => {
    const url = new URL(route.request().url());
    if (url.searchParams.get("order") !== "asc") return route.fallback();
    await route.fulfill({ json: collection(options.first[url.pathname.split("/")[4]] ?? []) });
  });
}
const noOverflow = async (page: Page) => expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize()!.width);

test("net-flow asset pages keep exact issuer identities and reuse one payment read", async ({ page }) => {
  const otherUsdc = { ...usdc, asset_issuer: payee };
  const eurc = { ...usdc, asset_code: "EURC" };
  await install(page, {
    sequence: token(CREATED_LEDGER, 7),
    payments: () => [
      pay(payer, account, "900719925474.0993002", usdc),
      pay(account, payer, "900719925474.0993001", usdc),
      pay(account, payer, "0.0000001", otherUsdc),
      pay(payer, account, "1", eurc),
      pay(payer, account, "2"),
    ],
    first: {},
  });
  const requests: string[] = [];
  page.on("request", request => {
    const path = new URL(request.url()).pathname;
    if (path === "/api/orion" + root + "/payments" || path === "/api/orion" + root + "/payments/summary") requests.push(path);
  });
  await page.goto(root + "?tab=flow");
  const netFlow = page.getByRole("article", { name: "Net flow by asset", exact: true });
  const rows = netFlow.getByRole("table").getByRole("row");
  await expect(rows).toHaveCount(4);
  await expect(netFlow.getByRole("row", { name: new RegExp(`USDC issued by ${second}`) }).getByRole("cell"))
    .toHaveText(["900,719,925,474.0993002", "900,719,925,474.0993001", "+0.0000001"]);
  await expect(netFlow.getByRole("row", { name: new RegExp(`USDC issued by ${payee}`) }).getByRole("cell"))
    .toHaveText(["0", "0.0000001", "-0.0000001"]);
  const surface = netFlow.locator('[data-slot="widget-surface"]');
  expect(await surface.evaluate(element => element.scrollHeight - element.clientHeight)).toBeLessThanOrEqual(1);
  const pages = netFlow.getByRole("navigation", { name: "Net flow asset pages" });
  const next = pages.getByRole("button", { name: "Next", exact: true });
  await next.focus();
  await page.keyboard.press("Enter");
  await expect(pages).toContainText("2 of 2");
  await expect(rows).toHaveCount(2);
  await expect(netFlow.getByRole("row", { name: /XLM/ }).getByRole("cell")).toHaveText(["2", "0", "+2"]);
  await pages.getByRole("button", { name: "Previous", exact: true }).click();
  await expect(rows).toHaveCount(4);
  expect(requests).toEqual(["/api/orion" + root + "/payments"]);
  await noOverflow(page);
});

async function chooseAccountTab(page: Page, name: string) {
  const tab = page.getByRole("tab", { name, exact: true });
  if (await tab.isVisible()) await tab.click();
  else {
    await page.getByRole("button", { name: "More account sections", exact: true }).click();
    await page.getByRole("menuitem", { name, exact: true }).click();
  }
}

async function downloadEvidence(page: Page) {
  const evidence = page.getByRole("region", { name: "Contributing records", exact: true });
  const [file] = await Promise.all([
    page.waitForEvent("download"),
    evidence.getByRole("button", { name: "Download evidence", exact: true }).click(),
  ]);
  expect(file.suggestedFilename()).toBe("stellar-mainnet-flow-evidence.json");
  const path = await file.path();
  expect(path).not.toBeNull();
  return readFile(path!, "utf8");
}

test("the Flow section weighs loaded payments per asset, states its scope, and traces a counterpart", async ({ page }) => {
  await install(page, {
    sequence: token(CREATED_LEDGER, 7),
    payments: () => payments,
    first: {
      [account]: [creation(account, creator, "2020-01-01T09:30:00Z", CREATED_LEDGER, "1.5000000")],
      [creator]: [creation(creator, grandCreator, "2018-05-05T00:00:00Z", 17000000, "20.0000000")],
      [grandCreator]: [pay(payer, grandCreator, "1.0000000")],
    },
  });
  await page.route(`**/api/orion${root}/created-accounts?**`, route =>
    route.fulfill({ status: 503, json: { detail: "Account creation history unavailable" } }));
  await page.goto(root + "?tab=flow");
  await expect(page.getByRole("tab", { name: "Flow", exact: true })).toHaveAttribute("aria-selected", "true");
  const board = page.getByRole("region", { name: "Payment flow and origin", exact: true });
  const flow = board.getByRole("article", { name: "Payment flow", exact: true });

  // Per asset, exact, and never an all-time claim.
  const received = flow.getByRole("region", { name: "Received from 2 addresses", exact: true });
  await expect(received).toContainText("25.5 XLM");
  await expect(received.locator('[data-slot="flow-party"]')).toHaveCount(2);
  await expect(received.locator('[data-slot="flow-party"]').first()).toContainText("20.5");
  await expect(flow.getByRole("region", { name: "Sent to 1 address", exact: true })).toContainText("7.25 XLM");
  const scope = flow.locator('[data-slot="flow-scope"]');
  await expect(scope).toContainText("From the last 7 payment records loaded");
  await expect(scope).toContainText("These are all the payment records returned for the account.");
  await expect(scope).toContainText("Not drawn: 1 failed, 1 account merge (amount is in effects).");
  await expect(flow.getByRole("button", { name: "Load older", exact: true })).toHaveCount(0);

  // The table under the board is the picture as text, both directions on one row.
  const table = page.getByRole("table", { name: "Counterparts in XLM", exact: true });
  await expect(table.locator('[data-slot="flow-counterpart"]')).toHaveCount(3);
  await expect(table.locator('[data-slot="flow-counterpart"]').first()).toContainText("20.5");
  await expect(table.locator('[data-slot="flow-counterpart"]').first()).toContainText("2 transfers");

  // Another asset is its own picture; the choice is in the URL.
  await flow.getByRole("radiogroup", { name: "Asset", exact: true }).getByText("USDC", { exact: true }).click();
  await expect(page).toHaveURL(/flow_asset=USDC/);
  await expect(flow.getByRole("region", { name: "Received from 1 address", exact: true })).toContainText("3 USDC");
  await expect(flow.getByRole("region", { name: "Sent to 0 addresses", exact: true })).toContainText("Nothing sent in these records");
  await expect(page.getByRole("table", { name: "Counterparts in USDC", exact: true }).locator('[data-slot="flow-counterpart"]')).toHaveCount(1);

  const netFlow = board.getByRole("article", { name: "Net flow by asset", exact: true });
  const totals = netFlow.getByRole("table", { name: "Observed net flow by asset" });
  const xlmTotals = totals.getByRole("row", { name: /XLM/ });
  await expect(xlmTotals.getByRole("cell")).toHaveText(["25.5", "7.25", "+18.25"]);
  const usdcTotals = totals.getByRole("row", { name: /USDC/ });
  await expect(usdcTotals.getByRole("cell")).toHaveText(["3", "0", "+3"]);
  await expect(netFlow).toContainText("7 loaded payment records");
  await expect(netFlow).toContainText("Archive coverage unconfirmed");
  await expect(netFlow.locator("[data-preview]")).toHaveCount(0);
  const created = board.getByRole("article", { name: "Accounts it created", exact: true });
  await expect(created.getByText("Unavailable", { exact: true })).toBeVisible();
  await expect(created.getByRole("list", { name: "Created accounts", exact: true })).toHaveCount(0);
  await expect(created.locator("[data-preview]")).toHaveCount(0);
  await expect(flow.locator("[data-preview]")).toHaveCount(0);
  await expect(board.getByRole("article", { name: "Observed counterparties", exact: true })).toContainText("3");

  // The origin: the creator, then the creator's creator, until a record is not a creation.
  const origin = board.getByRole("article", { name: "Account origin", exact: true });
  await expect(origin).toContainText("1 Jan 2020");
  await expect(origin).toContainText("Creating operation in ledger #28,000,000 · matches its sequence");
  await expect(origin).toContainText("Created by");
  await expect(origin).toContainText("with 1.5 XLM");
  await expect(origin.getByRole("link", { name: "cccc…cccc" }).first()).toHaveAttribute("href", "/transactions/" + "c".repeat(64));
  await expect(origin).toContainText("which was created by");
  await expect(origin).toContainText("5 May 2018 · with 20 XLM");
  await expect(origin).toContainText("The chain ends here");
  await expect(origin).toContainText("The earliest operation recorded for that creator is not its creation.");

  // A trace re-centres the picture on a counterpart, keeps the path in the URL, and steps back.
  await flow.getByRole("button", { name: "Trace GALA…LUTO", exact: true }).click();
  await expect(page).toHaveURL(new RegExp("flow_path=" + payer));
  const trail = flow.getByRole("navigation", { name: "Trace", exact: true });
  await expect(trail.getByRole("button", { name: "GALA…LUTO", exact: true })).toHaveAttribute("aria-current", "step");
  await expect(flow.getByRole("region", { name: "Received from 1 address", exact: true })).toContainText("99 XLM");
  await expect(flow.getByRole("region", { name: "Sent to 2 addresses", exact: true })).toContainText("this account");
  await expect(scope).toContainText("From the last 3 payment records loaded");
  await expect(netFlow).toContainText("Traced account");
  await expect(xlmTotals.getByRole("cell")).toHaveText(["99", "11", "+88"]);
  await expect(usdcTotals).toHaveCount(0);
  await noOverflow(page);
  await trail.getByRole("button", { name: "This account", exact: true }).click();
  await expect(page).not.toHaveURL(/flow_path/);
  await expect(flow.getByRole("navigation", { name: "Trace", exact: true })).toHaveCount(0);
  await expect(scope).toContainText("From the last 7 payment records loaded");

  // Resize an already measured tab row. The More control must fit before the tab selection settles.
  await page.setViewportSize({ width: 320, height: 700 });
  await expect(flow).toBeVisible();
  await noOverflow(page);
  const navigation = page.locator('[data-slot="account-section-nav"]');
  const more = navigation.getByRole("button", { name: "More account sections", exact: true });
  const geometry = await navigation.evaluate(element => {
    const button = element.querySelector('[aria-label="More account sections"]')!;
    const list = element.querySelector('[data-slot="tabs-list"]')!;
    return {
      moreRight: button.getBoundingClientRect().right,
      rowRight: element.getBoundingClientRect().right,
      listHeight: list.getBoundingClientRect().height,
    };
  });
  expect(geometry.moreRight).toBeLessThanOrEqual(geometry.rowRight + 0.5);
  expect(geometry.listHeight).toBe(32);

  await more.focus();
  await page.keyboard.press("Enter");
  const configuration = page.getByRole("menuitem", { name: "Configuration", exact: true });
  await configuration.focus();
  await page.keyboard.press("Enter");
  const selected = navigation.getByRole("tab", { name: "Configuration", exact: true });
  await expect(selected).toHaveAttribute("aria-selected", "true");
  await expect(selected).toBeFocused();
});

test("account origin keeps its creation evidence when the sequence ledger is earlier", async ({ page }) => {
  await install(page, {
    sequence: token(CREATED_LEDGER - 1, 7),
    payments: () => [],
    first: { [account]: [creation(account, creator, "2020-01-01T09:30:00Z", CREATED_LEDGER, "1.5000000")] },
  });
  await page.goto(root + "?tab=flow");
  const origin = page.getByRole("article", { name: "Account origin", exact: true });
  await expect(origin).toContainText("Creating operation in ledger #28,000,000");
  expect(await origin.innerText()).not.toContain("matches its sequence");
  await expect(origin).toContainText("Created by");
  await expect(origin).toContainText("with 1.5 XLM");
});

test("account origin orders offset timestamps by their UTC instants", async ({ page }) => {
  await install(page, {
    sequence: token(CREATED_LEDGER, 7), payments: () => [],
    first: {
      [account]: [creation(account, creator, "2020-01-01T00:00:00Z", CREATED_LEDGER, "1.5000000")],
      [creator]: [creation(creator, grandCreator, "2020-01-01T01:00:00+02:00", CREATED_LEDGER - 1, "20.0000000")],
    },
  });
  await page.goto(root + "?tab=flow");
  const origin = page.getByRole("article", { name: "Account origin", exact: true });
  await expect(origin).toContainText("31 Dec 2019 · with 20 XLM");
  await expect(origin).not.toContainText("is later than the creation above");
});

test("account origin preserves fractional ordering when both operation times share a millisecond", async ({ page }) => {
  await install(page, {
    sequence: token(CREATED_LEDGER, 7), payments: () => [],
    first: {
      [account]: [creation(account, creator, "2020-01-01T00:00:00.0001Z", CREATED_LEDGER, "1.5000000")],
      [creator]: [creation(creator, grandCreator, "2019-12-31T19:00:00.0002-05:00", CREATED_LEDGER, "20.0000000")],
    },
  });
  await page.goto(root + "?tab=flow");
  const origin = page.getByRole("article", { name: "Account origin", exact: true });
  await expect(origin).toContainText("is later than the creation above");
  await expect(origin).not.toContainText("which was created by");
});

test("account origin falls back to the sequence ledger when a recorded date is impossible", async ({ page }) => {
  await install(page, {
    sequence: token(65361580, 7), payments: () => [],
    first: { [account]: [creation(account, creator, "2020-02-30T00:00:00Z", 65361580, "1.5000000")] },
  });
  await page.goto(root + "?tab=flow");
  const origin = page.getByRole("article", { name: "Account origin", exact: true });
  await expect(origin).toContainText("7 Nov 2026");
  await expect(origin).toContainText("Close of ledger #65,361,580 · where its sequence starts");
  await expect(origin).toContainText("The recorded creation time could not be verified.");
  await expect(origin).not.toContainText("Created by");
});

test("the Flow section says what it cannot read: no creation record, no transfers, a failed read", async ({ page }) => {
  let state: "empty" | "error" | "populated" = "empty";
  await install(page, {
    // The sequence starts at ledger 65361580, which the fixtures serve; the earliest record is a payment.
    sequence: token(65361580, 3),
    payments: () => (state === "error" ? 503 : state === "populated" ? payments : []),
    first: { [account]: [pay(payer, account, "1.0000000", { asset_type: "native", created_at: "2025-10-15T09:00:00Z" })] },
  });
  await page.goto(root + "?tab=flow");
  const board = page.getByRole("region", { name: "Payment flow and origin", exact: true });
  const flow = board.getByRole("article", { name: "Payment flow", exact: true });
  await expect(flow).toContainText("No transfers with another address");
  await expect(flow).toContainText("No payment records are recorded for this account.");
  const netFlow = board.getByRole("article", { name: "Net flow by asset", exact: true });
  await expect(netFlow).toContainText("No verified movements in the loaded payment records.");
  await expect(netFlow.getByRole("table")).toHaveCount(0);
  await expect(page.getByRole("region", { name: "Counterparts", exact: true })).toHaveCount(0);

  const origin = board.getByRole("article", { name: "Account origin", exact: true });
  await expect(origin).toContainText("Creator not recorded");
  await expect(origin).toContainText("The earliest operation recorded for this account is not its creation, so no creator is named.");
  await expect(origin).toContainText("payment · 15 Oct 2025");
  // The account is still dated: by the close of the ledger its sequence number starts at.
  await expect(origin).toContainText("7 Nov 2026");
  await expect(origin).toContainText("Close of ledger #65,361,580 · where its sequence starts");
  await expect(origin.getByRole("link", { name: "#65,361,580", exact: true })).toHaveAttribute("href", "/ledgers/65361580");
  await expect(origin).not.toContainText("Created by");

  state = "error";
  await page.reload();
  await expect(flow).toContainText("Payment records unavailable");
  await expect(netFlow).toContainText("Payment records unavailable");
  await expect(netFlow.getByRole("table")).toHaveCount(0);
  // The reason is the explorer's own wording for a failed read, with a way to retry.
  await expect(flow).toContainText("temporarily unavailable (503)");
  state = "populated";
  await flow.getByRole("button", { name: "Try again", exact: true }).click();
  await expect(flow.getByRole("region", { name: "Received from 2 addresses", exact: true })).toContainText("25.5 XLM");
  await noOverflow(page);
});

for (const continuation of [false, true]) {
  test(`Flow rejects an unrelated ${continuation ? "continuation" : "head"} before extending its evidence`, async ({ page }) => {
    const head = pay(payer, account, "12.5000000", { asset_type: "native", created_at: "2026-11-07T23:25:42Z" });
    const older = pay(payer, account, "7.0000000", { asset_type: "native", created_at: "2026-11-06T23:25:42Z" });
    const foreign = pay(payer, second, "765.4321000", { asset_type: "native", created_at: "2025-01-01T12:00:00Z" });
    await install(page, { sequence: token(65361580, 3), payments: () => [], first: {} });
    const requests: string[] = [];
    await page.route(`**/api/orion${root}/payments?**`, route => {
      const { search, searchParams } = new URL(route.request().url());
      requests.push(search);
      const isHead = searchParams.get("cursor") === null;
      const own = isHead ? head : older;
      const records = requests.length === (continuation ? 2 : 1) ? [own, foreign] : [own];
      return route.fulfill({ json: { _embedded: { records }, has_more: continuation && isHead } });
    });

    await page.goto(root + "?tab=flow");
    const flow = page.getByRole("article", { name: "Payment flow", exact: true });
    const scope = flow.locator('[data-slot="flow-scope"]');
    const graph = flow.getByRole("region", { name: "Received from 1 address", exact: true });
    const wrongTime = scope.locator(`time[datetime="${foreign.created_at}"]`);
    const error = flow.getByText(/The source returned payments outside this account/);
    if (continuation) {
      await expect(graph).toContainText("12.5 XLM");
      await flow.getByRole("button", { name: "Load older", exact: true }).click();
    }
    await expect(wrongTime.or(error)).toBeVisible();
    await expect(wrongTime).toHaveCount(0, { timeout: 1000 });
    await expect(error).toBeVisible();
    if (continuation) {
      await expect(scope).toContainText("From the one payment record loaded");
      await expect(scope).not.toContainText("These are all the payment records");
      await expect(graph).toContainText("12.5 XLM");
    } else {
      await expect(scope).toHaveCount(0);
      await expect(graph).toHaveCount(0);
    }

    await flow.getByRole("button", { name: continuation ? "Load older" : "Try again", exact: true }).click();
    await expect(graph).toContainText(continuation ? "19.5 XLM" : "12.5 XLM");
    await expect(scope).toContainText(continuation ? "From the last 2 payment records loaded" : "From the one payment record loaded");
    await expect(scope).toContainText("These are all the payment records returned for the account.");
    await expect(error).toHaveCount(0);
    await expect(wrongTime).toHaveCount(0);
    const headQuery = "?limit=200&order=desc";
    const cursorQuery = headQuery + "&cursor=" + head.id;
    expect(requests).toEqual(continuation ? [headQuery, cursorQuery, cursorQuery] : [headQuery, headQuery]);
  });
}

test("Flow pins contributing records and downloads the exact loaded evidence", async ({ page }) => {
  await install(page, { sequence: token(CREATED_LEDGER, 7), payments: () => payments, first: {} });
  await page.goto(root + "?tab=flow");
  const inspect = page.getByRole("button", { name: `Inspect evidence for ${payer}`, exact: true });
  await inspect.focus();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/flow_counterparty=/);
  const pinned = new URL(page.url()).searchParams;
  expect(pinned.get("flow_asset")).toBe("XLM");
  expect(pinned.get("flow_counterparty")).toBe(payer);
  const evidence = page.getByRole("region", { name: "Contributing records", exact: true });
  await expect(evidence.getByRole("link", { name: "Operation " + payments[0].id, exact: true })).toHaveAttribute("href", "/operations/" + payments[0].id);
  await expect(evidence.getByRole("link", { name: "Transaction " + payments[0].transaction_hash, exact: true })).toHaveAttribute("href", "/transactions/" + payments[0].transaction_hash);
  await expect(evidence.getByRole("link", { name: /^Operation / })).toHaveCount(2);
  await expect(evidence).toContainText("10.5000000 XLM");
  await noOverflow(page);

  await page.reload();
  await expect(evidence.getByRole("link", { name: /^Operation / })).toHaveCount(2);
  const chooseAsset = page.getByRole("radiogroup", { name: "Asset", exact: true });
  await chooseAsset.getByText("USDC", { exact: true }).click();
  await expect(evidence).toHaveCount(0);
  await inspect.click();
  expect(new URL(page.url()).searchParams.get("flow_asset")).toBe("USDC:" + second);
  await expect(evidence.getByRole("link", { name: /^Operation / })).toHaveCount(1);

  const exported = await downloadEvidence(page);
  expect(await downloadEvidence(page)).toBe(exported);
  expect(JSON.parse(exported)).toMatchObject({
    network: "stellar-mainnet",
    source: { provider: "Orion", path: `/accounts/${account}/payments?limit=200&order=desc`, headObservedAt: expect.any(String) },
    filters: { account, focus: account, trace: [], asset: { code: "USDC", issuer: second }, counterparty: payer },
    scope: { recordsLoaded: 7, oldest: "2026-11-01T08:00:00Z", newest: "2026-11-07T12:00:00Z", continuation: "end-of-response" },
    explorerPath: root + "?" + new URLSearchParams({ tab: "flow", flow_asset: "USDC:" + second, flow_counterparty: payer }),
    movements: [{ direction: "in", amount: "3.0000000", operationId: payments[4].id, transactionHash: payments[4].transaction_hash }],
  });
  await chooseAccountTab(page, "Activity");
  await expect(page).toHaveURL(new RegExp(`${root}$`));
});

test("Flow exports preserve the original observation time after a cached return", async ({ page }) => {
  const observed = new Date("2026-11-27T23:59:53Z");
  await page.clock.setFixedTime(new Date("2026-11-27T23:59:55Z"));
  await install(page, { sequence: token(CREATED_LEDGER, 7), payments: () => payments, first: {} });
  let headReads = 0;
  await page.route(url => url.pathname === `/api/orion${root}/payments` && url.search === "?limit=200&order=desc", route => {
    headReads++;
    return route.fulfill({
      headers: { "x-orion-read-started-at": String(observed.getTime()) },
      json: collection(payments),
    });
  });

  await page.goto(`${root}?tab=flow&flow_asset=XLM&flow_counterparty=${payer}`);
  const initial = await downloadEvidence(page);
  const initialDocument = await page.evaluate(() => performance.timeOrigin);
  expect(headReads).toBe(1);

  await chooseAccountTab(page, "Activity");
  await expect(page).toHaveURL(new RegExp(`${root}$`));
  await expect(page.getByRole("region", { name: "Contributing records", exact: true })).toHaveCount(0);
  await page.clock.setFixedTime(new Date("2026-11-28T00:00:05Z"));
  await chooseAccountTab(page, "Flow");
  await expect(page).toHaveURL(/tab=flow/);
  await page.getByRole("button", { name: `Inspect evidence for ${payer}`, exact: true }).click();
  await expect(page).toHaveURL(/flow_counterparty=/);
  const returned = await downloadEvidence(page);

  expect(await page.evaluate(() => performance.timeOrigin)).toBe(initialDocument);
  expect(headReads).toBe(1);
  expect(returned).toBe(initial);
  expect(JSON.parse(returned).source.headObservedAt).toBe(observed.toISOString());
});

for (const partialHead of [true, false]) {
  test(`Flow preserves partial archive coverage from the ${partialHead ? "head" : "continuation"}`, async ({ page }) => {
    const older = pay(payer, account, "3.0000000", { asset_type: "native", created_at: "2026-11-06T10:00:00Z" });
    const head = pay(payer, account, "2.0000000");
    const headObservedAt = "2026-11-29T10:01:00.000Z";
    const archiveObservedAt = "2026-11-29T10:00:00.000Z";
    const missing = "Reported missing ledgers 65361573–65361574";
    const summary = "Orion reports partial archive coverage";
    const requests: (string | null)[] = [];
    await install(page, { sequence: token(CREATED_LEDGER, 7), payments: () => [], first: {} });
    await page.route(`**/api/orion${root}/payments?**`, route => {
      const cursor = new URL(route.request().url()).searchParams.get("cursor");
      requests.push(cursor);
      const isHead = cursor === null;
      const complete = isHead !== partialHead;
      return route.fulfill({
        headers: { "x-orion-read-started-at": String(Date.parse(isHead ? headObservedAt : "2026-11-29T10:02:00.000Z")) },
        json: {
          _embedded: { records: [isHead ? head : older] },
          has_more: isHead,
          as_of: isHead ? archiveObservedAt : "2026-11-29T10:00:30.000Z",
          coverage: {
            complete,
            minimum_ledger: 65361570,
            valid_through: 65361580,
            missing_ranges: complete ? [] : [{ from_ledger: 65361573, to_ledger: 65361574 }],
          },
        },
      });
    });

    await page.goto(`${root}?tab=flow&flow_asset=XLM&flow_counterparty=${payer}`);
    const flow = page.getByRole("article", { name: "Payment flow", exact: true });
    const scope = flow.locator('[data-slot="flow-scope"]');
    const notice = page.getByText(summary, { exact: true });
    await expect(scope).toContainText("From the one payment record loaded");
    await expect.soft(notice).toHaveCount(partialHead ? 1 : 0, { timeout: 1500 });
    await flow.getByRole("button", { name: "Load older", exact: true }).click();
    await expect(scope).toContainText("From the last 2 payment records loaded");
    await expect(flow.getByRole("region", { name: "Received from 1 address", exact: true })).toContainText("5 XLM");
    const netFlow = page.getByRole("article", { name: "Net flow by asset", exact: true });
    await expect(netFlow).toContainText("2 loaded payment records");
    await expect(netFlow).toContainText("Partial archive coverage");
    await expect(netFlow.getByRole("row", { name: /XLM/ }).getByRole("cell")).toHaveText(["5", "0", "+5"]);
    await expect.soft(scope).not.toContainText("These are all the payment records", { timeout: 1500 });

    const evidence = JSON.parse(await downloadEvidence(page));
    expect.soft(evidence).toMatchObject({
      source: { headObservedAt },
      scope: {
        recordsLoaded: 2,
        continuation: "end-of-response",
        archiveCoverage: {
          status: "partial",
          summary,
          notes: [summary, "Reported ledger bounds 65361570–65361580", missing, `Provider observation ${archiveObservedAt}`],
        },
      },
    });
    await expect(notice).toBeVisible({ timeout: 1500 });
    await notice.focus();
    await expect(notice).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page.getByText(missing, { exact: true })).toBeVisible();
    await noOverflow(page);
    expect(requests).toEqual([null, head.id]);
  });
}

test("Payments links its counterparties to the Flow section", async ({ page }) => {
  await install(page, { sequence: token(CREATED_LEDGER, 7), payments: () => payments, first: {} });
  const preferences = { activity_range: "30", activity_chart: "bars", spam: "show" };
  await page.goto(root + "?" + new URLSearchParams({ ...preferences, tab: "payments", direction: "incoming" }));
  const flow = page.getByRole("link", { name: "Open payment flow by amount", exact: true });
  const href = await flow.getAttribute("href");
  await flow.click();
  await expect(page).toHaveURL(url => url.searchParams.get("tab") === "flow");
  expect(Object.fromEntries(new URL(page.url()).searchParams)).toEqual({ ...preferences, tab: "flow" });
  expect(href).toBe(root + "?" + new URLSearchParams({ ...preferences, tab: "flow" }));
  await expect(page.getByRole("article", { name: "Payment flow", exact: true })).toBeVisible();
});
