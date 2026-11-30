import { Config, Horizon } from "@stellar/stellar-sdk";
import { liveSnapshotPath, parseLiveSnapshotRecords } from "./live-snapshot-read";
import { createSingleFlight, ORION_READ_STARTED_AT_HEADER } from "./request-control";
import { orionResponseError, preserveSdkFailure } from "./orion-error";
import { IS_MAINNET, ORION_ORIGIN } from "./orion-origin.mjs";
import { ORION_EPOCH_HEADER } from "./network-epoch";
import { currentExplorerEpoch, scopedExplorerPath } from "./network-epoch-client";
import {
  type Analytics,
  type Ledger,
  type Statistic,
  type Transaction,
} from "./stellar-model";

const SDK_TIMEOUT_MS = 20_000;
Config.setTimeout(SDK_TIMEOUT_MS);
const transportUrl =
  typeof window === "undefined"
    ? ORION_ORIGIN
    : new URL("/api/horizon/", window.location.origin).toString();
const horizonServer = (url: string) => new Horizon.Server(url, { allowHttp: url.startsWith("http:") });
export const stellar = horizonServer(transportUrl);
stellar.httpClient.interceptors.response.use(response => response, preserveSdkFailure);
if (!IS_MAINNET) {
  stellar.httpClient.interceptors.request.use(request => {
    const epoch = currentExplorerEpoch();
    if (!epoch) return request;
    const headers = new Headers(request.headers);
    headers.set(ORION_EPOCH_HEADER, epoch);
    return { ...request, headers };
  });
}
const request = createSingleFlight();

export function streamAccountOperations(account: string, cursor: string, onmessage: (record: unknown) => void) {
  if (!IS_MAINNET && !currentExplorerEpoch()) return;
  // Horizon builds SSE from its server URL and preserves the query across reconnects.
  const server = IS_MAINNET ? stellar : horizonServer(scopedExplorerPath(transportUrl));
  return server.operations().forAccount(account).includeFailed(true).cursor(cursor).stream({ onmessage });
}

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

async function orionJsonResponse(path: string, signal?: AbortSignal) {
  const epoch = currentExplorerEpoch();
  const response = await fetch(`${transportUrl.replace(/\/$/, "")}${path}`, {
    ...(epoch && { headers: { [ORION_EPOCH_HEADER]: epoch } }),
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
  const read = async (path: string) => {
    const response = await orionJsonResponse(path, AbortSignal.timeout(SDK_TIMEOUT_MS));
    return response.json().catch((error: unknown) => {
      if (error instanceof SyntaxError) return null;
      throw error;
    });
  };
  const [ledgers, transactions, fees] = await Promise.all([
    read(liveSnapshotPath("ledgers")),
    read(liveSnapshotPath("transactions")),
    stellar.feeStats().catch(() => null),
  ]);
  return {
    ledgers: parseLiveSnapshotRecords<Horizon.ServerApi.LedgerRecord>("ledgers", ledgers).map(toLedger),
    transactions: parseLiveSnapshotRecords<Transaction>("transactions", transactions).map(toTransaction),
    fees,
  };
}
export const loadSnapshot = () => request("snapshot", fetchSnapshot);
