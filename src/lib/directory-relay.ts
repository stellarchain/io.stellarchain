import { createHash } from "node:crypto";
import { DIRECTORY_ORIGIN, parseDirectoryManifest, parseDirectoryRecords, type DirectoryCollection, type DirectoryManifest, type DirectorySnapshot } from "./directory";

const FRESH_MS = 10 * 60000, RETRY_MS = 60000, TIMEOUT_MS = 15000;
const iso = (time: number) => new Date(time).toISOString();

/**
 * Serves the StellarChain Directory as one verified snapshot. The manifest is
 * read first; the bulk lists download only when its digests change, and each
 * must match the manifest's size, SHA-256 and record count before it is used.
 * Reads are shared and kept for ten minutes; a failed refresh keeps serving
 * the last good snapshot, marked stale, and waits a minute before retrying.
 */
export function createDirectoryRelay(fetcher: typeof fetch = fetch, now: () => number = Date.now) {
  let current: { manifest: DirectoryManifest; snapshot: Omit<DirectorySnapshot, "stale">; checkedAt: number } | null = null;
  let failure: { at: number; message: string } | null = null, pending: Promise<void> | null = null;
  const read = async (path: string) => {
    // A generic client name: the directory asks automated clients to identify themselves.
    const response = await fetcher(DIRECTORY_ORIGIN + path, { headers: { accept: "application/json", "user-agent": "stellar-explorer-directory-client/1" }, signal: AbortSignal.timeout(TIMEOUT_MS), cache: "no-store", redirect: "error" });
    if (!response.ok) throw Error(`The StellarChain Directory returned ${response.status}.`);
    return Buffer.from(await response.arrayBuffer());
  };
  const verified = async (entry: DirectoryCollection) => {
    const body = await read(entry.directory);
    if (body.length !== entry.bytes || createHash("sha256").update(body).digest("hex") !== entry.sha256) throw Error("A StellarChain Directory download did not match its published digest.");
    return JSON.parse(body.toString("utf8")) as unknown;
  };
  const refresh = async () => {
    const manifest = parseDirectoryManifest(JSON.parse((await read("/manifest.json")).toString("utf8")));
    if (current && current.manifest.sha256 === manifest.sha256 && current.manifest.assets.sha256 === manifest.assets.sha256) {
      current = { ...current, checkedAt: now(), snapshot: { ...current.snapshot, fetched_at: iso(now()) } };
      return;
    }
    const [addresses, assets] = await Promise.all([verified(manifest), verified(manifest.assets)]);
    const records = parseDirectoryRecords(addresses, assets);
    if (records.addresses.length !== manifest.count || records.assets.length !== manifest.assets.count) throw Error("The StellarChain Directory record counts do not match its manifest.");
    current = { manifest, checkedAt: now(), snapshot: { source: DIRECTORY_ORIGIN, fetched_at: iso(now()), digests: { addresses: manifest.sha256, assets: manifest.assets.sha256 }, ...records } };
  };
  return async function relay(request: Request): Promise<Response> {
    if (request.method !== "GET" && request.method !== "HEAD") return Response.json({ detail: "Read-only endpoint" }, { status: 405 });
    const due = !current || now() - current.checkedAt >= FRESH_MS, resting = !!failure && now() - failure.at < RETRY_MS;
    if (due && !resting && !pending) {
      pending = refresh().then(() => { failure = null; }, (error: unknown) => {
        failure = { at: now(), message: error instanceof Error ? error.message : "The StellarChain Directory is unavailable." };
      }).finally(() => { pending = null; });
    }
    if (!current && pending) await pending;
    if (!current) return Response.json({ detail: failure?.message ?? "The StellarChain Directory is unavailable." }, { status: 503, headers: { "cache-control": "no-store", "retry-after": "60" } });
    return Response.json({ ...current.snapshot, stale: !!failure && failure.at >= current.checkedAt }, { headers: { "cache-control": "public, max-age=300" } });
  };
}
