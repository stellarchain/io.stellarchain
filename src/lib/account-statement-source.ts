import type { StatementSource } from "./account-statement";
import { OrionHttpError } from "./orion-error";
import { MAX_TIMER_DELAY_MS, retryDelay } from "./request-control";
import { orionJson } from "./stellar";

/** Browser readers share the same bounded relay requests, pacing and rate-limit handling. */
export const statementRelaySource: StatementSource = {
  read: async (path, signal) => {
    const request = new AbortController();
    const stop = () => request.abort(signal.reason);
    const timer = setTimeout(() => request.abort(new DOMException("The request timed out.", "TimeoutError")), 20_000);
    signal.addEventListener("abort", stop, { once: true });
    try {
      return await orionJson<unknown>(path, request.signal);
    } finally {
      clearTimeout(timer);
      signal.removeEventListener("abort", stop);
    }
  },
  retryAfter: (error, attempt) => {
    if (error instanceof OrionHttpError) return error.status === 429 || error.status >= 500 ? retryDelay(attempt, error.status, error.retryAfter) : null;
    return retryDelay(attempt);
  },
  wait: (ms, signal) =>
    new Promise((resolve, reject) => {
      signal.throwIfAborted();
      const deadline = performance.now() + ms;
      let timer: ReturnType<typeof setTimeout>;
      const stop = () => { clearTimeout(timer); reject(signal.reason); };
      const wake = () => {
        const remaining = Math.ceil(deadline - performance.now());
        if (remaining > 0) {
          timer = setTimeout(wake, Math.min(remaining, MAX_TIMER_DELAY_MS));
          return;
        }
        signal.removeEventListener("abort", stop);
        resolve();
      };
      signal.addEventListener("abort", stop, { once: true });
      wake();
    }),
};
