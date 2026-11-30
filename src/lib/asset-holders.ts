import { StrKey } from "@stellar/stellar-sdk/base";
import { z } from "zod";
import { formatStellarAmount, parseUnsignedStellarAmount, UNSIGNED_STELLAR_AMOUNT } from "./stellar-amount";
import { parseIssuedAssetId } from "./stellar-model";

export interface AssetHolder {
  address: string;
  balance: string | null;
  position: number;
  paging_token?: string;
}
export interface AssetHolderPage {
  _embedded: { records: AssetHolder[] };
  _links?: { next?: { href: string } };
  has_more?: boolean;
  coverage?: { complete: boolean; source?: string };
  sampled_count?: number;
  total_holders?: number;
  asset_key?: string;
}
const decimal = z
  .string()
  .max(48)
  .regex(UNSIGNED_STELLAR_AMOUNT);
const record = z.object({
  id: z.string().optional(),
  account_id: z.string().optional(),
  account: z.string().optional(),
  contract_id: z.string().optional(),
  balance: decimal.nullish(),
  rank: z.number().int().positive().safe().optional(),
  paging_token: z.string().max(160).optional(),
});
const response = z.object({
  asset_key: z.string().optional(),
  asset_code: z.string().optional(),
  asset_issuer: z.string().optional(),
  _embedded: z.object({ records: z.array(record) }),
  _links: z
    .object({ next: z.object({ href: z.string() }).optional() })
    .optional(),
  has_more: z.boolean().optional(),
  coverage: z
    .object({ complete: z.boolean(), source: z.string().optional() })
    .optional(),
  sampled_count: z.number().int().nonnegative().safe().optional(),
  total_holders: z.number().int().nonnegative().safe().optional(),
});

export function assetHoldersPath(id: string, cursor?: string | null): string | null {
  const asset = parseIssuedAssetId(id);
  if (!asset) return null;
  return `/assets/${asset.code}-${asset.issuer}/holders?limit=50&order=desc${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`;
}

export function parseAssetHolders(
  raw: unknown,
  asset: string,
  options?: { requireAssetIdentity?: boolean },
): AssetHolderPage {
  try {
    const data = response.parse(raw);
    const [code, issuer] = asset.split(":");
    if (
      (data.asset_key !== undefined && data.asset_key !== asset) ||
      (data.asset_code !== undefined && data.asset_code !== code) ||
      (data.asset_issuer !== undefined && data.asset_issuer !== issuer) ||
      (options?.requireAssetIdentity && data.asset_key !== asset &&
        (data.asset_code !== code || data.asset_issuer !== issuer))
    ) throw Error("Asset mismatch");
    const seen = new Map<string, string | null>();
    const cursors = new Set<string>();
    const records: AssetHolder[] = [];
    for (const [index, row] of data._embedded.records.entries()) {
      const address = row.account_id ?? row.account ?? row.contract_id;
      if (
        !address ||
        !(StrKey.isValidContract(address) || (row.contract_id === undefined && StrKey.isValidEd25519PublicKey(address))) ||
        [row.id, row.account_id, row.account, row.contract_id].some(value => value !== undefined && value !== address)
      ) throw Error("Holder identity mismatch");
      const balance = row.balance ?? null;
      if (seen.has(address)) {
        if (seen.get(address) !== balance) throw Error("Conflicting balances");
        continue;
      }
      const cursor = row.paging_token || undefined;
      if (cursor) {
        if (cursors.has(cursor)) throw Error("Duplicate holder cursor");
        cursors.add(cursor);
      }
      seen.set(address, balance);
      records.push({
        address,
        balance,
        position: row.rank ?? index + 1,
        paging_token: cursor,
      });
    }
    return { ...data, _embedded: { records } };
  } catch {
    throw Error(
      "The holder index could not be verified. Refresh to request consistent balances.",
    );
  }
}
export function validateHolderContinuation(loaded: AssetHolderPage, next: AssetHolderPage) {
  const addresses = new Set(loaded._embedded.records.map((row) => row.address));
  const cursors = new Set(loaded._embedded.records.map((row) => row.paging_token));
  if (next._embedded.records.some((row) =>
    addresses.has(row.address) || (row.paging_token && cursors.has(row.paging_token)),
  ))
    throw Error("The holder pages overlap. Refresh holders to request a consistent ranking.");
}

type HolderBalance = AssetHolder & { balanceUnits: bigint | null };
const ZERO = BigInt(0);

export function compareHolderBalances(left: HolderBalance, right: HolderBalance, ascending = false): number {
  if (left.balanceUnits === null) return right.balanceUnits === null ? 0 : 1;
  if (right.balanceUnits === null) return -1;
  if (left.balanceUnits === right.balanceUnits) return left.position - right.position;
  return (left.balanceUnits < right.balanceUnits ? 1 : -1) * (ascending ? -1 : 1);
}

export function assetHoldersModel(page: AssetHolderPage) {
  const sorted = page._embedded.records
    .map(row => ({ ...row, balanceUnits: parseUnsignedStellarAmount(row.balance) }))
    .sort(compareHolderBalances);
  const known = sorted.length > 0 && sorted.every(row => row.balanceUnits !== null);
  const totalUnits = known
    ? sorted.reduce((sum, row) => sum + row.balanceUnits!, ZERO)
    : null;
  const unitsTotal = Number(totalUnits);
  const share = (units: bigint | null) => unitsTotal > 0 && units !== null
    ? (Number(units) / unitsTotal) * 100 : null;
  let runningUnits = ZERO;
  const rows = sorted.map(row => {
    runningUnits += row.balanceUnits ?? ZERO;
    return { ...row, share: share(row.balanceUnits), runningShare: share(runningUnits) };
  });
  const tiers = unitsTotal > 0 ? [1, 10, 25, 50, 100]
    .filter(top => top <= rows.length)
    .map(top => ({ top, share: rows[top - 1].runningShare! })) : [];
  const segments: { address: string | null; share: number; balance: string }[] =
    [];
  if (unitsTotal > 0) {
    for (const row of rows.slice(0, 5))
      segments.push({
        address: row.address,
        share: row.share!,
        balance: row.balance!,
      });
    const rest = rows.slice(5);
    if (rest.length) {
      const value = rest.reduce(
        (sum, row) => sum + row.balanceUnits!,
        ZERO,
      );
      segments.push({
        address: null,
        share: share(value)!,
        balance: formatStellarAmount(value),
      });
    }
  }
  return {
    rows,
    total: totalUnits === null ? null : formatStellarAmount(totalUnits),
    largest: known ? rows[0].balance : null,
    largestShare: rows[0]?.share ?? null,
    tiers,
    segments,
    complete: page.coverage?.complete === true,
  };
}
