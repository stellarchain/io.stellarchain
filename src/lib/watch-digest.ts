import { parsePoolDetail, type PoolDetailRecord } from "./pool-detail";
import { issuedAssetId, type EntityKind, type EntityRef } from "./stellar-model";

/**
 * "Since you last looked" for the watchlist, without a backend.
 *
 * For each watched record the browser keeps a baseline: the handful of facts
 * it showed when the reader last marked the list as seen. A visit reads the
 * record again and compares. Everything here is pure; the reads and the
 * storage live in `use-watch-digest.ts`.
 *
 * Values are the exact strings the API returned (balances, supplies, sequence
 * numbers), compared as strings and never parsed.
 */
export const WATCH_DIGEST_KEY = "stellarchain:watch-digest:v1";
export const WATCH_LIMITS = { entries: 300, facts: 16, key: 96, value: 80, bytes: 262_144 } as const;

export type WatchFacts = Record<string, string>;
/** What was last seen of one record: its facts, or that it did not exist. */
export interface WatchBaseline {
  at: string;
  facts?: WatchFacts;
  gone?: true;
}
export interface WatchStore {
  /** When the reader last marked the list as seen. */
  reviewedAt: string | null;
  entries: Record<string, WatchBaseline>;
}
export const EMPTY_WATCH_STORE: WatchStore = { reviewedAt: null, entries: {} };

/** What one visit learned about one record. */
export type WatchReading =
  | { state: "read"; facts: WatchFacts }
  /** The API answered that the record does not exist. */
  | { state: "gone" }
  | { state: "unreadable"; reason: string }
  /** A record that is never read: it cannot change, or has nothing to compare. */
  | { state: "untracked"; note: string }
  /** Not read yet in this visit. */
  | { state: "pending" };

export interface WatchChange {
  key: string;
  label: string;
  /** Exact values; null when the fact did not exist on that side. */
  before: string | null;
  after: string | null;
}
export type WatchVerdict =
  /** First sighting: there was nothing to compare with. */
  | { status: "new"; missing: boolean }
  | { status: "unchanged"; since: string; missing: boolean }
  | { status: "changed"; since: string; changes: WatchChange[] }
  /** It existed at the baseline and does not now. */
  | { status: "gone"; since: string }
  | { status: "unreadable"; reason: string; since: string | null }
  | { status: "untracked"; note: string }
  | { status: "pending"; since: string | null };

const isoTime = (value: unknown): value is string => typeof value === "string" && value.length <= 40 && Number.isFinite(Date.parse(value));
const clip = (value: string, max: number) => (value.length > max ? value.slice(0, max - 1) + "…" : value);

function parseFacts(value: unknown): WatchFacts | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const facts: WatchFacts = {};
  for (const [key, fact] of Object.entries(value).slice(0, WATCH_LIMITS.facts))
    if (typeof fact === "string" && key.length <= WATCH_LIMITS.key) facts[key] = clip(fact, WATCH_LIMITS.value);
  return facts;
}

/** Reads the stored baselines. Anything malformed is dropped; a broken file reads as empty. */
export function parseWatchStore(json: string): WatchStore {
  let value: unknown;
  try {
    value = JSON.parse(json);
  } catch {
    return EMPTY_WATCH_STORE;
  }
  if (!value || typeof value !== "object" || Array.isArray(value)) return EMPTY_WATCH_STORE;
  const { reviewedAt, entries } = value as { reviewedAt?: unknown; entries?: unknown };
  const parsed: Record<string, WatchBaseline> = {};
  if (entries && typeof entries === "object" && !Array.isArray(entries))
    for (const [key, entry] of Object.entries(entries)) {
      if (Object.keys(parsed).length >= WATCH_LIMITS.entries) break;
      if (key.length > 200 || !/^[a-z]+:\S+$/.test(key) || !entry || typeof entry !== "object") continue;
      const { at, facts, gone } = entry as { at?: unknown; facts?: unknown; gone?: unknown };
      if (!isoTime(at)) continue;
      if (gone === true) parsed[key] = { at, gone: true };
      else {
        const known = parseFacts(facts);
        if (known) parsed[key] = { at, facts: known };
      }
    }
  return { reviewedAt: isoTime(reviewedAt) ? reviewedAt : null, entries: parsed };
}

/**
 * The stored form, bounded: baselines of records no longer watched are
 * dropped, then the oldest until both the entry cap and the byte cap hold.
 */
export function serializeWatchStore(store: WatchStore, watched?: readonly string[]): string {
  const keep = watched ? new Set(watched) : null;
  const entries = Object.entries(store.entries)
    .filter(([key]) => !keep || keep.has(key))
    .sort((a, b) => b[1].at.localeCompare(a[1].at))
    .slice(0, WATCH_LIMITS.entries);
  const write = () => JSON.stringify({ reviewedAt: store.reviewedAt, entries: Object.fromEntries(entries) });
  let json = write();
  while (json.length > WATCH_LIMITS.bytes && entries.length) {
    entries.length = Math.floor(entries.length * 0.9);
    json = write();
  }
  return json;
}

// ── Facts per kind ──────────────────────────────────────────────────────────

type Loose = Record<string, unknown>;
const text = (value: unknown): string | null => (typeof value === "string" ? value : typeof value === "number" && Number.isFinite(value) ? String(value) : null);
const object = (value: unknown): Loose | null => (value && typeof value === "object" && !Array.isArray(value) ? (value as Loose) : null);

/** A short, stable fingerprint (FNV-1a) for a set too long to store. */
function fingerprint(parts: string[]): string {
  let hash = 0x811c9dc5;
  for (const char of [...parts].sort().join("|")) {
    hash ^= char.charCodeAt(0);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, "0");
}
const raised = (flags: unknown) => {
  const set = object(flags);
  const on = set ? Object.keys(set).filter((flag) => set[flag] === true).sort() : [];
  return on.length ? on.join(", ") : "none";
};

function collect(pairs: [string, string | null][]): WatchFacts {
  const facts: WatchFacts = {};
  for (const [key, value] of pairs) {
    if (value === null || key.length > WATCH_LIMITS.key || Object.keys(facts).length >= WATCH_LIMITS.facts) continue;
    facts[key] = clip(value, WATCH_LIMITS.value);
  }
  return facts;
}

const MAX_BALANCES = 8;
function accountFacts(record: Loose, ref: EntityRef): WatchFacts | null {
  if (record.account_id !== ref.id) return null;
  const balances = Array.isArray(record.balances) ? record.balances.map(object).filter((entry): entry is Loose => !!entry) : null;
  if (typeof record.sequence !== "string" || !balances) return null;
  const key = (balance: Loose) =>
    balance.asset_type === "native"
      ? "balance:XLM"
      : typeof balance.liquidity_pool_id === "string"
        ? `balance:pool:${balance.liquidity_pool_id.slice(0, 12)}`
        : `balance:${text(balance.asset_code) ?? "?"}:${text(balance.asset_issuer) ?? "?"}`;
  // XLM first, then the order the API lists trustlines in.
  const ordered = [...balances.filter((balance) => balance.asset_type === "native"), ...balances.filter((balance) => balance.asset_type !== "native")];
  const signers = Array.isArray(record.signers) ? record.signers.map(object).filter((entry): entry is Loose => !!entry) : [];
  const thresholds = object(record.thresholds);
  return collect([
    ["sequence", record.sequence],
    ...ordered.slice(0, MAX_BALANCES).map((balance): [string, string | null] => [key(balance), text(balance.balance)]),
    ["trustlines", String(balances.filter((balance) => balance.asset_type !== "native").length)],
    ["signers", `${signers.length} · ${fingerprint(signers.map((signer) => `${text(signer.key)}:${text(signer.weight)}`))}`],
    ["thresholds", thresholds ? ["low_threshold", "med_threshold", "high_threshold"].map((name) => text(thresholds[name]) ?? "?").join(" / ") : null],
    ["home_domain", typeof record.home_domain === "string" ? record.home_domain : ""],
    ["flags", raised(record.flags)],
    ["last_modified_ledger", text(record.last_modified_ledger)],
  ]);
}

function assetFacts(record: Loose, ref: EntityRef): WatchFacts | null {
  if (issuedAssetId(record.asset_code, record.asset_issuer) !== ref.id) return null;
  const balances = object(record.balances),
    accounts = object(record.accounts);
  if (!balances || !accounts) return null;
  return collect([
    ["supply", text(balances.authorized)],
    ["holders", text(accounts.authorized)],
    ["unauthorized_holders", text(accounts.unauthorized)],
    ["pools_amount", text(record.liquidity_pools_amount)],
    ["contracts_amount", text(record.contracts_amount)],
    ["claimable_amount", text(record.claimable_balances_amount)],
    ["flags", raised(record.flags)],
    ["home_domain", typeof record.home_domain === "string" ? record.home_domain : ""],
    ["toml", typeof record.toml_verified === "boolean" ? (record.toml_verified ? "verified" : "not verified") : null],
  ]);
}

function contractFacts(record: Loose, ref: EntityRef): WatchFacts | null {
  if (record.contract_id !== ref.id) return null;
  return collect([
    ["executable", text(record.wasm_hash) || text(record.executable_type)],
    ["archived", typeof record.archived === "boolean" ? (record.archived ? "yes" : "no") : null],
    ["live_until_ledger", text(record.live_until_ledger)],
    ["storage_entries", text(record.storage_entries_count)],
    ["last_modified_ledger", text(record.last_modified_ledger)],
    ["last_activity", text(record.last_seen_at)],
  ]);
}

function poolFacts(record: Loose, ref: EntityRef): WatchFacts | null {
  let pool: PoolDetailRecord;
  try {
    pool = parsePoolDetail(record, ref.id);
  } catch {
    return null;
  }
  const shares = text(pool.total_shares);
  if (shares === null) return null;
  return collect([
    ...pool.reserves.map(({ asset, amount }): [string, string] => [`reserve:${asset === "native" ? "XLM" : asset}`, amount]),
    ["shares", shares],
    ["share_trustlines", text(pool.total_trustlines)],
    ["fee", text(pool.fee_bp)],
    ["last_modified_ledger", text(pool.last_modified_ledger)],
  ]);
}

function claimableFacts(record: Loose, ref: EntityRef): WatchFacts | null {
  if (typeof record.id !== "string" || record.id.toLowerCase() !== ref.id.toLowerCase() || text(record.amount) === null) return null;
  return collect([
    ["amount", text(record.amount)],
    ["claimants", Array.isArray(record.claimants) ? String(record.claimants.length) : null],
    ["last_modified_ledger", text(record.last_modified_ledger)],
  ]);
}

const EXTRACT: Partial<Record<EntityKind, (record: Loose, ref: EntityRef) => WatchFacts | null>> = { account: accountFacts, asset: assetFacts, contract: contractFacts, pool: poolFacts, claimable: claimableFacts };
const UNEXPECTED = "The response did not have the expected fields.";

const nativeAsset = (id: string) => id === "XLM" || id === "native";

/** Why a record is never read, or null when it is. */
export function watchUntracked(ref: EntityRef): string | null {
  if (ref.kind === "ledger" || ref.kind === "transaction" || ref.kind === "operation") return "A finalized record: it cannot change.";
  if (ref.kind === "asset" && nativeAsset(ref.id)) return "The native asset has no issuer record to compare.";
  if (ref.kind === "asset" && !/^[A-Za-z0-9]{1,12}:[A-Z2-7]{56}$/.test(ref.id)) return "Not an issued asset identifier.";
  return EXTRACT[ref.kind] ? null : "This kind of record is not compared.";
}

/** The one read that describes a watched record, or null when it is never read. */
export function watchPath(ref: EntityRef): string | null {
  if (watchUntracked(ref)) return null;
  const id = encodeURIComponent(ref.id);
  switch (ref.kind) {
    case "account":
      return `/accounts/${id}`;
    case "asset": {
      const [code, issuer] = ref.id.split(":");
      return `/assets?asset_code=${encodeURIComponent(code)}&asset_issuer=${encodeURIComponent(issuer)}&limit=1`;
    }
    case "contract":
      return `/contracts/${id}`;
    case "pool":
      return `/liquidity_pools/${id}`;
    case "claimable":
      return `/claimable_balances/${id}`;
    default:
      return null;
  }
}

/** Turns the body of `watchPath`'s read into a reading. */
export function readWatch(ref: EntityRef, body: unknown): WatchReading {
  const { kind } = ref;
  let record = object(body);
  if (kind === "asset") {
    const embedded = object(record?._embedded);
    const records = embedded && Array.isArray(embedded.records) ? embedded.records : null;
    if (!records) return { state: "unreadable", reason: UNEXPECTED };
    // The collection answers with no record for an asset that no longer exists.
    if (!records.length) return { state: "gone" };
    record = object(records[0]);
  }
  const facts = record && EXTRACT[kind]?.(record, ref);
  return facts && Object.keys(facts).length ? { state: "read", facts } : { state: "unreadable", reason: UNEXPECTED };
}

// ── Comparison ──────────────────────────────────────────────────────────────

const FACT_LABELS: Record<string, string> = {
  sequence: "Sequence number",
  trustlines: "Trustlines",
  signers: "Signers (count · fingerprint of keys and weights)",
  thresholds: "Thresholds (low / medium / high)",
  home_domain: "Home domain",
  flags: "Flags",
  last_modified_ledger: "Last modified ledger",
  supply: "Authorized supply",
  holders: "Authorized holders",
  unauthorized_holders: "Unauthorized holders",
  pools_amount: "Held in liquidity pools",
  contracts_amount: "Held in contracts",
  claimable_amount: "Held in claimable balances",
  toml: "stellar.toml",
  executable: "Executable",
  archived: "Archived",
  live_until_ledger: "Live until ledger",
  storage_entries: "Storage entries",
  last_activity: "Last activity",
  shares: "Total shares",
  share_trustlines: "Share trustlines",
  fee: "Trading fee (basis points)",
  amount: "Amount",
  claimants: "Claimants",
  existence: "Record",
};
const short = (value: string) => (value.length > 12 ? `${value.slice(0, 4)}…${value.slice(-4)}` : value);

/** A reader's name for a stored fact key. */
export function factLabel(key: string): string {
  if (FACT_LABELS[key]) return FACT_LABELS[key];
  const [family, first, second] = key.split(":");
  if (family === "balance") return first === "XLM" && !second ? "XLM balance" : first === "pool" && second?.length !== 56 ? `Pool shares (${second}…)` : `${first} balance (issuer ${short(second ?? "")})`;
  if (family === "reserve") return second ? `${first} reserve (issuer ${short(second)})` : `${first} reserve`;
  return key;
}
/** A stored value as shown: an empty one reads "none". */
export const factValue = (value: string | null) => (value === null ? "absent" : value === "" ? "none" : value);

/** Facts that move with every transaction, so they rank below what they explain. */
const ROUTINE = new Set(["sequence", "last_modified_ledger", "last_activity"]);

function changesBetween(before: WatchFacts, after: WatchFacts): WatchChange[] {
  const changes: WatchChange[] = [];
  for (const [key, value] of Object.entries(after)) if (before[key] !== value) changes.push({ key, label: factLabel(key), before: key in before ? before[key] : null, after: value });
  for (const [key, value] of Object.entries(before)) if (!(key in after)) changes.push({ key, label: factLabel(key), before: value, after: null });
  return changes.sort((a, b) => Number(ROUTINE.has(a.key)) - Number(ROUTINE.has(b.key)));
}

/** A code-only pool fact from v1 can be attributed only within this immutable pool. */
function comparableReserves(before: WatchFacts, after: WatchFacts) {
  const keys = Object.keys(before);
  const current = Object.keys(after).filter(key => key.startsWith("reserve:"));
  if (!current.some(key => /^reserve:[^:]+:/.test(key))) return { previous: before, observed: after, ambiguous: false };
  const previous = { ...before };
  const observed = { ...after };
  let ambiguous = false;
  for (const key of keys) {
    if (!/^reserve:[^:]+$/.test(key) || keys.some(other => other.startsWith(key + ":"))) continue;
    const qualified = current.filter(other => other.startsWith(key + ":"));
    if (!qualified.length) continue;
    delete previous[key];
    if (current.length === 2 && qualified.length === 1 && !Object.hasOwn(after, key)) {
      previous[qualified[0]] = before[key];
    } else {
      ambiguous = true;
      delete observed[key];
      for (const candidate of qualified) delete observed[candidate];
    }
  }
  return { previous, observed, ambiguous };
}

/** What changed between the stored baseline and this visit's reading. */
export function compareWatch(baseline: WatchBaseline | undefined, reading: WatchReading): WatchVerdict {
  const since = baseline?.at ?? null;
  if (reading.state === "untracked") return { status: "untracked", note: reading.note };
  if (reading.state === "pending") return { status: "pending", since };
  if (reading.state === "unreadable") return { status: "unreadable", reason: reading.reason, since };
  if (!baseline) return { status: "new", missing: reading.state === "gone" };
  if (reading.state === "gone") return baseline.gone ? { status: "unchanged", since: baseline.at, missing: true } : { status: "gone", since: baseline.at };
  if (baseline.gone || !baseline.facts) return { status: "changed", since: baseline.at, changes: [{ key: "existence", label: factLabel("existence"), before: "not found", after: "exists" }] };
  const { previous, observed, ambiguous } = comparableReserves(baseline.facts, reading.facts);
  const changes = changesBetween(previous, observed);
  if (changes.length) return { status: "changed", since: baseline.at, changes };
  if (ambiguous) return { status: "unreadable", reason: "The saved baseline lacks the pool reserve issuers. Mark as seen to compare both reserves.", since };
  return { status: "unchanged", since: baseline.at, missing: false };
}

const settled = (reading: WatchReading | undefined): WatchBaseline | null =>
  reading?.state === "read" ? { at: "", facts: reading.facts } : reading?.state === "gone" ? { at: "", gone: true } : null;

/**
 * Starts tracking: a record read for the first time gets its baseline. Returns
 * the same store when there is nothing to record.
 */
export function adoptReading(store: WatchStore, key: string, reading: WatchReading, now: string): WatchStore {
  const baseline = settled(reading);
  if (!baseline || store.entries[key]) return store;
  return { ...store, entries: { ...store.entries, [key]: { ...baseline, at: now } } };
}

/**
 * "Mark all as seen": every record read in this visit becomes its own new
 * baseline. A record that could not be read keeps the baseline it had, so its
 * changes are not lost.
 */
export function markSeen(store: WatchStore, readings: ReadonlyMap<string, WatchReading>, now: string): WatchStore {
  const entries = { ...store.entries };
  for (const [key, reading] of readings) {
    const baseline = settled(reading);
    if (baseline) entries[key] = { ...baseline, at: now };
  }
  return { reviewedAt: now, entries };
}

const RANK: Record<WatchVerdict["status"], number> = { changed: 0, gone: 1, unreadable: 2, pending: 3, new: 4, unchanged: 5, untracked: 6 };
/** Display order: what changed first, what cannot change last. */
export const watchRank = (verdict: WatchVerdict) => RANK[verdict.status];

export interface WatchSummary {
  changed: number;
  gone: number;
  unreadable: number;
  pending: number;
  fresh: number;
  unchanged: number;
  untracked: number;
  /** Records compared against a baseline in this visit. */
  compared: number;
}
export function summarizeWatch(verdicts: readonly WatchVerdict[]): WatchSummary {
  const count = (status: WatchVerdict["status"]) => verdicts.filter((verdict) => verdict.status === status).length;
  const summary = { changed: count("changed"), gone: count("gone"), unreadable: count("unreadable"), pending: count("pending"), fresh: count("new"), unchanged: count("unchanged"), untracked: count("untracked") };
  return { ...summary, compared: summary.changed + summary.gone + summary.unchanged };
}
