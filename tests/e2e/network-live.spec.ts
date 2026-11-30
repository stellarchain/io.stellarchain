import { expect, test } from "@playwright/test";
import { ORION_EPOCH_HEADER, ORION_EPOCH_PATH } from "../../src/lib/network-epoch";
import { EXPLORER_NETWORK, IS_MAINNET } from "../../src/lib/orion-origin.mjs";

test("@live verifies the deployment identity against Orion", async ({ request }) => {
  const probe = await request.get(ORION_EPOCH_PATH);
  expect(probe.status()).toBe(IS_MAINNET ? 404 : 200);
  let headers: Record<string, string> | undefined;
  if (!IS_MAINNET) {
    const body = await probe.json();
    expect(body.epoch).toMatch(/^[1-9]\d*\.[a-f0-9]{64}$/);
    headers = { [ORION_EPOCH_HEADER]: body.epoch };
  }

  const root = await request.get("/api/horizon", { headers });
  expect(root.status()).toBe(200);
  const record = await root.json();
  expect(record.network_passphrase).toBe(EXPLORER_NETWORK.networkPassphrase);
  expect(Number.isSafeInteger(record.history_elder_ledger)).toBe(true);
  expect(Number.isSafeInteger(record.history_latest_ledger)).toBe(true);
  expect(record.history_elder_ledger).toBeGreaterThan(0);
  expect(record.history_latest_ledger).toBeGreaterThanOrEqual(record.history_elder_ledger);
});
