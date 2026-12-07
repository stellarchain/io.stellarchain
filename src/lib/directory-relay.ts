import { createHash } from "node:crypto";
import { DIRECTORY_CHECKED_AT_HEADER, DIRECTORY_ORIGIN, DirectoryResponseError, parseDirectoryAddresses, parseDirectoryAssets, parseDirectoryManifest, parseDirectoryProjects, type DirectoryCollection, type DirectoryManifest, type DirectorySnapshot } from "./directory";
import { fetchWithoutRedirects } from "./provider-fetch";

const FRESH_MS = 10 * 60000, RETRY_MS = 60000, TIMEOUT_MS = 15000;
const HTTP_FRESH_SECONDS = 300;
const MAX_MANIFEST_BYTES = 64 * 1024;
const MAX_COLLECTION_BYTES = 16 * 1024 * 1024;
const unavailable = "The StellarChain Directory is unavailable.";
const iso = (time: number) => new Date(time).toISOString();

function parseJson(body: Buffer): unknown {
  try {
    return JSON.parse(new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(body));
  } catch {
    throw new DirectoryResponseError("The StellarChain Directory returned invalid JSON.");
  }
}

function sameCollection(entry: DirectoryCollection, previous?: DirectoryCollection): boolean {
  if (!previous || previous.sha256 !== entry.sha256) return false;
  if (previous.bytes !== entry.bytes || previous.count !== entry.count)
    throw new DirectoryResponseError("The StellarChain Directory manifest conflicts with the last verified collection.");
  return true;
}

/**
 * Serves the StellarChain Directory as one verified snapshot. The manifest is
 * read first; the bulk lists download only when its digests change, and each
 * must match the manifest's size, SHA-256 and record count before it is used.
 * Reads are shared and kept for ten minutes. An expired snapshot remains
 * available while refreshing, without giving it a new HTTP freshness lease.
 * A failed refresh waits a minute before retrying.
 */
export function createDirectoryRelay(fetcher: typeof fetch = fetch, now: () => number = Date.now) {
  let current: { manifest: DirectoryManifest; snapshot: Omit<DirectorySnapshot, "stale">; checkedAt: number } | null = null;
  let failure: { at: number; message: string } | null = null, pending: Promise<void> | null = null;
  const read = async (path: string, limit: number, signal = AbortSignal.timeout(TIMEOUT_MS)) => {
    // A generic client name: the directory asks automated clients to identify themselves.
    const response = await fetchWithoutRedirects(fetcher, DIRECTORY_ORIGIN + path, { headers: { accept: "application/json", "user-agent": "stellar-explorer-directory-client/1" }, signal, cache: "no-store" });
    if (!response.ok) {
      void response.body?.cancel().catch(() => {});
      throw new DirectoryResponseError(`The StellarChain Directory returned ${response.status}.`);
    }
    if (!response.body) return Buffer.alloc(0);
    const reader = response.body.getReader();
    const chunks: Uint8Array[] = [];
    let bytes = 0;
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) return Buffer.concat(chunks, bytes);
        bytes += value.byteLength;
        if (bytes > limit) {
          void reader.cancel().catch(() => {});
          throw new DirectoryResponseError("A StellarChain Directory response exceeded its byte limit.");
        }
        chunks.push(value);
      }
    } finally {
      reader.releaseLock();
    }
  };
  const verified = async <T>(entry: DirectoryCollection, refreshSignal: AbortSignal, parse: (value: unknown) => T[]) => {
    const signal = AbortSignal.any([refreshSignal, AbortSignal.timeout(TIMEOUT_MS)]);
    const body = await read(entry.directory, entry.bytes, signal);
    if (body.length !== entry.bytes || createHash("sha256").update(body).digest("hex") !== entry.sha256) throw new DirectoryResponseError("A StellarChain Directory download did not match its published digest.");
    const records = parse(parseJson(body));
    if (records.length !== entry.count) throw new DirectoryResponseError("The StellarChain Directory record counts do not match its manifest.");
    return records;
  };
  const refresh = async () => {
    const manifest = parseDirectoryManifest(parseJson(await read("/manifest.json", MAX_MANIFEST_BYTES)));
    if (manifest.bytes > MAX_COLLECTION_BYTES || manifest.assets.bytes > MAX_COLLECTION_BYTES || (manifest.projects && manifest.projects.bytes > MAX_COLLECTION_BYTES))
      throw new DirectoryResponseError("The StellarChain Directory manifest declares an oversized collection.");
    const previous = current;
    const reuseAddresses = sameCollection(manifest, previous?.manifest);
    const reuseAssets = sameCollection(manifest.assets, previous?.manifest.assets);
    const reuseProjects = !manifest.projects ? !previous?.manifest.projects : sameCollection(manifest.projects, previous?.manifest.projects);
    if (previous && reuseAddresses && reuseAssets && reuseProjects) {
      const checkedAt = now();
      current = { manifest, checkedAt, snapshot: { ...previous.snapshot, fetched_at: iso(checkedAt) } };
      return;
    }
    const collections = new AbortController();
    const [addresses, assets, projects] = await Promise.all([
      previous && reuseAddresses ? previous.snapshot.addresses : verified(manifest, collections.signal, parseDirectoryAddresses),
      previous && reuseAssets ? previous.snapshot.assets : verified(manifest.assets, collections.signal, parseDirectoryAssets),
      !manifest.projects
        ? Promise.resolve(undefined)
        : previous && reuseProjects
          ? Promise.resolve(previous.snapshot.projects)
          : verified(manifest.projects, collections.signal, parseDirectoryProjects),
    ]).catch((error: unknown) => {
      // Every published collection must verify before this refresh can publish.
      collections.abort();
      throw error;
    });
    const checkedAt = now();
    current = {
      manifest,
      checkedAt,
      snapshot: {
        source: DIRECTORY_ORIGIN,
        fetched_at: iso(checkedAt),
        digests: {
          addresses: manifest.sha256,
          assets: manifest.assets.sha256,
          ...(manifest.projects ? { projects: manifest.projects.sha256 } : {}),
        },
        addresses,
        assets,
        ...(projects !== undefined ? { projects } : {}),
      },
    };
  };
  return async function relay(request: Request, keepAlive?: (refresh: Promise<void>) => void): Promise<Response> {
    if (request.method !== "GET" && request.method !== "HEAD") return Response.json({ detail: "Read-only endpoint" }, { status: 405 });
    const due = !current || now() - current.checkedAt >= FRESH_MS, resting = !!failure && now() - failure.at < RETRY_MS;
    if (due && !resting && !pending) {
      pending = refresh().then(() => { failure = null; }, (error: unknown) => {
        failure = { at: now(), message: error instanceof DirectoryResponseError ? error.message : unavailable };
      }).finally(() => { pending = null; });
      if (current) keepAlive?.(pending);
    }
    if (!current && pending) await pending;
    if (!current) return Response.json({ detail: failure?.message ?? unavailable }, { status: 503, headers: { "cache-control": "no-store", "retry-after": "60" } });
    const freshFor = FRESH_MS - (now() - current.checkedAt);
    const stale = freshFor <= 0 || !!failure && failure.at >= current.checkedAt;
    if (stale) return Response.json({ ...current.snapshot, stale }, { headers: { "cache-control": "no-store" } });
    // The lists are named by their digests, so a browser that holds them is told so instead of being sent them again.
    // The tag is weak: two answers with the same lists differ only in when they were checked.
    const tag = `W/"${createHash("sha256").update(Object.values(current.snapshot.digests).join("/")).digest("hex").slice(0, 32)}"`;
    const headers = {
      "cache-control": `public, max-age=${Math.min(HTTP_FRESH_SECONDS, Math.floor(freshFor / 1000))}`,
      etag: tag,
      [DIRECTORY_CHECKED_AT_HEADER]: current.snapshot.fetched_at,
    };
    const held = request.headers.get("if-none-match")?.split(",").some(candidate => candidate.trim().replace(/^W\//, "") === tag.slice(2));
    return held ? new Response(null, { status: 304, headers }) : Response.json({ ...current.snapshot, stale }, { headers });
  };
}
