import { Config, Horizon } from "@stellar/stellar-sdk";
import { createSingleFlight, ORION_READ_STARTED_AT_HEADER } from "./request-control";
import { orionResponseError, preserveSdkFailure } from "./orion-error";
import { ORION_ORIGIN } from "./orion-origin.mjs";
import {
  type Analytics,
  type Ledger,
  type Operation,
  type Statistic,
  type Transaction,
} from "./stellar-model";

const SDK_TIMEOUT_MS = 20_000;
Config.setTimeout(SDK_TIMEOUT_MS);
const transportUrl =
  typeof window === "undefined"
    ? ORION_ORIGIN
    : new URL("/api/horizon/", window.location.origin).toString();
export const stellar = new Horizon.Server(transportUrl, {
  allowHttp: transportUrl.startsWith("http:"),
});
stellar.httpClient.interceptors.response.use(response => response, preserveSdkFailure);
const request = createSingleFlight();

export function toLedger(record: Horizon.ServerApi.LedgerRecord): Ledger {
  const {
    id,
    paging_token,
    sequence,
    hash,
    closed_at,
    successful_transaction_count,
    failed_transaction_count,
    operation_count,
    tx_set_operation_count,
    max_tx_set_size,
    base_fee_in_stroops,
    base_reserve_in_stroops,
    protocol_version,
    header_xdr,
  } = record;
  return {
    id,
    paging_token,
    sequence,
    hash,
    closed_at,
    successful_transaction_count,
    failed_transaction_count,
    operation_count,
    // These optional closed-ledger fields report evidence only when present.
    tx_set_operation_count: tx_set_operation_count ?? undefined,
    max_tx_set_size: max_tx_set_size ?? undefined,
    base_fee_in_stroops,
    base_reserve_in_stroops,
    protocol_version,
    header_xdr: header_xdr ?? undefined,
  };
}

export function toTransaction(
  record: Horizon.ServerApi.TransactionRecord | Transaction,
): Transaction {
  return {
    id: record.id,
    paging_token: record.paging_token,
    hash: record.hash,
    ledger: "ledger_attr" in record ? record.ledger_attr : record.ledger,
    successful: record.successful,
    source_account: record.source_account,
    fee_charged: typeof record.fee_charged === "number" ? String(record.fee_charged) : record.fee_charged,
    operation_count: record.operation_count,
    created_at: record.created_at,
  };
}

export function toOperation(
  record: Horizon.ServerApi.OperationRecord,
): Operation {
  return {
    id: record.id,
    paging_token: record.paging_token,
    type: record.type,
    source_account: record.source_account,
    transaction_hash: record.transaction_hash,
    transaction_successful: record.transaction_successful,
    created_at: record.created_at,
  };
}

async function orionJsonResponse(path: string, signal?: AbortSignal) {
  const response = await fetch(`${transportUrl.replace(/\/$/, "")}${path}`, {
    signal: signal ?? AbortSignal.timeout(15000),
  });
  if (!response.ok) throw await orionResponseError(response);
  return response;
}

export async function orionJson<T>(path: string, signal?: AbortSignal): Promise<T> {
  return (await orionJsonResponse(path, signal)).json() as Promise<T>;
}

/** Use the relay capture time, or the original browser request start when absent. */
export async function orionJsonObservation(path: string) {
  const clientStartedAt = Date.now();
  const response = await orionJsonResponse(path);
  const header = response.headers.get(ORION_READ_STARTED_AT_HEADER);
  const relayStartedAt = header && /^\d{1,16}$/.test(header) ? Number(header) : NaN;
  const startedAt = Number.isSafeInteger(relayStartedAt) ? relayStartedAt : clientStartedAt;
  const value: unknown = await response.json();
  return { value, startedAt };
}

export async function loadAnalytics(signal: AbortSignal): Promise<Analytics> {
  const categories = ["accounts", "payments", "contracts"] as const;
  const results = await Promise.allSettled(
    categories.map((category) =>
      request(`statistics:${category}`, () =>
        orionJson<{ _embedded: { records: Statistic[] } }>(
          `/statistics/${category}?limit=30&order=desc`,
        ),
      ),
    ),
  );
  const analytics: Analytics = {
    accounts: [],
    payments: [],
    contracts: [],
    errors: [],
  };
  if (signal.aborted) return analytics;
  results.forEach((result, index) => {
    if (result.status === "fulfilled")
      analytics[categories[index]] = result.value._embedded.records;
    else analytics.errors.push(categories[index]);
  });
  return analytics;
}

async function fetchSnapshot() {
  const [ledgers, transactions, fees] = await Promise.all([
    stellar.ledgers().order("desc").limit(60).call(),
    stellar.transactions().includeFailed(true).order("desc").limit(80).call(),
    stellar.feeStats().catch(() => null),
  ]);
  return {
    ledgers: ledgers.records.map(toLedger),
    transactions: transactions.records.map(toTransaction),
    fees,
  };
}
export const loadSnapshot = () => request("snapshot", fetchSnapshot);
