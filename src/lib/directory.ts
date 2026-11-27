import { z } from "zod";

/**
 * Address and asset labels come only from the StellarChain Directory: a
 * reviewed CSV published as a static JSON API with SHA-256 digests. Each label
 * carries its source and the basis for it; unverified labels stay labelled so.
 * https://github.com/stellarchain/io.stellarchain.directory
 */
export const DIRECTORY_ORIGIN = "https://directory.stellarchain.io";
export const DIRECTORY_REPOSITORY = "https://github.com/stellarchain/io.stellarchain.directory";
export const DIRECTORY_NOTICE = DIRECTORY_REPOSITORY + "/blob/main/NOTICE";
export const DIRECTORY_SUGGEST = DIRECTORY_REPOSITORY + "/issues/new?template=directory-change.yml";

const sha256 = z.string().regex(/^[a-f0-9]{64}$/);
const path = z.string().max(200).regex(/^\/[a-z0-9/_{}.-]+$/i);
const collection = z.object({ count: z.number().int().nonnegative().safe(), directory: path, lookup: path, bytes: z.number().int().positive().safe(), sha256 });
const manifest = z.object({ schema: z.literal("/schema.json"), networks: z.object({ mainnet: collection.extend({ assets: collection }) }).passthrough() });
export type DirectoryCollection = z.infer<typeof collection>;
export type DirectoryManifest = z.infer<typeof manifest>["networks"]["mainnet"];

// Verification and source are open vocabularies in the directory's schema; unknown values read as unverified.
const text = (max: number) => z.string().trim().min(1).max(max);
const address = z.object({
  network: z.literal("mainnet"),
  address: z.string().regex(/^(?:[GC][A-Z2-7]{55}|[MW][A-Z2-7]{68})$/),
  type: z.enum(["account", "contract", "muxed_account", "muxed_contract"]),
  label: text(120).optional(),
  source: text(60),
  verification: text(60),
});
const asset = z.object({
  network: z.literal("mainnet"),
  id: z.string().regex(/^(?:native|[A-Za-z0-9]{1,12}-G[A-Z2-7]{55})$/),
  type: z.literal("asset"),
  asset_code: z.string().regex(/^[A-Za-z0-9]{1,12}$/),
  issuer: z.string().regex(/^G[A-Z2-7]{55}$/).nullable(),
  label: text(120).optional(),
  source: text(60),
  verification: text(60),
}).refine(row => row.id === "native" ? row.asset_code === "XLM" && row.issuer === null : row.id === `${row.asset_code}-${row.issuer}`, "An asset id must match its code and issuer.");
export type DirectoryAddress = z.infer<typeof address>;
export type DirectoryAsset = z.infer<typeof asset>;

/** The manifest of the published mainnet directory. */
export function parseDirectoryManifest(value: unknown): DirectoryManifest {
  const result = manifest.safeParse(value);
  if (!result.success) throw Error("The StellarChain Directory manifest could not be verified.");
  return result.data.networks.mainnet;
}

/** Both bulk lists, rejected whole if any record breaks the schema or repeats an identity. */
export function parseDirectoryRecords(addresses: unknown, assets: unknown): { addresses: DirectoryAddress[]; assets: DirectoryAsset[] } {
  const parsed = { addresses: z.array(address).max(100000).safeParse(addresses), assets: z.array(asset).max(10000).safeParse(assets) };
  if (!parsed.addresses.success || !parsed.assets.success) throw Error("The StellarChain Directory returned records outside its schema.");
  if (new Set(parsed.addresses.data.map(row => row.address)).size !== parsed.addresses.data.length || new Set(parsed.assets.data.map(row => row.id)).size !== parsed.assets.data.length)
    throw Error("The StellarChain Directory lists an identity more than once.");
  return { addresses: parsed.addresses.data, assets: parsed.assets.data };
}

const snapshot = z.object({
  source: z.literal(DIRECTORY_ORIGIN),
  fetched_at: z.string().datetime(),
  stale: z.boolean(),
  digests: z.object({ addresses: sha256, assets: sha256 }),
  addresses: z.unknown(),
  assets: z.unknown(),
});
/** What the explorer's `/api/directory` relay serves: verified bulk lists with their digests. */
export interface DirectorySnapshot { source: typeof DIRECTORY_ORIGIN; fetched_at: string; stale: boolean; digests: { addresses: string; assets: string }; addresses: DirectoryAddress[]; assets: DirectoryAsset[] }
export function parseDirectorySnapshot(value: unknown): DirectorySnapshot {
  const result = snapshot.safeParse(value);
  if (!result.success) throw Error("The address directory response could not be verified.");
  return { ...result.data, ...parseDirectoryRecords(result.data.addresses, result.data.assets) };
}

export interface DirectoryEntry { id: string; label: string; source: string; verification: string; type: string }
export interface DirectoryIndex {
  addresses: ReadonlyMap<string, DirectoryEntry>;
  assets: ReadonlyMap<string, DirectoryEntry>;
  /** Labelled addresses, for label search. */
  labelled: readonly DirectoryEntry[];
  fetchedAt: string;
  stale: boolean;
}
/** Lookup tables for labelled records; a record without a label is listed but names nothing. */
export function directoryIndex(value: DirectorySnapshot): DirectoryIndex {
  const entry = (id: string, row: DirectoryAddress | DirectoryAsset): DirectoryEntry | null => row.label ? { id, label: row.label, source: row.source, verification: row.verification, type: row.type } : null;
  const addresses = new Map<string, DirectoryEntry>(), assets = new Map<string, DirectoryEntry>();
  for (const row of value.addresses) { const found = entry(row.address, row); if (found) addresses.set(row.address, found); }
  for (const row of value.assets) { const found = entry(row.id, row); if (found) assets.set(row.id, found); }
  return { addresses, assets, labelled: [...addresses.values()], fetchedAt: value.fetched_at, stale: value.stale };
}

/** Directory id of a classic asset: `native` for XLM, otherwise `CODE-ISSUER`. */
export const directoryAssetId = (asset: string) => asset === "native" || asset === "XLM" ? "native" : asset.replace(":", "-");

const VERIFIED: Record<string, string> = { first_party: "First-party", sep1_domain: "SEP-1 domain", stellarchain_verified: "StellarChain verified" };
const BASIS: Record<string, string> = {
  first_party: "the project publishes the exact identifier in its official documentation",
  sep1_domain: "the account or issuer's domain lists it in its stellar.toml",
  stellarchain_verified: "StellarChain's published account list marks the exact address and label as verified",
};
export const directoryVerified = (verification: string) => verification in VERIFIED;
export const directoryVerificationText = (verification: string) => VERIFIED[verification] ?? "Unverified";
/** One sentence on what a label rests on, for tooltips and label details. */
export function directoryDescription(entry: DirectoryEntry): string {
  const basis = BASIS[entry.verification];
  return `${entry.label} · ${basis ? `${directoryVerificationText(entry.verification)}: ${basis}` : "unverified: no verification recorded"}. From the StellarChain Directory; a label is not an endorsement.`;
}

/**
 * Labelled addresses whose label contains the query, best first: exact, then
 * prefix, then any word start, then anywhere; verified before unverified.
 */
export function directorySearch(index: DirectoryIndex, query: string, limit = 8): DirectoryEntry[] {
  const needle = query.trim().toLowerCase();
  if (needle.length < 2) return [];
  const rank = (label: string) => {
    const value = label.toLowerCase();
    return value === needle ? 0 : value.startsWith(needle) ? 1 : value.split(/[^a-z0-9]+/).some(word => word.startsWith(needle)) ? 2 : value.includes(needle) ? 3 : -1;
  };
  return index.labelled.map(entry => ({ entry, rank: rank(entry.label) })).filter(item => item.rank >= 0)
    .sort((a, b) => a.rank - b.rank || Number(directoryVerified(b.entry.verification)) - Number(directoryVerified(a.entry.verification)) || a.entry.label.localeCompare(b.entry.label) || a.entry.id.localeCompare(b.entry.id))
    .slice(0, limit).map(item => item.entry);
}
