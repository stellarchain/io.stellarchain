import { MONITORING_ORIGIN } from "./browser-monitoring-location";
import { pageLabels } from "./page-counts";
import { fetchWithoutRedirects } from "./provider-fetch";

type Bucket = { label: string; count: number; expires: number };
export const interval = 1_250;

export function addView(pending: Bucket[], label: string, now: number, expires?: number) {
  if (!pageLabels.includes(label) || (expires !== undefined && expires <= now)) return false;
  const bucket = pending.find(item => item.label === label);
  if (bucket && bucket.expires > now) {
    // Reserve one extra slot for a claimed count refused while new views arrived.
    if (bucket.count >= 12 && expires === undefined) return false;
    bucket.count++;
    if (expires !== undefined) bucket.expires = Math.min(bucket.expires, expires);
  } else {
    // Coarse expiry belongs to a whole bucket. New traffic never prolongs it.
    const next = { label, count: 1, expires: expires ?? (Math.floor(now / 60_000) + 15) * 60_000 };
    if (bucket) Object.assign(bucket, next);
    else pending.push(next);
  }
  return true;
}

export function takeView(pending: Bucket[], now: number) {
  while (pending.length) {
    const bucket = pending.shift()!;
    if (bucket.expires <= now || !pageLabels.includes(bucket.label)) continue;
    if (--bucket.count) pending.push(bucket);
    return { label: bucket.label, expires: bucket.expires };
  }
}

export function retryDelay(value: string | null, failures: number, now: number) {
  const delay = value && /^\d+$/.test(value) ? Number(value) * 1000 : Date.parse(value ?? "") - now;
  return Number.isFinite(delay) && delay > 0 ? Math.max(interval, delay) : Math.min(300_000, 60_000 * 2 ** failures);
}

// Runs from an alarm with no incoming browser request or visitor headers.
export async function sendView(label: string, fetcher = fetch) {
  if (!pageLabels.includes(label)) throw new TypeError("Invalid page label");
  const response = await fetchWithoutRedirects(fetcher, "https://stats.co/api/event", {
    method: "POST", cache: "no-store", signal: AbortSignal.timeout(3_000),
    headers: { "content-type": "application/json; charset=utf-8", "user-agent": "StellarChain" },
    body: JSON.stringify({ page: MONITORING_ORIGIN + label, referrer: "", screen_resolution: "" }),
  });
  void response.body?.cancel().catch(() => {});
  return { status: response.status, retryAfter: response.headers.get("retry-after") };
}
