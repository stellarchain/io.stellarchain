/** A response the relay may serve again until `expires` (ms). */
export interface Lease { body: string; status: number; headers: Record<string, string>; expires: number }

/**
 * Leases shared beyond one process. Each Workers isolate has its own memory,
 * so without this every isolate reads the same finalized record from Orion
 * for itself.
 */
export interface LeaseStore {
  get(origin: string, key: string, now: number): Promise<Lease | null>;
  put(origin: string, key: string, lease: Lease, now: number): Promise<void>;
}

interface CacheLike {
  match(request: string): Promise<Response | undefined>;
  put(request: string, response: Response): Promise<void>;
}

const EXPIRES = "x-lease-expires";
const HELD = "x-lease-header-";

/**
 * The Workers Cache API as a lease store, or null where the platform has
 * none (Node). Entries live in the data centre that wrote them and are
 * namespaced by build, so a deployment never reads what older code admitted.
 */
export function workersLeaseStore(
  cache: CacheLike | undefined = (globalThis as { caches?: { default?: CacheLike } }).caches?.default,
  build: string = process.env.OPEN_NEXT_BUILD_ID ?? "local",
): LeaseStore | null {
  if (!cache) return null;
  const address = (origin: string, key: string) =>
    `${origin}/__orion-lease/${encodeURIComponent(build)}?key=${encodeURIComponent(key)}`;
  return {
    async get(origin, key, now) {
      const response = await cache.match(address(origin, key));
      if (!response) return null;
      const expires = Number(response.headers.get(EXPIRES));
      if (!(expires > now)) {
        void response.body?.cancel().catch(() => {});
        return null;
      }
      const headers: Record<string, string> = {};
      response.headers.forEach((value, name) => {
        if (name.startsWith(HELD)) headers[name.slice(HELD.length)] = value;
      });
      return { body: await response.text(), status: 200, headers, expires };
    },
    async put(origin, key, lease, now) {
      const seconds = Math.floor((lease.expires - now) / 1000);
      if (lease.status !== 200 || seconds < 1) return;
      // The cache keeps its own headers; the lease's are carried under a prefix and restored on read.
      const headers = new Headers({ "cache-control": `public, max-age=${seconds}`, [EXPIRES]: String(lease.expires) });
      for (const [name, value] of Object.entries(lease.headers)) headers.set(HELD + name, value);
      await cache.put(address(origin, key), new Response(lease.body, { headers }));
    },
  };
}
