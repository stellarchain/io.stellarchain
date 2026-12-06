import { Horizon } from "@stellar/stellar-sdk";
import { liveSnapshotPath, parseLiveSnapshotRecords } from "./live-snapshot-read";
import { createSingleFlight, ORION_READ_STARTED_AT_HEADER, ORION_UPSTREAM_JSON_TIMEOUT_MS } from "./request-control";
import { httpReadOutcome, orionResponseError, preserveSdkFailure } from "./orion-error";
import { ORION_READ_FAILURE_HEADER } from "./orion-read-failure";
import { IS_MAINNET, ORION_ORIGIN } from "./orion-origin.mjs";
import { ORION_EPOCH_HEADER } from "./network-epoch";
import { currentExplorerEpoch, scopedExplorerPath } from "./network-epoch-client";
import { browserMonitoringPage, reportOrionRead } from "./browser-monitoring";
import {
  type Analytics,
  type Ledger,
  type Statistic,
  type Transaction,
} from "./stellar-model";

// Allow response transit and up to three five-second history checks on sandbox Workers.
const CLIENT_JSON_TIMEOUT_MS = ORION_UPSTREAM_JSON_TIMEOUT_MS + 5_000 + (IS_MAINNET ? 0 : 15_000);
const transportUrl =
  typeof window === "undefined"
    ? ORION_ORIGIN
    : new URL("/api/orion/", window.location.origin).toString();
const horizonServer = (url: string) => new Horizon.Server(url, { allowHttp: url.startsWith("http:") });
export const stellar = horizonServer(transportUrl);
stellar.httpClient.defaults.timeout = CLIENT_JSON_TIMEOUT_MS;
stellar.httpClient.interceptors.response.use(response => response, preserveSdkFailure);
if (IS_MAINNET && typeof window !== "undefined") {
  stellar.httpClient.interceptors.request.use(request => ({
    ...request, explorerSourcePage: browserMonitoringPage(),
  }));
} else if (!IS_MAINNET) {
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

async function orionJsonResponse(path: string, sourcePage: string | null, signal?: AbortSignal) {
  const epoch = currentExplorerEpoch();
  const deadline = AbortSignal.timeout(CLIENT_JSON_TIMEOUT_MS);
  const started = performance.now();
  const response = await fetch(`${transportUrl.replace(/\/$/, "")}${path}`, {
    ...(epoch && { headers: { [ORION_EPOCH_HEADER]: epoch } }),
    signal: signal ? AbortSignal.any([signal, deadline]) : deadline,
  }).catch(error => {
    if (!signal?.aborted) reportOrionRead(path, deadline.aborted ? "timeout" : "network_error", { duration: performance.now() - started }, sourcePage);
    throw error;
  });
  if (!response.ok) {
    const error = await orionResponseError(response);
    const outcome = httpReadOutcome(response.status, !!error.historyGap);
    if (outcome) reportOrionRead(path, outcome, {
      status: response.status, duration: performance.now() - started, ray: response.headers.get("cf-ray"),
      relayFailure: response.headers.get(ORION_READ_FAILURE_HEADER),
    }, sourcePage);
    throw error;
  }
  return response;
}

function responseJson(response: Response, path: string, sourcePage: string | null) {
  return response.json().catch(error => {
    if (error instanceof SyntaxError) reportOrionRead(path, "invalid_payload", { status: response.status }, sourcePage);
    throw error;
  });
}

export async function orionJson<T>(path: string, signal?: AbortSignal): Promise<T> {
  const sourcePage = browserMonitoringPage();
  return responseJson(await orionJsonResponse(path, sourcePage, signal), path, sourcePage) as Promise<T>;
}

/** Use the relay capture time, or the original browser request start when absent. */
export async function orionJsonObservation(path: string) {
  const clientStartedAt = Date.now();
  const sourcePage = browserMonitoringPage();
  const response = await orionJsonResponse(path, sourcePage);
  const header = response.headers.get(ORION_READ_STARTED_AT_HEADER);
  const relayStartedAt = header && /^\d{1,16}$/.test(header) ? Number(header) : NaN;
  const startedAt = Number.isSafeInteger(relayStartedAt) ? relayStartedAt : clientStartedAt;
  const value: unknown = await responseJson(response, path, sourcePage);
  return { value, startedAt };
}

export async function loadAnalytics(signal: AbortSignal): Promise<Analytics> {
  const sourcePage = browserMonitoringPage();
  const categories = ["accounts", "payments", "contracts"] as const;
  const results = await Promise.allSettled(
    categories.map((category) =>
      request(`statistics:${category}`, async () => {
        const body = await orionJson<{ _embedded?: { records?: Statistic[] } } | null>(
          `/statistics/${category}?limit=30&order=desc`,
        );
        const rows = body?._embedded?.records;
        if (!Array.isArray(rows) || rows.some(row => typeof row?.timestamp !== "string")) {
          reportOrionRead(`/statistics/${category}`, "invalid_payload", { status: 200 }, sourcePage);
          throw Error("Invalid overview analytics response.");
        }
        return rows;
      }),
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
      analytics[categories[index]] = result.value;
    else analytics.errors.push(categories[index]);
  });
  return analytics;
}

async function fetchSnapshot() {
  const sourcePage = browserMonitoringPage();
  const read = async <T,>(collection: "ledgers" | "transactions") => {
    const path = liveSnapshotPath(collection);
    const response = await orionJsonResponse(path, sourcePage);
    const body: unknown = await response.json().catch((error: unknown) => {
      if (error instanceof SyntaxError) return null;
      throw error;
    });
    try {
      return parseLiveSnapshotRecords<T>(collection, body);
    } catch (error) {
      reportOrionRead(path, "invalid_payload", { status: 200, ray: response.headers.get("cf-ray") }, sourcePage);
      throw error;
    }
  };
  const [ledgers, transactions] = await Promise.all([
    read<Horizon.ServerApi.LedgerRecord>("ledgers"),
    read<Transaction>("transactions"),
  ]);
  return {
    ledgers: ledgers.map(toLedger),
    transactions: transactions.map(toTransaction),
  };
}
export const loadSnapshot = () => request("snapshot", fetchSnapshot);
export const loadFeeStats = () => request("fee_stats", () => stellar.feeStats());
