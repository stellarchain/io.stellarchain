import type { Page } from "@playwright/test";
import { Address, nativeToScVal } from "@stellar/stellar-sdk/base";
import { USDC } from "../../src/lib/explorer-discovery";
import { parseUtcDay, UTC_DAY_MS } from "../../src/lib/utc-day";

// Synthetic Horizon responses for UI-only regression checks. Never imported by
// application code; live-data scenarios remain separate and keep their assertions.
const contract = "CBGSBKYMYO6OMGHQXXNOBRGVUDFUDVC2XLC3SXON5R2SNXILR7XCKKY3";
const source = "GBFJ5TMQINXXKN2CO3NFT2ESI4RZONHHBQ65CFWSWYUWUDSIPU6HWET2";
const recipient = "GDUY7J7A33TQWOSOQGDO776GGLM3UQERL4J3SPT56F6YS4ID7MLDERI4";
const pool = "a468d41d8e9b8f3c7209651608b74b7db7ac9952dcae0cdf24871d1d9c7b0088";
const sequence = 65361580;
const closed = "2026-11-07T23:25:42Z";
const ledger = {
  id: "f".repeat(64),
  hash: "f".repeat(64),
  paging_token: String(sequence),
  sequence,
  closed_at: closed,
  successful_transaction_count: 99,
  failed_transaction_count: 1,
  operation_count: 100,
  base_fee_in_stroops: 100,
  base_reserve_in_stroops: 5000000,
  protocol_version: 23,
  max_tx_set_size: 1000,
  total_coins: "100000000000.0000000",
  fee_pool: "1.0000000",
  _links: {},
};
const transactions = Array.from({ length: 100 }, (_, index) => {
  const hash = (index + 1).toString(16).padStart(8, "0") + "a".repeat(56);
  return {
    id: hash,
    hash,
    paging_token: (
      (BigInt(sequence) << BigInt(32)) +
      (BigInt(100 - index) << BigInt(12))
    ).toString(),
    ledger: sequence,
    successful: index !== 99,
    source_account: source,
    fee_charged: "100",
    operation_count: 1,
    created_at: closed,
    memo_type: "none",
    _links: {},
  };
});
const operations = transactions.map((tx) => ({
  id: (BigInt(tx.paging_token) + BigInt(1)).toString(),
  paging_token: (BigInt(tx.paging_token) + BigInt(1)).toString(),
  type: "invoke_host_function",
  type_i: 24,
  source_account: source,
  transaction_hash: tx.hash,
  transaction_successful: tx.successful,
  created_at: closed,
  function: "invoke_contract",
  parameters: [
    { type: "Address", value: new Address(contract).toScVal().toXdr("base64") },
    {
      type: "Symbol",
      value: nativeToScVal("harvest", { type: "symbol" }).toXdr("base64"),
    },
  ],
  _links: {},
}));
export const scopedRowIds = {
  account: source,
  contract,
  ledger: sequence,
  transaction: transactions[0].hash,
  pool,
};

const payment = {
  id: operations[1].id,
  paging_token: operations[1].paging_token,
  transaction_hash: operations[1].transaction_hash,
  transaction_successful: true,
  source_account: source,
  created_at: closed,
  type: "path_payment_strict_send",
  type_i: 13,
  from: source,
  to: recipient,
  amount: "1.2345678",
  asset_type: "native",
  source_amount: "2.0000000",
  source_asset_type: "credit_alphanum4",
  source_asset_code: "USDC",
  source_asset_issuer: recipient,
  destination_min: "1.0000000",
  path: [],
};
const amountArgument = "1.2345678";
const activityInvocation = {
  ...operations[0],
  parameters: [
    ...operations[0].parameters,
    { type: "Address", value: new Address(source).toScVal().toXdr("base64") },
    { type: "String", value: nativeToScVal(amountArgument).toXdr("base64") },
  ],
};
const activityOperations = [activityInvocation, payment, ...operations.slice(2)];
const joinedActivityOperations = activityOperations.map((op, index) => ({
  ...op,
  transaction: transactions[index],
}));
const poolRecord = {
  id: pool,
  paging_token: pool,
  type: "constant_product",
  total_shares: "100.0000000",
  total_trustlines: "2",
  fee_bp: 30,
  reserves: [
    { asset: "native", amount: "100.0000000" },
    { asset: USDC, amount: "200.0000000" },
  ],
  last_modified_ledger: sequence,
  last_modified_time: closed,
};
const accountRecord = {
  account_id: source,
  sequence: "1",
  subentry_count: 0,
  last_modified_ledger: sequence,
  last_modified_time: closed,
  balances: [{ asset_type: "native", balance: "100.0000001" }],
  thresholds: { low_threshold: 1, med_threshold: 1, high_threshold: 1 },
  flags: {},
  signers: [{ key: source, weight: 1, type: "ed25519_public_key" }],
  data: {},
  num_sponsored: 0,
  num_sponsoring: 0,
};
const calls = [{
  id: operations[0].id,
  paging_token: operations[0].paging_token,
  transaction_hash: transactions[0].hash,
  source_account: source,
  contract_id: contract,
  function_name: "harvest",
  successful: true,
  closed_at: closed,
  ledger_sequence: sequence,
  parameters: [source, amountArgument],
}];

// Activity journeys opt into an explicit request boundary. The chart and
// reference reads here are ancillary and have no observations in this fixture.
const activityRoutes = new Set([
  "/ledgers", "/transactions", "/operations", "/fee_stats",
  "/assets", "/trade_aggregations", "/prices/cex/latest", "/statistics/markets/vwap",
  "/statistics/accounts", "/statistics/payments", "/statistics/contracts",
  `/accounts/${source}`,
  `/accounts/${source}/activity`, `/accounts/${source}/value-history`,
  `/accounts/${source}/operations`, `/accounts/${source}/payments`, `/accounts/${source}/transactions`,
  `/contracts/${contract}`, `/contracts/${contract}/invocations`, `/contracts/${contract}/transactions`,
  `/ledgers/${sequence - 1}`, `/ledgers/${sequence}`,
  `/ledgers/${sequence}/operations`, `/ledgers/${sequence}/transactions`,
  `/liquidity_pools/${pool}`, `/liquidity_pools/${pool}/operations`,
  ...transactions.flatMap(({ hash }) => [
    `/transactions/${hash}`, `/transactions/${hash}/operations`, `/transactions/${hash}/effects`,
  ]),
]);

const poolStatisticsPath = `/liquidity_pools/${pool}/statistics`;

function poolStatisticsResponse(params: URLSearchParams) {
  const from = params.get("from"), to = params.get("to");
  if (params.size !== 5 || params.get("resolution") !== "1d" || params.get("limit") !== "30" ||
      params.get("order") !== "asc" || from === null || to === null) return null;
  const first = parseUtcDay(from), last = parseUtcDay(to);
  if (first === null || last === null || last < first || last - first >= 30 * UTC_DAY_MS) return null;
  return {
    network: "public",
    liquidity_pool_id: pool,
    pool_id: pool,
    resolution: "1d",
    granularity: "1d",
    order: "asc",
    from,
    to,
    as_of: new Date(last + UTC_DAY_MS).toISOString(),
    coverage: { complete: false, reason: "unindexed_pool_history", source: "measured_pool_trades_and_operations" },
    has_more: false,
    _embedded: { records: [] },
  };
}

function collection<T extends { paging_token?: string }>(
  url: URL,
  records: T[],
  /** The most rows the source returns at once, when that is fewer than the request allows. */
  cap = Infinity,
) {
  const cursor = url.searchParams.get("cursor");
  const start = cursor
    ? records.findIndex((record) => record.paging_token === cursor) + 1
    : 0;
  const limit = Math.min(Number(url.searchParams.get("limit") ?? 50), cap);
  const page = records.slice(start, start + limit),
    more = start + limit < records.length;
  const next = new URL(
    url.pathname.replace(/^\/api\/orion/, ""),
    "https://pubnet.stellarchain.io",
  );
  next.search = url.search;
  if (more) next.searchParams.set("cursor", page.at(-1)!.paging_token!);
  return {
    _embedded: { records: page },
    has_more: more,
    _links: more ? { next: { href: next.toString() } } : {},
  };
}

/** An empty StellarChain Directory: tests see no labels unless they install their own. */
export const emptyDirectory = {
  source: "https://directory.stellarchain.io",
  fetched_at: "2026-11-26T00:00:00.000Z",
  stale: false,
  digests: { addresses: "0".repeat(64), assets: "0".repeat(64) },
  addresses: [] as unknown[],
  assets: [] as unknown[],
};

export async function installScopedRowFixtures(page: Page, { activityOrigin, ledgerTransactionsPerPage }: {
  activityOrigin?: string;
  /** Serve the ledger's transactions this many at a time, so a journey can watch an older page arrive. */
  ledgerTransactionsPerPage?: number;
} = {}) {
  // Page routes do not intercept SharedWorker traffic. Keep isolated cases on
  // the finite polling transport so they never open real upstream streams.
  await page.addInitScript(() => Object.assign(window, { SharedWorker: undefined }));
  // Labels come from the live directory in production; fixtures stay isolated from it.
  await page.route("**/api/directory", (route) => {
    const request = route.request();
    if (activityOrigin && (new URL(request.url()).origin !== activityOrigin || request.method() !== "GET"))
      return route.fallback();
    return route.fulfill({ json: emptyDirectory });
  });
  const operationRecords = activityOrigin ? activityOperations : operations;
  await page.route("**/api/orion/**", async (route) => {
    const request = route.request(), url = new URL(request.url()),
      path = url.pathname.replace(/^\/api\/orion/, ""),
      streaming = request.headers().accept?.includes("text/event-stream");
    if (activityOrigin) {
      if (url.origin !== activityOrigin || request.method() !== "GET") return route.fallback();
      if (path === poolStatisticsPath) {
        const statistics = !streaming && poolStatisticsResponse(url.searchParams);
        return statistics ? route.fulfill({ json: statistics }) : route.fallback();
      }
      if (!activityRoutes.has(path)) return route.fallback();
    }
    if (streaming) {
      const record = path === "/ledgers" ? ledger : transactions[0];
      await route.fulfill({
        contentType: "text/event-stream",
        body: `data: ${JSON.stringify(record)}\n\n`,
      });
      return;
    }
    let body: unknown;
    if (activityOrigin && path === `/accounts/${source}`) body = accountRecord;
    else if (activityOrigin && path === `/accounts/${source}/payments`) body = collection(url, [payment]);
    else if (activityOrigin && path === "/operations" && url.searchParams.get("join") === "transactions")
      body = collection(url, joinedActivityOperations);
    else if (activityOrigin && path === `/liquidity_pools/${pool}`) body = poolRecord;
    else if (activityOrigin && path === `/liquidity_pools/${pool}/operations`) body = collection(url, [payment]);
    else if (activityOrigin && path === `/contracts/${contract}/invocations`) body = collection(url, calls);
    else if (path === `/contracts/${contract}`)
      body = {
        contract_id: contract,
        executable_type: "wasm",
        name: "UI test contract",
        functions: [],
      };
    else if (path === `/ledgers/${sequence}`) body = ledger;
    else if (path === `/ledgers/${sequence - 1}`) body = {
      sequence: sequence - 1,
      closed_at: new Date(Date.parse(closed) - 5_000).toISOString(),
    };
    else if (path === `/ledgers/${sequence}/transactions`)
      body = collection(url, transactions, ledgerTransactionsPerPage);
    else if (path.endsWith("/transactions") || path === "/transactions")
      body = collection(url, transactions);
    else if (/^\/transactions\/[a-f\d]{64}\/operations$/.test(path))
      body = collection(
        url,
        operationRecords.filter((op) => path.includes(op.transaction_hash)),
      );
    else if (path.endsWith("/operations") || path === "/operations")
      body = collection(url, operationRecords);
    else if (/^\/transactions\/[a-f\d]{64}$/.test(path))
      body = transactions.find((tx) => path.endsWith(tx.hash));
    else if (path === "/ledgers") body = collection(url, [ledger]);
    else if (path === "/fee_stats") {
      const percentiles = Object.fromEntries(
        [
          "min",
          "max",
          "mode",
          "p10",
          "p20",
          "p30",
          "p40",
          "p50",
          "p60",
          "p70",
          "p80",
          "p90",
          "p95",
          "p99",
        ].map((key) => [key, "100"]),
      );
      body = {
        last_ledger: String(sequence),
        last_ledger_base_fee: "100",
        ledger_capacity_usage: "0.1",
        fee_charged: percentiles,
        max_fee: percentiles,
      };
    } else body = collection(url, []);
    await route.fulfill({
      contentType: "application/json",
      body: JSON.stringify(body),
    });
  });
}
