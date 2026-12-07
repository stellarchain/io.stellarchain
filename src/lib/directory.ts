import { z } from "zod";

/**
 * Address and asset labels come only from the StellarChain Directory: a
 * reviewed CSV published as a static JSON API with SHA-256 digests. Each label
 * carries its source and the basis for it; unverified labels stay labelled so.
 * https://github.com/stellarchain/io.stellarchain.directory
 */
export const DIRECTORY_ORIGIN = "https://directory.stellarchain.io";
export const DIRECTORY_SCOPE_ERROR = "The StellarChain Directory publishes verified labels for Mainnet only.";
export const DIRECTORY_REPOSITORY = "https://github.com/stellarchain/io.stellarchain.directory";
export const DIRECTORY_NOTICE = DIRECTORY_REPOSITORY + "/blob/main/NOTICE";
export const DIRECTORY_SUGGEST = DIRECTORY_REPOSITORY + "/issues/new?template=directory-change.yml";

/** An authored message suitable for a public Directory response. */
export class DirectoryResponseError extends Error {}

const sha256 = z.string().regex(/^[a-f0-9]{64}$/);
const path = z.string().max(200).regex(/^\/[a-z0-9/_{}.-]+$/i);
const collection = z.object({ count: z.number().int().nonnegative().safe(), directory: path, lookup: path, bytes: z.number().int().positive().safe(), sha256 });
const manifest = z.object({ schema: z.literal("/schema.json"), networks: z.object({ mainnet: collection.extend({ assets: collection, projects: collection.optional() }) }).passthrough() });
export type DirectoryCollection = z.infer<typeof collection>;
export type DirectoryManifest = z.infer<typeof manifest>["networks"]["mainnet"];

// Verification and source are open vocabularies in the directory's schema; unknown values read as unverified.
const text = (max: number) => z.string().trim().min(1).max(max);
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const httpsUrl = z.string().url().startsWith("https://");
const projectId = z.string().regex(/^[a-z0-9-]+$/);
const riskFlag = z.object({
  type: z.enum(["scam", "phishing", "spam_issuer", "impersonation", "hack"]),
  severity: z.enum(["low", "medium", "high", "critical"]),
  evidence: httpsUrl,
  source: text(60),
  reviewed_at: isoDate,
});
const validatorHosting = z.object({
  organisation: text(120),
  home_domain: text(120),
  host: text(120),
  hosting_provider: text(120).nullable(),
  country: z.string().regex(/^[A-Z]{2}$/).nullable(),
  source: text(60),
  reviewed_at: isoDate,
});
const recordMeta = {
  category: text(40).optional(),
  tags: z.array(text(40)).max(16).optional(),
  domain: text(120).optional(),
  logo: httpsUrl.optional(),
  reviewed_at: isoDate.optional(),
  project_id: projectId.optional(),
  project_role: text(80).optional(),
  risk_flags: z.array(riskFlag).optional(),
};
const address = z.object({
  network: z.literal("mainnet"),
  address: z.string().regex(/^(?:[GC][A-Z2-7]{55}|[MW][A-Z2-7]{68})$/),
  type: z.enum(["account", "contract", "muxed_account", "muxed_contract"]),
  label: text(120).optional(),
  source: text(60),
  verification: text(60),
  // `validator` marks a published consensus signing key, which may have no ledger account. An open vocabulary.
  role: text(40).optional(),
  validator: validatorHosting.optional(),
  ...recordMeta,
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
  ...recordMeta,
}).refine(row => row.id === "native" ? row.asset_code === "XLM" && row.issuer === null : row.id === `${row.asset_code}-${row.issuer}`, "An asset id must match its code and issuer.");
const projectMember = z.object({
  type: z.enum(["address", "asset"]),
  id: text(80),
  kind: z.enum(["account", "contract", "asset", "validator"]),
  label: text(120).nullable().optional(),
  role: text(80),
  source: text(60),
  verification: text(60),
  reviewed_at: isoDate,
});
const project = z.object({
  network: z.literal("mainnet"),
  id: projectId,
  name: text(120),
  category: text(40),
  domain: text(120),
  tags: z.array(text(40)).max(16),
  logo: httpsUrl.optional(),
  source: text(60),
  verification: text(60),
  reviewed_at: isoDate,
  members: z.array(projectMember),
});
export type DirectoryRiskFlag = z.infer<typeof riskFlag>;
export type DirectoryValidatorHosting = z.infer<typeof validatorHosting>;
export type DirectoryAddress = z.infer<typeof address>;
export type DirectoryAsset = z.infer<typeof asset>;
export type DirectoryProjectMember = z.infer<typeof projectMember>;
export type DirectoryProject = z.infer<typeof project>;

/** The manifest of the published mainnet directory. */
export function parseDirectoryManifest(value: unknown): DirectoryManifest {
  const result = manifest.safeParse(value);
  if (!result.success) throw new DirectoryResponseError("The StellarChain Directory manifest could not be verified.");
  return result.data.networks.mainnet;
}

const addressList = z.array(address).max(100000);
const assetList = z.array(asset).max(10000);
const projectList = z.array(project).max(5000);

function parseDirectoryList<T>(value: unknown, schema: z.ZodType<T[]>, identity: (row: T) => string): T[] {
  const result = schema.safeParse(value);
  if (!result.success) throw new DirectoryResponseError("The StellarChain Directory returned records outside its schema.");
  if (new Set(result.data.map(identity)).size !== result.data.length)
    throw new DirectoryResponseError("The StellarChain Directory lists an identity more than once.");
  return result.data;
}

export const parseDirectoryAddresses = (value: unknown) => parseDirectoryList(value, addressList, row => row.address);
export const parseDirectoryAssets = (value: unknown) => parseDirectoryList(value, assetList, row => row.id);
export const parseDirectoryProjects = (value: unknown) => parseDirectoryList(value, projectList, row => row.id);

/** Both bulk lists, rejected whole if any record breaks the schema or repeats an identity. */
export function parseDirectoryRecords(addresses: unknown, assets: unknown): { addresses: DirectoryAddress[]; assets: DirectoryAsset[] } {
  return { addresses: parseDirectoryAddresses(addresses), assets: parseDirectoryAssets(assets) };
}

const snapshot = z.object({
  source: z.literal(DIRECTORY_ORIGIN),
  fetched_at: z.string().datetime(),
  stale: z.boolean(),
  digests: z.object({ addresses: sha256, assets: sha256, projects: sha256.optional() }),
  addresses: z.unknown(),
  assets: z.unknown(),
  projects: z.unknown().optional(),
});
/** What the explorer's `/api/directory` relay serves: verified bulk lists with their digests. */
export interface DirectorySnapshot {
  source: typeof DIRECTORY_ORIGIN;
  fetched_at: string;
  stale: boolean;
  digests: { addresses: string; assets: string; projects?: string };
  addresses: DirectoryAddress[];
  assets: DirectoryAsset[];
  projects?: DirectoryProject[];
}
/** When the relay last confirmed the lists. A browser's stored copy keeps the time of its own download in its body. */
export const DIRECTORY_CHECKED_AT_HEADER = "directory-checked-at";

/** A snapshot as the relay answered it: with the time it last confirmed the lists, when the answer names one. */
export function checkedSnapshot(body: unknown, checkedAt: string | null): unknown {
  return checkedAt && body && typeof body === "object" && !Array.isArray(body) ? { ...body, fetched_at: checkedAt } : body;
}

export function parseDirectorySnapshot(value: unknown): DirectorySnapshot {
  const result = snapshot.safeParse(value);
  if (!result.success) throw Error("The address directory response could not be verified.");
  const { addresses: rawAddresses, assets: rawAssets, projects: rawProjects, ...rest } = result.data;
  const records = parseDirectoryRecords(rawAddresses, rawAssets);
  const projects = rawProjects === undefined ? undefined : parseDirectoryProjects(rawProjects);
  return { ...rest, ...records, ...(projects !== undefined ? { projects } : {}) };
}

export interface DirectoryEntry {
  id: string;
  label: string;
  source: string;
  verification: string;
  type: string;
  /** Structured warnings the record carries; they warn whatever the label says. */
  riskFlags?: readonly DirectoryRiskFlag[];
}
/** What a record names. A validator is a consensus signing key, which may have no ledger account. */
export type DirectoryKind = "account" | "contract" | "asset" | "validator";
export const DIRECTORY_KINDS: readonly DirectoryKind[] = ["account", "contract", "asset", "validator"];
/** One published record, labelled or not, in the shape the directory browser lists. */
export interface DirectoryRecord {
  /** The address, or the asset id (`native`, `CODE-ISSUER`). */
  id: string;
  kind: DirectoryKind;
  label: string | null;
  source: string;
  verification: string;
  /** Assets only. */
  code?: string;
  issuer?: string | null;
  category?: string;
  tags?: readonly string[];
  domain?: string;
  logo?: string;
  reviewedAt?: string;
  projectId?: string;
  projectRole?: string;
  riskFlags?: readonly DirectoryRiskFlag[];
  validator?: DirectoryValidatorHosting;
}
export interface DirectoryIndex {
  addresses: ReadonlyMap<string, DirectoryEntry>;
  assets: ReadonlyMap<string, DirectoryEntry>;
  addressesById: ReadonlyMap<string, DirectoryAddress>;
  assetsById: ReadonlyMap<string, DirectoryAsset>;
  projects: readonly DirectoryProject[];
  projectsById: ReadonlyMap<string, DirectoryProject>;
  /** Labelled addresses, for label search. */
  labelled: readonly DirectoryEntry[];
  /** Published validator signing keys (`role: "validator"`), labelled or not. */
  validators: readonly DirectoryAddress[];
  /** Every record, labelled or not: addresses first, then assets, in published order. */
  records: readonly DirectoryRecord[];
  /** SHA-256 of each verified bulk list. */
  digests: { addresses: string; assets: string; projects?: string };
  fetchedAt: string;
  stale: boolean;
}
const optionalRecordMeta = (row: DirectoryAddress | DirectoryAsset) => ({
  ...(row.category ? { category: row.category } : {}),
  ...(row.tags?.length ? { tags: row.tags } : {}),
  ...(row.domain ? { domain: row.domain } : {}),
  ...(row.logo ? { logo: row.logo } : {}),
  ...(row.reviewed_at ? { reviewedAt: row.reviewed_at } : {}),
  ...(row.project_id ? { projectId: row.project_id } : {}),
  ...(row.project_role ? { projectRole: row.project_role } : {}),
  ...(row.risk_flags?.length ? { riskFlags: row.risk_flags } : {}),
});
/** Lookup tables for labelled records; a record without a label is listed but names nothing. */
export function directoryIndex(value: DirectorySnapshot): DirectoryIndex {
  const entry = (id: string, row: DirectoryAddress | DirectoryAsset): DirectoryEntry | null => {
    const flags = row.risk_flags?.length ? { riskFlags: row.risk_flags } : {};
    // A flagged record without a label is still warned about, named by its flag as the legacy warning labels are.
    const label = row.label ?? directoryRiskText(flags);
    return label ? { id, label, source: row.source, verification: row.verification, type: row.type, ...flags } : null;
  };
  const addresses = new Map<string, DirectoryEntry>(), assets = new Map<string, DirectoryEntry>();
  const addressesById = new Map<string, DirectoryAddress>(), assetsById = new Map<string, DirectoryAsset>();
  for (const row of value.addresses) {
    addressesById.set(row.address, row);
    const found = entry(row.address, row);
    if (found) addresses.set(row.address, found);
  }
  for (const row of value.assets) {
    assetsById.set(row.id, row);
    const found = entry(row.id, row);
    if (found) assets.set(row.id, found);
  }
  const projects = value.projects ?? [];
  const projectsById = new Map(projects.map(item => [item.id, item]));
  const records: DirectoryRecord[] = [
    ...value.addresses.map((row): DirectoryRecord => ({
      id: row.address,
      kind: row.role === "validator" ? "validator" : row.type.endsWith("contract") ? "contract" : "account",
      label: row.label ?? null,
      source: row.source,
      verification: row.verification,
      ...optionalRecordMeta(row),
      ...(row.validator ? { validator: row.validator } : {}),
    })),
    ...value.assets.map((row): DirectoryRecord => ({
      id: row.id,
      kind: "asset",
      label: row.label ?? null,
      source: row.source,
      verification: row.verification,
      code: row.asset_code,
      issuer: row.issuer,
      ...optionalRecordMeta(row),
    })),
  ];
  return { addresses, assets, addressesById, assetsById, projects, projectsById, labelled: [...addresses.values()], validators: value.addresses.filter(row => row.role === "validator"), records, digests: value.digests, fetchedAt: value.fetched_at, stale: value.stale };
}

/** Directory id of a classic asset: `native` for XLM, otherwise `CODE-ISSUER`. */
export const directoryAssetId = (asset: string) => asset === "native" || asset === "XLM" ? "native" : asset.replace(":", "-");

const VERIFIED = new Map([
  ["first_party", {
    name: "First-party",
    basis: "the project publishes the exact identifier in its official documentation",
    short: "Published by the project itself",
  }],
  ["sep1_domain", {
    name: "SEP-1 domain",
    basis: "the account or issuer's domain lists it in its stellar.toml",
    short: "Listed in the domain's stellar.toml",
  }],
  ["stellarchain_verified", {
    name: "StellarChain verified",
    basis: "StellarChain's published account list marks the exact address and label as verified",
    short: "On StellarChain's verified list",
  }],
]);
const UNVERIFIED = { value: "unverified", name: "Unverified", basis: "no verification recorded", short: "No verification recorded" };
/** The verification values the directory documents, strongest basis first, each with what reviewers checked. */
export const DIRECTORY_VERIFICATIONS: readonly { value: string; name: string; basis: string; short: string }[] = [
  ...Array.from(VERIFIED, ([value, verification]) => ({ value, ...verification })),
  { ...UNVERIFIED },
];
// The directory's sources, named as its NOTICE names them. An open vocabulary: an unknown source shows as published.
const SOURCES = new Map(Object.entries({
  stellarchain: "StellarChain account list", "stellar-expert": "StellarExpert directory", "stellar-ledger": "Public Stellar ledger", "stellar-registry": "Stellar Registry",
  project: "Project deployments", stellar: "Stellar documentation", issuer: "Issuer publications", circle: "Circle", community: "Community",
}));
export const directorySourceText = (source: string) => SOURCES.get(source) ?? source;
export const directoryVerified = (verification: string) => VERIFIED.has(verification);
export const directoryVerificationText = (verification: string) => VERIFIED.get(verification)?.name ?? UNVERIFIED.name;
export const directoryVerificationBasis = (verification: string) => VERIFIED.get(verification)?.basis ?? UNVERIFIED.basis;
/** One sentence on what a label rests on, for tooltips and label details. */
export function directoryDescription(entry: DirectoryEntry): string {
  const verification = VERIFIED.get(entry.verification);
  const rests = verification
    ? `${verification.name}: ${verification.basis}`
    : `${UNVERIFIED.value}: ${UNVERIFIED.basis}`;
  // A warning label describes the address; what was verified is the warning.
  if (directoryRiskLabel(entry.label))
    return `${entry.label} · ${rests}. A warning label from the StellarChain Directory: its description of this address, not a finding by this explorer.`;
  // A risk flag warns under any label, and is said before what the label rests on.
  return directoryRisk(entry)
    ? `${entry.label} · flagged as ${directoryRiskText(entry).toLowerCase()} · ${rests}. A warning from the StellarChain Directory: its description of this address, not a finding by this explorer.`
    : `${entry.label} · ${rests}. From the StellarChain Directory; a label is not an endorsement.`;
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

// Structured risk flags live on `risk_flags`; legacy records may also carry a risk word as their label.
const RISK_WORDS = new Set(["scam", "phishing", "email-phishing", "spam issuer", "fake issuer", "hack"]);
/** True when a label is itself a risk word. It reads the published label text and infers nothing else. */
export const directoryRiskLabel = (label: string | null | undefined) => !!label && RISK_WORDS.has(label.trim().toLowerCase());
/** How each structured flag type reads, in the words the legacy warning labels use. */
export const DIRECTORY_RISK_TYPES: Readonly<Record<DirectoryRiskFlag["type"], string>> = {
  scam: "Scam", phishing: "Phishing", spam_issuer: "Spam issuer", impersonation: "Impersonation", hack: "Hack",
};
type RiskSubject = { label?: string | null; riskFlags?: readonly DirectoryRiskFlag[] } | null | undefined;
/** The Directory warns about a record that carries a structured risk flag, or a risk word as its label. */
export const directoryRisk = (record: RiskSubject) => !!record && (!!record.riskFlags?.length || directoryRiskLabel(record.label));
/** The warning in words: the label when it is the risk word, otherwise the published flag types. Empty without a warning. */
export function directoryRiskText(record: RiskSubject): string {
  if (record && directoryRiskLabel(record.label)) return record.label!.trim();
  return [...new Set((record?.riskFlags ?? []).map(flag => DIRECTORY_RISK_TYPES[flag.type]))].join(", ");
}
/** The Directory vouches for an entry: its label has a verified basis and the record carries no warning. */
export const directoryVerifiedEntry = (entry: DirectoryEntry | null | undefined) =>
  !!entry && directoryVerified(entry.verification) && !directoryRisk(entry);

export interface DirectorySummary {
  total: number;
  labelled: number;
  /** Labelled records whose label has a recorded basis. */
  verified: number;
  /** Labels that are a risk word. */
  riskLabels: number;
  kinds: Record<DirectoryKind, number>;
  /** Value and count, most records first. */
  verification: [string, number][];
  sources: [string, number][];
}
/** Counts of the published records by kind, verification and source. */
export function directorySummary(records: readonly DirectoryRecord[]): DirectorySummary {
  const kinds: Record<DirectoryKind, number> = { account: 0, contract: 0, asset: 0, validator: 0 };
  const verification = new Map<string, number>(), sources = new Map<string, number>();
  let labelled = 0, verified = 0, riskLabels = 0;
  for (const record of records) {
    kinds[record.kind]++;
    verification.set(record.verification, (verification.get(record.verification) ?? 0) + 1);
    sources.set(record.source, (sources.get(record.source) ?? 0) + 1);
    if (record.label) labelled++;
    if (record.label && directoryVerified(record.verification)) verified++;
    if (directoryRiskLabel(record.label)) riskLabels++;
  }
  const ranked = (counts: Map<string, number>) => [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  return { total: records.length, labelled, verified, riskLabels, kinds, verification: ranked(verification), sources: ranked(sources) };
}

export interface DirectoryFilter { q?: string; kind?: DirectoryKind | null; verification?: string | null; source?: string | null; risk?: boolean }
/**
 * The records a filter keeps, in reading order. Without a search: labelled
 * records by name, then unlabelled ones by identifier. With one: label matches
 * first (exact, prefix, word start, anywhere), then exact asset codes and
 * identifier fragments of four characters or more (a shorter fragment matches
 * most addresses by chance); verified before unverified within a rank.
 */
export function filterDirectory(records: readonly DirectoryRecord[], filter: DirectoryFilter): DirectoryRecord[] {
  const needle = (filter.q ?? "").trim().toLowerCase();
  const rank = (record: DirectoryRecord) => {
    if (!needle) return 0;
    const label = record.label?.toLowerCase() ?? "";
    if (label === needle) return 0;
    if (label.startsWith(needle)) return 1;
    if (label.split(/[^a-z0-9]+/).some(word => word.startsWith(needle))) return 2;
    if (label.includes(needle)) return 3;
    return record.code?.toLowerCase() === needle || (needle.length >= 4 && record.id.toLowerCase().includes(needle)) ? 4 : -1;
  };
  const byName = (a: DirectoryRecord, b: DirectoryRecord) =>
    Number(!a.label) - Number(!b.label) || (a.label ?? "").localeCompare(b.label ?? "", "en", { sensitivity: "base" }) || a.id.localeCompare(b.id);
  return records
    .filter(record => (!filter.kind || record.kind === filter.kind) && (!filter.verification || record.verification === filter.verification) && (!filter.source || record.source === filter.source) && (!filter.risk || directoryRiskLabel(record.label) || (record.riskFlags?.length ?? 0) > 0))
    .map(record => ({ record, rank: rank(record) }))
    .filter(item => item.rank >= 0)
    .sort((a, b) => a.rank - b.rank || (needle ? Number(directoryVerified(b.record.verification)) - Number(directoryVerified(a.record.verification)) : 0) || byName(a.record, b.record))
    .map(item => item.record);
}
