import { retryDelay } from "./request-control";

export const RATE_LIMIT_MESSAGE = "Too many requests. Please try again shortly.";

export function isRateLimitMessage(message?: string | null): boolean {
  return !!message && /too many requests|rate[ -]limit/i.test(message);
}

export interface RateLimitNoticeState {
  retryAt: number;
  open: boolean;
}

// One incident per browser tab, shared by every data section. Dismissal lasts
// until the user retries, even if other in-flight requests also return 429.
export function createRateLimitNoticeStore(now = Date.now) {
  let state: RateLimitNoticeState | null = null;
  const listeners = new Set<() => void>();
  const retries = new Set<() => void>();
  const publish = (next: RateLimitNoticeState | null) => {
    state = next;
    listeners.forEach(listener => listener());
  };
  return {
    getSnapshot: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    report(retryAfter?: string) {
      const retryAt = Math.max(state?.retryAt ?? 0, now() + retryDelay(0, 429, retryAfter, now()));
      if (state?.retryAt === retryAt) return;
      publish({ retryAt, open: state?.open ?? true });
    },
    dismiss() { if (state?.open) publish({ ...state, open: false }); },
    show() { if (state && !state.open) publish({ ...state, open: true }); },
    registerRetry(callback: () => void) {
      retries.add(callback);
      return () => { retries.delete(callback); };
    },
    retry() {
      if (!state || now() < state.retryAt) return false;
      const callbacks = [...retries];
      publish(null);
      callbacks.forEach(callback => callback());
      return true;
    },
  };
}

export const rateLimitNotice = createRateLimitNoticeStore();

export function reportRateLimit(retryAfter?: string) {
  // Server renders must never share a visitor's notice with other requests.
  if (typeof window !== "undefined") rateLimitNotice.report(retryAfter);
}
