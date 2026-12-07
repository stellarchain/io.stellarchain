import type { Horizon } from "@stellar/stellar-sdk";
import { liveSnapshotPath, parseLiveSnapshotRecords } from "./live-snapshot-read";
import { createSingleFlight, ORION_READ_STARTED_AT_HEADER, ORION_UPSTREAM_JSON_TIMEOUT_MS } from "./request-control";
import { httpReadOutcome, orionResponseError } from "./orion-error";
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
const transportUrl = (
  typeof window === "undefined"
    ? ORION_ORIGIN
    : new URL("/api/orion/", window.location.origin).toString()
).replace(/\/$/, "");
const request = createSingleFlight();

// Orion sends a heartbeat every 8 s. The shared worker allows a stream the same silence.
const STREAM_SILENCE_MS = 45_000;
const STREAM_RETRY_MS = 15_000;

/**
 * Announces an account's operations after `cursor`. The browser resumes a dropped stream by itself;
 * one that is refused or falls silent is reopened here, from the last record it delivered.
 * Returns the function that stops it.
 */
export function streamAccountOperations(account: string, cursor: string, onmessage: (record: unknown) => void) {
  if (typeof EventSource === "undefined" || (!IS_MAINNET && !currentExplorerEpoch())) return;
  const url = new URL(scopedExplorerPath(`${transportUrl}/accounts/${account}/operations?include_failed=true`));
  url.searchParams.set("cursor", cursor);
  let source: EventSource | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const reopenAfter = (delay: number) => {
    clearTimeout(timer);
    timer = setTimeout(open, delay);
  };
  const alive = () => reopenAfter(STREAM_SILENCE_MS);
  function open() {
    source?.close();
    const stream = source = new EventSource(url);
    stream.onmessage = event => {
      alive();
      const record = streamRecord(event.data);
      if (!record) return;
      if (typeof record.paging_token === "string" && /^\d{1,19}$/.test(record.paging_token)) url.searchParams.set("cursor", record.paging_token);
      onmessage(record);
    };
    // A refused stream is closed for good; a dropped one is already reconnecting.
    stream.onerror = () => {
      if (stream.readyState === 2) reopenAfter(STREAM_RETRY_MS);
    };
    stream.addEventListener("heartbeat", alive);
    alive();
  }
  open();
  return () => {
    clearTimeout(timer);
    source?.close();
  };
}

function streamRecord(data: unknown): Record<string, unknown> | null {
  if (typeof data !== "string") return null;
  try {
    const value: unknown = JSON.parse(data);
    return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : null;
  } catch {
    return null;
  }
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
  const response = await fetch(`${transportUrl}${path}`, {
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

async function readLiveRecords<T>(collection: "ledgers" | "transactions") {
  const sourcePage = browserMonitoringPage();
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
}
/** The newest ledgers: where the live window starts, and its fallback while the stream is unavailable. */
export const loadLedgerSnapshot = () => request("live_ledgers", async () =>
  (await readLiveRecords<Horizon.ServerApi.LedgerRecord>("ledgers")).map(toLedger));
/** The newest transactions, in the fields a row shows. A page that shows them reads this after each ledger. */
export const loadLiveTransactions = () => request("live_transactions", async () =>
  (await readLiveRecords<Transaction>("transactions")).map(toTransaction));
export const loadFeeStats = () => request("fee_stats", () => orionJson<Horizon.HorizonApi.FeeStatsResponse>("/fee_stats"));
