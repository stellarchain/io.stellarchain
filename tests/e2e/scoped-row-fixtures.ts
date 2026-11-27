import type { Page } from "@playwright/test";
import { Address, nativeToScVal } from "@stellar/stellar-sdk/base";

// Synthetic Horizon responses for UI-only regression checks. Never imported by
// application code; live-data scenarios remain separate and keep their assertions.
const contract = "CBGSBKYMYO6OMGHQXXNOBRGVUDFUDVC2XLC3SXON5R2SNXILR7XCKKY3";
const source = "GBFJ5TMQINXXKN2CO3NFT2ESI4RZONHHBQ65CFWSWYUWUDSIPU6HWET2";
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

function collection<T extends { paging_token?: string }>(
  url: URL,
  records: T[],
) {
  const cursor = url.searchParams.get("cursor");
  const start = cursor
    ? records.findIndex((record) => record.paging_token === cursor) + 1
    : 0;
  const limit = Number(url.searchParams.get("limit") ?? 50);
  const page = records.slice(start, start + limit),
    more = start + limit < records.length;
  const next = new URL(
    url.pathname.replace(/^\/api\/horizon/, ""),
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

export async function installScopedRowFixtures(page: Page) {
  // Page routes do not intercept SharedWorker traffic. Keep isolated cases on
  // the finite polling transport so they never open real upstream streams.
  await page.addInitScript(() => Object.assign(window, { SharedWorker: undefined }));
  // Labels come from the live directory in production; fixtures stay isolated from it.
  await page.route("**/api/directory", (route) => route.fulfill({ json: emptyDirectory }));
  await page.route("**/api/horizon/**", async (route) => {
    const url = new URL(route.request().url()),
      path = url.pathname.replace(/^\/api\/horizon/, "");
    if (route.request().headers().accept?.includes("text/event-stream")) {
      const record = path === "/ledgers" ? ledger : transactions[0];
      await route.fulfill({
        contentType: "text/event-stream",
        body: `data: ${JSON.stringify(record)}\n\n`,
      });
      return;
    }
    let body: unknown;
    if (path === `/contracts/${contract}`)
      body = {
        contract_id: contract,
        executable_type: "wasm",
        name: "UI test contract",
        functions: [],
      };
    else if (path === `/ledgers/${sequence}`) body = ledger;
    else if (path.endsWith("/transactions") || path === "/transactions")
      body = collection(url, transactions);
    else if (/^\/transactions\/[a-f\d]{64}\/operations$/.test(path))
      body = collection(
        url,
        operations.filter((op) => path.includes(op.transaction_hash)),
      );
    else if (path.endsWith("/operations") || path === "/operations")
      body = collection(url, operations);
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
