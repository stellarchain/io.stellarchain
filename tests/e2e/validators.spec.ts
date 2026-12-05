import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { StrKey } from "@stellar/stellar-sdk/base";
import { participationTelemetry, quorumTelemetry, TELEMETRY_AS_OF, TELEMETRY_RANGE, upgradeTelemetry } from "../fixtures/validator-telemetry";
import { emptyDirectory, installScopedRowFixtures } from "./scoped-row-fixtures";

// 200 consecutive Mainnet ledgers with their real headers, newest first: the page's figures are asserted against them.
const fixture = JSON.parse(readFileSync(join(process.cwd(), "tests/fixtures/ledger-headers.json"), "utf8")) as { records: { sequence: number; closed_at: string; header_xdr: string }[] };
const NEWEST = 65705973;
const FT1 = "GARYGQ5F2IJEBCZJCBNPWNWVDOFK7IBOHLJKKSG2TMHDQKEEC6P4PE4V";
const BLOCKDAEMON = ["GAAV2GCVFLNN522ORUYFV33E76VPC22E72S75AQ6MBR5V45Z5DWVPWEU", "GAVXB7SBJRYHSG6KSQHY74N7JAFRL4PFVZCNWW2ARI6ZEKNBJSMSKW7C", "GAYXZ4PZ7P6QOX7EBHPIZXNWY4KCOBYWJCA4WKWRKC7XIUS3UJPT6EZ4"];
const record = (item: { sequence: number; closed_at: string; header_xdr?: string }) => ({
  id: item.sequence.toString(16).padStart(64, "0"),
  hash: item.sequence.toString(16).padStart(64, "0"),
  paging_token: String(BigInt(item.sequence) * BigInt(4294967296)),
  sequence: item.sequence,
  closed_at: item.closed_at,
  successful_transaction_count: 90,
  failed_transaction_count: 10,
  operation_count: 300,
  tx_set_operation_count: 320,
  base_fee_in_stroops: 100,
  base_reserve_in_stroops: 5000000,
  protocol_version: 30,
  max_tx_set_size: 1000,
  total_coins: "105443902087.3472865",
  fee_pool: "11117307.7959335",
  ...(item.header_xdr ? { header_xdr: item.header_xdr } : {}),
  _links: {},
});
type Row = ReturnType<typeof record>;
const LEDGERS = fixture.records.map(record);

/** A header whose signature names another validator: the node key sits after the fixed fields, an empty upgrade list, the variant and the millisecond close time. */
const KEY_AT = 4 + 32 + 32 + 8 + 4 + 4 + 8 + 4;
const STRANGER_BYTES = Buffer.alloc(32, 7);
const STRANGER = StrKey.encodeEd25519PublicKey(STRANGER_BYTES);
function ledBy(headerXdr: string, key: Buffer) {
  const bytes = Buffer.from(headerXdr, "base64");
  key.copy(bytes, KEY_AT);
  return bytes.toString("base64");
}

async function validators(page: Page, options: { ledgers?: Row[]; directory?: unknown } = {}) {
  const ledgers = options.ledgers ?? LEDGERS;
  await installScopedRowFixtures(page);
  if (options.directory) await page.route("**/api/directory", (route) => route.fulfill({ json: options.directory }));
  await page.route(
    (url) => /^\/api\/orion\/ledgers(\/\d+)?$/.test(url.pathname),
    async (route) => {
      const url = new URL(route.request().url());
      if (route.request().headers().accept?.includes("text/event-stream")) return route.fulfill({ contentType: "text/event-stream", body: `data: ${JSON.stringify(ledgers[0])}\n\n` });
      const one = /\/ledgers\/(\d+)$/.exec(url.pathname);
      if (one) {
        const found = ledgers.find((ledger) => ledger.sequence === Number(one[1]));
        return found ? route.fulfill({ json: found }) : route.fulfill({ status: 404, json: { status: 404 } });
      }
      return route.fulfill({ json: { _embedded: { records: ledgers.slice(0, Number(url.searchParams.get("limit") ?? 10)) }, _links: {} } });
    },
  );
}

async function telemetry(page: Page) {
  await page.clock.setFixedTime(new Date(TELEMETRY_AS_OF));
  await page.route("**/api/orion/network/quorum", route => route.fulfill({ json: quorumTelemetry() }));
  await page.route("**/api/orion/network/upgrades", route => route.fulfill({ json: upgradeTelemetry() }));
  await page.route("**/api/orion/network/validators/participation?**", route => {
    const params = new URL(route.request().url()).searchParams;
    expect(Object.fromEntries(params)).toEqual({ ...TELEMETRY_RANGE, granularity: "1d" });
    return route.fulfill({ json: participationTelemetry() });
  });
}

const widget = (page: Page, name: string) => page.getByRole("article", { name, exact: true });
const sheet = (page: Page) => page.getByRole("region", { name: "Organisations and validators", exact: true });
const organisation = (page: Page, id: string) => sheet(page).locator(`tr[data-organisation="${id}"]`);

test("the page counts who led the last 200 ledgers from their headers", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await validators(page);
  await page.goto("/validators");
  await expect(page.getByRole("heading", { level: 1, name: "Validators", exact: true })).toBeVisible();

  const consensus = widget(page, "Consensus");
  // The figure rolls its digits inside a shadow root; its wrapper carries the count.
  await expect(consensus.locator('[data-slot="validators-leading"]')).toHaveAttribute("data-value", "30");
  await expect(consensus).toContainText("of 30 validators led");
  await expect(consensus).toContainText("a ledger in the last 200 · 16 min 35 s");
  await expect(consensus.getByRole("link", { name: "65,705,973", exact: true })).toHaveAttribute("href", `/ledgers/${NEWEST}`);
  await expect(consensus.getByRole("definition").nth(1)).toHaveText("FT SCV 1 · Franklin Templeton");
  // One line an organisation: its validators that led, and the ledgers it led.
  const lines = consensus.getByRole("list", { name: "Organisations and their validators", exact: true }).getByRole("listitem");
  await expect(lines).toHaveCount(10);
  await expect(lines.first()).toContainText("Blockdaemon");
  await expect(lines.first()).toContainText("3 of 3 validators led, 21 ledgers");
  // The validator that led the newest ledger is the one yellow dot.
  await expect(consensus.locator('li [data-state="newest"]')).toHaveCount(1);
  await expect(consensus.locator('li[data-organisation="franklin-templeton"] [data-state="newest"]')).toHaveCount(1);
  await expect(consensus.locator('li [data-state="led"]')).toHaveCount(29);

  const rhythm = widget(page, "Close rhythm");
  await expect(rhythm).toContainText("5.000");
  await expect(rhythm).toContainText("longest 5.011 s");
  await expect(rhythm).toContainText("199 closes");

  const latest = widget(page, "Latest leaders").getByRole("listitem");
  await expect(latest.first()).toContainText("65,705,973");
  await expect(latest.first()).toContainText("FT SCV 1");
  await expect(latest.first().getByRole("link")).toHaveAttribute("href", `/ledgers/${NEWEST}`);
  expect(errors).toEqual([]);
});

test("fault tolerance is computed from the reviewed configuration and says so", async ({ page }) => {
  await validators(page);
  await page.goto("/validators");
  const tolerance = widget(page, "Fault tolerance, by the published configuration");
  await expect(tolerance).toContainText("3of 10");
  await expect(tolerance).toContainText("organisations may stop and ledgers still close");
  const table = tolerance.getByRole("table", { name: "Smallest sets that halt or split the network", exact: true });
  await expect(table.getByRole("row", { name: "Organisations 4 4", exact: true })).toBeVisible();
  await expect(table.getByRole("row", { name: "Validators 8 4", exact: true })).toBeVisible();
  await expect(tolerance).toContainText("7 of 10 organisations must agree");
  await expect(tolerance).toContainText("By the published configuration");
});

test("the roll reads out the ledger under the cursor, by pointer and by keyboard", async ({ page }, testInfo) => {
  await validators(page);
  await page.goto("/validators");
  const roll = widget(page, "Leader roll");
  const slider = roll.getByRole("slider", { name: "Ledgers on the leader roll", exact: true });
  const reading = roll.locator('[data-slot="leader-roll-reading"]');
  await expect(reading).toContainText("Ledger 65,705,973 · FT SCV 1, Franklin Templeton");
  // A phone draws as many of the newest ledgers as fit; a desktop draws all 200.
  const drawn = Number(await slider.getAttribute("data-ledgers"));
  if (testInfo.project.name === "desktop") expect(drawn).toBe(200);
  else expect(drawn).toBeGreaterThan(40);
  await expect(reading).toContainText("Ledger 65,705,973 · FT SCV 1, Franklin Templeton");
  await expect(slider).toHaveAttribute("aria-valuetext", "Ledger 65,705,973, led by FT SCV 1, Franklin Templeton, closed 21:45:43.497 UTC");
  // One mark a ledger that names a listed validator.
  await expect(slider.locator("svg rect[fill='var(--ios-blue)'], svg rect[fill='var(--ios-yellow)']")).toHaveCount(drawn);
  await expect(slider.locator("svg rect[fill='var(--ios-yellow)']")).toHaveCount(1);

  await slider.focus();
  await page.keyboard.press("ArrowLeft");
  await expect(reading.getByRole("link")).toHaveText("Ledger 65,705,972");
  await expect(reading.getByRole("link")).toHaveAttribute("href", "/ledgers/65705972");
  await page.keyboard.press("PageDown");
  await expect(reading.getByRole("link")).toHaveText("Ledger 65,705,962");
  await page.keyboard.press("End");
  await expect(reading.getByRole("link")).toHaveText("Ledger 65,705,973");
  await page.keyboard.press("Home");
  await expect(reading.getByRole("link")).toHaveText(`Ledger ${(NEWEST - drawn + 1).toLocaleString("en-US")}`);
  await page.keyboard.press("Escape");
  await expect(reading).toContainText("Ledger 65,705,973 · FT SCV 1, Franklin Templeton");

  if (testInfo.project.name === "desktop") {
    const box = (await slider.boundingBox())!;
    await page.mouse.move(box.x + 2, box.y + box.height / 2);
    await expect(reading.getByRole("link")).toHaveText("Ledger 65,705,774");
    await page.mouse.move(box.x + box.width + 40, box.y - 40);
    await expect(reading.getByRole("link")).toHaveText("Ledger 65,705,973");
  }
});

test("organisations open to their validators: name, signing key, host and ledgers led", async ({ page }, testInfo) => {
  await validators(page);
  await page.goto("/validators");
  await expect(sheet(page).locator("tr[data-organisation]")).toHaveCount(10);
  await expect(sheet(page).locator('[data-slot="validators-count"]')).toHaveText("10 organisations · 30 validators");
  await expect(sheet(page)).toContainText("Ledgers 65,705,774 to 65,705,973");
  const blockdaemon = organisation(page, "blockdaemon");
  await expect(blockdaemon).toContainText("stellar.blockdaemon.com");
  await expect(blockdaemon).toContainText("3 of 3");
  await expect(blockdaemon.getByRole("cell").nth(2)).toContainText("21");
  await expect(sheet(page).locator("tr[data-validator]")).toHaveCount(0);

  const toggle = blockdaemon.getByRole("button", { name: /^Blockdaemon/ });
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
  const rows = sheet(page).locator("tr[data-validator]");
  await expect(rows).toHaveCount(3);
  expect(await rows.evaluateAll((elements) => elements.map((element) => element.getAttribute("data-validator")))).toEqual(BLOCKDAEMON);
  await expect(rows.nth(0)).toContainText("Blockdaemon Validator 1");
  // Five, ten and six of the organisation's 21.
  await expect(rows.nth(0).getByRole("cell").nth(2)).toContainText("5");
  await expect(rows.nth(1).getByRole("cell").nth(2)).toContainText("10");
  await expect(rows.nth(2).getByRole("cell").nth(2)).toContainText("6");
  // A signing key may have no ledger account: it is copied, not opened.
  await expect(rows.nth(0).locator('a[href*="/accounts/"]')).toHaveCount(0);
  await expect(rows.nth(0).getByRole("button", { name: /copy/i }).locator("visible=true")).toHaveCount(1);
  if (testInfo.project.name === "desktop") {
    await expect(rows.nth(0)).toContainText("stellar-full-validator1.bdnodes.net");
    await expect(rows.nth(0)).toContainText("2.5%");
    await expect(blockdaemon).toContainText("21 · 10.5%");
  }
  await toggle.click();
  await expect(rows).toHaveCount(0);

  const all = sheet(page).getByRole("button", { name: "Show all validators", exact: true });
  await all.click();
  await expect(rows).toHaveCount(30);
  await sheet(page).getByRole("button", { name: "Hide validators", exact: true }).click();
  await expect(rows).toHaveCount(0);
});

test("search keeps its text in the address bar and opens what it matches", async ({ page }) => {
  await validators(page);
  await page.goto("/validators");
  const search = sheet(page).getByRole("searchbox", { name: "Search validators", exact: true });
  await search.fill("franklin");
  await expect(page).toHaveURL(/\/validators\?q=franklin$/);
  await expect(sheet(page).locator("tr[data-organisation]")).toHaveCount(1);
  await expect(sheet(page).locator("tr[data-validator]")).toHaveCount(3);
  await expect(sheet(page).locator('[data-slot="validators-count"]')).toHaveText("1 of 10 organisations · 3 validators · matching “franklin”");

  await search.fill("no such validator");
  await expect(sheet(page).getByText("No validator matches")).toBeVisible();
  await sheet(page).getByRole("button", { name: "Clear the search", exact: true }).click();
  await expect(page).toHaveURL(/\/validators$/);
  await expect(sheet(page).locator("tr[data-organisation]")).toHaveCount(10);

  // A link that carries a key, as the ledger page's does, lands on that validator's organisation, opened.
  await page.goto(`/validators?q=${FT1}`);
  await expect(sheet(page).locator("tr[data-organisation]")).toHaveCount(1);
  await expect(organisation(page, "franklin-templeton")).toBeVisible();
  await expect(sheet(page).locator(`tr[data-validator="${FT1}"]`)).toContainText("FT SCV 1");
  await expect(search).toHaveValue(FT1);
});

test("a validator's name and its verified mark come from the Directory when it lists the key", async ({ page }) => {
  const directory = {
    ...emptyDirectory,
    addresses: [
      { network: "mainnet", address: BLOCKDAEMON[0], type: "account", label: "Directory Name One", source: "stellar", verification: "first_party", role: "validator" },
      { network: "mainnet", address: BLOCKDAEMON[1], type: "account", label: "Directory Name Two", source: "community", verification: "unverified", role: "validator" },
    ],
  };
  await validators(page, { directory });
  await page.goto("/validators?q=blockdaemon");
  const rows = sheet(page).locator("tr[data-validator]");
  await expect(rows).toHaveCount(3);
  await expect(rows.nth(0)).toContainText("Directory Name One (label verified by the Directory)");
  await expect(rows.nth(1)).toContainText("Directory Name Two");
  await expect(rows.nth(1)).not.toContainText("verified");
  // The key the Directory does not list keeps the name from the published configuration.
  await expect(rows.nth(2)).toContainText("Blockdaemon Validator 3");
  await expect(rows.nth(2)).not.toContainText("verified");
});

test("a ledger led by a key outside the reviewed configuration is counted apart and called out", async ({ page }) => {
  // The three newest ledgers are re-signed by a key the configuration does not list.
  const ledgers = LEDGERS.map((ledger, index) => (index < 3 ? { ...ledger, header_xdr: ledBy(ledger.header_xdr!, STRANGER_BYTES) } : ledger));
  await validators(page, { ledgers });
  await page.goto("/validators");
  const notice = sheet(page).locator('[data-slot="validators-unlisted"]');
  await expect(notice).toHaveText("3 of the last 200 ledgers were led by keys that are not in the reviewed configuration, so it may be out of date. Those keys are listed last, without an organisation.");
  await expect(sheet(page).locator("tr[data-organisation]")).toHaveCount(11);
  const outside = organisation(page, "unlisted");
  await expect(outside).toContainText("Not in the reviewed configuration");
  await outside.getByRole("button").click();
  const row = sheet(page).locator(`tr[data-validator="${STRANGER}"]`);
  await expect(row).toBeVisible();
  await expect(row.getByRole("cell").nth(2)).toContainText("3");
  await expect(widget(page, "Consensus")).toContainText("of 31 validators led");
  await expect(widget(page, "Consensus").locator('[data-slot="validators-leading"]')).toHaveAttribute("data-value", "31");
  // The roll gives the unlisted key a lane of its own.
  await expect(widget(page, "Leader roll")).toContainText("Not listed");
});

test("ledgers without headers leave every count blank instead of zero", async ({ page }) => {
  await validators(page, { ledgers: fixture.records.map(({ sequence, closed_at }) => record({ sequence, closed_at })) });
  await page.goto("/validators");
  await expect(page.getByText("Orion returned no ledger headers, so the validators that led recent ledgers cannot be read.")).toBeVisible();
  const consensus = widget(page, "Consensus");
  await expect(consensus).toContainText("—of 30 validators led");
  await expect(consensus).toContainText("No ledger headers read");
  await expect(consensus).not.toContainText("0 of 30");
  await expect(consensus.locator('li [data-state="led"]')).toHaveCount(0);
  await expect(sheet(page)).toContainText("Ledger headers unavailable: nothing is counted");
  const blockdaemon = organisation(page, "blockdaemon");
  await expect(blockdaemon).toContainText("3 listed");
  await expect(blockdaemon.getByRole("cell").nth(2)).toHaveText("—");
  await expect(widget(page, "Close rhythm")).toContainText("No closes read");
  // The configuration is not an observation: it still stands.
  await expect(widget(page, "Fault tolerance, by the published configuration")).toContainText("7 of 10 organisations must agree");
});

test("validator hosting groups Directory observations and counts unmapped keys", async ({ page }) => {
  const directory = {
    ...emptyDirectory,
    addresses: ["GB", "US"].map((country, index) => ({
      network: "mainnet", address: BLOCKDAEMON[index], type: "account", role: "validator",
      source: "stellar", verification: "first_party",
      validator: {
        organisation: "Blockdaemon", home_domain: "stellar.blockdaemon.com", host: `validator-${index}.example.com`,
        hosting_provider: "Example Hosting", country, source: "stellar", reviewed_at: "2026-11-26",
      },
    })),
  };
  await validators(page, { directory });
  await page.goto("/validators");
  const hosting = widget(page, "Where validators run");
  await expect(hosting).toContainText("2 of 30 mapped · 2026-11-26");
  const providers = hosting.getByRole("list", { name: "Validator hosting providers", exact: true }).getByRole("listitem");
  await expect(providers).toHaveText(["Unknown28 (93%)", "Example Hosting2 (7%)"]);
  const countries = hosting.getByRole("button", { name: "Countries", exact: true });
  await countries.click();
  await expect(countries).toHaveAttribute("aria-pressed", "true");
  const byCountry = hosting.getByRole("list", { name: "Validator countries", exact: true }).getByRole("listitem");
  await expect(byCountry).toHaveText(["Unknown28 (93%)", "United Kingdom1 (3%)", "United States1 (3%)"]);
  await expect(page.locator("[data-preview]")).toHaveCount(0);
  await expect(page.getByRole("region", { name: "Beyond the ledger headers", exact: true }).getByRole("article")).toHaveCount(4);
});

test("validator hosting shows unavailability when the Directory cannot be read", async ({ page }) => {
  await validators(page);
  await page.route("**/api/directory", route => route.fulfill({ status: 503, json: { detail: "Directory unavailable" } }));
  await page.goto("/validators");
  const hosting = widget(page, "Where validators run");
  await expect(hosting.getByText("Directory hosting metadata unavailable.", { exact: true })).toBeVisible();
  await expect(hosting.getByText("Unavailable", { exact: true })).toBeVisible();
  await expect(hosting.getByRole("list")).toHaveCount(0);
});

test("observer telemetry shows known releases, exact daily evidence, and linked upgrade history", async ({ page }) => {
  await validators(page);
  await telemetry(page);
  await page.goto("/validators");

  const software = widget(page, "Validator software and quorum");
  await expect(software).toContainText("1 of 2 software versions reported");
  await expect(software).toContainText("Unknown release");
  await expect(software.getByRole("link", { name: "Holds at ledger 1,020" })).toHaveAttribute("href", "/ledgers/1020");

  const participation = widget(page, "Validator participation");
  await expect(participation).toContainText("1 of 30 days covered");
  await expect(participation.getByText("8 / 10 votes", { exact: true })).toBeVisible();
  await expect(participation.getByRole("listitem").filter({ hasText: "2026-11-27" })).toContainText("No daily coverage");
  const select = participation.getByRole("combobox", { name: "Select validator for daily participation" });
  await select.focus();
  await page.keyboard.press("Enter");
  await page.getByRole("option", { name: "GAAV2G…PWEU", exact: true }).click();
  await expect(participation.getByRole("listitem").filter({ hasText: "2026-11-28" })).toContainText("No validator evidence");
  await expect(participation.getByText("0 / 10 votes", { exact: true })).toHaveCount(0);

  const upgrades = widget(page, "Protocol upgrades");
  await expect(upgrades).toContainText("No pending upgrades in the observer’s coverage.");
  await expect(upgrades.getByRole("link", { name: "Open ledger 1,000", exact: true })).toHaveAttribute("href", "/ledgers/1000");
});

test("an unverified observer response retries without erasing other telemetry", async ({ page }) => {
  await validators(page);
  await telemetry(page);
  let quorumReads = 0;
  await page.route("**/api/orion/network/quorum", route => {
    const quorum = quorumTelemetry();
    return route.fulfill({ json: ++quorumReads === 1 ? { ...quorum, as_of_ledger: 0 } : quorum });
  });
  await page.route("**/api/orion/network/upgrades", route => route.fulfill({ json: { ...upgradeTelemetry(), pending_coverage: { complete: false } } }));
  await page.goto("/validators");

  const software = widget(page, "Validator software and quorum");
  const upgrades = widget(page, "Protocol upgrades");
  await expect(upgrades).toContainText("Pending status unconfirmed. Partial observer coverage.");
  await expect(upgrades.getByText("No pending upgrades", { exact: false })).toHaveCount(0);
  await expect(software).toContainText("Orion telemetry unavailable.");
  await software.getByRole("button", { name: "Try again", exact: true }).click();
  await expect(software).toContainText("1 of 2 software versions reported");
  expect(quorumReads).toBe(2);
});

test("the page fits its viewport and its boards have no empty cells, down to a 320px phone", async ({ page }) => {
  await validators(page);
  await telemetry(page);
  for (const width of [page.viewportSize()!.width, 320]) {
    await page.setViewportSize({ width, height: page.viewportSize()!.height });
    await page.goto("/validators");
    await expect(sheet(page).locator("tr[data-organisation]")).toHaveCount(10);
    await expect(widget(page, "Consensus")).toContainText("of 30 validators led");
    await expect(widget(page, "Validator participation")).toContainText("1 of 30 days covered");
    await sheet(page).getByRole("button", { name: "Show all validators", exact: true }).click();
    await expect(sheet(page).locator("tr[data-validator]")).toHaveCount(30);
    const layout = await page.evaluate(() => {
      const GAP = 16;
      const holes = [...document.querySelectorAll<HTMLElement>("#explorer-main .bento")].map((board) => {
        const columns = getComputedStyle(board).gridTemplateColumns.split(" ").length;
        const frame = board.getBoundingClientRect();
        const cell = ((frame.width - (columns - 1) * GAP) / columns + GAP) * (196 + GAP);
        const covered = [...board.children].reduce((sum, item) => {
          const box = item.getBoundingClientRect();
          return sum + (box.width + GAP) * (box.height + GAP);
        }, 0);
        return Math.round(((frame.width + GAP) * (frame.height + GAP) - covered) / cell);
      });
      const table = document.querySelector<HTMLElement>('[aria-label="Organisations and validators"] table')!;
      return { holes, overflow: document.documentElement.scrollWidth - window.innerWidth, tableOverflow: table.scrollWidth - table.parentElement!.clientWidth };
    });
    expect(layout.overflow, `sideways overflow at ${width}px`).toBeLessThanOrEqual(0);
    expect(layout.tableOverflow, `table wider than its sheet at ${width}px`).toBeLessThanOrEqual(0);
    expect(layout.holes, `empty cells at ${width}px`).toEqual([0, 0]);
  }
});

test("validator views omit a genuine header belonging to a different sequence", async ({ page }) => {
  const ledgers = [{ ...LEDGERS[0], header_xdr: LEDGERS[1].header_xdr }, ...LEDGERS.slice(1)];
  await validators(page, { ledgers });
  await page.goto("/validators");
  const latest = widget(page, "Latest leaders").getByRole("listitem").first();
  await expect(latest.getByRole("link")).toHaveAttribute("href", `/ledgers/${NEWEST - 1}`);
  await page.goto(`/ledgers/${NEWEST}`);
  const interval = widget(page, "Close interval");
  await expect(interval).toBeVisible();
  await expect(interval.locator('[data-slot="ledger-leader"]')).toHaveCount(0);
  await page.goto(`/ledgers/${NEWEST - 1}`);
  await expect(widget(page, "Close interval").locator('[data-slot="ledger-leader"]')).toContainText("Led by");
});

test("a ledger's page names the validator that led it and links to it", async ({ page }) => {
  await validators(page);
  await page.goto(`/ledgers/${NEWEST}`);
  const leader = widget(page, "Close interval").locator('[data-slot="ledger-leader"]');
  await expect(leader).toHaveText("Led by FT SCV 1");
  await expect(leader.getByRole("link", { name: "FT SCV 1", exact: true })).toHaveAttribute("href", `/validators?q=${FT1}`);
});

test("the network page's validators widget opens this page", async ({ page }) => {
  await validators(page);
  await page.goto("/network");
  const summary = widget(page, "Validators");
  await expect(summary).toContainText("30validators");
  await expect(summary).toContainText("10 organisations");
  await expect(summary).toContainText("Latest: FT SCV 1");
  await summary.getByRole("link", { name: "Open validators", exact: true }).click();
  await expect(page).toHaveURL(/\/validators$/);
  await expect(page.getByRole("heading", { level: 1, name: "Validators", exact: true })).toBeVisible();
});

test("the page's title and opening are in the server's response, and it is in the sitemap", async ({ request }) => {
  const html = await (await request.get("/validators")).text();
  expect(html).toContain("<title>Stellar validators — StellarChain</title>");
  expect(html).toMatch(/<h1[^>]*>Validators<\/h1>/);
  expect(html).toContain("Beyond the ledger headers");
  expect(await (await request.get("/sitemap.xml")).text()).toContain("/validators</loc>");
});
