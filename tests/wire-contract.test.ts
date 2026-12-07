import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { parseAccountDetail } from "../src/lib/account-detail-read";
import { parseAccountActivityPage } from "../src/lib/account-activity-read";
import { parseAccountPaymentsPage } from "../src/lib/account-payment-read";
import { assetRecordLogo } from "../src/lib/asset-icons";
import { parseAssetHolders } from "../src/lib/asset-holders";
import { parseAssetMarkets } from "../src/lib/asset-markets";
import { parseCexLatest } from "../src/lib/cex-prices";
import { parseClaimableCollectionPage } from "../src/lib/claimable-collection-read";
import { parseContractInvocationPage } from "../src/lib/contract-detail";
import { parseTransactionInvocationTrace } from "../src/lib/contract-relations";
import { parseContractSummary } from "../src/lib/contract-summary-read";
import { hasClaimableBalanceIdentity } from "../src/lib/claimable-detail-read";
import { parseEffectPage, parseTransactionEffectPage } from "../src/lib/effects";
import { operationDescription, summarizeLedgerFees } from "../src/lib/entity-breakdown";
import { readFeeMarket, suggestFees } from "../src/lib/fee-market";
import { parseGlobalEffectPage, parseGlobalPaymentPage } from "../src/lib/global-transfer-records";
import { parseIssuedAssetCollectionPage } from "../src/lib/issued-asset-collection-read";
import { readCloseValue } from "../src/lib/ledger-close-value";
import { parseLedgerCollectionPage } from "../src/lib/ledger-collection-read";
import { isLedgerDetailRecord, ledgerCloseMilliseconds, ledgerTotalCoins } from "../src/lib/ledger-detail-read";
import { parseLedgerOperationPage } from "../src/lib/ledger-operation-read";
import { LIVE_TRANSACTION_FIELDS, parseLiveSnapshotRecords } from "../src/lib/live-snapshot-read";
import { marketTradeRequest, parseMarketHistory, parseMarketOrderBook, parseMarketTradePage } from "../src/lib/market-detail";
import { parseOperationDetail } from "../src/lib/operation-detail-read";
import { parseOperationRecordPage } from "../src/lib/operation-records-read";
import { orionResponseError, readFailure } from "../src/lib/orion-error";
import { ORION_ORIGIN } from "../src/lib/orion-origin.mjs";
import { createOrionRelay } from "../src/lib/orion-relay";
import { classifyPoolDetail } from "../src/lib/pool-detail";
import { parsePoolDirectoryPage } from "../src/lib/pool-directory-read";
import { parseSorobanSettings } from "../src/lib/soroban-settings";
import { parseIssuedAssetLookup } from "../src/lib/stellar-model";
import { StrKey } from "../src/lib/strkey";
import { parseTransactionCollectionPage } from "../src/lib/transaction-collection-read";
import { parseTransactionDetail, type DetailTransaction } from "../src/lib/transaction-detail-read";
import { decodeInvocation, type EvidenceOperation } from "../src/lib/transaction-evidence";
import { parseTransactionOperations } from "../src/lib/transaction-operation-read";
import { parseTransactionRecordPage } from "../src/lib/transaction-records";
import { decodeOperationValue, decodeTransactionOutcome } from "../src/lib/transaction-xdr";

// Responses recorded from Orion by scripts/record-wire-fixtures.mjs. A parser that only agrees
// with hand-written fixtures proves nothing about what the provider sends, so each recording
// is answered through the app's relay and read by the parser the app uses for that path.
// WIRE_FIXTURES points the same checks at responses read a moment ago (npm run test:wire:live).
const committed = new URL("./fixtures/wire/", import.meta.url);
const live = Boolean(process.env.WIRE_FIXTURES);
const dir = live ? pathToFileURL(`${resolve(process.env.WIRE_FIXTURES!)}/`) : committed;

interface Sample {
  name: string;
  path: string;
  file: string;
  recorded: string;
  status: number;
  type: string;
  bytes: number;
  records?: { kept: number; of: number };
}
type Row = Record<string, unknown>;
interface Reading {
  sample: Sample;
  /** The path with its query, and the same as a URL on the Orion origin. */
  path: string;
  url: URL;
  /** What Orion sent. */
  body: string;
  /** What the relay answered with, as the browser parses it. */
  json: unknown;
  rows: Row[];
  response: Response;
}

const index = JSON.parse(readFileSync(new URL("index.json", dir), "utf8")) as {
  samples: Sample[];
  missing: { name: string; reason: string }[];
};
const samples = new Map(index.samples.map(sample => [sample.name, sample]));
const recording = (name: string) => readFileSync(new URL(samples.get(name)!.file, dir), "utf8");
const recordsOf = (json: unknown) => (json as { _embedded?: { records?: Row[] } })?._embedded?.records ?? [];
const record = (name: string) => JSON.parse(recording(name)) as Row;
const problemType = (sample: Sample) => sample.type.split(";")[0];
const decimal = /^\d+\.\d{7}$/;
const integer = /^\d+$/;
/** An amount or counter as Orion writes it: text, never a number that reading it could have rounded. */
function assertText(value: unknown, shape: RegExp, message: string): asserts value is string {
  assert.ok(typeof value === "string" && shape.test(value), `${message} (${JSON.stringify(value)})`);
}

/** What the app's relay answers when Orion answers a request for this path with `body`. */
async function relayed(sample: Sample, body: string): Promise<Response> {
  const upstream = new URL(sample.path, ORION_ORIGIN);
  upstream.searchParams.sort();
  const stream = sample.type.startsWith("text/event-stream");
  const relay = createOrionRelay(async input => {
    assert.equal(String(input), upstream.href, "the relay asks Orion for the path that was recorded");
    return new Response(body, { status: sample.status, headers: { "content-type": sample.type } });
  }, () => Date.parse(sample.recorded), undefined, null, null);
  const request = new Request(`https://explorer.test/api/orion${sample.path}`, {
    headers: { accept: stream ? "text/event-stream" : "application/json" },
  });
  return relay(request, upstream.pathname.split("/").filter(Boolean));
}

const leased = (response: Response) => /^public, max-age=[1-9]\d*$/.test(response.headers.get("cache-control") ?? "");

/**
 * The relay passes Orion's text through unparsed, so no number is rounded on the way. Where it
 * serves less than it received, every row it serves carries the recorded value of each field it keeps.
 */
function assertFaithful(body: string, served: string) {
  if (served === body) return;
  const sent = recordsOf(JSON.parse(body)), kept = recordsOf(JSON.parse(served));
  assert.equal(kept.length, sent.length, "a reduced page keeps every row");
  kept.forEach((row, at) => {
    for (const [field, value] of Object.entries(row)) {
      assert.deepEqual(value, sent[at][field], `row ${at} keeps the recorded ${field}`);
      assert.ok(typeof value !== "number" || Number.isSafeInteger(value), `${field} is not a number that could be rounded`);
    }
  });
}

/** One event stream as the browser's EventSource dispatches it: [event name, data, id]. */
function streamEvents(text: string) {
  const events: { event: string; data: string; id?: string }[] = [];
  for (const block of text.split(/\r?\n\r?\n/)) {
    let event = "message", id: string | undefined;
    const data: string[] = [];
    for (const line of block.split(/\r?\n/)) {
      if (!line || line.startsWith(":")) continue;
      const colon = line.indexOf(":");
      const field = colon === -1 ? line : line.slice(0, colon);
      const value = colon === -1 ? "" : line.slice(colon + 1).replace(/^ /, "");
      if (field === "event") event = value;
      else if (field === "data") data.push(value);
      else if (field === "id") id = value;
    }
    if (data.length) events.push({ event, data: data.join("\n"), id });
  }
  return events;
}

const transaction = ({ json, path }: Reading) => parseTransactionDetail(json, path.split("/")[2]);
/** The recorded parent of a transaction's operations or effects. */
const parent = (name: string) => {
  const raw = record(name);
  return parseTransactionDetail(raw, String(raw.hash));
};
const operationsOf = (name: string, tx: DetailTransaction) => parseTransactionOperations(JSON.parse(recording(name)), tx).records;

/** A Soroban call is named without the XDR runtime. The SDK's decoder has to agree with every answer. */
function assertInvocation(operation: EvidenceOperation) {
  // Horizon-format records name the host function by its XDR enum member.
  assert.equal(operation.function, "HostFunctionTypeHostFunctionTypeInvokeContract");
  const call = decodeInvocation(operation);
  assert.ok(call, "the call is decoded");
  const [contract, name] = (operation.parameters ?? []).map(parameter => decodeOperationValue(parameter.value));
  assert.deepEqual({ type: contract.type, value: contract.value }, { type: "address", value: call.contract });
  assert.deepEqual({ type: name.type, value: name.value }, { type: "symbol", value: call.functionName });
  assert.ok(StrKey.isValidContract(call.contract));
  assert.match(call.functionName, /^[A-Za-z0-9_]{1,32}$/);
  assert.equal(call.arguments.length, (operation.parameters ?? []).length - 2);
  assert.equal(operationDescription(operation).contract, call.contract);
}

function assertTransactionPage({ json, path, rows }: Reading) {
  const page = parseTransactionCollectionPage(json, path);
  assert.equal(page._embedded.records.length, rows.length);
  for (const row of rows) {
    assertText(row.fee_charged, integer, "a fee is the provider's exact integer string");
  }
  return page._embedded.records;
}

interface Check {
  /**
   * The relay runs the app's parser on this path and refuses an answer with nothing in it.
   * `true`: the recording is accepted and leased. "admitted": it is accepted, and whether it is
   * leased depends on the state of the record or on a check only the browser can make.
   */
  guarded?: true | "admitted";
  /** Too large to keep in the repository: read by the live check only. */
  liveOnly?: true;
  reads: (reading: Reading) => void | Promise<void>;
}
/** The relay's parser for the path is the one the app reads it with: its verdict is the check. */
const accepted: Check = { guarded: true, reads: () => {} };

const checks: Record<string, Check> = {
  "ledgers-live": {
    guarded: true,
    reads: ({ json }) => {
      const ledgers = parseLiveSnapshotRecords<Row>("ledgers", json);
      assert.ok(ledgers.length > 0 && ledgers.length <= 60);
      ledgers.forEach((ledger, at) => {
        if (at && !samples.get("ledgers-live")!.records) assert.equal(ledger.sequence, Number(ledgers[at - 1].sequence) - 1, "the newest ledgers are consecutive");
        assert.ok(readCloseValue(ledger.header_xdr, Number(ledger.sequence)), "the header names how the ledger closed");
      });
    },
  },
  "transactions-live": {
    guarded: true,
    reads: ({ json, rows, body, response }) => {
      // Every reader of the live page receives the nine fields a row shows, not the records they arrive in.
      assert.equal(parseLiveSnapshotRecords<Row>("transactions", json).length, recordsOf(JSON.parse(body)).length);
      for (const row of rows) assert.deepEqual(Object.keys(row), [...LIVE_TRANSACTION_FIELDS]);
      assert.ok(rows.every(row => typeof row.fee_charged === "string" && integer.test(row.fee_charged)));
      assert.ok(rows.every(row => typeof row.paging_token === "string" && integer.test(row.paging_token)));
      assert.equal(response.headers.get("cache-control"), "public, max-age=2");
    },
  },
  "ledgers-page": {
    guarded: true,
    reads: ({ json, url, rows }) => {
      assert.equal(parseLedgerCollectionPage(json, url)._embedded.records.length, rows.length);
      for (const row of rows) assertText(row.total_coins, decimal, "supply is an exact decimal string");
    },
  },
  "transactions-page": { guarded: true, reads: reading => { assertTransactionPage(reading); } },
  "operations-page": {
    guarded: true,
    reads: ({ json, url, rows }) => {
      const page = parseOperationRecordPage(json, url);
      assert.equal(page._embedded.records.length, rows.length);
      for (const operation of page._embedded.records) assert.ok(operationDescription(operation).text, `${operation.type} has a description`);
    },
  },
  "transaction-records": {
    guarded: true,
    reads: ({ json, rows }) => {
      const page = parseTransactionRecordPage(json);
      assert.equal(page._embedded.records.length, rows.length);
      for (const row of page._embedded.records) assert.equal(row.transaction.hash, row.transaction_hash, "each operation carries its own transaction");
    },
  },
  "payments-page": {
    guarded: true,
    reads: ({ json, path, rows }) => { assert.equal(parseGlobalPaymentPage(json, path)._embedded.records.length, rows.length); },
  },
  "effects-page": {
    guarded: true,
    reads: ({ json, path, rows }) => { assert.equal(parseGlobalEffectPage(json, path)._embedded.records.length, rows.length); },
  },
  "fee-stats": {
    reads: ({ json }) => {
      const market = readFeeMarket(json);
      assert.ok(market.charged && market.bid && market.baseFee && market.lastLedger, "both fee ladders, the base fee and the ledger are read");
      assert.ok(market.capacity !== null && market.capacity >= 0);
      assert.ok(BigInt(market.charged.p50) >= BigInt(market.baseFee), "the median charge is at least the base fee");
      assert.ok(suggestFees(market), "a fee can be suggested from it");
    },
  },

  "transaction-payment": {
    guarded: true,
    reads: reading => {
      const tx = transaction(reading);
      assert.equal(tx.successful, true);
      assert.equal(decodeTransactionOutcome(tx.result_xdr).code, tx.fee_bump_transaction ? "txFeeBumpInnerSuccess" : "txSuccess");
    },
  },
  "transaction-operations-payment": {
    reads: ({ sample, json, body }) => {
      const tx = parent("transaction-payment");
      assert.ok(sample.path.includes(tx.hash), "the operations were recorded for the recorded transaction");
      const { records: operations, complete } = parseTransactionOperations(json, tx);
      assert.ok(complete, "the page holds every operation of the transaction");
      const payment = operations.find(operation => operation.type === "payment");
      assert.ok(payment, "the transaction holds the payment it was found by");
      assertText(payment.amount, decimal, "the amount is an exact decimal string");
      // The same text Orion sent, read straight from the recording.
      assert.equal(recordsOf(JSON.parse(body)).find(row => row.id === payment.id)?.amount, payment.amount);
      assert.ok(StrKey.isValidEd25519PublicKey(String(payment.from)) && typeof payment.to === "string");
      assert.ok(operationDescription(payment).text);
    },
  },
  "transaction-effects-payment": {
    reads: ({ json, url, rows }) => {
      const tx = parent("transaction-payment"), operations = operationsOf("transaction-operations-payment", tx);
      const effects = parseTransactionEffectPage(json, tx, operations)._embedded.records;
      const payment = operations.find(operation => operation.type === "payment")!;
      const credited = effects.find(effect => effect.type === "account_credited" && effect.amount === payment.amount);
      // A transaction with more effects than a page holds may carry this payment's on a later page.
      if (rows.length < Number(url.searchParams.get("limit"))) assert.ok(credited, "the payment's credit is among the transaction's effects");
    },
  },
  "operation-payment": {
    guarded: true,
    reads: ({ json, path }) => {
      const operation = parseOperationDetail(json, path.split("/")[2]);
      assert.equal(operation.type, "payment");
      assertText(operation.amount, decimal, "the amount is an exact decimal string");
    },
  },
  "operation-effects-payment": {
    guarded: true,
    reads: ({ json, path, rows }) => {
      const effects = parseEffectPage(json, path)._embedded.records;
      assert.equal(effects.length, rows.length);
      assert.ok(effects.some(effect => effect.type === "account_credited") && effects.some(effect => effect.type === "account_debited"));
    },
  },
  "transaction-invoke-contract": {
    guarded: true,
    reads: reading => { assert.equal(transaction(reading).successful, true); },
  },
  "transaction-operations-invoke-contract": {
    reads: ({ json }) => {
      const { records: operations } = parseTransactionOperations(json, parent("transaction-invoke-contract"));
      const calls = operations.filter(operation => operation.type === "invoke_host_function");
      assert.ok(calls.length > 0);
      calls.forEach(assertInvocation);
    },
  },
  "operation-invoke-contract": {
    guarded: true,
    reads: ({ json, path }) => { assertInvocation(parseOperationDetail(json, path.split("/")[2])); },
  },
  "transaction-failed": {
    guarded: true,
    reads: reading => {
      const tx = transaction(reading);
      assert.equal(tx.successful, false);
      const { code } = decodeTransactionOutcome(tx.result_xdr);
      assert.ok(code && code !== "txSuccess" && code !== "txFeeBumpInnerSuccess", "the result says how it failed");
      assertText(tx.fee_charged, integer, "a failed transaction still paid its fee");
    },
  },
  "transaction-fee-bump": {
    guarded: true,
    reads: reading => {
      const tx = transaction(reading), inner = tx.inner_transaction?.hash;
      assert.equal(tx.fee_bump_transaction?.hash, tx.hash, "the record is the fee bump");
      assert.ok(inner && inner !== tx.hash, "it names the transaction it paid for");
      assert.equal(parseTransactionDetail(reading.json, inner).hash, tx.hash, "the inner hash finds the same record");
      assert.ok(StrKey.isValidEd25519PublicKey(String((reading.json as Row).fee_account)));
      assert.match(decodeTransactionOutcome(tx.result_xdr).code ?? "", /^txFeeBumpInner/);
    },
  },

  ledger: {
    guarded: true,
    reads: ({ json, path }) => {
      const sequence = Number(path.split("/")[2]), header = (json as Row).header_xdr;
      assert.ok(isLedgerDetailRecord(json, sequence));
      assert.ok(ledgerTotalCoins(json, sequence) !== null);
      const close = readCloseValue(header, sequence);
      assert.ok(close, "the header names how the ledger closed");
      assert.equal(ledgerCloseMilliseconds(json), close.closeMs);
      assert.equal(Math.floor(close.closeMs / 1000) * 1000, Date.parse(json.closed_at), "the header and the record agree on the close time");
      assert.ok(close.leader === null || StrKey.isValidEd25519PublicKey(close.leader));
    },
  },
  "ledger-transactions-200": {
    guarded: true,
    reads: reading => {
      const rows = assertTransactionPage(reading), ledger = record("ledger");
      assert.ok(rows.every(row => row.ledger === ledger.sequence));
      const total = Number(ledger.successful_transaction_count) + Number(ledger.failed_transaction_count);
      if (!reading.sample.records && total <= 200) {
        const fees = summarizeLedgerFees(rows, total);
        assert.ok(fees.complete, "one page holds every transaction of a ledger this small");
        assert.equal(rows.filter(row => row.successful).length, ledger.successful_transaction_count);
      }
    },
  },
  "ledger-transactions-50": {
    guarded: true,
    reads: reading => {
      const rows = assertTransactionPage(reading);
      assert.ok(rows.every(row => row.ledger === record("ledger").sequence));
    },
  },
  "ledger-operations": {
    guarded: true,
    reads: ({ json, path, rows }) => { assert.equal(parseLedgerOperationPage(json, path)._embedded.records.length, rows.length); },
  },
  "ledger-effects": {
    guarded: true,
    reads: ({ json, path, rows }) => { assert.equal(parseEffectPage(json, path)._embedded.records.length, rows.length); },
  },

  account: {
    guarded: true,
    reads: ({ json, path, body }) => {
      const account = parseAccountDetail(json, path.split("/")[2]);
      const native = account.balances.find(balance => balance.asset_type === "native");
      assertText(native?.balance, decimal, "the XLM balance is an exact decimal string");
      // A sequence number is beyond what a JSON number holds exactly, so it has to arrive as text.
      assertText(account.sequence, integer, "the sequence number is an exact integer string");
      assert.equal((JSON.parse(body) as Row).sequence, account.sequence);
    },
  },
  "account-operations": {
    guarded: true,
    reads: ({ json, path, rows }) => { assert.equal(parseAccountActivityPage(json, path)._embedded.records.length, rows.length); },
  },
  "account-payments": {
    guarded: true,
    reads: ({ json, path, rows }) => {
      const payments = parseAccountPaymentsPage(json, path)._embedded.records, owner = path.split("/")[2];
      assert.equal(payments.length, rows.length);
      // A Soroban operation in the feed claims no classic roles; a payment names both of its parties.
      for (const { paymentParties: parties } of payments.filter(payment => payment.type === "payment")) {
        assert.ok(parties && (parties.sender === owner || parties.recipient === owner), "a payment names the account as its sender or its recipient");
      }
    },
  },

  "assets-page": {
    guarded: true,
    reads: ({ json, url, rows }) => {
      const assets = parseIssuedAssetCollectionPage(json, url)._embedded.records;
      assert.equal(assets.length, rows.length);
      // An asset is its code and its issuer together.
      assert.equal(new Set(assets.map(asset => `${asset.asset_code}:${asset.asset_issuer}`)).size, assets.length);
      assert.ok(assets.every(asset => StrKey.isValidEd25519PublicKey(asset.asset_issuer)));
    },
  },
  "asset-stored-logo": {
    guarded: true,
    reads: ({ json, url }) => {
      const id = `${url.searchParams.get("asset_code")}:${url.searchParams.get("asset_issuer")}`;
      const asset = parseIssuedAssetLookup(json, id);
      assert.ok(asset, "the lookup returns the asset it was asked for");
      // Orion keeps a copy of the logo under the SHA-256 of its bytes.
      const logo = asset.logo as { url: string; sha256: string; width: number; height: number };
      assert.match(logo.sha256, /^[0-9a-f]{64}$/);
      assert.equal(logo.url, `${ORION_ORIGIN}/assets/logos/${logo.sha256}`);
      assert.ok(Number.isInteger(logo.width) && Number.isInteger(logo.height) && logo.width > 0 && logo.height > 0);
      assert.ok(assetRecordLogo(asset)?.endsWith(logo.sha256), "the stored logo is the one shown");
    },
  },
  "asset-issuer-logo": {
    guarded: true,
    reads: ({ json, url }) => {
      const id = `${url.searchParams.get("asset_code")}:${url.searchParams.get("asset_issuer")}`;
      const asset = parseIssuedAssetLookup(json, id);
      assert.ok(asset, "the lookup returns the asset it was asked for");
      // No stored copy: the only logo is a URL the issuer chose, on a host the issuer chose.
      assert.equal(asset.logo ?? null, null);
      assert.ok(typeof asset.logo_url === "string" && asset.logo_url.length > 0);
      assert.ok(!asset.logo_url.startsWith(`${ORION_ORIGIN}/`), "it is not a copy Orion keeps");
    },
  },

  "pools-page": {
    guarded: true,
    reads: ({ json, path, rows }) => { assert.equal(parsePoolDirectoryPage(json, path)._embedded.records.length, rows.length); },
  },
  pool: {
    guarded: "admitted",
    reads: ({ json, path }) => {
      // The pool's id is the hash of its two reserve assets and fee, so the record proves its own identity.
      assert.notEqual(classifyPoolDetail(json, path.split("/")[2]), "invalid");
    },
  },
  "claimable-balances-page": {
    guarded: true,
    reads: ({ json, url, rows }) => {
      const balances = parseClaimableCollectionPage(json, url)._embedded.records;
      assert.equal(balances.length, rows.length);
      for (const balance of balances) assertText(balance.amount, decimal, "a claimable amount is an exact decimal string");
    },
  },
  "claimable-balance": {
    guarded: "admitted",
    reads: ({ json, path }) => { assert.ok(hasClaimableBalanceIdentity(json, path.split("/")[2])); },
  },

  "order-book": {
    guarded: true,
    reads: ({ json, url }) => {
      const limit = Number(url.searchParams.get("limit"));
      const book = parseMarketOrderBook(json, { base: "native", counter: `${url.searchParams.get("buying_asset_code")}:${url.searchParams.get("buying_asset_issuer")}` }, limit);
      const prices = (side: { price: string }[]) => side.map(level => Number(level.price));
      const bids = prices(book.bids), asks = prices(book.asks);
      assert.ok(bids.length > 0 && asks.length > 0 && bids.length <= limit && asks.length <= limit);
      assert.deepEqual(bids, [...bids].sort((a, b) => b - a), "bids fall from the best price");
      assert.deepEqual(asks, [...asks].sort((a, b) => a - b), "asks rise from the best price");
      assert.ok(bids[0] < asks[0], "the best bid is below the best ask");
    },
  },
  trades: {
    guarded: true,
    reads: ({ json, url, rows }) => {
      const request = marketTradeRequest(url);
      assert.ok(request);
      assert.equal(parseMarketTradePage(json, request)._embedded.records.length, rows.length);
    },
  },
  "trade-aggregations": {
    reads: ({ json, path, url }) => {
      const history = parseMarketHistory(json, path);
      assert.equal(history.from, Number(url.searchParams.get("start_time")));
      assert.equal(history.to, Number(url.searchParams.get("end_time")));
      assert.ok(history.records.length > 0 && history.records.length <= history.points.length);
      assert.ok(history.records.every(row => (Number(row.timestamp) - history.from) % history.resolution === 0), "every bucket sits on the UTC grid");
    },
  },

  "trade-aggregations-latest": {
    guarded: true,
    reads: ({ json, path }) => {
      const { records } = parseMarketHistory(json, path);
      assert.equal(records.length, 1, "the newest day that traded");
    },
  },
  "transaction-dex-history": accepted,
  "markets-page": {
    reads: ({ json, path, rows }) => {
      const markets = parseAssetMarkets(json, undefined, path)._embedded.records;
      assert.equal(markets.length, rows.length);
      assert.ok(markets.every(market => market.base_asset !== market.counter_asset));
    },
  },
  "market-liquidity": accepted,
  "cex-latest": {
    guarded: true,
    reads: ({ json }) => {
      const { quote } = parseCexLatest(json);
      assert.ok(quote.usd.price > 0 && quote.btc.price > 0, "XLM has a price in dollars and in bitcoin");
    },
  },
  "cex-candles": accepted,
  "transaction-candles": accepted,

  "asset-holders": {
    guarded: true,
    reads: ({ json, path, url, rows }) => {
      const [code, issuer] = path.split("/")[2].split("-");
      const holders = parseAssetHolders(json, `${code}:${issuer}`, { path: url })._embedded.records;
      assert.ok(holders.length > 0 && holders.length <= rows.length);
      // Largest first: the page is the top of the asset's holder list.
      assertText(holders[0].balance, decimal, "a holding is an exact decimal string");
      assert.ok(StrKey.isValidEd25519PublicKey(holders[0].address) || StrKey.isValidContract(holders[0].address));
    },
  },
  "asset-holder-distribution": accepted,
  "asset-transfers": accepted,
  "asset-transfer-history": accepted,
  "asset-pools": accepted,
  "pool-statistics": { guarded: "admitted", reads: () => {} },
  "pool-operations": accepted,
  "pool-trades": accepted,
  "claimable-sample": accepted,

  contract: {
    guarded: true,
    reads: ({ json, path }) => {
      const id = path.split("/")[2];
      assert.equal(parseContractSummary(json, id).contract_id, id);
    },
  },
  "contract-invocations": {
    guarded: true,
    reads: ({ json, path, rows }) => {
      const calls = parseContractInvocationPage(json, path)._embedded.records;
      assert.equal(calls.length, rows.length);
      for (const call of calls) {
        assert.equal(call.contract_id, path.split("/")[2]);
        assert.match(call.function_name, /^[A-Za-z0-9_]{1,32}$/, "each call names its function");
      }
    },
  },
  "contract-expiry": accepted,
  "contract-statistics": accepted,
  "contract-fees": accepted,
  "contract-flows": accepted,
  "transaction-invocations": {
    guarded: "admitted",
    reads: ({ json, path }) => {
      const hash = path.split("/")[2];
      const trace = parseTransactionInvocationTrace(json, hash);
      assert.ok(trace, "the call tree of the recorded transaction is read");
    },
  },
  "watch-changes": { guarded: "admitted", reads: () => {} },
  "soroban-settings": {
    guarded: true,
    reads: ({ json }) => {
      // The reader shows a missing section as unavailable, so the recording has to carry all five.
      const { compute, ledger_access, bandwidth, state_archival, rent_model } = parseSorobanSettings(json);
      assert.ok(compute && ledger_access && bandwidth && state_archival && rent_model);
      assertText(compute.tx_max_instructions, integer, "a limit is an exact integer string");
    },
  },
  "network-quorum": { ...accepted, liveOnly: true },
  "network-upgrades": { ...accepted, liveOnly: true },
  "validator-participation": { ...accepted, liveOnly: true },

  "problem-not-found": {
    reads: async ({ response, sample }) => {
      assert.equal(response.status, 404);
      assert.equal(response.headers.get("content-type"), problemType(sample), "a problem document keeps its own type");
      assert.equal(response.headers.get("cache-control"), "no-store");
      const failure = readFailure(await orionResponseError(response));
      assert.deepEqual(failure, { status: 404, message: "This record was not found on Stellar mainnet." });
    },
  },
  "problem-bad-request": {
    reads: async ({ response, sample }) => {
      assert.equal(response.status, 400);
      assert.equal(response.headers.get("content-type"), problemType(sample));
      assert.equal(readFailure(await orionResponseError(response)).status, 400);
    },
  },
  "ledger-stream": {
    reads: ({ body, response }) => {
      assert.equal(response.headers.get("content-type"), "text/event-stream");
      assert.equal(response.headers.get("cache-control"), "no-cache, no-transform");
      assert.match(body, /^retry: \d+$/m, "the stream sets the reconnection delay");
      const events = streamEvents(body);
      // The readers reset their silence timers on this event, so it has to keep its name.
      assert.ok(events.some(event => event.event === "heartbeat"), "a heartbeat arrives as its own event");
      const ledgers = events.filter(event => event.event === "message");
      assert.ok(ledgers.length > 0);
      for (const { data, id } of ledgers) {
        const [ledger] = parseLiveSnapshotRecords<Row>("ledgers", { _embedded: { records: [JSON.parse(data)] } });
        assert.equal(id, ledger.paging_token, "a reconnecting reader resumes from the ledger it last received");
        assert.ok(readCloseValue(ledger.header_xdr, Number(ledger.sequence)));
      }
    },
  },
};

test("every recorded Orion response has a contract check, and every check has a recording", () => {
  const known = [...index.samples, ...index.missing].map(sample => sample.name).sort();
  const expected = Object.keys(checks).filter(name => live || !checks[name].liveOnly).sort();
  assert.deepEqual(known, expected);
  // A live run may find no failed transaction among the newest; the committed recordings hold every sample.
  if (!live) assert.deepEqual(index.missing, []);
});

for (const sample of index.samples) {
  test(`Orion ${sample.path.split("?")[0]} is read as the provider sends it (${sample.name})`, async () => {
    const check = checks[sample.name], body = recording(sample.name);
    const response = await relayed(sample, body);
    assert.equal(response.status, sample.status);
    assert.equal(response.headers.get("x-content-type-options"), "nosniff");
    const stream = sample.type.startsWith("text/event-stream");
    const served = sample.status === 200 ? await response.clone().text() : body;
    if (stream) assert.equal(served, body, "the stream is passed through as it arrives");
    else if (sample.status === 200) {
      // Orion labels its JSON `application/hal+json`, which the edge would leave uncompressed.
      assert.equal(response.headers.get("content-type"), "application/json");
      assertFaithful(body, served);
    }
    if (check.guarded) {
      const empty = await relayed(sample, "{}");
      assert.equal(response.status, 200);
      if (check.guarded === true) {
        assert.ok(leased(response), "the relay's parser accepts the recording and leases it");
        assert.ok(!leased(empty), "an answer with nothing in it is not leased");
      } else {
        assert.notEqual(empty.status, 200, "an answer with nothing in it is refused");
      }
    }
    const json: unknown = stream ? null : JSON.parse(served);
    await check.reads({
      sample, path: sample.path, url: new URL(sample.path, ORION_ORIGIN), body, json, rows: recordsOf(json), response,
    });
  });
}
