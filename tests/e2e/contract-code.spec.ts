import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import { contractArtifactMatchesPath } from "../../src/lib/contract-artifact-evidence";
import { EXPLORER_NETWORK, ORION_ORIGIN } from "../../src/lib/orion-origin.mjs";
import { installScopedRowFixtures } from "./scoped-row-fixtures";

const ID = "CBGSBKYMYO6OMGHQXXNOBRGVUDFUDVC2XLC3SXON5R2SNXILR7XCKKY3";
const HASH = "93a44bbb96c751218e4c00d479e4c14358122a389acca16205b1e4d0dc5f9476";
const BASE64 = "AGFzbQEAAAA=";
const REPO = "https://github.com/example/contract";
const COMMIT = "a".repeat(40);
const SOURCE_DIGEST = "b".repeat(64);

async function serveCode(page: Page, summaryHash = HASH) {
  const path = `/api/horizon/contracts/${ID}`;
  const contract = { contract_id: ID, executable_type: "wasm", wasm_hash: summaryHash, wasm_size_bytes: 8 };
  await page.route((url) => url.pathname === path, (route) => route.fulfill({ json: contract }));
  await page.route((url) => url.pathname === path + "/code", (route) => route.fulfill({
    json: { ...contract, wasm_hash: HASH, wasm_base64: BASE64 },
  }));
  await page.route((url) => url.pathname === path + "/source", (route) => route.fulfill({
    json: {
      contract_id: ID,
      status: "published",
      wasm_hash: HASH,
      files: [{ path: "src/lib.rs", content: "pub fn example() {}" }],
      repository: REPO,
      commit: COMMIT,
      verification: {
        status: "exact",
        wasm_hash: HASH,
        compiler: "rustc 1.93.0",
        reproducible: true,
        verified_at: "2026-11-29T10:00:00Z",
        source_digest: SOURCE_DIGEST,
      },
    },
  }));
}

async function openSource(page: Page) {
  const tab = page.getByRole("tab", { name: "Source code", exact: true });
  const more = page.getByRole("button", { name: "More contract code artifact" });
  await expect(tab.or(more).first()).toBeVisible();
  if (await tab.isVisible()) {
    await tab.click();
  } else {
    await more.click();
    await page.getByRole("menuitem", { name: "Source code", exact: true }).click();
  }
}

test.beforeEach(async ({ page }) => {
  await installScopedRowFixtures(page);
});

test("contract code downloads the exact checked WASM and shows the bound source evidence", async ({ page }) => {
  await serveCode(page);
  await page.goto(`/contracts/${ID}/code?artifact=wasm`, { waitUntil: "domcontentloaded" });
  await expect(page.getByText("Deployed WASM SHA-256", { exact: true })).toBeVisible();
  const button = page.getByRole("button", { name: "Download WASM", exact: true });
  await button.focus();
  await expect(button).toBeFocused();
  const download = page.waitForEvent("download");
  await button.press("Enter");
  const artifact = await download;
  expect(artifact.suggestedFilename()).toBe(`${HASH}.wasm`);
  expect(await readFile(await artifact.path())).toEqual(Buffer.from(BASE64, "base64"));

  await openSource(page);
  await expect(page.getByText("Reproducible build match · Orion", { exact: true })).toBeVisible();
  await expect(page.getByText(SOURCE_DIGEST, { exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "Source repository" })).toHaveAttribute("href", REPO);
  await expect(page.getByRole("link", { name: COMMIT })).toHaveAttribute("href", REPO + "/commit/" + COMMIT);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
});

test("conflicting code identity suppresses downloads and bound source claims", async ({ page }) => {
  await serveCode(page, "0".repeat(64));
  await page.goto(`/contracts/${ID}/code?artifact=wasm`, { waitUntil: "domcontentloaded" });
  await expect(page.getByText(/summary and deployed artifact have different hashes/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Download WASM" })).toHaveCount(0);
  await openSource(page);
  await expect(page.getByText("Published · match unconfirmed", { exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "Source repository" })).toHaveCount(0);
  await expect(page.getByText(SOURCE_DIGEST, { exact: true })).toHaveCount(0);
});

test("code evidence scopes matching deployments and links one recorded transaction observation", async ({ page }) => {
  await serveCode(page);
  const other = "CCPGFQUTSEHDIQODRE3GJDNE64A35HZ32L7LPDN7GXOCIYNBJSMS6V6B";
  const network = EXPLORER_NETWORK.id === "mainnet" ? "pubnet" : EXPLORER_NETWORK.id;
  const tx = JSON.parse(await readFile("tests/fixtures/transaction-work-fee-bump.json", "utf8"));
  let reads = 0;
  await page.route(url => url.pathname === "/api/horizon/contracts" && url.searchParams.has("wasm_hash"), route => {
    expect(new URL(route.request().url()).search).toBe(new URL(contractArtifactMatchesPath(HASH), "https://example.invalid").search);
    reads++;
    return route.fulfill({ json: {
      network, definition_version: "contract-analytics-v1", has_more: true,
      snapshot: { id: "example-65361587", through_ledger: "65361587", closed_at: "2026-11-29T10:00:00Z" },
      _links: { self: { href: ORION_ORIGIN + contractArtifactMatchesPath(HASH) + "&cursor=" } },
      _embedded: { records: [{ contract_id: other, id: other, paging_token: other, executable_type: "wasm", wasm_hash: reads === 1 ? "0".repeat(64) : HASH, archived: true }] },
    } });
  });
  await page.route(url => url.pathname === `/api/horizon/transactions/${tx.hash}`, route => route.fulfill({ json: { ...tx, result_meta_xdr: undefined } }));
  await page.route(url => url.pathname === `/api/transaction-meta/${tx.hash}`, route => route.fulfill({ json: {
    status: "SUCCESS", txHash: tx.hash, ledger: tx.ledger, createdAt: String(Date.parse(tx.created_at) / 1000),
    applicationOrder: Number((BigInt(tx.paging_token) % (BigInt(1) << BigInt(32))) >> BigInt(12)),
    envelopeXdr: tx.envelope_xdr, resultXdr: tx.result_xdr, resultMetaXdr: tx.result_meta_xdr,
  } }));
  await page.goto(`/contracts/${ID}/code?artifact=evidence`);
  const find = page.getByRole("button", { name: "Find deployments" });
  await expect(find).toBeVisible();
  expect(reads).toBe(0);
  await find.click();
  await expect(page.getByText("Orion did not return valid evidence for matching WASM deployments.")).toBeVisible();
  await page.getByRole("button", { name: "Refresh matches" }).click();
  await expect(page.getByRole("link", { name: `Verify both byte sets with ${other}` })).toHaveAttribute("href", `/contracts/${ID}/compare?with=${other}`);
  await expect(page.getByText("Archived", { exact: true })).toBeVisible();
  await expect(page.getByText("The catalog has more results.", { exact: false })).toBeVisible();

  const input = page.getByRole("textbox", { name: "Transaction hash" });
  await input.fill(tx.hash);
  await input.press("Enter");
  await expect(page).toHaveURL(new RegExp(`artifact_tx=${tx.hash}$`));
  await expect(page.getByText("Metadata from Orion’s retained RPC history.", { exact: false })).toBeVisible();
  await expect(page.getByText("No executable change for this contract appears in the returned transaction metadata.")).toBeVisible();
  await expect(page.getByRole("link", { name: "Open recorded transaction" })).toHaveAttribute("href", `/transactions/${tx.hash}#execution`);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
});

test("decompiler startup failure keeps the deployed artifact available", async ({ page }) => {
  await serveCode(page);
  await page.addInitScript(() => {
    Object.defineProperty(crypto, "randomUUID", { value: undefined });
  });
  await page.goto(`/contracts/${ID}/code`);
  await expect(page.getByText("Decompilation unavailable", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Inspect WASM", exact: true }).click();
  await expect(page.getByRole("button", { name: "Download WASM", exact: true })).toBeVisible();
});

test("stopping decompilation leaves a fresh worker available for retry", async ({ page }) => {
  await serveCode(page);
  await page.route(url => url.pathname === "/decompiler/worker.js", route => route.fulfill({
    contentType: "text/javascript",
    body: `self.onmessage = ({ data: { runId, force } }) => {
      self.postMessage(force
        ? { runId, type: "error", error: "Retry reached the new worker." }
        : { runId, type: "progress", stage: 1, completed: 0, total: 0 });
    };`,
  }));
  await page.goto(`/contracts/${ID}/code`);
  const running = page.getByRole("region", { name: "Live contract decompilation" });
  await expect(running.getByText("Read WASM…", { exact: true })).toBeVisible();
  await running.getByRole("button", { name: "Stop", exact: true }).click();
  await expect(page.getByText("Decompilation stopped", { exact: true })).toBeVisible();
  await expect(running).toHaveCount(0);
  await page.getByRole("button", { name: "Start again", exact: true }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Retry reached the new worker." })).toBeVisible();
});
