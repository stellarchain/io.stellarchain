import { readFeeCapacityUsage, readOrderedFeeLevels } from "./fee-market";
import { compareUnsignedDecimals } from "./unsigned-decimal";
import { dayOffset, parseUtcDay, UTC_DAY_MS } from "./utc-day";

/**
 * Facts about the network itself, read from documents Orion already serves:
 * the root document (protocol, software, passphrase, history served) and the
 * daily `ledgers` and `fees` statistics. A missing or malformed value reads as
 * unavailable; nothing is inferred.
 */

export interface SoftwareVersion {
  version: string;
  /** The build's commit, when the version string carries one. */
  build: string | null;
}

export interface NetworkRoot {
  /** The protocol version in force. */
  protocol: number | null;
  /** The highest protocol version the node's core build can run. */
  supportedProtocol: number | null;
  core: SoftwareVersion | null;
  /** The Horizon-compatible API serving the explorer. */
  api: SoftwareVersion | null;
  passphrase: string | null;
  /** The ledger range the API serves, and whether Orion declares it complete. */
  history: { from: number; through: number; complete: boolean | null } | null;
}

const count = (value: unknown) => (typeof value === "number" && Number.isSafeInteger(value) && value > 0 ? value : null);

/** `stellar-core 30.0.0 (0e49…)` and `30.0.1-6f7c…` as a version and a build; an unfamiliar string is kept whole. */
export function softwareVersion(value: unknown): SoftwareVersion | null {
  if (typeof value !== "string") return null;
  const raw = value.trim();
  if (!raw || raw.length > 200) return null;
  const match = /^(?:[\w-]+\s+)?v?(\d+\.\d+(?:\.\d+)?(?:[-.]?rc\.?\d*)?)(?:[\s-]*\(?([a-f0-9]{7,64})\)?)?$/i.exec(raw);
  return match ? { version: match[1], build: match[2] ?? null } : { version: raw, build: null };
}

/** Reads the API's root document. */
export function readNetworkRoot(value: unknown): NetworkRoot {
  const source = value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
  const from = count(source.history_elder_ledger),
    through = count(source.history_latest_ledger);
  const orion = source.orion_history && typeof source.orion_history === "object" ? (source.orion_history as Record<string, unknown>) : {};
  const passphrase = typeof source.network_passphrase === "string" ? source.network_passphrase : "";
  return {
    protocol: count(source.current_protocol_version),
    supportedProtocol: count(source.core_supported_protocol_version),
    core: softwareVersion(source.core_version),
    api: softwareVersion(source.horizon_version),
    passphrase: passphrase.length <= 200 && passphrase.trim() ? passphrase : null,
    history: from !== null && through !== null && from <= through ? { from, through, complete: typeof orion.complete === "boolean" ? orion.complete : null } : null,
  };
}

const NETWORKS: Record<string, string> = {
  "Public Global Stellar Network ; September 2015": "Mainnet",
  "Test SDF Network ; September 2015": "Testnet",
  "Test SDF Future Network ; October 2022": "Futurenet",
};
/** The well-known network a passphrase belongs to; null for any other passphrase. */
export const networkName = (passphrase: string | null) => (passphrase !== null && Object.hasOwn(NETWORKS, passphrase) ? NETWORKS[passphrase] : null);

const DAY = /^(\d{4}-\d{2}-\d{2})T00:00:00Z$/;

/**
 * The last `days` UTC days ending at the newest completed day in `records`,
 * oldest first. Only days before the UTC day of observation can be complete.
 * Unreported days and days with conflicting complete observations are gaps.
 */
function completedDays<T>(
  records: unknown,
  days: number,
  observedAt: number | undefined,
  read: (row: Record<string, unknown>, day: string) => T,
  agrees: (left: T, right: T) => boolean,
  gap: (day: string) => T,
): T[] {
  if (observedAt === undefined || !Number.isFinite(observedAt)) return [];
  const today = Math.floor(observedAt / UTC_DAY_MS) * UTC_DAY_MS;
  const byDay = new Map<string, T | null>();
  for (const row of Array.isArray(records) ? records : []) {
    if (!row || typeof row !== "object") continue;
    const record = row as Record<string, unknown>;
    if (record.complete !== true || record.provisional === true || typeof record.timestamp !== "string") continue;
    const day = DAY.exec(record.timestamp)?.[1];
    if (!day) continue;
    const timestamp = parseUtcDay(day);
    if (timestamp === null || timestamp >= today) continue;

    const previous = byDay.get(day);
    if (previous === null) continue;
    const point = read(record, day);
    if (previous === undefined) byDay.set(day, point);
    else if (!agrees(previous, point)) byDay.set(day, null);
  }
  const newest = [...byDay.keys()].sort().at(-1);
  if (!newest) return [];
  return Array.from({ length: days }, (_, index) => {
    const day = dayOffset(newest, index + 1 - days);
    return byDay.get(day) ?? gap(day);
  });
}

export interface CapacityDay {
  /** The UTC day, `YYYY-MM-DD`. */
  day: string;
  /** Mean share of the ledger limit used across the day's ledgers; 1 is full. */
  mean: number | null;
  /** The fullest ledger of the day. */
  peak: number | null;
}
function capacityShare(value: unknown) {
  if (typeof value !== "string") return null;
  const projected = readFeeCapacityUsage(value);
  return projected === null ? null : { reported: value, projected };
}

function readCapacityDay(row: Readonly<Record<string, unknown>>, day: string): CapacityDay {
  const mean = capacityShare(row.capacity_utilization), peak = capacityShare(row.peak_capacity);
  if (mean && peak && compareUnsignedDecimals(mean.reported, peak.reported) > 0)
    return { day, mean: null, peak: null };
  return { day, mean: mean?.projected ?? null, peak: peak?.projected ?? null };
}

/** Daily ledger capacity from the `ledgers` statistics. */
export const capacityDays = (records: unknown, days: number, observedAt: number | undefined): CapacityDay[] =>
  completedDays<CapacityDay>(
    records, days, observedAt,
    readCapacityDay,
    (left, right) => left.mean === right.mean && left.peak === right.peak,
    (day) => ({ day, mean: null, peak: null }),
  );

export interface FeeDay {
  day: string;
  /** Fee percentiles for the day, in stroops, as exact strings. */
  p50: string | null;
  p90: string | null;
  p99: string | null;
}
/** Daily fee percentiles from the `fees` statistics. */
export const feeDays = (records: unknown, days: number, observedAt: number | undefined): FeeDay[] =>
  completedDays<FeeDay>(
    records, days, observedAt,
    (row, day) => {
      const { p50, p90, p99 } = readOrderedFeeLevels(row);
      return { day, p50, p90, p99 };
    },
    (left, right) => left.p50 === right.p50 && left.p90 === right.p90 && left.p99 === right.p99,
    (day) => ({ day, p50: null, p90: null, p99: null }),
  );

export const NETWORK_STATISTICS_DAYS = 30;

function dailyRecords(value: unknown) {
  return (value as { _embedded?: { records?: unknown } } | null | undefined)?._embedded?.records;
}

export const parseNetworkCapacityDays = (value: unknown, startedAt: number) =>
  capacityDays(dailyRecords(value), NETWORK_STATISTICS_DAYS, startedAt);

export const parseNetworkFeeDays = (value: unknown, startedAt: number) =>
  feeDays(dailyRecords(value), NETWORK_STATISTICS_DAYS, startedAt);
