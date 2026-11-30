import { EXPLORER_NETWORK } from "./orion-origin.mjs";
import { RATE_LIMIT_MESSAGE, reportRateLimit } from "./rate-limit-notice";
import { retryDelay } from "./request-control";

export class OrionHttpError extends Error {
  constructor(
    public readonly status: number,
    message: string,
    public readonly unsupportedField?: string,
    public readonly retryAfter?: string,
  ) {
    super(message);
    this.name = "OrionHttpError";
  }
}

interface HttpFailure {
  status: number;
  retryAfter?: string;
}

export interface ReadFailure {
  message: string;
  status?: number;
}

const notFound = `This record was not found on Stellar ${EXPLORER_NETWORK.id}.`;
const object = (value: unknown) => value && typeof value === "object" ? value as Record<string, unknown> : undefined;
const sdkFailures = new WeakMap<object, HttpFailure>();
const reportedSdkFailures = new WeakSet<object>();

function ledgerVerificationMessage(status: number, body: unknown): string | undefined {
  const code = object(body)?.code;
  if (status === 409 && code === "orion_ledger_conflict") {
    return "Orion ledger sources disagree for this network. The record was withheld.";
  }
  if (status === 503 && code === "orion_ledger_unverified") {
    return "Orion could not corroborate this ledger in the selected network's retained RPC history.";
  }
}

function retryAfterHeader(headers: unknown): string | undefined {
  if (headers instanceof Headers) return headers.get("retry-after") ?? undefined;
  const value = Object.entries(object(headers) ?? {}).find(([key]) => key.toLowerCase() === "retry-after")?.[1];
  return typeof value === "string" ? value : undefined;
}

function wireFailure(response: Record<string, unknown>): HttpFailure | undefined {
  const status = response.status;
  if (typeof status === "number" && Number.isInteger(status) && status >= 400 && status <= 599) {
    return { status, retryAfter: retryAfterHeader(response.headers) };
  }
}

/** The SDK retains the problem body in NetworkError, so keep the wire information with it. */
export function preserveSdkFailure(error: unknown): never {
  const response = object(object(error)?.response);
  const failure = response && wireFailure(response);
  if (response && failure) {
    const data = object(response.data);
    const body = data ?? { body: response.data };
    if (!data) response.data = body;
    sdkFailures.set(body, failure);
  }
  throw error;
}

function httpFailure(error: unknown): HttpFailure | undefined {
  if (error instanceof OrionHttpError) return error;
  const response = object(object(error)?.response);
  return response && sdkFailures.get(response);
}

export async function orionResponseError(response: Response): Promise<OrionHttpError> {
  const status = response.status;
  const retryAfter = retryAfterHeader(response.headers);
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
  const failure = httpFailure(error);
  const status = failure?.status;
  if (!(error instanceof OrionHttpError)) {
    if (status === 404) return { status, message: notFound };
    if (status === 409 || status === 503) {
      const message = ledgerVerificationMessage(status, object(error)?.response);
      if (message) return { status, message };
    }
    if (failure?.status === 429) {
      // Only errors consumed by a reader own a notice. Optional SDK samples may fail silently.
      if (error instanceof Error && !reportedSdkFailures.has(error)) {
        reportedSdkFailures.add(error);
        reportRateLimit(failure.retryAfter);
      }
      return { status, message: RATE_LIMIT_MESSAGE };
    }
  }
  return { status, message: error instanceof Error ? error.message : "The request could not be completed. Please try again." };
}

export const readableError = (error: unknown) => readFailure(error).message;

export function errorRetryDelay(error: unknown, attempt: number): number {
  const failure = httpFailure(error);
  return retryDelay(attempt, failure?.status, failure?.retryAfter);
}
