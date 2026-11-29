import { StrKey } from "@stellar/stellar-sdk/base";
import { z } from "zod";
import { assetKey } from "./explorer-discovery";
import { ledgerDetailSequence } from "./ledger-detail-read";
import { ORION_ORIGIN } from "./orion-origin.mjs";
import { UNSIGNED_STELLAR_AMOUNT } from "./stellar-amount";
import { isCanonicalClassicAssetId } from "./stellar-model";

const PAGE_SIZE = 50;
const kinds = {
  payment: "Payment",
  path_payment: "Path payment",
  create_account: "Account funding",
  account_merge: "Account merge",
  claimable_create: "Claimable balance create",
  claimable_claim: "Claimable balance claim",
  liquidity_pool_deposit: "Pool deposit",
  liquidity_pool_withdraw: "Pool withdrawal",
  sac_transfer: "Soroban transfer",
  mint: "Mint",
  burn: "Burn",
  clawback: "Clawback",
} as const;
const isTransferEndpoint = (value: string) =>
  StrKey.isValidEd25519PublicKey(value) ||
  StrKey.isValidContract(value) ||
  StrKey.isValidMed25519PublicKey(value) ||
  StrKey.isValidLiquidityPool(value) ||
  StrKey.isValidClaimableBalance(value);
const address = z.string().refine(isTransferEndpoint);
const record = z.object({
  id: z.string().min(1).max(160),
  paging_token: z.string().min(1).max(160).optional(),
  operation_id: z.string().regex(/^\d+$/),
  kind: z.enum(Object.keys(kinds) as [keyof typeof kinds, ...(keyof typeof kinds)[]]),
  asset: z.string(),
  from: address.nullish(),
  to: address.nullish(),
  amount: z.string().max(48).regex(UNSIGNED_STELLAR_AMOUNT),
  transaction_hash: z.string().regex(/^[a-f\d]{64}$/),
  successful: z.boolean().optional(),
  transaction_successful: z.boolean().optional(),
  created_at: z.iso.datetime({ offset: true }),
}).refine((row) => {
  if (row.kind === "mint") return !!row.to;
  if (row.kind === "burn" || row.kind === "clawback") return !!row.from;
  return !!row.from && !!row.to;
}).refine(row => row.successful !== undefined || row.transaction_successful !== undefined);
const retainedLedger = z.number().refine(value => ledgerDetailSequence(String(value)) !== null).optional().catch(undefined);
const response = z.object({
  asset: z.string(),
  _embedded: z.object({ records: z.array(record).max(PAGE_SIZE) }),
  _links: z.object({ next: z.object({ href: z.string() }).optional() }).optional(),
  has_more: z.boolean().optional(),
  coverage: z.looseObject({
    complete: z.boolean().optional(),
    source: z.string().optional(),
    reason: z.string().optional(),
    retained_from_ledger: retainedLedger,
    retained_through_ledger: retainedLedger,
  }).optional(),
});

export type AssetTransferPage = ReturnType<typeof parseAssetTransfers>;

export function assetTransfersPath(id: string, cursor = "") {
  const asset = assetKey(id);
  const key = asset === "native"
    ? "native"
    : asset.split(":").map(encodeURIComponent).join("-");
  return `/assets/${key}/transfers?limit=${PAGE_SIZE}&order=desc${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`;
}

/** Recover the exact asset of the explorer's bounded transfer request. */
export function assetTransferRequestAsset(url: URL): string | null {
  const key = url.pathname.match(/^\/assets\/([^/]+)\/transfers$/)?.[1];
  if (!key) return null;
  const params = url.searchParams, cursor = params.get("cursor");
  if (params.get("limit") !== String(PAGE_SIZE) || params.get("order") !== "desc" ||
      cursor === "" || params.size !== (cursor === null ? 2 : 3)) return null;
  const asset = key.replace("-", ":");
  return isCanonicalClassicAssetId(asset) ? asset : null;
}

/** Adapt the asset index's explicit movement records, not contract call names. */
export function parseAssetTransfers(raw: unknown, id: string, path: string | URL = assetTransfersPath(id)) {
  try {
    const data = response.parse(raw);
    const asset = assetKey(id);
    const request = new URL(path, ORION_ORIGIN);
    const records = data._embedded.records;
    const requestedCursor = request.searchParams.get("cursor");
    if (data.asset !== asset || records.some(row => row.asset !== asset))
      throw Error("Asset mismatch");
    const tail = records.at(-1);
    if ((!tail && data.has_more === true) || records.some(row => (row.paging_token ?? row.id) === requestedCursor))
      throw Error("Invalid transfer window");
    const href = data._links?.next?.href;
    if (tail && href && data.has_more !== false) {
      const next = new URL(href, request);
      if (next.origin !== ORION_ORIGIN || next.pathname !== request.pathname || next.username || next.password || next.hash ||
          next.searchParams.getAll("cursor").length !== 1 || next.searchParams.get("cursor") !== (tail.paging_token ?? tail.id) ||
          [...next.searchParams].some(([key, value]) => key !== "cursor" &&
            (next.searchParams.getAll(key).length !== 1 || request.searchParams.get(key) !== value)))
        throw Error("Invalid transfer continuation");
    }
    return {
      ...data,
      _embedded: {
        records: records.map((row) => ({
          id: row.id,
          paging_token: row.paging_token,
          operationId: row.operation_id,
          from: row.from,
          to: row.to,
          amount: row.amount,
          kind: kinds[row.kind],
          hash: row.transaction_hash,
          created_at: row.created_at,
          successful: row.successful !== false && row.transaction_successful !== false &&
            (row.successful === true || row.transaction_successful === true),
        })),
      },
    };
  } catch {
    throw Error("The asset transfer index could not be verified. Refresh to request consistent transfer records.");
  }
}
