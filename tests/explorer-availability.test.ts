import assert from "node:assert/strict";
import test from "node:test";
import { checkExplorerAvailability } from "../scripts/check-explorer-availability.mjs";
import { ORION_EPOCH_HEADER, ORION_EPOCH_PATH } from "../src/lib/network-epoch-wire.mjs";
import { EXPLORER_NETWORKS } from "../src/lib/orion-origin.mjs";

const origin = "https://explorer.example";
const hash = "ab".repeat(32);
const epoch = `40.${hash}`;
const ray = "ab0123456789cdef-LHR";
const latest = "/api/orion/ledgers?limit=1&order=desc";
const shell = () => new Response("<!doctype html>", { headers: { "content-type": "text/html" } });
const root = (network: keyof typeof EXPLORER_NETWORKS) => Response.json({
  network_passphrase: EXPLORER_NETWORKS[network].networkPassphrase,
  history_elder_ledger: 40,
  history_latest_ledger: 43,
});
const ledger = () => Response.json({ _embedded: { records: [{ sequence: 44, hash }] } });

function fixture(routes: Record<string, () => Response>, expectedEpoch?: string) {
  const calls: string[] = [];
  const fetcher: typeof fetch = async (input, options) => {
    const url = new URL(String(input));
    assert.equal(url.origin, origin);
    assert.equal(options?.method, "GET");
    assert.equal(options.redirect, "manual");
    assert.ok(options.signal instanceof AbortSignal);
    if (url.pathname.startsWith("/api/orion")) {
      assert.equal(new Headers(options.headers).get(ORION_EPOCH_HEADER), expectedEpoch ?? null);
    }
    const path = url.pathname + url.search;
    calls.push(path);
    assert.ok(routes[path], `Unexpected probe request ${path}`);
    const response = routes[path]();
    if (expectedEpoch && url.pathname.startsWith("/api/orion") && !response.headers.has(ORION_EPOCH_HEADER)) {
      response.headers.set(ORION_EPOCH_HEADER, expectedEpoch);
    }
    return response;
  };
  return { calls, fetcher };
}

function outcomes(report: Awaited<ReturnType<typeof checkExplorerAvailability>>) {
  return report.checks.map(row => [row.check, row.outcome]);
}

test("availability probes the shell, Orion identity and newest ledger on Mainnet", async () => {
  const { calls, fetcher } = fixture({ "/": shell, "/api/orion": () => root("mainnet"), [latest]: ledger });
  const report = await checkExplorerAvailability({ network: "mainnet", origin }, fetcher);
  assert.equal(report.ok, true);
  assert.deepEqual(outcomes(report), [["app", "ok"], ["orion", "ok"], ["latest-ledger", "ok"]]);
  assert.deepEqual(calls, ["/", "/api/orion", latest]);
});

test("availability binds sandbox reads to the verified epoch", async () => {
  const { calls, fetcher } = fixture({
    "/": shell,
    [ORION_EPOCH_PATH]: () => Response.json({ epoch }),
    "/api/orion": () => root("testnet"),
    [latest]: ledger,
  }, epoch);
  const report = await checkExplorerAvailability({ network: "testnet", origin }, fetcher);
  assert.equal(report.ok, true);
  assert.deepEqual(outcomes(report), [["app", "ok"], ["epoch", "ok"], ["orion", "ok"], ["latest-ledger", "ok"]]);
  assert.deepEqual(calls, ["/", ORION_EPOCH_PATH, "/api/orion", latest]);
});

test("availability reports an unhealthy epoch and skips dependent reads", async () => {
  const { calls, fetcher } = fixture({
    "/": shell,
    [ORION_EPOCH_PATH]: () => Response.json({ detail: "private upstream diagnostic" }, { status: 503, headers: { "cf-ray": ray } }),
  });
  const report = await checkExplorerAvailability({ network: "futurenet", origin, transaction: hash }, fetcher);
  assert.equal(report.ok, false);
  assert.deepEqual(outcomes(report), [["app", "ok"], ["epoch", "http"], ["orion", "skipped"], ["latest-ledger", "skipped"], ["transaction", "skipped"]]);
  assert.equal(report.checks[1].status, 503);
  assert.equal(report.checks[1].cfRay, ray);
  assert.deepEqual(calls, ["/", ORION_EPOCH_PATH]);
  assert.doesNotMatch(JSON.stringify(report), /private upstream diagnostic|abababababababab/);
});

test("availability withholds a sandbox response from a different retained epoch", async () => {
  const { calls, fetcher } = fixture({
    "/": shell,
    [ORION_EPOCH_PATH]: () => Response.json({ epoch }),
    "/api/orion": () => {
      const response = root("testnet");
      response.headers.set(ORION_EPOCH_HEADER, `41.${hash}`);
      return response;
    },
  }, epoch);
  const report = await checkExplorerAvailability({ network: "testnet", origin }, fetcher);
  assert.equal(report.ok, false);
  assert.deepEqual(outcomes(report), [["app", "ok"], ["epoch", "ok"], ["orion", "identity"], ["latest-ledger", "skipped"]]);
  assert.deepEqual(calls, ["/", ORION_EPOCH_PATH, "/api/orion"]);
});

test("availability rejects a wrong network and separates malformed JSON from schema errors", async () => {
  const variants = [
    [() => root("testnet"), "identity"],
    [() => new Response("{", { headers: { "content-type": "application/json" } }), "invalid-json"],
    [() => Response.json({ network_passphrase: EXPLORER_NETWORKS.mainnet.networkPassphrase }), "invalid-payload"],
  ] as const;
  for (const [response, outcome] of variants) {
    const { calls, fetcher } = fixture({ "/": shell, "/api/orion": response });
    const report = await checkExplorerAvailability({ network: "mainnet", origin }, fetcher);
    assert.equal(report.ok, false);
    assert.deepEqual(outcomes(report), [["app", "ok"], ["orion", outcome], ["latest-ledger", "skipped"]]);
    assert.deepEqual(calls, ["/", "/api/orion"]);
  }
});

test("availability caps response bodies and discards raw transport errors", async () => {
  const { fetcher } = fixture({
    "/": () => { throw new TypeError("transport failure with private context"); },
    "/api/orion": () => Response.json("oversized".repeat(128 * 1024)),
  });
  const report = await checkExplorerAvailability({ network: "mainnet", origin }, fetcher);
  assert.equal(report.ok, false);
  assert.deepEqual(outcomes(report), [["app", "transport"], ["orion", "oversized-response"], ["latest-ledger", "skipped"]]);
  assert.doesNotMatch(JSON.stringify(report), /private context/);
});

test("availability separates optional record misses from critical service failures", async () => {
  const path = `/api/orion/transactions/${hash}`;
  for (const [status, outcome] of [[404, "not-found"], [410, "gone"], [502, "http"]] as const) {
    const { fetcher } = fixture({
      "/": shell,
      "/api/orion": () => root("mainnet"),
      [latest]: ledger,
      [path]: () => Response.json({ detail: "private upstream diagnostic" }, { status, headers: { "cf-ray": "invalid ray" } }),
    });
    const report = await checkExplorerAvailability({ network: "mainnet", origin, transaction: hash }, fetcher);
    assert.equal(report.ok, true);
    assert.deepEqual(outcomes(report).at(-1), ["transaction", outcome]);
    assert.equal(report.checks.at(-1)?.cfRay, undefined);
    assert.doesNotMatch(JSON.stringify(report), /private upstream diagnostic|abababababababab/);
  }
});

test("availability rejects credentials or paths in a supplied Explorer origin", async () => {
  const { fetcher } = fixture({});
  for (const url of ["https://user:password@explorer.example", `${origin}/api/orion`, `${origin}?token=secret`]) {
    await assert.rejects(checkExplorerAvailability({ network: "mainnet", origin: url }, fetcher), /Explorer origin/);
  }
});
