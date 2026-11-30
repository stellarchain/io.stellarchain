import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { test } from "node:test";
import { Networks } from "@stellar/stellar-sdk/base";
import { EXPLORER_NETWORKS, explorerNetwork } from "../src/lib/orion-origin.mjs";

const registry = new URL("../src/lib/orion-origin.mjs", import.meta.url).href;
const expectedIds = ["mainnet", "testnet", "futurenet"] as const;
const browserOrigins = {
  NEXT_PUBLIC_EXPLORER_MAINNET_URL: "http://127.0.0.1:3000",
  NEXT_PUBLIC_EXPLORER_TESTNET_URL: "http://127.0.0.1:3002",
  NEXT_PUBLIC_EXPLORER_FUTURENET_URL: "https://future.example.test",
};

function isolatedConfig(env: Partial<Record<keyof typeof browserOrigins | "NEXT_PUBLIC_EXPLORER_NETWORK", string>>, expression: string) {
  return execFileSync(process.execPath, ["--input-type=module", "-e", `
    try {
      const config = await import(${JSON.stringify(registry)});
      console.log(JSON.stringify(${expression}));
    } catch (error) {
      console.log(JSON.stringify(error.message));
    }
  `], { encoding: "utf8", env: { ...process.env, ...browserOrigins, ...env } }).trim();
}

test("each deployment selects one fixed Orion origin and the exact SDK passphrase", () => {
  assert.equal(explorerNetwork().id, "mainnet");
  assert.deepEqual(Object.values(EXPLORER_NETWORKS).map(network => network.networkPassphrase), [
    Networks.PUBLIC, Networks.TESTNET, Networks.FUTURENET,
  ]);
  for (const network of expectedIds) {
    const result = isolatedConfig({ NEXT_PUBLIC_EXPLORER_NETWORK: network }, "[config.EXPLORER_NETWORK.id, config.ORION_ORIGIN, config.IS_MAINNET]");
    assert.deepEqual(JSON.parse(result), [network, EXPLORER_NETWORKS[network].origin, network === "mainnet"]);
  }
  assert.equal(JSON.parse(isolatedConfig({ NEXT_PUBLIC_EXPLORER_NETWORK: "devnet" }, "config.ORION_ORIGIN")), "Unknown Explorer network.");
});

test("the selector retains the record and view on the configured destination origin", () => {
  const result = isolatedConfig({}, `[
    config.explorerNetworkLink("testnet", "http://127.0.0.1:3000/accounts/GABC?tab=activity#value"),
    config.explorerNetworkLink("futurenet", "http://127.0.0.1:3002//other.test/path?tab=code"),
  ]`);
  assert.deepEqual(JSON.parse(result), [
    "http://127.0.0.1:3002/accounts/GABC?tab=activity#value",
    "https://future.example.test//other.test/path?tab=code",
  ]);
});

test("network URLs must be distinct browser origins", () => {
  for (const origin of ["https://other.example/path", "https://other.example/?x=1", "file:///private", "https://a:b@other.example"]) {
    const result = isolatedConfig({ NEXT_PUBLIC_EXPLORER_TESTNET_URL: origin }, "config.EXPLORER_SITES");
    assert.equal(JSON.parse(result), "Explorer network URLs must be HTTP or HTTPS origins.");
  }
  const duplicate = isolatedConfig({ NEXT_PUBLIC_EXPLORER_TESTNET_URL: browserOrigins.NEXT_PUBLIC_EXPLORER_MAINNET_URL + "/" }, "config.EXPLORER_SITES");
  assert.equal(JSON.parse(duplicate), "Explorer networks require different browser origins.");
  assert.equal(JSON.parse(isolatedConfig({ NEXT_PUBLIC_EXPLORER_TESTNET_URL: "" }, 'config.explorerNetworkLink("testnet", "http://127.0.0.1:3000/")')), null);
});
