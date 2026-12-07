import { isContractSha256, reportsUnobservedContractInstance, type ContractCodeMetadata, type ContractDetail, type ContractStorage } from "./contract-detail";
import { isLedgerSequence, parseCanonicalLedgerSequence } from "./ledger-sequence";
import { recordedChainTime, sameRecordedChainTime } from "./recorded-chain-time";
import { uint64Decimal } from "./stellar-model";

/** What can expire: the instance (with its instance storage), the code, and each storage entry. */
export type ExpiryKind = "instance" | "code" | "persistent" | "temporary";
export const EXPIRY_KINDS: readonly ExpiryKind[] = ["instance", "code", "persistent", "temporary"];

export interface ExpiryItem {
  id: string;
  kind: ExpiryKind;
  /** What it is: "Instance", "Code", or the entry's decoded key. */
  label: string;
  liveUntil: number;
  /** Ledgers left after the latest ledger; zero or less once it has expired. */
  remaining: number;
  /** Instance storage entries that share the instance's lifetime. */
  entries?: number;
}

export interface ExpiryTimeline {
  head: number;
  /** Everything with a known lifetime, soonest first. */
  items: ExpiryItem[];
  /** Still live, soonest first. */
  live: ExpiryItem[];
  /** Past their lifetime at the latest ledger. Archived, or gone if temporary. */
  expired: ExpiryItem[];
  /** The furthest lifetime end among live items; the latest ledger when none is live. */
  horizon: number;
  /** Loaded storage entries by class, instance storage included. */
  classes: Record<"instance" | "persistent" | "temporary" | "other", number>;
  /** Loaded storage entries without a reported lifetime. */
  unknown: number;
}

// Stellar's target close interval, for reading ledgers as approximate time.
export const LEDGER_SECONDS = 5;
/** The key under which the source lists the contract instance's own ledger entry. */
const INSTANCE_KEY = "LedgerKeyContractInstance";

const ledger = (value: unknown) => {
  if (isLedgerSequence(value)) return value;
  return typeof value === "string" && /^\d{1,10}$/.test(value) && isLedgerSequence(Number(value)) ? Number(value) : null;
};

const record = (value: unknown): Record<string, unknown> | null =>
  value !== null && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : null;

const snapshotLedger = (value: unknown) => typeof value === "string" ? parseCanonicalLedgerSequence(value) : null;

export interface ContractExpirySnapshot {
  asOfLedger: number;
  asOf: string;
  complete: boolean;
  trackedEntries: string;
  instanceLiveUntil: number | null;
  code: { wasmHash: string; liveUntil: number | null } | null;
}

/** Admit only an observation bound to this contract and one ledger on the configured Orion origin. */
export function parseContractExpirySnapshot(value: unknown, id: string): ContractExpirySnapshot | null {
  const row = record(value);
  if (row?.network !== "public" || row.contract_id !== id || row.definition_version !== "1") return null;
  const snapshot = record(row.snapshot);
  const coverage = record(row.coverage);
  const asOfLedger = snapshotLedger(row.as_of_ledger);
  const asOf = recordedChainTime.safeParse(row.as_of);
  const closedAt = recordedChainTime.safeParse(snapshot?.closed_at);
  const trackedEntries = uint64Decimal(coverage?.tracked_entries_count);
  if (
    asOfLedger === null || !asOf.success || !closedAt.success || !snapshot || snapshotLedger(snapshot.id) !== asOfLedger ||
    snapshotLedger(snapshot.through_ledger) !== asOfLedger || !sameRecordedChainTime(asOf.data, closedAt.data) ||
    !coverage || snapshotLedger(coverage.through_ledger) !== asOfLedger ||
    typeof coverage.complete !== "boolean" || trackedEntries === null
  ) return null;

  const instance = record(row.instance);
  const instanceLiveUntil = snapshotLedger(instance?.live_until_ledger);
  if ((row.instance != null && !instance) || (instance?.live_until_ledger != null && instanceLiveUntil === null)) return null;

  let code: ContractExpirySnapshot["code"] = null;
  if (row.executable_type !== "wasm" && row.executable_type !== "stellar_asset") return null;
  if (row.code != null) {
    const fields = record(row.code);
    const liveUntil = snapshotLedger(fields?.live_until_ledger);
    if (row.executable_type !== "wasm" || !fields || !isContractSha256(fields.wasm_hash) ||
      (fields.live_until_ledger != null && liveUntil === null)) return null;
    code = { wasmHash: fields.wasm_hash, liveUntil };
  }
  return { asOfLedger, asOf: asOf.data, complete: coverage.complete, trackedEntries, instanceLiveUntil, code };
}

/** The reported lifetime of the executable identified by the contract summary. */
export function contractCodeLiveUntil(
  contract: Pick<ContractDetail, "contract_id" | "wasm_hash">,
  value?: unknown,
): number | null {
  const code = value && typeof value === "object" ? value as Partial<ContractCodeMetadata> : null;
  const hash = contract.wasm_hash;
  if (
    !code ||
    code.executable_type !== "wasm" ||
    code.contract_id !== contract.contract_id ||
    !isContractSha256(hash) ||
    code.wasm_hash !== hash
  ) return null;

  return ledger(code.live_until_ledger);
}

/** A storage key as one short line of text. */
export function storageKeyLabel(key: unknown, max = 48): string {
  let text: string;
  if (typeof key === "string") text = key;
  else {
    try {
      text = JSON.stringify(key, (_, value) => (typeof value === "bigint" ? value.toString() : value)) ?? "";
    } catch {
      text = "";
    }
    // `["Balance","G…"]` reads better as `Balance · G…`.
    if (Array.isArray(key) && key.every((part) => typeof part === "string" || typeof part === "number")) text = key.join(" · ");
  }
  text = text.replace(/[\u0000-\u001f\u007f-\u009f​-‏‪-‮⁦-⁩]/g, " ").trim() || "Entry";
  return text.length > max ? text.slice(0, max - 1) + "…" : text;
}

/**
 * When a contract's instance, code and loaded storage entries expire, against
 * the latest ledger. Instance storage lives and dies with the instance, so it
 * is counted there and not listed entry by entry. Null without a latest ledger.
 */
export function expiryTimeline(input: { head?: number | null; instanceLiveUntil?: unknown; codeLiveUntil?: unknown; entries?: readonly ContractStorage[] | null }): ExpiryTimeline | null {
  const head = ledger(input.head);
  if (!head) return null;
  const items: ExpiryItem[] = [];
  const classes = { instance: 0, persistent: 0, temporary: 0, other: 0 };
  let unknown = 0,
    instanceEntry: number | null = null;
  const seen = new Set<string>();
  for (const [at, entry] of (input.entries ?? []).entries()) {
    const id = typeof entry.id === "string" && entry.id ? entry.id : "entry:" + at;
    if (seen.has(id)) continue;
    seen.add(id);
    const durability = entry.durability === "instance" || entry.durability === "persistent" || entry.durability === "temporary" ? entry.durability : "other";
    classes[durability]++;
    if (durability === "instance") continue;
    const liveUntil = ledger(entry.live_until_ledger);
    // The instance's own ledger entry is listed among the entries; on the timeline it is the instance.
    if (entry.key === INSTANCE_KEY) {
      instanceEntry = liveUntil;
      continue;
    }
    if (!liveUntil || durability === "other") {
      unknown++;
      continue;
    }
    items.push({ id, kind: durability, label: storageKeyLabel(entry.key), liveUntil, remaining: liveUntil - head });
  }
  const instance = ledger(input.instanceLiveUntil) ?? instanceEntry,
    code = ledger(input.codeLiveUntil);
  if (instance) items.push({ id: "instance", kind: "instance", label: "Instance", liveUntil: instance, remaining: instance - head, entries: classes.instance });
  if (code) items.push({ id: "code", kind: "code", label: "Code", liveUntil: code, remaining: code - head });
  const order = (a: ExpiryItem, b: ExpiryItem) => a.liveUntil - b.liveUntil || EXPIRY_KINDS.indexOf(a.kind) - EXPIRY_KINDS.indexOf(b.kind) || a.label.localeCompare(b.label);
  items.sort(order);
  // An entry lives through its `live_until_ledger`: it has expired once the latest ledger is past it.
  const live = items.filter((item) => item.remaining >= 0),
    expired = items.filter((item) => item.remaining < 0);
  return { head, items, live, expired, horizon: live.length ? live[live.length - 1].liveUntil : head, classes, unknown };
}

/**
 * How many storage entries the source says the contract has: the entry page's
 * own total, else the contract record's. Null when neither is a count at least
 * as large as the page read, or when the record describes an instance Orion has
 * not observed, whose zero is not an observation.
 */
export function storageEntryTotal(input: { page?: unknown; summary?: { storage_entries_count?: unknown; state_observed?: unknown } | null; loaded: number }): number | null {
  const summarised = reportsUnobservedContractInstance(input.summary?.state_observed) ? undefined : input.summary?.storage_entries_count;
  const reported = input.page ?? summarised;
  return typeof reported === "number" && Number.isSafeInteger(reported) && reported >= input.loaded ? reported : null;
}

/**
 * What the storage-class figure may claim. A page that was never read counts
 * nothing: the figure is the source's reported total or the entries actually
 * read, and the class split is unavailable, not empty.
 */
export function storageClassReading(input: {
  /** The entry page was read at least once (it may since have gone stale). */
  read: boolean;
  loading: boolean;
  /** Entries on the page read. */
  loaded: number;
  /** The entry count the source reports, when it does. */
  total: number | null;
  classes: ExpiryTimeline["classes"] | null | undefined;
}): { figure: number | null; split: "classes" | "empty" | "loading" | "unavailable" } {
  const figure = input.total ?? (input.read ? input.loaded : null);
  const classes = input.read ? input.classes : null;
  if (classes && Object.values(classes).some((count) => count > 0)) return { figure, split: "classes" };
  // A read page still waits for the latest ledger before its entries are classified.
  if (input.loading || (input.read && !classes)) return { figure, split: "loading" };
  return { figure, split: input.read ? "empty" : "unavailable" };
}

/** Ledgers as approximate time, at the target close interval: "≈ 174 days", "≈ 5 hours", "≈ 12 minutes". */
export function ledgersAsTime(ledgers: number): string {
  const seconds = Math.max(0, ledgers) * LEDGER_SECONDS;
  if (seconds >= 2 * 86400) return "≈ " + Math.round(seconds / 86400) + " days";
  if (seconds >= 2 * 3600) return "≈ " + Math.round(seconds / 3600) + " hours";
  if (seconds >= 120) return "≈ " + Math.round(seconds / 60) + " minutes";
  return "≈ " + Math.max(1, Math.round(seconds / 60)) + " minute";
}

export interface ExpiryTick {
  /** Ledgers after the latest ledger. */
  ledgers: number;
  label: string;
}

const TICK_STEPS: readonly [seconds: number, unit: string, size: number][] = [
  [600, "min", 60],
  [3600, "h", 3600],
  [6 * 3600, "h", 3600],
  [86400, "d", 86400],
  [7 * 86400, "d", 86400],
  [30 * 86400, "d", 86400],
  [60 * 86400, "d", 86400],
  [90 * 86400, "d", 86400],
];

/**
 * Round steps of approximate time across a span of ledgers, for an axis: the
 * finest step that leaves at most `max` marks, none of them in the last tenth
 * of the span, where the end label sits.
 */
export function expiryTicks(span: number, max = 4): ExpiryTick[] {
  const seconds = Math.max(0, span) * LEDGER_SECONDS;
  const step = TICK_STEPS.find(([size]) => Math.floor((seconds * 0.9) / size) <= max);
  if (!step || seconds <= 0) return [];
  const [size, unit, per] = step;
  const ticks: ExpiryTick[] = [];
  for (let at = size; at <= seconds * 0.9; at += size) ticks.push({ ledgers: Math.round(at / LEDGER_SECONDS), label: `${Math.round(at / per)} ${unit}` });
  return ticks;
}
