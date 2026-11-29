import { StrKey } from "@stellar/stellar-sdk/base";
import { z } from "zod";
import { isClaimableDetailRecord, type ClaimableDetailRecord } from "./claimable-detail-read";
import { parseLedgerSequence } from "./ledger-sequence";
import { ORION_ORIGIN } from "./orion-origin.mjs";
import { claimableBalanceHex, isCanonicalClassicAssetId } from "./stellar-model";

const collection = "/claimable_balances";
const limits = { "50": 50, "100": 100, "200": 200 } as const;
type ClaimableCollectionLimit = (typeof limits)[keyof typeof limits];
type ClaimableCollectionScope = {
  limit: ClaimableCollectionLimit;
  claimant?: string | null;
  asset?: string | null;
  cursor?: string | null;
};
type ClaimablePosition = { ledger: number; id: string };

export type ClaimableCollectionRow = ClaimableDetailRecord & {
  paging_token?: string | null;
};

export function claimableCollectionPath({ limit, claimant, asset, cursor }: ClaimableCollectionScope) {
  const params = new URLSearchParams({ limit: String(limit), order: "desc" });
  if (claimant) params.set("claimant", claimant);
  if (asset) params.set("asset", asset);
  if (cursor) params.set("cursor", cursor);
  return collection + "?" + params;
}

export function claimableCollectionRequest(url: URL): Required<ClaimableCollectionScope> | null {
  if (url.origin !== ORION_ORIGIN || url.pathname !== collection || url.hash || url.username || url.password) return null;
  const params = url.searchParams, limit = params.get("limit");
  const claimant = params.get("claimant"), asset = params.get("asset"), cursor = params.get("cursor");
  if ((limit !== "50" && limit !== "100" && limit !== "200") || params.get("order") !== "desc" ||
    (claimant !== null && !StrKey.isValidEd25519PublicKey(claimant)) ||
    (asset !== null && !isCanonicalClassicAssetId(asset)) || (cursor?.length ?? 0) > 4096 ||
    params.size !== 2 + Number(claimant !== null) + Number(asset !== null) + Number(cursor !== null)) return null;
  if ((limit === "50" && (claimant === null || asset !== null)) ||
    (limit === "100" && claimant !== null && asset !== null) ||
    (limit === "200" && (claimant !== null || asset !== null))) return null;
  return { limit: limits[limit], claimant, asset, cursor: cursor || null };
}

/** A ledger and hex balance ID together witness the current provider order. */
export function claimableCollectionPosition(token: unknown): ClaimablePosition | null {
  if (typeof token !== "string") return null;
  const separator = token.indexOf("-");
  if (separator < 1 || separator > 10) return null;
  const ledger = parseLedgerSequence(token.slice(0, separator));
  const id = claimableBalanceHex(token.slice(separator + 1));
  return ledger === null || id === null ? null : { ledger, id };
}

function follows(position: ClaimablePosition, previous: ClaimablePosition): boolean {
  return position.ledger < previous.ledger || (position.ledger === previous.ledger && position.id < previous.id);
}

const link = z.looseObject({ href: z.string().min(1).max(4096) }).nullish();
const pageSchema = z.looseObject({
  _embedded: z.looseObject({ records: z.array(z.unknown()).max(200) }),
  _links: z.looseObject({ self: link, next: link }).optional(),
  coverage: z.unknown().optional(),
  has_more: z.boolean().optional(),
});

function invalidPage() {
  return new Error("The claimable balance page could not be verified. Please try again.");
}

export function parseClaimableCollectionPage(raw: unknown, url: URL, options?: { checkTerminalLink?: boolean }) {
  const request = claimableCollectionRequest(url), parsed = pageSchema.safeParse(raw);
  if (!request || !parsed.success) throw invalidPage();
  const page = parsed.data, records: ClaimableCollectionRow[] = [];
  if (page._embedded.records.length > request.limit || (!page._embedded.records.length && page.has_more === true))
    throw invalidPage();

  let prior = claimableCollectionPosition(request.cursor);
  const ids = new Set<string>();
  const startingId = prior?.id ?? claimableBalanceHex(request.cursor);
  if (startingId !== null) ids.add(startingId);
  for (const value of page._embedded.records) {
    const id = value && typeof value === "object" && "id" in value ? claimableBalanceHex(value.id) : null;
    if (id === null || ids.has(id) || !isClaimableDetailRecord(value, id) ||
      (request.asset !== null && request.asset !== value.asset) ||
      (request.claimant !== null && !value.claimants.some(row => row.destination === request.claimant))) throw invalidPage();

    const token = "paging_token" in value ? value.paging_token : undefined;
    const position = claimableCollectionPosition(token);
    if (position) {
      if (position.id !== id || position.ledger !== value.last_modified_ledger || (prior && !follows(position, prior)))
        throw invalidPage();
      prior = position;
    } else if (token != null && claimableBalanceHex(token) !== id) {
      // A legacy ID-only token witnesses identity but gives no ledger position.
      throw invalidPage();
    }
    ids.add(id);
    records.push(value as ClaimableCollectionRow);
  }

  const agrees = (href: string, cursor: string | null) => {
    try {
      const target = claimableCollectionRequest(new URL(href, url));
      return target?.limit === request.limit && target.claimant === request.claimant &&
        target.asset === request.asset && target.cursor === cursor;
    } catch {
      return false;
    }
  };
  const { self, next } = page._links ?? {};
  const last = records.at(-1);
  if (self && !agrees(self.href, request.cursor)) throw invalidPage();
  if (last && next && (page.has_more !== false || options?.checkTerminalLink) &&
      !agrees(next.href, last.paging_token ?? last.id)) throw invalidPage();
  return {
    ...page,
    _embedded: { ...page._embedded, records },
    _links: page._links ? { ...page._links, next: next ?? undefined } : undefined,
  };
}

export type ClaimableCollectionPage = ReturnType<typeof parseClaimableCollectionPage>;

type ClaimablePageRows = Pick<ClaimableCollectionPage, "_embedded">;

export function validateClaimableCollectionContinuation(previous: ClaimablePageRows, incoming: ClaimablePageRows) {
  const prior = previous._embedded.records;
  const ids = new Set(prior.map(row => row.id.toLowerCase()));
  const lastWitness = prior.findLast(row => claimableCollectionPosition(row.paging_token));
  const boundary = claimableCollectionPosition(lastWitness?.paging_token);
  for (const row of incoming._embedded.records) {
    const position = claimableCollectionPosition(row.paging_token);
    if (ids.has(row.id.toLowerCase()) || (boundary && position && !follows(position, boundary))) throw invalidPage();
  }
}
