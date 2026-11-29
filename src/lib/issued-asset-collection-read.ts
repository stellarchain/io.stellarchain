import { StrKey } from "@stellar/stellar-sdk/base";
import { z } from "zod";
import type { MarketAsset } from "./asset-ranking";
import { chainAssetKey } from "./explorer-discovery";
import { ORION_ORIGIN } from "./orion-origin.mjs";
import { isIssuedAssetCode, issuedAssetId, issuedAssetRecord, parseIssuedAssetId, type IssuedAssetRecord } from "./stellar-model";

export type AssetDirectorySort = "trusted_accounts" | "liquidity_pools";
type IssuedAssetCollectionScope = {
  limit: 30 | 50;
  order: "asc" | "desc";
  sort?: AssetDirectorySort | null;
  search?: string | null;
  code?: string | null;
  issuer?: string | null;
  cursor?: string | null;
};

export type IssuedAssetCollectionRow = IssuedAssetRecord & Partial<Omit<MarketAsset,
  "asset_code" | "asset_issuer" | "asset_type" | "accounts" | "balances" | "paging_token">> & {
  accounts?: Partial<NonNullable<MarketAsset["accounts"]>> | null;
  balances?: Partial<NonNullable<MarketAsset["balances"]>> | null;
  paging_token?: string | null;
};

function isDirectorySort(sort: unknown): sort is AssetDirectorySort {
  return sort === "trusted_accounts" || sort === "liquidity_pools";
}

export function issuedAssetCollectionPath({ limit, order, sort, search, code, issuer, cursor }: IssuedAssetCollectionScope) {
  const params = new URLSearchParams();
  if (sort) params.set("sort", sort);
  params.set("order", order);
  params.set("limit", String(limit));
  if (search) params.set("search", search);
  if (code) params.set("asset_code", code);
  if (issuer) params.set("asset_issuer", issuer);
  if (cursor) params.set("cursor", cursor);
  return "/assets?" + params;
}

export function assetDirectoryPath(query: string, sort: AssetDirectorySort, order: "asc" | "desc") {
  if (!isDirectorySort(sort)) throw new Error("Unsupported asset ranking.");
  const scope = { limit: 30 as const, sort, order };
  const q = query.trim();
  if (q.length > 120) throw new Error("Search by an asset code, name or issuer.");
  if (/^G[A-Z2-7]{55}$/.test(q)) {
    if (!StrKey.isValidEd25519PublicKey(q)) throw new Error("Search by an asset code, name or issuer.");
    return issuedAssetCollectionPath({ ...scope, issuer: q });
  }
  if (q.includes(":")) {
    const asset = parseIssuedAssetId(q);
    if (!asset) throw new Error("Use CODE:ISSUER for an exact asset, or search by name.");
    return issuedAssetCollectionPath({ ...scope, ...asset });
  }
  return issuedAssetCollectionPath({ ...scope, search: q });
}

export function issuedAssetCollectionRequest(url: URL): Required<IssuedAssetCollectionScope> | null {
  if (url.origin !== ORION_ORIGIN || url.pathname !== "/assets" || url.hash || url.username || url.password) return null;
  const params = url.searchParams, limit = params.get("limit"), order = params.get("order");
  const sort = params.get("sort"), search = params.get("search"), code = params.get("asset_code");
  const issuer = params.get("asset_issuer"), cursor = params.get("cursor");
  if ((limit !== "30" && limit !== "50") || (order !== "asc" && order !== "desc") ||
    (sort !== null && !isDirectorySort(sort)) || (search !== null && (!search.trim() || search.length > 120)) ||
    (code !== null && !isIssuedAssetCode(code)) || (issuer !== null && !StrKey.isValidEd25519PublicKey(issuer)) ||
    (cursor?.length ?? 0) > 4096 ||
    params.size !== 2 + Number(sort !== null) + Number(search !== null) + Number(code !== null) +
      Number(issuer !== null) + Number(cursor !== null)) return null;

  if (limit === "30") {
    if (sort === null || (search !== null && (code !== null || issuer !== null)) ||
      (code !== null && issuer === null)) return null;
  } else if (order !== "desc" || sort !== null || search !== null || (code === null) === (issuer === null)) {
    return null;
  }
  return { limit: limit === "30" ? 30 : 50, order, sort, search, code, issuer, cursor: cursor || null };
}

/** Provider cursors can witness identity, but give no order for the directory's sorts. */
function cursorAsset(cursor: string) {
  const composite = /^([A-Za-z0-9]{1,12})_(G[A-Z2-7]{55})_(credit_alphanum(?:4|12))$/.exec(cursor);
  if (composite) return { id: issuedAssetId(composite[1], composite[2], composite[3]), type: composite[3] };
  return parseIssuedAssetId(cursor) ? { id: cursor } : null;
}

function cursorMatches(row: IssuedAssetRecord, observed: ReturnType<typeof cursorAsset>): boolean {
  return observed !== null && observed.id === chainAssetKey(row) &&
    (row.asset_type === undefined || observed.type === undefined || observed.type === row.asset_type);
}

export function issuedAssetCollectionIdentity(value: unknown) {
  // The pager receives admitted rows, independent of the provider's bookmark grammar.
  return chainAssetKey(value as IssuedAssetCollectionRow);
}

const link = z.looseObject({ href: z.string().min(1).max(4096) }).nullish();
const pageSchema = z.looseObject({
  _embedded: z.looseObject({ records: z.array(z.unknown()).max(50) }),
  _links: z.looseObject({ self: link, next: link }).nullish(),
  coverage: z.unknown().optional(),
  observed_assets: z.unknown().optional(),
  as_of_time: z.unknown().optional(),
  as_of_ledger: z.unknown().optional(),
  has_more: z.boolean().optional(),
});

function invalidPage() {
  return new Error("The issued asset page could not be verified. Please try again.");
}

export function parseIssuedAssetCollectionPage(raw: unknown, url: URL) {
  const request = issuedAssetCollectionRequest(url), parsed = pageSchema.safeParse(raw);
  if (!request || !parsed.success) throw invalidPage();
  const page = parsed.data, records: IssuedAssetCollectionRow[] = [];
  if (page._embedded.records.length > request.limit || (!page._embedded.records.length && page.has_more === true))
    throw invalidPage();

  const identities = new Set<string>(), tokens = new Set<string>();
  const startingAsset = request.cursor === null ? null : cursorAsset(request.cursor)?.id;
  for (const value of page._embedded.records) {
    const asset = issuedAssetRecord(value);
    if (!asset || (request.code !== null && asset.asset_code !== request.code) ||
      (request.issuer !== null && asset.asset_issuer !== request.issuer)) throw invalidPage();
    const identity = chainAssetKey(asset), token = asset.paging_token;
    if (identities.has(identity) || identity === startingAsset) throw invalidPage();
    if (token != null) {
      if (typeof token !== "string" || !token.trim() || token.length > 4096 || tokens.has(token) || token === request.cursor)
        throw invalidPage();
      const observed = cursorAsset(token);
      if (observed && !cursorMatches(asset, observed)) throw invalidPage();
      tokens.add(token);
    }
    identities.add(identity);
    records.push(asset as IssuedAssetCollectionRow);
  }

  const linkedScope = (href: string) => {
    try {
      const target = issuedAssetCollectionRequest(new URL(href, url));
      return target?.limit === request.limit && target.order === request.order && target.sort === request.sort &&
        target.search === request.search && target.code === request.code && target.issuer === request.issuer ? target : null;
    } catch {
      return null;
    }
  };

  const { self, next } = page._links ?? {};
  if (self && linkedScope(self.href)?.cursor !== request.cursor) throw invalidPage();
  const last = records.at(-1);
  const legacy = last && typeof last.id === "string" && cursorMatches(last, cursorAsset(last.id)) ? last.id : null;
  const tail = last?.paging_token ?? legacy;
  if (last && page.has_more !== false) {
    if (next) {
      const cursor = linkedScope(next.href)?.cursor;
      if (!cursor || cursor === request.cursor || (last.paging_token != null
        ? cursor !== last.paging_token : !cursorMatches(last, cursorAsset(cursor)))) throw invalidPage();
    } else if (!tail && page.has_more === true) {
      throw invalidPage();
    }
  }

  const count = page.observed_assets;
  return {
    ...page,
    _embedded: { ...page._embedded, records },
    _links: page._links ? { ...page._links, next: next ?? undefined } : undefined,
    has_more: !next && !tail ? false : page.has_more,
    observed_assets: typeof count === "number" && Number.isSafeInteger(count) && count >= 0 ? count : undefined,
  };
}

export type IssuedAssetCollectionPage = ReturnType<typeof parseIssuedAssetCollectionPage>;

export function validateIssuedAssetCollectionContinuation(previous: IssuedAssetCollectionPage, incoming: IssuedAssetCollectionPage) {
  const rows = previous._embedded.records;
  const aliases = new Set(rows.map(chainAssetKey));
  const tokens = new Set(rows.flatMap(row => row.paging_token != null ? [row.paging_token] : []));
  if (incoming._embedded.records.some(row => aliases.has(chainAssetKey(row)) ||
      (row.paging_token != null && tokens.has(row.paging_token)))) throw invalidPage();
}
