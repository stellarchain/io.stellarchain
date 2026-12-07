import { EXPLORER_NETWORK } from "./orion-origin.mjs";
import { isBeforeHistoryProblem, ORION_NODE_HEADER, readOrionNode } from "./orion-history-problem";
import { RATE_LIMIT_MESSAGE, reportRateLimit } from "./rate-limit-notice";
import { retryDelay } from "./request-control";
import type { ReadOutcome } from "./browser-monitoring-policy";

interface HistoryGap {
  code: "before_history";
  node?: string;
}

export function httpReadOutcome(status: number, historyBoundary?: boolean): ReadOutcome | undefined {
  if (status === 429) return "rate_limited";
  if (status === 410 && historyBoundary) return "history_boundary";
  if (status === 409 || status === 410 || status >= 500) return "http_error";
}

export class OrionHttpError extends Error {
  constructor(
    public readonly status: number,
    message: string,
    public readonly unsupportedField?: string,
    public readonly retryAfter?: string,
    public readonly historyGap?: HistoryGap,
  ) {
    super(message);
    this.name = "OrionHttpError";
  }
}

export interface ReadFailure {
  message: string;
  status?: number;
  historyGap?: HistoryGap;
}

const notFound = `This record was not found on Stellar ${EXPLORER_NETWORK.id}.`;
const beforeHistory = "The Orion source that answered this request does not hold this part of the ledger history.";
const gone = "The responding source no longer serves this page.";
const object = (value: unknown) => value && typeof value === "object" ? value as Record<string, unknown> : undefined;

function ledgerVerificationMessage(status: number, body: unknown): string | undefined {
  const code = object(body)?.code;
  if (status === 409 && code === "orion_ledger_conflict") {
    return "Orion ledger sources disagree for this network. The record was withheld.";
  }
  if (status === 503 && code === "orion_ledger_unverified") {
    return "Orion could not corroborate this ledger in the selected network's retained RPC history.";
  }
}

function historyGapProblem(body: unknown, headers: Headers): HistoryGap | undefined {
  if (!isBeforeHistoryProblem(body)) return;
  const node = readOrionNode(headers.get(ORION_NODE_HEADER) ?? undefined);
  return { code: "before_history", ...(node && { node }) };
}

export async function orionResponseError(response: Response): Promise<OrionHttpError> {
  const status = response.status;
  const retryAfter = response.headers.get("retry-after") ?? undefined;
  if (status === 410) {
    const historyGap = historyGapProblem(await response.json().catch(() => null), response.headers);
    return new OrionHttpError(status, historyGap ? beforeHistory : gone, undefined, retryAfter, historyGap);
  }
  let message = `Data is temporarily unavailable (${status}). Please try again.`;
  let unsupportedField: string | undefined;
  if (status === 429) {
    reportRateLimit(retryAfter);
    message = RATE_LIMIT_MESSAGE;
  } else if (status === 404) {
    message = notFound;
  } else if (status === 409 || status === 503) {
    if (status === 409) message = "Historical data is incomplete for this resource. Complete results are unavailable.";
    const body = await response.json().catch(() => null);
    message = ledgerVerificationMessage(status, body) ?? message;
  } else if (status === 400) {
    const body = object(await response.json().catch(() => null));
    const invalid = object(body?.extras)?.invalid_field;
    if (body?.type === "https://orion.stellarchain.io/horizon-errors/unsupported_parameter" && typeof invalid === "string") {
      unsupportedField = invalid;
    }
  }
  return new OrionHttpError(status, message, unsupportedField, retryAfter);
}

export function readFailure(error: unknown): ReadFailure {
  if (!(error instanceof OrionHttpError)) {
    return { status: undefined, message: error instanceof Error ? error.message : "The request could not be completed. Please try again." };
  }
  const { status, message, historyGap } = error;
  if (status === 410) return historyGap ? { status, message: beforeHistory, historyGap } : { status, message: gone };
  return { status, message };
}

export const readableError = (error: unknown) => readFailure(error).message;

export function errorRetryDelay(error: unknown, attempt: number): number {
  const failure = error instanceof OrionHttpError ? error : undefined;
  return retryDelay(attempt, failure?.status, failure?.retryAfter);
}
