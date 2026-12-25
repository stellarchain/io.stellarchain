import { z } from "zod";
import {
  currentIssuerReviews,
  ISSUER_REGISTRY_VERSION,
  REVIEWED_ASSETS,
  type ReviewedAsset,
} from "./asset-identity";
import { chainAssetKey, USDC, type ChainAsset } from "./explorer-discovery";
import { IS_MAINNET } from "./orion-origin.mjs";
import { dayOffset, validDay } from "./utc-day";
import { OrionHttpError } from "./orion-error";
import { issuedAssetLookupPath, parseIssuedAssetLookup } from "./stellar-model";

const httpsUrl = z
  .string()
  .url()
  .refine((value) => {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password;
  });
const decimal = z
  .string()
  .regex(/^\d+(\.\d+)?$/)
  .refine((value) => Number.isFinite(Number(value)));
const timestamp = z.string().datetime({ offset: true });
const quality = z.object({
  quote_asset: z.literal(USDC),
  current_sell_depth: decimal,
  median_depth_30d: decimal,
  active_accounts_30d: z.string().regex(/^\d+$/),
  adjusted_volume_30d: decimal,
  continuity: decimal.refine((value) => Number(value) <= 1),
  observed_days: z.number().int().min(0).max(30),
  expected_days: z.literal(30),
});
const itemRanking = z.object({
  eligible: z.literal(true),
  rank: z.number().int().positive(),
  score: decimal.refine((value) => Number(value) <= 100),
  reasons: z.array(z.string()),
});
const issuer = z.object({
  status: z.literal("confirmed"),
  name: z.string().min(1),
  organization: z.string().min(1),
  reviewed_at: timestamp,
  expires_at: timestamp,
  evidence: z
    .array(
      z.object({
        kind: z.literal("official_issuer_listing"),
        url: httpsUrl,
        title: z.string().min(1),
        documentHash: z
          .string()
          .regex(/^[a-f0-9]{64}$/)
          .optional(),
      }),
    )
    .min(1),
});
const rankedAsset = z
  .object({
    asset_code: z.string().regex(/^[A-Za-z0-9]{1,12}$/),
    asset_issuer: z.string().regex(/^G[A-Z2-7]{55}$/),
    asset_type: z.enum(["credit_alphanum4", "credit_alphanum12"]),
    accounts: z.object({
      authorized: z.number().int().nonnegative(),
      unauthorized: z.number().int().nonnegative(),
      authorized_to_maintain_liabilities: z.number().int().nonnegative(),
    }),
    balances: z.object({
      authorized: decimal,
      unauthorized: decimal,
      authorized_to_maintain_liabilities: decimal,
    }),
    claimable_balances_amount: decimal,
    contracts_amount: decimal,
    liquidity_pools_amount: decimal,
    num_liquidity_pools: z.number().int().nonnegative(),
    num_contracts: z.number().int().nonnegative(),
    identity: issuer,
    risk: z.object({
      status: z.enum(["no_known_flags", "unreviewed"]),
      blocking: z.literal(false),
    }),
    ranking: itemRanking,
    market_quality: quality,
  })
  .passthrough();
const pageRanking = z.object({
  model: z.literal("market_quality_v2"),
  policy_version: z.string().min(1),
  identity_registry_version: z.string().min(1),
  snapshot_id: z.string().min(1),
  as_of: timestamp,
  as_of_ledger: z.number().int().positive(),
  from: z.string(),
  to: z.string(),
  eligible_count: z.number().int().nonnegative(),
});
const rankingCoverage = z
  .object({
    complete: z.boolean().optional(),
    market_window_complete: z.boolean().optional(),
    orderbook_snapshot_fresh: z.boolean().optional(),
    reason: z.string().nullable().optional(),
    source: z.string().optional(),
  })
  .passthrough();
const pageSchema = z
  .object({
    _embedded: z.object({ records: z.array(rankedAsset) }),
    _links: z
      .object({ next: z.object({ href: z.string() }).optional() })
      .optional(),
    applied: z.object({
      view: z.literal("established"),
      sort: z.literal("market_quality"),
      order: z.literal("desc"),
      window: z.literal("30d"),
      search: z.string().optional(),
    }),
    ranking: pageRanking,
    coverage: rankingCoverage.optional(),
  })
  .passthrough();

export interface EstablishedEvidence {
  identity: ReviewedAsset;
  ranking: z.infer<typeof itemRanking>;
  quality: z.infer<typeof quality>;
}
export interface MarketAsset extends ChainAsset {
  org_name?: string;
  trusted_accounts?: number;
  rank?: number;
  established?: EstablishedEvidence;
}
export interface AssetCatalog {
  _embedded: { records: MarketAsset[] };
  _links?: { next?: { href: string } };
  has_more?: boolean;
  observed_assets?: number;
  coverage?: { complete?: boolean };
  as_of_time?: string | null;
  as_of_ledger?: number | null;
}
export interface EstablishedCatalog extends AssetCatalog {
  discovery_mode: "market_quality" | "reviewed_selection";
  ranking?: z.infer<typeof pageRanking>;
  selection?: {
    total: number;
    missing: number;
    expired: number;
    registry_version: string;
    reason?: string;
  };
}
export function assetDirectoryView(
  params: Pick<URLSearchParams, "get">,
  query = params.get("q") ?? "",
): "established" | "all" | "watchlist" {
  const view = params.get("view");
  if (view === "all" || view === "watchlist") return view;
  if (!IS_MAINNET) return "all";
  if (view === "established" || view === "featured") return "established";
  return /^(?:[A-Za-z0-9]{1,12}:)?G[A-Z2-7]{55}$/.test(query.trim())
    ? "all"
    : "established";
}
export const ESTABLISHED_PATH =
  "/assets?view=established&sort=market_quality&window=30d&order=desc&limit=50";
const establishedRankingHead = new URL(ESTABLISHED_PATH, "https://orion.invalid");

export function isEstablishedRankingContinuation(url: URL): boolean {
  const params = url.searchParams, search = params.get("search");
  return url.pathname === establishedRankingHead.pathname &&
    !!params.get("cursor") && search !== "" &&
    params.size === establishedRankingHead.searchParams.size + (search === null ? 1 : 2) &&
    [...establishedRankingHead.searchParams].every(([key, value]) => params.get(key) === value);
}

export const INCOMPLETE_WINDOW_REASON =
  "The source's 30-day market observations are incomplete right now.";

export class EstablishedWindowIncompleteError extends Error {
  readonly coverageReason?: string;
  constructor(coverageReason?: string) {
    super("The market-quality ranking window is incomplete on the source.");
    this.name = "EstablishedWindowIncompleteError";
    this.coverageReason = coverageReason;
  }
}

export function parseEstablishedRanking(
  value: unknown,
  now = Date.now(),
  expectedSearch?: string,
): EstablishedCatalog {
  if (!IS_MAINNET) throw new Error("Reviewed issuer rankings are available on Mainnet only.");
  const parsed = pageSchema.safeParse(value);
  const invalid = () =>
    new Error(
      "The market-quality ranking could not be validated. Browse All assets or try again.",
    );
  if (!parsed.success) throw invalid();
  const page = parsed.data,
    meta = page.ranking;
  const asOf = Date.parse(meta.as_of),
    today = new Date(now).toISOString().slice(0, 10);
  if (
    !validDay(meta.from) ||
    !validDay(meta.to) ||
    dayOffset(meta.from, 30) !== meta.to ||
    meta.to > today ||
    asOf > now ||
    now - asOf > 15 * 60000 ||
    meta.eligible_count < page._embedded.records.length ||
    (expectedSearch !== undefined &&
      (page.applied.search ?? "") !== expectedSearch)
  )
    throw invalid();
  const ids = new Set<string>();
  let previousRank = 0,
    previousScore = Infinity;
  const records = page._embedded.records.map((asset) => {
    const id = chainAssetKey(asset),
      review = asset.identity,
      q = asset.market_quality;
    const known = REVIEWED_ASSETS.find(
      (entry) =>
        entry.code === asset.asset_code &&
        entry.organization === review.organization,
    );
    if (
      ids.has(id) ||
      asset.ranking.rank <= previousRank ||
      asset.ranking.rank > meta.eligible_count ||
      Number(asset.ranking.score) > previousScore ||
      Date.parse(review.reviewed_at) > asOf ||
      Date.parse(review.expires_at) <= now ||
      q.observed_days < 24 ||
      Number(q.current_sell_depth) <= 0 ||
      Number(q.median_depth_30d) <= 0 ||
      q.active_accounts_30d === "0" ||
      (known !== undefined && known.id !== id)
    )
      throw invalid();
    ids.add(id);
    previousRank = asset.ranking.rank;
    previousScore = Number(asset.ranking.score);
    const identity: ReviewedAsset = {
      id,
      code: asset.asset_code,
      name: review.name,
      organization: review.organization,
      checkedAt: review.reviewed_at,
      expiresAt: review.expires_at,
      evidence: review.evidence,
    };
    return {
      ...asset,
      established: { identity, ranking: asset.ranking, quality: q },
    } as MarketAsset;
  });
  const coverage = page.coverage;
  const coverageReason =
    typeof coverage?.reason === "string" && coverage.reason.trim() !== ""
      ? coverage.reason.trim()
      : undefined;
  if (
    coverage &&
    (coverage.market_window_complete === false ||
      coverageReason !== undefined ||
      (coverage.complete === false && records.length === 0))
  )
    throw new EstablishedWindowIncompleteError(coverageReason);
  return { ...page, _embedded: { records }, discovery_mode: "market_quality" };
}

/** The ranking decoder normalizes the envelope, independently of the page's rows. */
export function rankingSnapshotKey(page: EstablishedCatalog): string | undefined {
  return page.ranking && JSON.stringify(page.ranking);
}

export function validateRankingContinuation(
  first: EstablishedCatalog,
  next: EstablishedCatalog,
) {
  const snapshot = rankingSnapshotKey(first);
  if (!snapshot || snapshot !== rankingSnapshotKey(next))
    throw new Error(
      "The ranking snapshot changed. Refresh Established to continue.",
    );
  const ids = new Set(first._embedded.records.map(chainAssetKey));
  const last = first._embedded.records.at(-1)?.established?.ranking;
  const head = next._embedded.records[0]?.established?.ranking;
  if (
    next._embedded.records.some((row) => ids.has(chainAssetKey(row))) ||
    (last &&
      head &&
      (head.rank <= last.rank || Number(head.score) > Number(last.score)))
  )
    throw new Error(
      "The ranking snapshot contains overlapping or misordered ranks. Refresh Established to continue.",
    );
}
type ReviewedAssetRead = (
  path: string,
  decode: (body: unknown) => MarketAsset | null,
) => Promise<MarketAsset | null>;

export async function loadReviewedSelection(
  read: ReviewedAssetRead,
  now = Date.now(),
): Promise<EstablishedCatalog> {
  const registry = currentIssuerReviews(now),
    records: MarketAsset[] = [];
  let missing = 0;
  for (let i = 0; i < registry.length; i += 4) {
    const results = await Promise.allSettled(
      registry.slice(i, i + 4).map(async (entry) => {
        const path = issuedAssetLookupPath(entry.id);
        return path ? read(
          path,
          body => parseIssuedAssetLookup(body, entry.id) as MarketAsset | null,
        ) : null;
      }),
    );
    for (const result of results) {
      if (result.status === "fulfilled" && result.value) records.push(result.value);
      else missing++;
    }
  }
  if (registry.length && !records.length)
    throw new Error(
      "Reviewed assets are temporarily unavailable. Try again or browse All assets.",
    );
  return {
    _embedded: { records },
    has_more: false,
    discovery_mode: "reviewed_selection",
    selection: {
      total: registry.length,
      missing,
      expired: REVIEWED_ASSETS.length - registry.length,
      registry_version: ISSUER_REGISTRY_VERSION,
    },
  };
}
export async function loadEstablishedAssets(
  path: string,
  read: (path: string) => Promise<unknown>,
  readReviewed: ReviewedAssetRead,
  now = Date.now(),
): Promise<EstablishedCatalog> {
  const url = new URL(path, "https://orion.invalid");
  try {
    return parseEstablishedRanking(
      await read(path),
      now,
      url.searchParams.get("search") ?? "",
    );
  } catch (error) {
    if (url.searchParams.has("cursor")) throw error;
    if (error instanceof EstablishedWindowIncompleteError) {
      const fallback = await loadReviewedSelection(readReviewed, now);
      return {
        ...fallback,
        selection: fallback.selection
          ? { ...fallback.selection, reason: INCOMPLETE_WINDOW_REASON }
          : undefined,
      };
    }
    if (
      error instanceof OrionHttpError &&
      error.status === 400 &&
      ["view", "sort", "window"].includes(error.unsupportedField ?? "")
    )
      return loadReviewedSelection(readReviewed, now);
    throw error;
  }
}
