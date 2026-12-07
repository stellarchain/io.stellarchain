import { OrionHttpError, errorRetryDelay } from "./orion-error";
import { MAX_TIMER_DELAY_MS } from "./request-control";

/**
 * Background reads for rows on screen (7D lines, order-book depth, asset logos).
 * At most three run at once across the page, and a rate limit holds the queue so
 * it never keeps pressing an upstream that asked it to slow down.
 */
const MAX_RUNNING = 3;
const waiting: (() => void)[] = [];
let running = 0,
  resumeAt = 0,
  timer: ReturnType<typeof setTimeout> | undefined;

function pump() {
  const wait = resumeAt - Date.now();
  if (wait > 0) {
    if (waiting.length && !timer)
      timer = setTimeout(() => {
        timer = undefined;
        pump();
      }, Math.min(wait, MAX_TIMER_DELAY_MS));
    return;
  }
  while (running < MAX_RUNNING && waiting.length) {
    running++;
    waiting.shift()!();
  }
}

export function queueRead<T>(task: () => Promise<T>, signal?: AbortSignal): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    signal?.throwIfAborted();
    // Free the slot and start the next read before the caller resumes.
    const settle = () => {
      running--;
      pump();
    };
    const cancel = () => {
      const index = waiting.indexOf(start);
      if (index === -1) return;
      waiting.splice(index, 1);
      if (!waiting.length && timer) {
        clearTimeout(timer);
        timer = undefined;
      }
      reject(signal!.reason);
    };
    const start = () => {
      signal?.removeEventListener("abort", cancel);
      Promise.resolve()
        .then(() => {
          signal?.throwIfAborted();
          return task();
        })
        .then(
          (value) => {
            settle();
            resolve(value);
          },
          (error: unknown) => {
            if (error instanceof OrionHttpError && error.status === 429)
              pauseQueuedReads(errorRetryDelay(error, 0));
            settle();
            reject(error);
          },
        );
    };
    waiting.push(start);
    signal?.addEventListener("abort", cancel, { once: true });
    pump();
  });
}

interface PendingRead<T> {
  read: Promise<T>;
  controller: AbortController;
  consumers: number;
  started: boolean;
}

/**
 * Share pending reads by path and retain a bounded cache of successful results.
 * `maxAge` may depend on the result, so one that is not final is kept only
 * briefly and then read again.
 */
export function createQueuedReadCache<T>(maxAge: number | ((value: T) => number) = Infinity, capacity = 200) {
  const lifetime = typeof maxAge === "function" ? maxAge : () => maxAge;
  const completed = new Map<string, { value: T; at: number; maxAge: number }>();
  const pending = new Map<string, PendingRead<T>>();

  function schedule(key: string, load: () => Promise<T>): PendingRead<T> {
    const controller = new AbortController();
    const request: PendingRead<T> = {
      controller,
      consumers: 0,
      started: false,
      read: queueRead(() => {
        request.started = true;
        return load();
      }, controller.signal).then(value => {
        completed.set(key, { value, at: Date.now(), maxAge: lifetime(value) });
        if (completed.size > capacity) completed.delete(completed.keys().next().value!);
        return value;
      }).finally(() => {
        if (pending.get(key) === request) pending.delete(key);
      }),
    };
    pending.set(key, request);
    return request;
  }

  return (key: string, load: () => Promise<T>) => {
    const cached = completed.get(key);
    if (cached && Date.now() - cached.at < cached.maxAge)
      return { read: Promise.resolve(cached.value), release() {} };
    completed.delete(key);
    const request = pending.get(key) ?? schedule(key, load);
    request.consumers++;
    let released = false;
    return {
      read: request.read,
      release() {
        if (released) return;
        released = true;
        request.consumers--;
        // A running read can finish and populate the cache even after a row hides.
        if (request.consumers === 0 && !request.started) {
          pending.delete(key);
          request.controller.abort();
        }
      },
    };
  };
}

/** Holds queued reads after a rate limit; reads already running finish. */
export function pauseQueuedReads(milliseconds: number) {
  resumeAt = Math.max(resumeAt, Date.now() + milliseconds);
}

/** Reads currently running, for tests and diagnostics. */
export function queuedReadsRunning(): number {
  return running;
}
