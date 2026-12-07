import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { BROWSER_READS_COOKIE } from "../../src/lib/finalized-record";
import { IS_MAINNET } from "../../src/lib/orion-origin.mjs";

test.skip(!IS_MAINNET, "A page arrives with its record only on Mainnet: a sandbox read is bound to its reader's history.");
// These pages are asked for as a visitor asks for them: without the journeys' cookie, and in a
// browser whose language and clock are not the server's.
test.use({ storageState: { cookies: [], origins: [] }, locale: "de-DE", timezoneId: "Pacific/Auckland" });

// The server of this run answers these closed records from tests/fixtures/wire, as Orion did.
const recorded = (file: string) => JSON.parse(readFileSync(join(process.cwd(), "tests/fixtures/wire", file), "utf8")) as { hash: string };
const payment = recorded("transaction-payment.json");
const failed = recorded("transaction-failed.json");
const contractCall = recorded("transaction-invoke-contract.json");
const ledger = "/ledgers/65874302";
const text = (html: string) => html.replace(/<script[\s\S]*?<\/script>/g, " ").replace(/<style[\s\S]*?<\/style>/g, " ").replace(/<[^>]+>/g, " ");
const hydrationError = /hydrat|did not match|Minified React error #(?:418|419|421|422|423|425)/i;

/** Opens the page and watches what the browser reads from the relay and what React reports. */
async function open(page: Page, path: string) {
  const reads: string[] = [], errors: string[] = [];
  page.on("request", request => {
    const url = new URL(request.url());
    if (url.pathname.startsWith("/api/orion/")) reads.push(url.pathname.slice("/api/orion".length));
  });
  page.on("console", message => { if (message.type() === "error") errors.push(message.text()); });
  page.on("pageerror", error => errors.push(String(error)));
  await page.goto(path);
  return { reads, hydration: () => errors.filter(error => hydrationError.test(error)) };
}

test("a closed transaction is in the HTML of its page, before any script runs", async ({ request }) => {
  const response = await request.get(`/transactions/${payment.hash}`);
  expect(response.status()).toBe(200);
  const shown = text(await response.text());
  // Recorded: ledger 65874313, closed 2026-12-07T16:05:22Z, charged 500 stroops, successful.
  expect(shown).toContain("65,874,313");
  expect(shown).toContain("16:05:22");
  expect(shown).toContain("0.0000500");
  expect(shown).toContain("Successful");
});

test("a failed transaction arrives as failed", async ({ request }) => {
  const shown = text(await (await request.get(`/transactions/${failed.hash}`)).text());
  expect(shown).toContain("65,874,313");
  expect(shown).toContain("Failed");
  expect(shown).not.toContain("Successful");
});

test("a closed ledger is in the HTML of its page", async ({ request }) => {
  const shown = text(await (await request.get(ledger)).text());
  // Recorded: closed 2026-12-07T16:04:27Z with 528 operations.
  expect(shown).toContain("16:04:27");
  expect(shown).toContain("528");
});

// What the server cannot know about its reader must not change what the first render says.
const readers = [
  { name: "who prefers reduced motion", reducedMotion: "reduce", colorScheme: "light" },
  { name: "with full motion and a dark scheme", reducedMotion: "no-preference", colorScheme: "dark" },
] as const;
const pages = [
  { name: "a payment", path: `/transactions/${payment.hash}`, fact: "65,874,313", next: `/transactions/${payment.hash}/operations` },
  { name: "a failed transaction", path: `/transactions/${failed.hash}`, fact: "65,874,313", next: `/transactions/${failed.hash}/operations` },
  { name: "a contract call", path: `/transactions/${contractCall.hash}`, fact: "Successful", next: `/transactions/${contractCall.hash}/operations` },
  { name: "a ledger", path: ledger, fact: "16:04:27", next: `${ledger}/transactions` },
];
for (const reader of readers) test.describe(`a reader ${reader.name}`, () => {
  test.use({ contextOptions: { reducedMotion: reader.reducedMotion }, colorScheme: reader.colorScheme });
  for (const record of pages) {
    test(`the browser takes ${record.name} over as it arrived and does not read it again`, async ({ page }) => {
      const { reads, hydration } = await open(page, record.path);
      const main = page.getByRole("main");
      await expect(main).toContainText(record.fact);
      // What hangs from the record is the browser's to read: once that read has started, the page is the browser's.
      await expect.poll(() => reads.includes(record.next)).toBe(true);
      expect(hydration()).toEqual([]);
      expect(reads.filter(read => read === record.path)).toEqual([]);
      // The fact is written one way for every reader, whatever their language and clock.
      await expect(main).toContainText(record.fact);
      await expect(page.getByRole("status", { name: /^Loading (transaction|ledger)/ })).toHaveCount(0);
    });
  }
});

test("a record the server cannot read is left to the browser, which reads it", async ({ page, request }) => {
  const unknown = "ab".repeat(32);
  const shown = text(await (await request.get(`/transactions/${unknown}`)).text());
  expect(shown).not.toContain("Successful");
  expect(shown).not.toContain("Failed");
  const { reads } = await open(page, `/transactions/${unknown}`);
  await expect.poll(() => reads.filter(read => read === `/transactions/${unknown}`).length).toBeGreaterThan(0);
});

test("a journey's cookie keeps the record out of the page, so its own fixture is what the page shows", async ({ request, page, context, baseURL }) => {
  const cookie = `${BROWSER_READS_COOKIE.name}=${BROWSER_READS_COOKIE.value}`;
  const shown = text(await (await request.get(`/transactions/${payment.hash}`, { headers: { cookie } })).text());
  expect(shown).not.toContain("65,874,313");
  expect(shown).not.toContain("Successful");

  await context.addCookies([{ ...BROWSER_READS_COOKIE, url: baseURL! }]);
  const { reads } = await open(page, `/transactions/${payment.hash}`);
  await expect.poll(() => reads.filter(read => read === `/transactions/${payment.hash}`).length).toBeGreaterThan(0);
});
