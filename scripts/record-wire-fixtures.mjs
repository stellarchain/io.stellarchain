#!/usr/bin/env node
// Records Orion responses for the parser contract tests in tests/wire-contract.test.ts.
// Usage: node scripts/record-wire-fixtures.mjs [--out <dir>] [--whole] [name ...]
//
// Read-only: GET requests to Mainnet's Orion origin, one at a time, carrying nothing but an
// Accept header. Each path is built by the function the app uses for that read, so a recording
// is what the app would have received. A record that is only at hand for a while (a recent
// payment, a failed transaction) is found in the newest pages; when a run finds none, the path
// recorded last time is read again.
//
// A recorded page keeps its newest two records and its last one: whole records are dropped,
// the provider's text for everything kept is untouched, and index.json says how many were kept.
// --whole keeps every record (npm run test:wire:live). Names record only those samples, at the
// paths index.json already holds.
//
// index.json lists what was recorded and, under `missing`, what was not: a record that was not
// at hand, or (`unavailable: true`) a read the provider did not serve.
//
// Exit status: 0 when every sample at hand was recorded, 75 when the provider could not be read
// (unreachable, rate limited or an unexpected answer), 1 for a mistake in the invocation.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { register as registerRequire } from "tsx/cjs/api";
import { register } from "tsx/esm/api";

const UNAVAILABLE = 75;
const source = join(dirname(fileURLToPath(import.meta.url)), "../tests/fixtures/wire");
const args = process.argv.slice(2);
const outAt = args.indexOf("--out");
if (outAt !== -1 && !args[outAt + 1]) throw new Error("--out needs a directory.");
const out = outAt === -1 ? source : resolve(args[outAt + 1]);
const whole = args.includes("--whole");
const wanted = args.filter((arg, at) => arg !== "--whole" && (outAt === -1 || (at !== outAt && at !== outAt + 1)));

// The app's own modules are TypeScript; they are loaded as the tests load them.
register();
registerRequire();
const { EXPLORER_NETWORK, ORION_ORIGIN } = await import("../src/lib/orion-origin.mjs");
const { liveSnapshotPath } = await import("../src/lib/live-snapshot-read.ts");
const { ledgerCollectionPath } = await import("../src/lib/ledger-collection-read.ts");
const { GLOBAL_TRANSACTION_COLLECTION_PATH } = await import("../src/lib/transaction-collection-read.ts");
const { operationRecordsPath } = await import("../src/lib/operation-records-read.ts");
const { transactionRecordsPath } = await import("../src/lib/transaction-records.ts");
const { globalTransferPath } = await import("../src/lib/global-transfer-records.ts");
const { transactionOperationsPath } = await import("../src/lib/transaction-operation-read.ts");
const { transactionEffectsPath } = await import("../src/lib/effects.ts");
const { decodeInvocation } = await import("../src/lib/transaction-evidence.ts");
const { activityOperationsPath } = await import("../src/lib/account-activity.ts");
const { accountPaymentsPath } = await import("../src/lib/account-payment-read.ts");
const { assetDirectoryPath } = await import("../src/lib/issued-asset-collection-read.ts");
const { issuedAssetLookupPath } = await import("../src/lib/stellar-model.ts");
const { assetHoldersPath } = await import("../src/lib/asset-holders.ts");
const { assetTransfersPath } = await import("../src/lib/asset-transfers.ts");
const { assetTransferHistoryPath, assetTransferHistoryWindow, holderDistributionPath } = await import("../src/lib/asset-aggregates.ts");
const { poolDirectoryPath } = await import("../src/lib/pool-directory-read.ts");
const { poolStatisticsPath, poolStatisticsWindow } = await import("../src/lib/pool-statistics.ts");
const { poolActivityPath } = await import("../src/lib/pool-activity.ts");
const { poolTradesPath } = await import("../src/lib/pool-trades.ts");
const { claimableCollectionPath } = await import("../src/lib/claimable-collection-read.ts");
const { marketHistoryWindowPath, marketOrderBookPath, marketTradesPath } = await import("../src/lib/market-detail.ts");
const { globalMarketsPath } = await import("../src/lib/asset-markets.ts");
const { marketLiquidityPath } = await import("../src/lib/market-liquidity-read.ts");
const { transactionCandlePath, transactionDexPath } = await import("../src/lib/transaction-value.ts");
const { CEX_LATEST, candlePath } = await import("../src/lib/cex-prices.ts");
const { contractSummaryPath } = await import("../src/lib/contract-summary-read.ts");
const { contractCallsPath } = await import("../src/lib/contract-detail.ts");
const { contractFeesPath, contractStatisticsPath } = await import("../src/lib/contract-analytics.ts");
const { contractFlowPath } = await import("../src/lib/contract-flows.ts");
const { transactionInvocationTracePath } = await import("../src/lib/contract-relations.ts");
const { watchChangePath, watchChangeScope } = await import("../src/lib/watch-changes.ts");
const { SOROBAN_SETTINGS_PATH } = await import("../src/lib/soroban-settings.ts");
const { NETWORK_UPGRADES_PATH, VALIDATOR_QUORUM_PATH, completedParticipationRange, validatorParticipationPath } = await import("../src/lib/validator-telemetry.ts");
const { USDC } = await import("../src/lib/explorer-discovery.ts");
const { UTC_DAY_MS, dayOffset } = await import("../src/lib/utc-day.ts");
if (EXPLORER_NETWORK.id !== "mainnet") throw new Error("The recordings are Mainnet's: unset NEXT_PUBLIC_EXPLORER_NETWORK.");

const INVOKE_CONTRACT = "HostFunctionTypeHostFunctionTypeInvokeContract";
const pair = { base: "native", counter: USDC };
const now = Date.now();
const today = Math.floor(now / UTC_DAY_MS) * UTC_DAY_MS;
const day = new Date(today).toISOString().slice(0, 10);
/** The seven completed UTC days before today. */
const week = { from: dayOffset(day, -7), to: dayOffset(day, -1) };
const records = body => JSON.parse(body)._embedded.records;
/** What a run has found in the newest pages. A sample whose record was not found has no path. */
const found = {};
const scoped = (value, path) => value === undefined ? null : path(value);

/** A recent payment, a contract call and a failed transaction, from a page of the newest operations. */
function findOperations(body) {
  const all = records(body), rows = all.filter(row => row.transaction_successful === true);
  // A payment that is its transaction's only operation keeps that transaction's own pages small.
  const payments = rows.filter(row => row.type === "payment");
  found.payment = payments.find(row => row.transaction?.operation_count === 1) ?? found.payment ?? payments[0];
  found.invocation ??= rows.find(row => row.type === "invoke_host_function" && row.function === INVOKE_CONTRACT);
  found.failed ??= all.find(row => row.transaction_successful === false)?.transaction_hash;
}

/**
 * Every sample, in the order it is read: [name, path, what the response lets later samples find, options].
 * `status` is the answer expected when it is not 200. `stream` reads an event stream. `complete` keeps
 * every record of a page whose reader needs them all. `live` marks a response too large to keep in the
 * repository: only --whole reads it.
 */
const plan = [
  ["ledgers-live", () => liveSnapshotPath("ledgers")],
  ["transactions-live", () => liveSnapshotPath("transactions"), body => {
    const rows = records(body);
    found.failed = rows.find(row => row.successful === false)?.hash;
    found.feeBump = rows.find(row => row.fee_bump_transaction)?.hash;
  }],
  ["ledgers-page", () => ledgerCollectionPath(), body => {
    // The quietest settled ledger keeps its transaction pages small.
    const count = row => row.successful_transaction_count + row.failed_transaction_count;
    found.ledger = records(body).slice(3).filter(row => count(row) > 0).sort((a, b) => count(a) - count(b))[0]?.sequence;
  }],
  ["transactions-page", () => GLOBAL_TRANSACTION_COLLECTION_PATH],
  ["operations-page", () => operationRecordsPath(true), findOperations],
  ["transaction-records", () => transactionRecordsPath, body => {
    findOperations(body);
    found.contract = scoped(found.invocation, operation => decodeInvocation(operation)?.contract) ?? undefined;
  }],
  ["payments-page", () => globalTransferPath("payments", null)],
  ["effects-page", () => globalTransferPath("effects", null)],
  ["fee-stats", () => "/fee_stats"],

  ["transaction-payment", () => scoped(found.payment, op => `/transactions/${op.transaction_hash}`)],
  // A transaction's own operations and effects are read against its record, so they are kept whole.
  ["transaction-operations-payment", () => scoped(found.payment, op => transactionOperationsPath(op.transaction_hash)), undefined, { complete: true }],
  ["transaction-effects-payment", () => scoped(found.payment, op => transactionEffectsPath(op.transaction_hash)), undefined, { complete: true }],
  ["operation-payment", () => scoped(found.payment, op => `/operations/${op.id}`)],
  ["operation-effects-payment", () => scoped(found.payment, op => `/operations/${op.id}/effects?limit=50&order=asc`), undefined, { complete: true }],
  ["transaction-invoke-contract", () => scoped(found.invocation, op => `/transactions/${op.transaction_hash}`)],
  ["transaction-operations-invoke-contract", () => scoped(found.invocation, op => transactionOperationsPath(op.transaction_hash)), undefined, { complete: true }],
  ["operation-invoke-contract", () => scoped(found.invocation, op => `/operations/${op.id}`)],
  ["transaction-failed", () => scoped(found.failed, hash => `/transactions/${hash}`)],
  ["transaction-fee-bump", () => scoped(found.feeBump, hash => `/transactions/${hash}`)],

  ["ledger", () => scoped(found.ledger, sequence => `/ledgers/${sequence}`)],
  ["ledger-transactions-200", () => scoped(found.ledger, sequence => `/ledgers/${sequence}/transactions?limit=200&order=desc&include_failed=true`)],
  ["ledger-transactions-50", () => scoped(found.ledger, sequence => `/ledgers/${sequence}/transactions?limit=50&order=desc&include_failed=true`)],
  ["ledger-operations", () => scoped(found.ledger, sequence => `/ledgers/${sequence}/operations?limit=50&order=desc&include_failed=true`)],
  ["ledger-effects", () => scoped(found.ledger, sequence => `/ledgers/${sequence}/effects?limit=50&order=asc`)],

  ["account", () => scoped(found.payment, op => `/accounts/${op.from}`)],
  ["account-operations", () => scoped(found.payment, op => activityOperationsPath(op.from))],
  ["account-payments", () => scoped(found.payment, op => accountPaymentsPath(op.from))],

  ["assets-page", () => assetDirectoryPath("", "trusted_accounts", "desc"), body => {
    const id = row => `${row.asset_code}:${row.asset_issuer}`;
    const rows = records(body);
    found.storedLogo = scoped(rows.find(row => row.logo?.url), id) ?? undefined;
    found.issuerLogo = scoped(rows.find(row => !row.logo && row.logo_url), id) ?? undefined;
  }],
  ["asset-stored-logo", () => scoped(found.storedLogo, issuedAssetLookupPath)],
  ["asset-issuer-logo", () => scoped(found.issuerLogo, issuedAssetLookupPath)],

  ["asset-holders", () => assetHoldersPath(USDC)],
  ["asset-holder-distribution", () => holderDistributionPath(USDC)],
  ["asset-transfers", () => assetTransfersPath(USDC)],
  ["asset-transfer-history", () => scoped(assetTransferHistoryWindow(now) ?? undefined, window => assetTransferHistoryPath(USDC, window))],

  ["pools-page", () => poolDirectoryPath(100)],
  ["asset-pools", () => poolDirectoryPath(50, USDC), body => {
    // The pool that pairs the asset with XLM is the one with activity to read.
    const rows = records(body);
    found.pool = (rows.find(pool => pool.reserves?.some(reserve => reserve.asset === "native")) ?? rows[0])?.id;
  }],
  ["pool", () => scoped(found.pool, id => `/liquidity_pools/${id}`)],
  ["pool-statistics", () => scoped(found.pool, id => poolStatisticsPath({ id, ...poolStatisticsWindow(now) }))],
  ["pool-operations", () => scoped(found.pool, poolActivityPath)],
  ["pool-trades", () => scoped(found.pool, poolTradesPath)],
  // The oldest balance of the newest page has gone unclaimed the longest, so it is the likeliest to still be there.
  ["claimable-balances-page", () => claimableCollectionPath({ limit: 100 }), body => { found.claimable = records(body).at(-1)?.id; }],
  ["claimable-sample", () => claimableCollectionPath({ limit: 200 })],
  ["claimable-balance", () => scoped(found.claimable, id => `/claimable_balances/${id}`)],

  ["order-book", () => marketOrderBookPath(pair, 12)],
  ["trades", () => marketTradesPath(pair, { type: "all", limit: 25 })],
  ["trade-aggregations", () => marketHistoryWindowPath(pair, today - 7 * UTC_DAY_MS, today)],
  ["trade-aggregations-latest", () => marketHistoryWindowPath(pair, today - 6 * UTC_DAY_MS, today + UTC_DAY_MS, UTC_DAY_MS, { limit: 1, order: "desc" })],
  ["transaction-dex-history", () => scoped(found.payment, operation => transactionDexPath(USDC, Date.parse(operation.created_at)))],
  ["markets-page", () => globalMarketsPath()],
  // Its reader wants every hour of the day it covers.
  ["market-liquidity", () => marketLiquidityPath(pair), undefined, { complete: true }],
  ["cex-latest", () => CEX_LATEST],
  ["cex-candles", () => candlePath("1d", "USD", "30", now)],
  ["transaction-candles", () => scoped(found.payment, operation => transactionCandlePath(operation.created_at))],

  ["contract", () => scoped(found.contract, contractSummaryPath)],
  ["contract-invocations", () => scoped(found.contract, id => contractCallsPath(id, {}))],
  ["contract-expiry", () => scoped(found.contract, id => `/contracts/${id}/expiry`)],
  ["contract-statistics", () => scoped(found.contract, id => contractStatisticsPath(id, week))],
  ["contract-fees", () => scoped(found.contract, id => contractFeesPath(id, week))],
  ["contract-flows", () => scoped(found.contract, id => contractFlowPath(id, "both", now))],
  ["transaction-invocations", () => scoped(found.invocation, operation => transactionInvocationTracePath(operation.transaction_hash))],
  ["watch-changes", () => scoped(found.contract && found.ledger, () => watchChangePath(watchChangeScope(found.contract, String(found.ledger - 1000), String(found.ledger))))],
  ["soroban-settings", () => SOROBAN_SETTINGS_PATH],
  ["network-quorum", () => VALIDATOR_QUORUM_PATH, undefined, { live: true }],
  ["network-upgrades", () => NETWORK_UPGRADES_PATH, undefined, { live: true }],
  ["validator-participation", () => scoped(completedParticipationRange(now) ?? undefined, range => validatorParticipationPath(range.from, range.to)), undefined, { live: true }],

  // A ledger far beyond the newest, and a hash no transaction can have: the provider's problem documents.
  ["problem-not-found", () => "/ledgers/999999999", undefined, { status: 404 }],
  ["problem-bad-request", () => `/transactions/${"0".repeat(64)}`, undefined, { status: 400 }],
  ["ledger-stream", () => "/ledgers?cursor=now&limit=200&order=asc", undefined, { stream: true }],
];

const wait = ms => new Promise(done => setTimeout(done, ms));

/** One GET. A rate limit or a failing provider is waited out once. */
async function read(path, accept) {
  for (let attempt = 0; ; attempt++) {
    let response;
    try {
      response = await fetch(ORION_ORIGIN + path, { headers: { accept }, redirect: "error", signal: AbortSignal.timeout(45_000) });
    } catch (error) {
      if (attempt) return { failure: `no response (${error instanceof Error ? error.name : "error"})` };
      await wait(3_000);
      continue;
    }
    if ((response.status === 429 || response.status >= 500) && !attempt) {
      const seconds = Number(response.headers.get("retry-after"));
      await response.body?.cancel();
      await wait(Math.min(seconds > 0 ? seconds * 1000 : 5_000, 60_000));
      continue;
    }
    return { response };
  }
}

/** The stream from its first byte until a ledger and a heartbeat have both arrived, cut at the end of an event. */
async function streamPrelude(response) {
  const decoder = new TextDecoder();
  const deadline = setTimeout(() => void response.body.cancel().catch(() => {}), 40_000);
  let text = "";
  try {
    for await (const chunk of response.body) {
      text += decoder.decode(chunk, { stream: true });
      const complete = text.slice(0, text.lastIndexOf("\n\n") + 2);
      const events = complete.split("\n\n").filter(Boolean);
      const heartbeat = events.some(event => /^event: ?heartbeat$/m.test(event));
      const ledger = events.some(event => /^data:/m.test(event) && !/^event:/m.test(event));
      if (heartbeat && ledger) return complete;
    }
  } finally {
    clearTimeout(deadline);
    void response.body.cancel().catch(() => {});
  }
  return null;
}

/** Where each element of the array at `keys` starts and ends in JSON text. */
function elementSpans(text, keys) {
  const open = [], spans = [];
  let key = null, depth = -1, start = -1;
  for (let at = 0; at < text.length; at++) {
    const char = text[at];
    if (" \n\r\t".includes(char)) continue;
    const inArray = depth === open.length;
    if (inArray && (char === "," || char === "]")) {
      if (start !== -1) spans.push([start, at]);
      if (char === "]") return spans;
      start = -1;
      continue;
    }
    if (inArray && start === -1) start = at;
    if (char === '"') {
      const from = at + 1;
      for (at++; text[at] !== '"'; at++) if (text[at] === "\\") at++;
      let next = at + 1;
      while (" \n\r\t".includes(text[next])) next++;
      if (text[next] === ":") key = text.slice(from, at);
    } else if (char === "{" || char === "[") {
      open.push(key);
      key = null;
      if (char === "[" && depth === -1 && open.length === keys.length + 1 && keys.every((name, index) => open[index + 1] === name)) depth = open.length;
    } else if (char === "}" || char === "]") {
      open.pop();
    } else if (char === ",") {
      key = null;
    }
  }
  return null;
}

/** The page with only its newest records and its last one, which is where the page's `next` link continues from. */
function keepRecords(text, count) {
  const spans = elementSpans(text, ["_embedded", "records"]);
  if (!spans || spans.length <= count) return { text };
  const kept = spans.filter((_, at) => at < count - 1 || at === spans.length - 1);
  const trimmed = text.slice(0, spans[0][0]) + kept.map(([from, to]) => text.slice(from, to).trimEnd()).join(",") + text.slice(spans.at(-1)[1]);
  // The cut is made in the text, so the result is compared with the same cut made on the parsed page.
  const all = records(text), expected = [...all.slice(0, count - 1), all.at(-1)];
  if (JSON.stringify(records(trimmed)) !== JSON.stringify(expected)) throw new Error("Dropping records changed the ones kept.");
  return { text: trimmed, records: { kept: count, of: spans.length } };
}

const readIndex = directory => existsSync(join(directory, "index.json")) ? JSON.parse(readFileSync(join(directory, "index.json"), "utf8")) : { samples: [] };
const pinned = name => readIndex(source).samples.find(sample => sample.name === name);
const previous = readIndex(out).samples;
const unknown = wanted.filter(name => !plan.some(([planned]) => planned === name));
if (unknown.length) throw new Error(`Unknown sample: ${unknown.join(", ")}`);

mkdirSync(out, { recursive: true });
const samples = [], missing = [];
let unavailable = 0;
for (const [name, path, then, { status = 200, stream = false, complete = false, live = false } = {}] of plan) {
  // A named run reads what is already pinned, so the samples it leaves alone still belong with it.
  const only = wanted.length > 0;
  if ((only && !wanted.includes(name)) || (live && !whole)) continue;
  const fresh = only && pinned(name) ? null : path();
  const target = fresh ?? pinned(name)?.path;
  if (!target) {
    missing.push({ name, reason: "none in the newest records" });
    console.log(`absent   ${name}: none in the newest records`);
    continue;
  }
  const recorded = new Date().toISOString();
  const { response, failure } = await read(target, stream ? "text/event-stream" : "application/json");
  await wait(400);
  const type = response?.headers.get("content-type") ?? "";
  const expected = stream ? /^text\/event-stream(?:;|$)/i : /^application\/(?:[\w.+-]+\+)?json(?:;|$)/i;
  if (!response || response.status !== status || !expected.test(type)) {
    void response?.body?.cancel().catch(() => {});
    const reason = failure ?? `HTTP ${response.status} ${type}`;
    // A record pinned by an earlier run may have left the provider's history; a fresh one may not.
    const aged = !fresh && !only && (response?.status === 404 || response?.status === 410);
    if (!aged) unavailable += 1;
    missing.push({ name, reason, ...(!aged && { unavailable: true }) });
    console.error(`${aged ? "absent  " : "failed  "} ${name}: ${reason}`);
    continue;
  }
  const body = stream ? await streamPrelude(response) : await response.text();
  if (body === null) {
    unavailable += 1;
    missing.push({ name, reason: "the stream sent no ledger and heartbeat in time", unavailable: true });
    console.error(`failed   ${name}: the stream sent no ledger and heartbeat in time`);
    continue;
  }
  if (!stream && status === 200) then?.(body);
  const kept = whole || complete || stream || status !== 200 ? { text: body } : keepRecords(body, 3);
  const file = `${name}.${stream ? "txt" : "json"}`;
  writeFileSync(join(out, file), kept.text);
  samples.push({ name, path: target, file, recorded, status, type, bytes: Buffer.byteLength(body), ...(kept.records && { records: kept.records }) });
  console.log(`recorded ${name}${fresh ? "" : " (pinned path)"}`);
}

// A sample this run did not read keeps what the directory already holds for it.
const held = name => samples.find(sample => sample.name === name) ?? previous.find(sample => sample.name === name);
const index = {
  network: "mainnet",
  samples: plan.map(([name]) => held(name)).filter(Boolean),
  missing: missing.filter(({ name }) => !held(name)),
};
writeFileSync(join(out, "index.json"), `${JSON.stringify(index, null, 2)}\n`);
process.exitCode = unavailable ? UNAVAILABLE : 0;
