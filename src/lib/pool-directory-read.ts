import { z } from "zod";
import { assetKey, type Collection, type Pool } from "./explorer-discovery";
import { ORION_ORIGIN } from "./orion-origin.mjs";
import { classifyClassicPoolReserves, hasInvalidClassicPoolAmounts } from "./pool-reserves";
import { isCanonicalClassicAssetId, isPoolId } from "./stellar-model";

type DirectoryLimit = 50 | 100;
type PoolDirectoryRequest = { limit: DirectoryLimit; asset: string | null; cursor: string | null };
export type PoolDirectoryPage = Collection<Pool & { paging_token?: string | null }> & { has_more: boolean };

export function poolDirectoryPath(limit: DirectoryLimit, asset?: string | null, cursor?: string) {
  const params = new URLSearchParams({ limit: String(limit), order: "desc" });
  if (asset) params.set("reserves", assetKey(asset));
  if (cursor) params.set("cursor", cursor);
  return "/liquidity_pools?" + params;
}

/** Match the two descending pool directories the explorer actually reads. */
export function poolDirectoryRequest(url: URL): PoolDirectoryRequest | null {
  if (url.origin !== ORION_ORIGIN || url.pathname !== "/liquidity_pools" || url.hash || url.username || url.password) return null;
  const params = url.searchParams, limit = params.get("limit"), asset = params.get("reserves"), rawCursor = params.get("cursor");
  // Filtered self links may explicitly report an empty cursor for the head.
  const cursor = rawCursor || null;
  if ((limit !== "50" && limit !== "100") || params.get("order") !== "desc" ||
      (asset !== null && !isCanonicalClassicAssetId(asset)) || (cursor !== null && !isPoolId(cursor)) ||
      params.size !== 2 + Number(asset !== null) + Number(rawCursor !== null)) return null;
  return { limit: limit === "50" ? 50 : 100, asset, cursor };
}

function poolDirectoryUrl(path: string | URL, base: string | URL = ORION_ORIGIN) {
  try {
    return new URL(path, base);
  } catch {
    return null;
  }
}

const link = z.object({ href: z.string().min(1).max(4096) });
const pageSchema = z.object({
  _embedded: z.object({ records: z.array(z.unknown()).max(100) }),
  _links: z.object({ self: link.optional(), next: link.optional() }).optional(),
  has_more: z.boolean().nullish(),
});

function hasRequestedReserve(value: unknown, requested: string): boolean {
  return Array.isArray(value) && value.some(reserve => typeof reserve?.asset === "string" && assetKey(reserve.asset) === requested);
}

/** Admit a page using Orion's descending, exclusive pool ID cursor. */
export function parsePoolDirectoryPage(value: unknown, path: string | URL): PoolDirectoryPage {
  const error = () => Error("Orion returned an invalid pool directory page. Refresh to try again.");
  const url = poolDirectoryUrl(path);
  const request = url && poolDirectoryRequest(url);
  const parsed = pageSchema.safeParse(value);
  if (!url || !request || !parsed.success) throw error();
  const page = parsed.data, { self, next } = page._links ?? {};
  const records = page._embedded.records;
  if (records.length > request.limit || (!records.length && page.has_more === true)) throw error();

  const matches = (href: string, cursor: string | null) => {
    const linked = poolDirectoryUrl(href, url);
    const reported = linked && poolDirectoryRequest(linked);
    return reported?.limit === request.limit && reported.asset === request.asset && reported.cursor === cursor;
  };
  if (self && !matches(self.href, request.cursor)) throw error();

  let previous = request.cursor;
  for (const value of records) {
    if (!value || typeof value !== "object" || Array.isArray(value) || !("id" in value) || !isPoolId(value.id)) throw error();
    const id = value.id;
    const reserves = "reserves" in value ? value.reserves : undefined;
    if ((previous !== null && id >= previous) ||
        ("paging_token" in value && value.paging_token != null && value.paging_token !== id) ||
        (request.asset !== null && !hasRequestedReserve(reserves, request.asset)) || hasInvalidClassicPoolAmounts(value) ||
        classifyClassicPoolReserves(id, value, true) === "contradictory") throw error();
    previous = id;
  }
  // A bound tail establishes both page order and exclusive continuation.
  const tail = records.length ? previous : null;
  if (tail && next && page.has_more !== false && !matches(next.href, tail)) throw error();
  const continued = !!tail && page.has_more !== false && (page.has_more === true || !!next || records.length === request.limit);
  return {
    _embedded: { records: records as PoolDirectoryPage["_embedded"]["records"] },
    has_more: continued,
    ...(continued && tail ? { _links: { next: { href: poolDirectoryPath(request.limit, request.asset, tail) } } } : {}),
  };
}
