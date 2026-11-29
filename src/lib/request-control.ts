/** JSON cache window for the newest page of a live Orion collection. */
export const ORION_LIVE_HEAD_CACHE_MS = 2000;

export const ORION_READ_STARTED_AT_HEADER = "x-orion-read-started-at";

/** Larger delays must be scheduled in slices while preserving the deadline. */
export const MAX_TIMER_DELAY_MS = 2_147_483_647;

export function createSingleFlight() {
  const pending = new Map<string, Promise<unknown>>();
  return function request<T>(key: string, load: () => Promise<T>): Promise<T> {
    const existing = pending.get(key);
    if (existing) return existing as Promise<T>;
    const promise = load().finally(() => { pending.delete(key); });
    pending.set(key, promise);
    return promise;
  };
}

export function retryDelay(attempt: number, status?: number, retryAfter?: string, now = Date.now()): number {
  if (status === 429) {
    if (retryAfter) {
      const numeric = Number(retryAfter);
      const delay = Number.isFinite(numeric) ? numeric * 1000 : Date.parse(retryAfter) - now;
      if (Number.isFinite(delay)) return Math.max(1000, delay);
    }
    return 5000;
  }
  return Math.min(30000, 2000 * 2 ** attempt);
}
