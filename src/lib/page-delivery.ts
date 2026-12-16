import { MONITORING_ORIGIN } from "./browser-monitoring-location";
import { pageBucket, pageLabel } from "./page-counts";
import { fetchWithoutRedirects } from "./provider-fetch";

// One bounded FIFO per route template keeps different records from crowding
// other pages out of the delivery rotation. Count-only rows predate real paths.
type Bucket = { label: string; expires: number } & ({ paths: string[] } | { count: number });
export const interval = 1_250;

function pendingPaths(bucket: Bucket): string[] {
  if ("paths" in bucket) return bucket.paths;
  // Only legacy static routes can be delivered without inventing a record URL.
  return pageBucket(bucket.label) === bucket.label ? Array<string>(bucket.count).fill(bucket.label) : [];
}

export function addView(pending: Bucket[], label: string, now: number, expires?: number) {
  const route = pageBucket(label);
  if (!route || (expires !== undefined && expires <= now)) return false;
  const index = pending.findIndex(item => item.label === route);
  const bucket = pending[index];
  const paths = bucket && bucket.expires > now ? pendingPaths(bucket) : [];
  // Reserve one extra slot for a claimed path refused while new views arrived.
  if (paths.length >= (expires === undefined ? 12 : 13)) return false;
  // Coarse expiry belongs to a whole bucket. New traffic never prolongs it.
  const deadline = expires ?? (Math.floor(now / 60_000) + 15) * 60_000;
  const next = { label: route, paths: [...paths, label], expires: paths.length ? Math.min(bucket.expires, deadline) : deadline };
  if (bucket) pending[index] = next;
  else pending.push(next);
  return true;
}

export function takeView(pending: Bucket[], now: number) {
  while (pending.length) {
    const bucket = pending.shift()!;
    if (bucket.expires <= now) continue;
    const paths = pendingPaths(bucket);
    const label = paths.shift();
    if (paths.length) pending.push({ label: bucket.label, paths, expires: bucket.expires });
    if (label && pageBucket(label) === bucket.label) return { label, expires: bucket.expires };
  }
}

export function retryDelay(value: string | null, failures: number, now: number) {
  const delay = value && /^\d+$/.test(value) ? Number(value) * 1000 : Date.parse(value ?? "") - now;
  return Number.isFinite(delay) && delay > 0 ? Math.max(interval, delay) : Math.min(300_000, 60_000 * 2 ** failures);
}

// Runs from an alarm with no incoming browser request or visitor headers.
export async function sendView(label: string, fetcher = fetch) {
  if (!pageLabel(label)) throw new TypeError("Invalid page label");
  const response = await fetchWithoutRedirects(fetcher, "https://stats.co/api/event", {
    method: "POST", cache: "no-store", signal: AbortSignal.timeout(3_000),
    headers: { "content-type": "application/json; charset=utf-8", "user-agent": "StellarChain" },
    body: JSON.stringify({ page: MONITORING_ORIGIN + label, referrer: "", screen_resolution: "" }),
  });
  void response.body?.cancel().catch(() => {});
  return { status: response.status, retryAfter: response.headers.get("retry-after") };
}
