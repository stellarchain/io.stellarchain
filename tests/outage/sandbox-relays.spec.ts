import { expect, test } from "@playwright/test";
import { Asset } from "@stellar/stellar-sdk/base";
import { ORION_EPOCH_HEADER, ORION_EPOCH_PATH } from "../../src/lib/network-epoch";
import { EXPLORER_NETWORK, EXPLORER_SITES, IS_MAINNET } from "../../src/lib/orion-origin.mjs";

const fixtureFederationAccount = "GDSRO6H2YM6MC6ZO7KORPJXSTUMBMT3E7MZ66CFVNMUAULFG6G2OP32I";

test.skip(IS_MAINNET, "This production smoke check requires a sandbox Explorer build.");

test("the sandbox production routes require retained history and admit scoped Orion evidence", async ({ request }) => {
  const epochResponse = await request.get(ORION_EPOCH_PATH);
  expect(epochResponse.status()).toBe(200);
  expect(epochResponse.headers()["cache-control"]).toBe("no-store");
  const { epoch } = await epochResponse.json();
  expect(epoch).toMatch(/^128\.[a-f0-9]{64}$/);

  const headers = { [ORION_EPOCH_HEADER]: epoch };
  const wrong = { [ORION_EPOCH_HEADER]: `127.${"0".repeat(64)}` };
  const federation = "/api/federation?" + new URLSearchParams({ type: "name", q: "treasury*payments.example" });
  const contractId = Asset.native().contractId(EXPLORER_NETWORK.networkPassphrase);
  const data = { asset: "XLM", contractId, function: "decimals" };
  expect((await request.get(federation)).status()).toBe(409);
  expect((await request.post("/api/contracts/read", { headers: wrong, data })).status()).toBe(409);
  expect((await request.post("/api/contracts/read", { headers, data: { ...data, function: "transfer" } })).status()).toBe(400);

  const [root, resolved, getter, directory] = await Promise.all([
    request.get("/api/horizon", { headers }),
    request.get(federation, { headers }),
    request.post("/api/contracts/read", { headers, data }),
    request.get("/api/directory"),
  ]);
  expect(root.status()).toBe(200);
  expect(await root.json()).toMatchObject({ network_passphrase: EXPLORER_NETWORK.networkPassphrase, history_elder_ledger: 128 });
  expect(resolved.status()).toBe(200);
  expect(resolved.headers()["cache-control"]).toBe("no-store");
  expect(await resolved.json()).toMatchObject({ network: EXPLORER_NETWORK.id, account_id: fixtureFederationAccount, memo_type: "id", memo: "001" });
  expect(getter.status()).toBe(200);
  expect(getter.headers()["cache-control"]).toBe("no-store");
  expect(await getter.json()).toMatchObject({ contractId, function: "decimals", status: "succeeded", valueType: "u32", value: "7" });
  expect(directory.status()).toBe(404);
  expect((await request.get("http://playwright-outage.invalid/")).status()).toBe(503);
});

test("selecting another deployment preserves the route without sharing browser state", async ({ page, baseURL }) => {
  const target = EXPLORER_SITES.mainnet;
  if (!target || !baseURL) throw new Error("Configure the sandbox and Mainnet origins for this check.");
  expect(EXPLORER_SITES[EXPLORER_NETWORK.id]).toBe(new URL(baseURL).origin);
  expect(new URL(target).origin).not.toBe(new URL(baseURL).origin);

  const path = "/search?q=XLM#search-result";
  const marker = "test-active-network";
  await page.route(`${target}/**`, route => route.fulfill({ contentType: "text/html", body: "<!doctype html><title>Isolated destination</title>" }));
  await page.goto(path);
  await page.evaluate(([key, value]) => localStorage.setItem(key, value), [marker, EXPLORER_NETWORK.id]);
  await page.getByRole("button", { name: `Network: Stellar ${EXPLORER_NETWORK.label}`, exact: true }).click();
  await page.getByRole("menuitemradio", { name: /^Mainnet/ }).click();
  await expect(page).toHaveURL(target + path);
  await expect(page).toHaveTitle("Isolated destination");
  expect(await page.evaluate(key => localStorage.getItem(key), marker)).toBeNull();
  await page.goBack();
  await expect(page).toHaveURL(new URL(path, baseURL).href);
  expect(await page.evaluate(key => localStorage.getItem(key), marker)).toBe(EXPLORER_NETWORK.id);
});
