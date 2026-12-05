import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { ORION_EPOCH_HEADER, ORION_EPOCH_PATH } from "../src/lib/network-epoch-wire.mjs";
import { EXPLORER_NETWORK, EXPLORER_SITES, explorerNetwork } from "../src/lib/orion-origin.mjs";

const TIMEOUT_MS = 8000;
const MAX_JSON_BYTES = 1024 * 1024;
const hashPattern = /^[a-f0-9]{64}$/i;
const rayPattern = /^[a-f0-9]{16,32}-[a-z]{3}$/i;
const sequence = value => Number.isInteger(value) && value > 0 && value <= 0xffffffff;

function requireOrigin(value) {
  let url;
  try { url = new URL(value); } catch { /* Use the same message for a missing or invalid origin. */ }
  if (!url || !["http:", "https:"].includes(url.protocol) || url.username || url.password || url.pathname !== "/" || url.search || url.hash) {
    throw new Error("Supply an HTTP or HTTPS Explorer origin without credentials, path, query, or fragment.");
  }
  return url.origin;
}

async function readJson(response) {
  const reader = response.body?.getReader();
  if (!reader) return { reason: "invalid-json" };
  const chunks = [];
  let size = 0;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_JSON_BYTES) return { reason: "oversized-response" };
      chunks.push(value);
    }
  } finally {
    void reader.cancel().catch(() => {});
    reader.releaseLock();
  }
  try {
    return { value: JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(Buffer.concat(chunks, size))) };
  } catch {
    return { reason: "invalid-json" };
  }
}

/**
 * Diagnose the deployed shell and the minimum chain read path in report order.
 * @param {{network?: string, origin?: string, transaction?: string}} options
 */
export async function checkExplorerAvailability(options, fetcher = fetch) {
  const network = explorerNetwork(options.network ?? EXPLORER_NETWORK.id);
  const origin = requireOrigin(options.origin ?? EXPLORER_SITES[network.id]);
  if (options.transaction !== undefined && !hashPattern.test(options.transaction)) {
    throw new Error("Supply an exact 64-character transaction hash.");
  }
  const transaction = options.transaction?.toLowerCase();
  const checks = [];
  let epoch;

  async function probe(check, path, validate) {
    const critical = check !== "transaction";
    const startedAt = performance.now();
    const signal = AbortSignal.timeout(TIMEOUT_MS);
    let response;
    const done = (outcome, value) => {
      const cfRay = response?.headers.get("cf-ray");
      checks.push({ check, critical, outcome, durationMs: Math.round(performance.now() - startedAt),
        ...(response && { status: response.status }), ...(cfRay && rayPattern.test(cfRay) && { cfRay }) });
      return value;
    };
    try {
      const headers = { accept: validate ? "application/json" : "text/html" };
      if (epoch) headers[ORION_EPOCH_HEADER] = epoch;
      response = await fetcher(new URL(path, origin), { method: "GET", headers, signal, redirect: "manual", cache: "no-store" });
      if (response.status !== 200) {
        if (!critical && response.status === 404) return done("not-found");
        if (!critical && response.status === 410) return done("gone");
        return done("http");
      }
      const type = response.headers.get("content-type")?.split(";")[0].trim().toLowerCase();
      if (!validate) return done(type === "text/html" ? "ok" : "invalid-content");
      if (!/^application\/(?:[\w.+-]+\+)?json$/.test(type ?? "")) return done("invalid-content");
      if (epoch && response.headers.get(ORION_EPOCH_HEADER) !== epoch) return done("identity");
      const decoded = await readJson(response);
      if (decoded.reason) return done(decoded.reason);
      const failure = validate(decoded.value);
      return failure ? done(failure) : done("ok", decoded.value);
    } catch {
      return done(signal.aborted ? "timeout" : "transport");
    } finally {
      if (!response?.bodyUsed) void response?.body?.cancel().catch(() => {});
    }
  }

  const skip = (check, dependency) => checks.push({ check, critical: check !== "transaction", outcome: "skipped", dependency });
  await probe("app", "/");
  if (network.id !== "mainnet") {
    const identity = await probe("epoch", ORION_EPOCH_PATH, body => {
      if (typeof body?.epoch !== "string" || !/^[1-9]\d{0,9}\.[a-f0-9]{64}$/.test(body.epoch) || !sequence(Number(body.epoch.split(".")[0]))) return "invalid-payload";
    });
    epoch = identity?.epoch;
  }
  let root;
  if (network.id === "mainnet" || epoch) {
    root = await probe("orion", "/api/orion", body => {
      if (typeof body?.network_passphrase !== "string" || !sequence(body.history_elder_ledger) || !sequence(body.history_latest_ledger) || body.history_elder_ledger > body.history_latest_ledger) return "invalid-payload";
      if (body.network_passphrase !== network.networkPassphrase) return "identity";
    });
  } else skip("orion", "epoch");

  let ledger;
  if (root) {
    ledger = await probe("latest-ledger", "/api/orion/ledgers?limit=1&order=desc", body => {
      const records = body?._embedded?.records;
      const row = Array.isArray(records) && records.length === 1 ? records[0] : null;
      if (!sequence(row?.sequence) || row.sequence < root.history_elder_ledger || typeof row.hash !== "string" || !hashPattern.test(row.hash)) return "invalid-payload";
    });
  } else skip("latest-ledger", "orion");

  if (transaction) {
    if (ledger) {
      await probe("transaction", `/api/orion/transactions/${transaction}`, body => {
        if (!body || typeof body.hash !== "string") return "invalid-payload";
        if (body.hash !== transaction) return "identity";
      });
    } else skip("transaction", "latest-ledger");
  }
  return { network: network.id, ok: checks.every(row => !row.critical || row.outcome === "ok"), checks };
}

const usage = "Usage: node scripts/check-explorer-availability.mjs [--network mainnet|testnet|futurenet] [--origin URL] [--transaction HASH]";

async function main() {
  let options;
  try {
    ({ values: options } = parseArgs({ options: {
      network: { type: "string" }, origin: { type: "string" }, transaction: { type: "string" }, help: { type: "boolean", short: "h" },
    } }));
  } catch {
    console.error(usage);
    return 1;
  }
  if (options.help) {
    console.log(usage);
    return 0;
  }
  try {
    const result = await checkExplorerAvailability(options);
    console.log(JSON.stringify(result, null, 2));
    return result.ok ? 0 : 1;
  } catch (error) {
    console.error(error.message);
    return 1;
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) void main().then(code => { process.exitCode = code; });
