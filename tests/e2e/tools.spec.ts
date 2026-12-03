import { test, expect, type Locator, type Page } from "@playwright/test";
import { Address, StrKey, encodeMuxedContractAddress } from "@stellar/stellar-sdk/base";
import { installScopedRowFixtures } from "./scoped-row-fixtures";

const unhandledReads = new WeakMap<Page, Set<string>>();

test.use({ serviceWorkers: "block" });
test.beforeEach(async ({ page, baseURL }) => {
  const origin = new URL(baseURL ?? "http://localhost:3000").origin;
  const unhandled = new Set<string>();
  unhandledReads.set(page, unhandled);
  // More specific fixtures register later and take precedence over this guard.
  await page.route(url => /^https?:$/.test(url.protocol) && (
    url.origin !== origin || /^\/api\/(?:directory|orion)(?:\/|$)/.test(url.pathname)
  ), route => {
    const url = new URL(route.request().url());
    unhandled.add(url.origin + url.pathname);
    return route.abort();
  });
  await installScopedRowFixtures(page);
});
test.afterEach(({ page }) => {
  expect([...unhandledReads.get(page)!], "Unmocked browser data requests").toEqual([]);
});

const ISSUER = "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN";
const SOURCE = "GDVEU3DD4KOFECV66VIHWEZOYX4ZKR3WV27L464SIIPOU2IUI3JCZA57";
// A payment of 12.5 USDC with the memo "hi", unsigned. Built for these tests; it was never submitted.
const ENVELOPE = "AAAAAgAAAADqSmxj4pxSCr71UHsTLsX5lUd2rr6+e5JCHuppFEbSLAAAAGQAAAAAAAAAfAAAAAEAAAAAAAAAAAAAAAAAAAAAAAAAAQAAAAJoaQAAAAAAAQAAAAAAAAABAAAAADuZETgO/piLoKiQDrHP5E82b32+lGvtB3JA9/Yk3xXFAAAAAVVTREMAAAAAO5kROA7+mIugqJAOsc/kTzZvfb6Ua+0HckD39iTfFcUAAAAAB3NZQAAAAAAAAAAA";
const ENVELOPE_HASH = "847222410bbd1bc59e4e3d6c969225a195366ac0969735c4899bd3cd577f6747";
const urlSafe = (value: string) => value.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

/**
 * A synthetic network for the ledger tool: ledgers 3 to `LATEST`, closing 5, 6
 * or 7 seconds apart. The tool's reads use this model. The shared fixtures
 * answer the shell and Directory reads.
 */
const FIRST = 3, LATEST = 50_000_100, GENESIS = Date.UTC(2015, 8, 30, 17, 15, 54);
const closedAt = (sequence: number) => GENESIS + (sequence - FIRST) * 5000 + Math.floor((sequence - FIRST) / 4) * 4000 + [0, 1000, 1000, 3000][(sequence - FIRST) % 4];
const iso = (ms: number) => new Date(ms).toISOString().replace(/\.\d{3}Z$/, "Z");
const utc = (ms: number) => new Date(ms).toISOString().replace("T", " ").replace(/\.\d{3}Z$/, " UTC");
async function network(page: Page) {
  const reads: number[] = [];
  await page.route(url => url.pathname === "/api/orion", route => route.fulfill({
    json: { history_latest_ledger: LATEST, history_latest_ledger_closed_at: iso(closedAt(LATEST)), history_elder_ledger: FIRST, current_protocol_version: 30 },
  }));
  await page.route(url => /^\/api\/orion\/ledgers\/\d+$/.test(url.pathname), route => {
    const sequence = Number(new URL(route.request().url()).pathname.split("/").pop());
    reads.push(sequence);
    if (sequence < FIRST) return route.fulfill({ status: 410, json: { title: "Data Before History" } });
    if (sequence > LATEST) return route.fulfill({ status: 404, json: { title: "Resource Missing" } });
    return route.fulfill({ json: { id: "f".repeat(64), paging_token: String(sequence), sequence, hash: "f".repeat(64), closed_at: iso(closedAt(sequence)), successful_transaction_count: 132, failed_transaction_count: 7, operation_count: 411, protocol_version: 19 } });
  });
  return reads;
}

/** The phone target rule the explorer holds every page to (see mobile-support.spec.ts). */
function targetFailures(page: Page) {
  return page.evaluate(() => {
    const selector = "a[href], button, input:not([type=hidden]), select, textarea, [role=button], [role=tab], [role=radio], [role=checkbox], [role=switch], [role=menuitem], [role=combobox], [tabindex='0']";
    const shown = (el: Element) => { const r = el.getBoundingClientRect(), s = getComputedStyle(el); return r.width > 0 && r.height > 0 && s.visibility !== "hidden" && !el.closest("[aria-hidden=true], .sr-only"); };
    const covered = (el: Element) => {
      const r = el.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
      if (x < 0 || y < 0 || x > innerWidth || y > innerHeight) return false;
      const top = document.elementFromPoint(x, y)?.closest("header, [data-slot='tab-bar']");
      return !!top && getComputedStyle(top).position !== "static" && !top.contains(el);
    };
    const targets = [...document.querySelectorAll(selector)].filter(el => shown(el) && !covered(el) && !(el.tagName === "A" && el.closest("p")))
      .filter(el => ![...document.querySelectorAll(selector)].some(other => other !== el && other.contains(el)))
      .map(el => ({ el, r: el.getBoundingClientRect() }));
    const small = (t: { r: DOMRect }) => t.r.width < 23.5 || t.r.height < 23.5;
    const centre = (r: DOMRect) => ({ x: r.left + r.width / 2, y: r.top + r.height / 2 });
    const gap = (p: { x: number; y: number }, r: DOMRect) => Math.hypot(Math.max(r.left - p.x, 0, p.x - r.right), Math.max(r.top - p.y, 0, p.y - r.bottom));
    return targets.filter(small).filter(t => targets.some(other => other !== t && (small(other)
      ? Math.hypot(centre(other.r).x - centre(t.r).x, centre(other.r).y - centre(t.r).y) < 24
      : gap(centre(t.r), other.r) < 12))).map(t => `${t.el.tagName.toLowerCase()} "${(t.el.getAttribute("aria-label") ?? t.el.textContent ?? "").trim().slice(0, 40)}" ${Math.round(t.r.width)}×${Math.round(t.r.height)}`);
  });
}

const xdrInput = (page: Page) => page.getByRole("textbox", { name: "Base64 XDR", exact: true });
const tree = (page: Page) => page.locator("[data-slot='xdr-tree']");
// The explorer's own alerts; Next's route announcer is an alert too.
const alerts = (scope: Page | Locator) => scope.locator("[data-slot='alert']");
/** Opens a tool and waits until it answers to input (server markup alone would drop typed text). */
async function open(page: Page, path: string) {
  await page.goto(path);
  await page.locator("[data-tool-ready]").waitFor();
}

test("muxed contract search and decoded XDR lead to the exact local address", async ({ page }) => {
  const contract = "CCW67TSZV3SSS2HXMBQ5JFGCKJNXKZM7UQUWUZPUTHXSTZLEO7SJMI75";
  const id = "18446744073709551615";
  const address = encodeMuxedContractAddress(contract, id);
  const href = `/tools?tool=address#q=${address}`;
  const input = page.getByRole("textbox", { name: "Address, hex id or asset" });
  await page.goto(`/search?q=${address}`);
  const match = page.getByRole("link", { name: "Inspect address", exact: true });
  await expect(match).toHaveAttribute("href", href);
  await match.click();
  await expect(input).toHaveValue(address);
  await expect(page.getByRole("link", { name: contract, exact: true })).toHaveAttribute("href", `/contracts/${contract}`);
  await expect(page.getByText(id, { exact: true })).toBeVisible();

  const encoded = new Address(address).toScVal().toXDR("base64");
  await open(page, `/tools#xdr=${urlSafe(encoded)}&type=ScVal`);
  await expect(tree(page).getByRole("link", { name: address, exact: true })).toHaveAttribute("href", href);
  await tree(page).getByRole("link", { name: address, exact: true }).click();
  await expect(input).toHaveValue(address);
  await input.fill(contract);
  await page.getByRole("textbox", { name: "Muxed id", exact: true }).fill(id);
  await expect(page.getByText(address, { exact: true })).toBeVisible();
});

test("the XDR decoder decodes in the browser, links what it finds and keeps the value out of every request", async ({ page }) => {
  const errors: string[] = [];
  const requests: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  page.on("request", request => requests.push(request.url() + " " + (request.postData() ?? "")));
  await open(page, "/tools");
  await expect(page.getByRole("heading", { level: 1, name: "Developer tools" })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Tools" }).getByRole("link", { name: "XDR decoder" })).toHaveAttribute("aria-current", "page");

  await xdrInput(page).fill(ENVELOPE);
  await expect(page.getByText("TransactionEnvelope · 192 bytes · type detected")).toBeVisible();
  // Exact values: a 64-bit amount is the string the ledger holds, not a rounded number.
  await expect(tree(page)).toContainText('amount: "125000000"');
  await expect(tree(page)).toContainText('seq_num: "124"');
  await expect(tree(page).getByRole("link", { name: SOURCE })).toHaveAttribute("href", `/accounts/${SOURCE}`);
  await expect(tree(page).getByRole("link", { name: "Open asset" })).toHaveAttribute("href", `/assets/USDC%3A${ISSUER}`);
  await expect(page.getByRole("link", { name: ENVELOPE_HASH })).toHaveAttribute("href", `/transactions/${ENVELOPE_HASH}`);
  await expect(page.getByText("The transaction is on the network only if it was submitted and accepted.")).toBeVisible();

  // The link carries the value after `#`, which no request includes.
  await expect.poll(() => new URL(page.url()).hash).toBe("#xdr=" + urlSafe(ENVELOPE));
  await page.getByRole("radiogroup", { name: "Result view" }).getByText("JSON", { exact: true }).click();
  await expect(page.getByLabel("Decoded JSON", { exact: true })).toContainText('"asset_code": "USDC"');
  // The page keeps live streams open, so it is never idle: give a stray request a moment to show up.
  await page.waitForTimeout(1500);
  for (const marker of [ENVELOPE.slice(0, 40), urlSafe(ENVELOPE).slice(40, 90), encodeURIComponent(ENVELOPE).slice(0, 40)])
    expect(requests.filter(entry => entry.includes(marker))).toEqual([]);
  expect(errors).toEqual([]);
});

test("a shared decoder link opens decoded, a wrong type and bad input are explained, and Clear empties the link", async ({ page }) => {
  await open(page, "/tools#xdr=" + urlSafe(ENVELOPE));
  await expect(page.getByText("TransactionEnvelope · 192 bytes · type detected")).toBeVisible();
  await expect(xdrInput(page)).toHaveValue(urlSafe(ENVELOPE));
  // Opening a link does not rewrite it.
  expect(new URL(page.url()).hash).toBe("#xdr=" + urlSafe(ENVELOPE));

  await page.getByRole("combobox", { name: "Type" }).click();
  await page.getByRole("option", { name: "Contract value (ScVal)" }).click();
  const alert = alerts(page).filter({ hasText: "Not decoded" });
  await expect(alert).toContainText("This does not decode as ScVal");
  // The link drops a value that no longer decodes; the field keeps it.
  await expect.poll(() => new URL(page.url()).hash).toBe("");
  await expect(xdrInput(page)).toHaveValue(urlSafe(ENVELOPE));

  await page.getByRole("button", { name: "Clear" }).click();
  await expect(xdrInput(page)).toHaveValue("");
  await expect(alert).toHaveCount(0);
  await xdrInput(page).fill("this is not base64!");
  await expect(alert).toContainText('This is not base64: it contains "!"');
  await expect(xdrInput(page)).toHaveAttribute("aria-invalid", "true");
  expect(new URL(page.url()).hash).toBe("");

  await page.getByRole("button", { name: "Contract value", exact: true }).click();
  await expect(page.getByText("ScVal · 72 bytes · type detected")).toBeVisible();
  await expect(tree(page)).toContainText('string: "a"');
});

test("the address converter shows every form of an identifier and builds a muxed address", async ({ page }) => {
  await open(page, "/tools?tool=address");
  const input = page.getByRole("textbox", { name: "Address, hex id or asset" });
  await input.fill(ISSUER);
  const result = page.getByRole("region", { name: "Conversion" });
  await expect(result.getByRole("heading", { name: "Account" })).toBeVisible();
  await expect(result).toContainText("3b9911380efe988ba0a8900eb1cfe44f366f7dbe946bed077240f7f624df15c5");
  await expect(result.getByRole("link", { name: ISSUER })).toHaveAttribute("href", `/accounts/${ISSUER}`);
  await page.getByRole("textbox", { name: "Muxed id" }).fill("18446744073709551615");
  await expect(result).toContainText("MA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4L7777777777776KKM");
  await expect.poll(() => new URL(page.url()).hash).toBe(`#q=${ISSUER}&id=18446744073709551615`);
  await page.getByRole("textbox", { name: "Muxed id" }).fill("18446744073709551616");
  await expect(result).toContainText("The id is a whole number from 0 to 18446744073709551615.");

  await input.fill(`USDC:${ISSUER}`);
  await expect(result.getByRole("heading", { name: "Classic asset" })).toBeVisible();
  await expect(result.getByRole("link", { name: "CCW67TSZV3SSS2HXMBQ5JFGCKJNXKZM7UQUWUZPUTHXSTZLEO7SJMI75" })).toHaveAttribute("href", "/contracts/CCW67TSZV3SSS2HXMBQ5JFGCKJNXKZM7UQUWUZPUTHXSTZLEO7SJMI75");
  await expect(result.getByRole("link", { name: `USDC:${ISSUER}` })).toHaveAttribute("href", `/assets/USDC%3A${ISSUER}`);

  await input.fill(ISSUER.slice(0, -1) + "M");
  await expect(alerts(page)).toContainText("The checksum does not match");
  await expect(result).toHaveCount(0);
  // An invalid value never reaches the link.
  expect(new URL(page.url()).hash).toBe("");
});

test("a secret key is refused: cleared from the field, absent from the link, the page and storage", async ({ page }) => {
  // Derived here from fixed bytes, so no seed is written in the repository.
  const seed = StrKey.encodeEd25519SecretSeed(new Uint8Array(32).fill(7));
  const requests: string[] = [];
  page.on("request", request => requests.push(request.url() + " " + (request.postData() ?? "")));
  await open(page, "/tools?tool=address");
  const input = page.getByRole("textbox", { name: "Address, hex id or asset" });
  await input.fill(seed);
  await expect(alerts(page)).toContainText("Secret key refused");
  await expect(alerts(page)).toContainText("never paste one into a website");
  await expect(input).toHaveValue("");
  expect(page.url()).not.toContain(seed);
  expect(await page.content()).not.toContain(seed);
  expect(await page.evaluate(() => JSON.stringify([{ ...localStorage }, { ...sessionStorage }]))).not.toContain(seed);
  expect(requests.filter(entry => entry.includes(seed))).toEqual([]);

  // A seed arriving in a shared link is dropped the same way.
  await page.goto("about:blank");
  await open(page, "/tools?tool=address#q=" + seed);
  await expect(alerts(page)).toContainText("Secret key refused");
  await expect(input).toHaveValue("");
  await expect.poll(() => page.url()).not.toContain(seed);
  expect(await page.content()).not.toContain(seed);
});

test("a ledger's close time is read from the network and shown exactly", async ({ page }) => {
  const reads = await network(page);
  await open(page, "/tools?tool=ledger");
  const input = page.getByRole("textbox", { name: "Ledger sequence" });
  await input.fill("50,000,000");
  await input.press("Enter");
  const card = page.locator("[data-slot='card']").filter({ hasText: "Ledger to time" });
  await expect(card.getByText(utc(closedAt(50_000_000)), { exact: true })).toBeVisible();
  await expect(card.getByText(String(closedAt(50_000_000) / 1000), { exact: true })).toBeVisible();
  await expect(card.getByText("132 successful, 7 failed")).toBeVisible();
  await expect(card.getByRole("link", { name: "50000000", exact: true })).toHaveAttribute("href", "/ledgers/50000000");
  expect(new URL(page.url()).hash).toBe("#ledger=50000000");
  expect(reads).toEqual([50_000_000]);

  // Before the source's history, and not closed yet: both are said plainly.
  await input.fill("2");
  await input.press("Enter");
  await expect(alerts(card)).toContainText("Ledger 2 is earlier than the history this source holds.");
  await input.fill(String(LATEST + 5));
  await input.press("Enter");
  await expect(alerts(card)).toContainText("was not found on Stellar Mainnet. It may not have closed yet.");
  await input.fill("abc");
  await page.getByRole("button", { name: "Look up" }).click();
  await expect(card.getByText("A ledger sequence is a whole number.")).toBeVisible();
});

test("the ledger at a time is found exactly within the read bound, and a future time is an estimate", async ({ page }) => {
  const reads = await network(page);
  const answer = 12_345_678;
  await open(page, "/tools?tool=ledger");
  const input = page.getByRole("textbox", { name: "Date and time" });
  const card = page.locator("[data-slot='card']").filter({ hasText: "Time to ledger" });
  await input.fill(iso(closedAt(answer) + 2000));
  await page.getByRole("button", { name: "Find ledger" }).click();
  const outcome = card.locator("[data-slot='tool-outcome']");
  await expect(outcome.getByText("Exact", { exact: true })).toBeVisible();
  await expect(outcome.getByRole("link", { name: String(answer), exact: true })).toHaveAttribute("href", `/ledgers/${answer}`);
  await expect(outcome.getByRole("link", { name: String(answer + 1), exact: true })).toBeVisible();
  await expect(outcome).toContainText(`${utc(closedAt(answer))}`);
  await expect(outcome).toContainText("2 seconds before the time entered.");
  expect(reads.length).toBeGreaterThan(0);
  expect(reads.length).toBeLessThanOrEqual(12);
  expect(reads.every(sequence => sequence >= FIRST && sequence < LATEST)).toBe(true);
  expect(new URL(page.url()).hash).toBe("#time=" + encodeURIComponent(iso(closedAt(answer) + 2000)));

  // Before the first ledger the source holds.
  await input.fill("2014-01-01");
  await input.press("Enter");
  await expect(outcome.getByText("Before the first ledger", { exact: true })).toBeVisible();
  await expect(outcome.getByRole("link", { name: String(FIRST), exact: true })).toBeVisible();

  // A time that has not come: the latest ledger, and an estimate that says it is one.
  await input.fill("2099-01-01 00:00");
  await input.press("Enter");
  await expect(outcome.getByText("In the future", { exact: true })).toBeVisible();
  await expect(outcome.getByRole("link", { name: String(LATEST), exact: true })).toBeVisible();
  await expect(outcome).toContainText("An estimate, not chain data");
  await expect(outcome.getByText(/^about \d+$/)).toBeVisible();

  await input.fill("2024-02-30");
  await input.press("Enter");
  await expect(card.getByText("This is not a real date or time")).toBeVisible();
});

test("the tools fit a phone: no sideways scroll and every target meets the 24px rule", async ({ page }) => {
  test.setTimeout(90000);
  await network(page);
  const views = [
    "/tools#xdr=" + urlSafe(ENVELOPE),
    `/tools?tool=address#q=${ISSUER}&id=42`,
    `/tools?tool=ledger#ledger=50000000&time=${iso(closedAt(12_345_678) + 2000)}`,
  ];
  for (const width of [320, 390]) {
    await page.setViewportSize({ width, height: 844 });
    for (const path of views) {
      await page.goto("about:blank");
      await open(page, path);
      await expect(page.locator("[data-slot='tool-result'], [data-slot='xdr-tree']").first()).toBeVisible();
      await page.evaluate(() => document.fonts.ready);
      expect(await page.evaluate(() => document.documentElement.scrollWidth), `${path} at ${width}px`).toBeLessThanOrEqual(width);
      expect(await targetFailures(page), `${path.slice(0, 40)} at ${width}px`).toEqual([]);
      // Inputs are 16px on a phone, so iOS does not zoom the page on focus.
      const sizes = await page.locator("main input:not(.sr-only), main textarea").evaluateAll(fields => fields.map(field => parseFloat(getComputedStyle(field).fontSize)));
      expect(Math.min(...sizes), `${path.slice(0, 40)} at ${width}px`).toBeGreaterThanOrEqual(16);
    }
  }
});

test("the tools work from the keyboard", async ({ page }) => {
  await network(page);
  await open(page, "/tools");
  await xdrInput(page).focus();
  await page.keyboard.insertText(ENVELOPE);
  await expect(tree(page)).toBeVisible();
  // A branch closes and opens with the keyboard, and says which state it is in.
  const branch = tree(page).getByRole("button", { name: /^operations:/ });
  await expect(branch).toHaveAttribute("aria-expanded", "true");
  await branch.focus();
  await page.keyboard.press("Enter");
  await expect(branch).toHaveAttribute("aria-expanded", "false");
  await expect(tree(page)).not.toContainText("destination:");
  await page.keyboard.press("Space");
  await expect(branch).toHaveAttribute("aria-expanded", "true");
  await expect(tree(page)).toContainText("destination:");

  const ledgerTime = page.getByRole("navigation", { name: "Tools", exact: true }).getByRole("link", { name: "Ledger time", exact: true });
  if (await ledgerTime.isVisible()) {
    await ledgerTime.press("Enter");
  } else {
    await page.getByRole("button", { name: "More tools", exact: true }).press("Enter");
    await page.getByRole("menuitem", { name: "Ledger time", exact: true }).press("Enter");
  }
  await expect(page).toHaveURL(/\/tools\?tool=ledger$/);
  const input = page.getByRole("textbox", { name: "Ledger sequence" });
  await input.focus();
  await page.keyboard.type("50000000");
  await page.keyboard.press("Enter");
  await expect(page.getByText(utc(closedAt(50_000_000)), { exact: true })).toBeVisible();
});

test("robots, the sitemap and share cards are served, and a card never draws an unvalidated id", async ({ request, page }) => {
  const robots = await request.get("/robots.txt");
  expect(robots.ok()).toBe(true);
  const rules = await robots.text();
  expect(rules).toContain("Allow: /");
  expect(rules).toContain("Disallow: /api/");
  expect(rules).toMatch(/Sitemap: https?:\/\/\S+\/sitemap\.xml/);

  const sitemap = await request.get("/sitemap.xml");
  expect(sitemap.headers()["content-type"]).toContain("xml");
  const locations = [...(await sitemap.text()).matchAll(/<loc>([^<]+)<\/loc>/g)].map(match => {
    const url = new URL(match[1]);
    return url.pathname + url.search;
  });
  for (const path of ["/", "/transactions", "/assets", "/contracts", "/markets", "/network", "/directory", "/tools", "/analytics/metrics", "/analytics/fees/distribution"]) expect(locations).toContain(path);
  // Record pages are unbounded and personal pages are not content.
  expect(locations.filter(path => /^\/(accounts|transactions|ledgers|contracts|assets|operations)\/./.test(path))).toEqual([]);
  expect(locations).not.toContain("/watchlist");
  expect(locations).not.toContain("/search");
  expect(new Set(locations).size).toBe(locations.length);

  const cards = ["/opengraph-image", `/accounts/${ISSUER}/opengraph-image`, `/assets/USDC%3A${ISSUER}/opengraph-image`, "/ledgers/65686271/opengraph-image", `/markets/XLM/USDC%3A${ISSUER}/opengraph-image`];
  const sizes: number[] = [];
  for (const path of cards) {
    const card = await request.get(path);
    expect(card.ok(), path).toBe(true);
    expect(card.headers()["content-type"], path).toBe("image/png");
    const body = await card.body();
    expect(body.subarray(1, 4).toString(), path).toBe("PNG");
    expect(body.readUInt32BE(16), path).toBe(1200);
    expect(body.readUInt32BE(20), path).toBe(630);
    sizes.push(body.length);
  }
  // Two ids that are not accounts get the same generic card: nothing of the id is drawn.
  const hostile = await Promise.all(["%3Cscript%3Ealert(1)%3C%2Fscript%3E", "BUY-NOW-AT-EXAMPLE-DOT-COM"].map(id => request.get(`/accounts/${id}/opengraph-image`).then(response => response.body())));
  expect(hostile[0].equals(hostile[1])).toBe(true);
  expect(hostile[0].length).not.toBe(sizes[1]);

  await page.route(`**/api/orion/accounts/${ISSUER}`, route => route.fulfill({ json: {
    account_id: ISSUER, sequence: "1", subentry_count: 0,
    last_modified_ledger: 65361580, last_modified_time: "2026-11-07T23:25:42Z",
    balances: [{ asset_type: "native", balance: "100.0000000" }],
    thresholds: { low_threshold: 1, med_threshold: 1, high_threshold: 1 },
    flags: {}, signers: [{ key: ISSUER, weight: 1, type: "ed25519_public_key" }],
    data: {}, num_sponsored: 0, num_sponsoring: 0,
  } }));
  await page.goto(`/accounts/${ISSUER}`);
  await expect(page.locator("link[rel=canonical]")).toHaveAttribute("href", new RegExp(`/accounts/${ISSUER}$`));
  await expect(page.locator("meta[property='og:image']")).toHaveAttribute("content", new RegExp(`/accounts/${ISSUER}/opengraph-image`));
  await expect(page.locator("meta[name='twitter:card']")).toHaveAttribute("content", "summary_large_image");
  const breadcrumb = page.getByRole("navigation", { name: "Breadcrumb" }).locator('[itemtype="https://schema.org/BreadcrumbList"]');
  const steps = breadcrumb.locator('[itemprop="itemListElement"]');
  await expect(steps).toHaveCount(2);
  await expect(steps.first().locator('[itemprop="item"]')).toHaveAttribute("href", "/accounts");
  await expect(steps.last().locator('[itemprop="position"]')).toHaveAttribute("content", "2");
  await page.goto("/tools?tool=address");
  await expect(page.locator("link[rel=canonical]")).toHaveAttribute("href", /\/tools$/);
  await expect(page.locator("meta[name='description']")).toHaveAttribute("content", /Decode Stellar XDR/);
});

test("crawler HTML includes canonical analytics metadata, branded cards and site identity", async ({ request }) => {
  const headers = { "user-agent": "Twitterbot/1.0" };
  const routes = [
    ["/", "/", "/opengraph-image"],
    ["/analytics", "/analytics", "/share-image/analytics"],
    ["/analytics?section=prices&metric=ledgers/history-size&price_quote=BTC", "/analytics?section=prices", "/share-image/analytics-prices"],
    ["/analytics?metric=fees/distribution", "/analytics/fees/distribution", "/share-image/analytics-fees-distribution"],
    ["/analytics/transactions/types?taxonomy=single-operation-type-v1", "/analytics/transactions/operation-types", "/share-image/analytics-transactions-operation-types"],
    ["/assets?limit=5", "/assets", "/share-image/assets"],
    ["/assets/XLM", "/assets/XLM", "/assets/XLM/opengraph-image"],
    [`/assets/USDC%3A${ISSUER}/holders`, `/assets/USDC%3A${ISSUER}/holders`, `/assets/USDC%3A${ISSUER}/opengraph-image`],
    [`/accounts/${ISSUER}`, `/accounts/${ISSUER}`, `/accounts/${ISSUER}/opengraph-image`],
    ["/ledgers/65686271", "/ledgers/65686271", "/ledgers/65686271/opengraph-image"],
  ];
  for (const [path, canonicalPath, cardPath] of routes) {
    const response = await request.get(path, { headers });
    expect(response.ok(), path).toBe(true);
    const html = await response.text();
    const head = html.split("</head>")[0];
    expect(head, path).not.toMatch(/name="robots" content="[^"]*noindex/);
    const canonical = head.match(/<link rel="canonical" href="([^"]+)"/)?.[1];
    expect(canonical, path).toBeTruthy();
    const canonicalUrl = new URL(canonical!);
    expect(canonicalUrl.pathname + canonicalUrl.search, path).toBe(canonicalPath);
    expect(head, path).toContain(`property="og:url" content="${canonical}"`);
    const image = head.match(/<meta property="og:image" content="([^"]+)"/)?.[1];
    expect(image, path).toBeTruthy();
    expect(new URL(image!).pathname, path).toBe(cardPath);
    expect(head, path).toContain(`name="twitter:image" content="${image}"`);
    if (path === "/") {
      const script = html.match(/<script type="application\/ld\+json">([^<]+)<\/script>/)?.[1];
      expect(script).toBeTruthy();
      const website = JSON.parse(script!);
      expect(website).toMatchObject({ "@type": "WebSite", name: "StellarChain" });
      expect(new URL(website.url).href).toBe(canonicalUrl.href);
    }
    const card = await request.get(cardPath, { headers });
    expect(card.headers()["content-type"], cardPath).toBe("image/png");
    const imageBytes = await card.body();
    expect([imageBytes.readUInt32BE(16), imageBytes.readUInt32BE(20)], cardPath).toEqual([1200, 630]);
  }
  const privatePage = await request.get("/search?q=should-not-appear-in-metadata", { headers });
  const privateHead = (await privatePage.text()).split("</head>")[0];
  expect(privateHead).toContain('name="robots" content="noindex, follow"');
  expect(privateHead).not.toContain("should-not-appear-in-metadata");
  expect((await request.get("/share-image/not-a-section", { headers })).status()).toBe(404);
});
