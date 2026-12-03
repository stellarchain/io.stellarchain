import { expect, test, type Page } from "@playwright/test";
import { installScopedRowFixtures } from "./scoped-row-fixtures";
import { amount, hash, issuer, ledger, muxed, muxedId, operation, payer, tx } from "../fixtures/payment-receipt";
import { verifyEvidenceBundle } from "../../src/lib/evidence-bundle.mjs";
import { IS_MAINNET } from "../../src/lib/orion-origin.mjs";

const isReceiptParent = (url: URL) =>
  url.pathname === `/api/orion/transactions/${tx.hash}` && url.search === "?operation_parent=1";

async function fixture(page: Page, successful = true) {
  await installScopedRowFixtures(page);
  await page.route(`**/api/orion/operations/${operation.id}`, route => route.fulfill({ json: { ...operation, transaction_successful: successful } }));
  await page.route(isReceiptParent, route => route.fulfill({ json: { ...tx, successful } }));
}

const base = `/operations/${operation.id}`;

test("opens a ledger-bound payment receipt and exports exact evidence", async ({ page }) => {
  await fixture(page);
  await page.addInitScript(() => {
    let copied = "";
    Object.defineProperty(navigator, "clipboard", { value: {
      writeText: (value: string) => { copied = value; return Promise.resolve(); },
      readText: () => Promise.resolve(copied),
    } });
  });
  await page.goto(base);
  const trigger = page.getByRole("tab", { name: "Payment receipt", exact: true });
  await expect(page.getByRole("tablist", { name: "Operation sections" })).toBeVisible();
  if (await trigger.isVisible()) await trigger.press("Enter");
  else {
    await page.getByRole("button", { name: "More operation sections" }).click();
    await page.getByRole("menuitem", { name: "Payment receipt", exact: true }).press("Enter");
  }
  await expect(page).toHaveURL(new RegExp(`${base}\\?tab=receipt$`));
  const receipt = page.getByRole("tabpanel", { name: "Payment receipt" });
  await expect(receipt.getByText("Committed", { exact: true })).toBeVisible();
  await expect(receipt.getByText(`${amount} USDZ`, { exact: true })).toBeVisible();
  for (const value of [payer, muxed, issuer, muxedId]) await expect(receipt.getByText(value, { exact: true })).toBeVisible();
  await receipt.getByRole("button", { name: "Copy receipt link", exact: true }).click();
  await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toContain(`${base}?tab=receipt&receipt_for=${hash}`);
  const [download] = await Promise.all([page.waitForEvent("download"), receipt.getByRole("button", { name: "Download evidence", exact: true }).click()]);
  const stream = await download.createReadStream();
  const chunks = [];
  for await (const chunk of stream) chunks.push(chunk);
  const bundle = await verifyEvidenceBundle(Buffer.concat(chunks).toString("utf8"));
  expect(bundle.payload.subject).toBe(operation.id);
  expect(bundle.payload.sections[0].data).toMatchObject({ transactionHash: hash, ledger, movements: [{ amount, to: muxed, asset: `USDZ:${issuer}` }], attempted: [] });
  await page.goto(`${base}?tab=receipt&receipt_for=${"0".repeat(64)}`);
  await expect(page.getByText("This operation belongs to a different transaction than the linked receipt.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Download evidence", exact: true })).toHaveCount(0);
});

test("a historical quote keeps its observation time and estimate units in the receipt", async ({ page }) => {
  test.skip(!IS_MAINNET, "Fiat history has Mainnet coverage.");
  await fixture(page);
  await page.route(`**/api/orion/operations/${operation.id}`, route => route.fulfill({ json: {
    ...operation, amount: "20.0000000", asset_type: "native", asset_code: undefined, asset_issuer: undefined,
  } }));
  await page.route(isReceiptParent, route => route.fulfill({ json: { ...tx, envelope_xdr: undefined } }));
  const timestamp = "2026-11-30T12:30:00Z", time_close = "2026-11-30T12:44:59Z";
  await page.route("**/api/orion/prices/cex/candles?*", route => route.fulfill({ json: {
    asset: { stellar_asset: "native", symbol: "XLM" }, sync: { stale: false },
    quote: { usd: { price: 0.125, last_updated_at: timestamp }, btc: { price: 0.000002, last_updated_at: timestamp } },
    _embedded: { records: [{ timestamp, unix_ts: Date.parse(timestamp) / 1000, time_close, interval: "15m", quote: "USD", open: 0.125, high: 0.125, low: 0.125, close: 0.125 }] },
    coverage: { from: timestamp, through: time_close, complete: true, interval: "15m", quote: "USD" },
  } }));
  await page.goto(`${base}?tab=receipt`);
  const receipt = page.getByRole("tabpanel", { name: "Payment receipt" });
  await expect(receipt.getByText("$2.50", { exact: true })).toBeVisible();
  await expect(receipt.getByText(/Orion CEX XLM candle open/)).toBeVisible();
  const [download] = await Promise.all([page.waitForEvent("download"), receipt.getByRole("button", { name: "Download evidence", exact: true }).click()]);
  const stream = await download.createReadStream();
  const chunks = [];
  for await (const chunk of stream) chunks.push(chunk);
  const { payload } = await verifyEvidenceBundle(Buffer.concat(chunks).toString("utf8"));
  expect(payload.sections.find(section => section.name === "Historical reference")?.data).toMatchObject({
    amount: "20.0000000", asset: "XLM", currency: "USD", estimatedValueUnits: "2500000000000000000", valueScale: 18,
    priceBasis: { observedAt: timestamp, price: "0.125" },
  });
});

test("keeps failed attempts apart from committed movements", async ({ page }) => {
  await fixture(page, false);
  await page.goto(`${base}?tab=receipt&receipt_for=${tx.hash}`);
  const receipt = page.getByRole("tabpanel", { name: "Payment receipt" });
  await expect(receipt.getByText("Failed · movements rolled back", { exact: true })).toBeVisible();
  await expect(receipt.getByText("Reported payment attempts", { exact: true })).toBeVisible();
  await expect(receipt.getByText("Recorded movements", { exact: true })).toHaveCount(0);
  await expect(receipt.getByText(`${amount} USDZ`, { exact: true })).toBeVisible();
});
