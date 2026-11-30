import { StrKey } from "@stellar/stellar-sdk/base";
import { z } from "zod";
import { analyticsAnchor } from "./analytics-model";
import { isLedgerSequence, parseCanonicalLedgerSequence } from "./ledger-sequence";
import { ORION_ORIGIN } from "./orion-origin.mjs";
import { recordedChainTimeAfter, sameRecordedChainTime } from "./recorded-chain-time";
import { dayOffset, parseUtcDay, UTC_DAY_MS } from "./utc-day";

export const VALIDATOR_QUORUM_PATH = "/network/quorum";
export const NETWORK_UPGRADES_PATH = "/network/upgrades";
const PARTICIPATION_PATH = "/network/validators/participation";
export const VALIDATOR_PARTICIPATION_DAYS = 30;

export interface ParticipationRange { from: string; to: string }

export function completedParticipationRange(now: number): ParticipationRange | null {
  const today = analyticsAnchor(now);
  return today ? { from: dayOffset(today, -VALIDATOR_PARTICIPATION_DAYS), to: dayOffset(today, -1) } : null;
}

export function validatorParticipationPath(from: string, to: string): string {
  return `${PARTICIPATION_PATH}?${new URLSearchParams({ from, to, granularity: "1d" })}`;
}

export function validatorParticipationRequest(url: URL): ParticipationRange | null {
  const params = url.searchParams, from = params.get("from"), to = params.get("to");
  const start = parseUtcDay(from), end = parseUtcDay(to);
  if (url.origin !== ORION_ORIGIN || url.pathname !== PARTICIPATION_PATH || url.hash || url.username || url.password ||
      params.size !== 3 || params.get("granularity") !== "1d" || !from || !to ||
      start === null || end === null || end < start || end - start >= VALIDATOR_PARTICIPATION_DAYS * UTC_DAY_MS) return null;
  return { from, to };
}

const timestamp = z.iso.datetime();
const day = z.string().refine(value => parseUtcDay(value) !== null);
const sequence = z.union([
  z.number().refine(isLedgerSequence),
  z.string().transform(value => parseCanonicalLedgerSequence(value)).refine(value => value !== null),
]);
const exactCount = z.string().regex(/^(?:0|[1-9]\d{0,19})$/);
const publicKey = z.string().refine(value => StrKey.isValidEd25519PublicKey(value));
const hash = z.string().regex(/^[a-f0-9]{64}$/);
const smallCount = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER);
const version = z.string().trim().min(1).max(200);
const snapshot = z.object({ closed_at: timestamp, through_ledger: sequence });
const unique = <T>(items: readonly T[]) => new Set(items).size === items.length;

interface QuorumSet {
  hash: string;
  threshold: number;
  validators: string[];
  inner_sets: QuorumSet[];
}

const quorumSet: z.ZodType<QuorumSet> = z.object({
  hash,
  threshold: smallCount,
  validators: z.array(publicKey),
  inner_sets: z.lazy(() => z.array(quorumSet)),
}).refine(set => set.threshold > 0 && set.threshold <= set.validators.length + set.inner_sets.length && unique(set.validators));

const quorumExample = z.object({
  organisations: smallCount,
  validators: smallCount,
  example_set: z.array(publicKey),
}).refine(example => example.example_set.length === example.validators && unique(example.example_set));

const quorum = z.object({
  definition_version: z.literal("network-quorum-v1"),
  as_of: timestamp,
  as_of_ledger: sequence,
  coverage: z.object({
    source: z.literal("stellar_overlay_observer"),
    complete: z.boolean(),
    validators_observed: exactCount,
    gapless_from_ledger: sequence.nullish(),
  }),
  validators: z.array(z.object({
    public_key: publicKey,
    state: z.enum(["validating", "behind", "missing"]),
    last_ledger: sequence.nullish(),
    lag_ledgers: smallCount.nullish(),
    core_version: version.nullish(),
    quorum_set_hash: hash.nullish(),
  })),
  quorum_sets: z.record(hash, quorumSet),
  intersection: z.object({ holds: z.boolean().nullable(), checked_at_ledger: sequence.nullish() }).nullish(),
  min_blocking_set: quorumExample.nullish(),
  min_splitting_set: quorumExample.nullish(),
});

export function parseValidatorQuorum(value: unknown) {
  const result = quorum.safeParse(value);
  if (result.success) {
    const data = result.data;
    if (unique(data.validators.map(row => row.public_key)) &&
        BigInt(data.coverage.validators_observed) <= BigInt(data.validators.length) &&
        (data.coverage.gapless_from_ledger ?? 0) <= data.as_of_ledger &&
        (data.intersection?.checked_at_ledger ?? 0) <= data.as_of_ledger &&
        Object.entries(data.quorum_sets).every(([key, set]) => key === set.hash)) return data;
  }
  throw new Error("Orion returned unverified validator quorum data.");
}

const participationDay = z.object({
  date: day,
  complete: z.boolean(),
  provisional: z.boolean(),
  first_ledger: sequence.nullable(),
  last_ledger: sequence.nullable(),
  ledgers_closed: exactCount.nullable(),
});

const validatorDay = z.object({
  date: day,
  complete: z.boolean(),
  provisional: z.boolean(),
  ledgers_closed: exactCount.nullable(),
  ledgers_voted: exactCount.nullable(),
  ledgers_led: exactCount.nullable(),
  longest_gap_ledgers: exactCount.nullable(),
  quorum_set_hashes: z.array(hash).nullable(),
});

const participation = z.object({
  definition_version: z.literal("validator-participation-v1"),
  granularity: z.literal("1d"),
  as_of: timestamp,
  snapshot,
  range: z.object({ from: day, to: day }),
  coverage: z.object({
    source: z.literal("scp_externalize_and_headers"),
    complete: z.boolean(),
    first_ledger: sequence.nullish(),
    last_ledger: sequence.nullish(),
    gaps: z.array(z.object({ date: day, reason: z.string().min(1).max(100) })),
  }),
  days: z.array(participationDay).max(VALIDATOR_PARTICIPATION_DAYS),
  validators: z.array(z.object({ public_key: publicKey, days: z.array(validatorDay).max(VALIDATOR_PARTICIPATION_DAYS) })),
});

export function parseValidatorParticipation(value: unknown, request: ParticipationRange) {
  const result = participation.safeParse(value);
  if (!result.success) throw new Error("Orion returned unverified validator participation data.");
  const data = result.data;
  const days = new Map(data.days.map(row => [row.date, row]));
  const withinRange = (date: string) => date >= request.from && date <= request.to;
  const dayWitnessesAgree = data.days.every(row => {
    if (!withinRange(row.date) || (row.last_ledger ?? 0) > data.snapshot.through_ledger) return false;
    if (!row.complete) return true;
    const { first_ledger, last_ledger, ledgers_closed } = row;
    return !row.provisional && row.date < data.as_of.slice(0, 10) &&
      first_ledger !== null && last_ledger !== null && last_ledger >= first_ledger &&
      ledgers_closed === String(last_ledger - first_ledger + 1);
  });
  const validatorDaysAgree = data.validators.every(validator => unique(validator.days.map(row => row.date)) &&
    validator.days.every(row => {
      const reference = days.get(row.date);
      if (!reference || (row.complete && (!reference.complete || row.provisional)) || row.ledgers_closed !== reference.ledgers_closed) return false;
      const counts = [row.ledgers_voted, row.ledgers_led, row.longest_gap_ledgers];
      const closed = row.ledgers_closed;
      return counts.every(value => value === null || (closed !== null && BigInt(value) <= BigInt(closed)));
    }));
  if (data.range.from !== request.from || data.range.to !== dayOffset(request.to, 1) || !sameRecordedChainTime(data.as_of, data.snapshot.closed_at) ||
      days.size !== data.days.length || !dayWitnessesAgree || !validatorDaysAgree ||
      !unique(data.validators.map(row => row.public_key)) || !data.coverage.gaps.every(gap => withinRange(gap.date))) {
    throw new Error("Orion returned unverified validator participation data.");
  }
  return data;
}

const upgradeType = z.enum(["protocol_version", "base_fee", "max_tx_set_size", "base_reserve", "flags", "config"]);
const upgradeValue = z.union([smallCount, exactCount, z.object({ content_hash: hash, contract_id: hash })]);
function upgradeValueMatches(type: z.infer<typeof upgradeType>, value: z.infer<typeof upgradeValue>) {
  if (type === "config") return typeof value === "object";
  if (typeof value === "object") return false;
  return type !== "protocol_version" || isLedgerSequence(Number(value));
}

const upgradeHistory = z.object({
  type: upgradeType,
  from: upgradeValue.nullable(),
  to: upgradeValue,
  ledger: sequence,
  upgrade_order: smallCount,
  closed_at: timestamp,
}).refine(row => upgradeValueMatches(row.type, row.to) && (row.from === null || upgradeValueMatches(row.type, row.from)));

type UpgradeHistory = z.infer<typeof upgradeHistory>;

function sameUpgradeValue(left: UpgradeHistory["from"], right: UpgradeHistory["from"]): boolean {
  if (left === null || right === null) return left === right;
  if (typeof left === "object" && typeof right === "object") {
    return left.content_hash === right.content_hash && left.contract_id === right.contract_id;
  }
  return typeof left !== "object" && typeof right !== "object" && String(left) === String(right);
}

function reconcileUpgradeHistory(rows: UpgradeHistory[]): UpgradeHistory[] | null {
  const byPosition = new Map<string, UpgradeHistory>();
  for (const row of rows) {
    const position = `${row.ledger}:${row.upgrade_order}`;
    const previous = byPosition.get(position);
    if (!previous) {
      byPosition.set(position, row);
      continue;
    }
    if (previous.type !== row.type || !sameUpgradeValue(previous.to, row.to) ||
        !sameRecordedChainTime(previous.closed_at, row.closed_at)) return null;
    if (sameUpgradeValue(previous.from, row.from)) continue;

    // Orion can repeat a protocol activation with its target as the prior version.
    if (row.type !== "protocol_version" || previous.from === null || row.from === null) return null;
    const previousNoOp = sameUpgradeValue(previous.from, previous.to);
    const rowNoOp = sameUpgradeValue(row.from, row.to);
    if (previousNoOp === rowNoOp) return null;
    if (previousNoOp) byPosition.set(position, row);
  }
  return [...byPosition.values()];
}

const upgrades = z.object({
  definition_version: z.literal("network-upgrades-v1"),
  as_of: timestamp,
  snapshot,
  pending_coverage: z.object({ complete: z.boolean() }),
  current: z.object({ protocol_version: z.number().refine(isLedgerSequence), since: timestamp, since_ledger: sequence }).nullish(),
  pending: z.array(z.object({
    type: upgradeType,
    value: upgradeValue,
    upgrade_time: timestamp.nullish(),
    armed_organisations: smallCount.nullish(),
    top_tier_organisations: smallCount.nullish(),
    votes: z.array(z.object({ public_key: publicKey, armed: z.boolean(), organisation: version.nullish(), armed_at: timestamp.nullish() })).optional(),
  }).refine(row => upgradeValueMatches(row.type, row.value))),
  history: z.array(upgradeHistory),
});

export function parseNetworkUpgrades(value: unknown) {
  const result = upgrades.safeParse(value);
  if (result.success) {
    const data = result.data;
    const history = reconcileUpgradeHistory(data.history);
    const { through_ledger, closed_at } = data.snapshot;
    const reportedUpgrade = history?.find(row => row.type === "protocol_version" && row.ledger === data.current?.since_ledger);
    if (history && sameRecordedChainTime(data.as_of, closed_at) && (data.current?.since_ledger ?? 0) <= through_ledger &&
        (!data.current || !recordedChainTimeAfter(data.current.since, closed_at)) &&
        (!reportedUpgrade || (data.current && String(reportedUpgrade.to) === String(data.current.protocol_version) && sameRecordedChainTime(reportedUpgrade.closed_at, data.current.since))) &&
        history.every(row => row.ledger <= through_ledger && !recordedChainTimeAfter(row.closed_at, closed_at)) &&
        data.pending.every(row => (row.armed_organisations ?? 0) <= (row.top_tier_organisations ?? Infinity) && unique(row.votes?.map(vote => vote.public_key) ?? []))) return { ...data, history };
  }
  throw new Error("Orion returned unverified network upgrade data.");
}

export type ValidatorQuorum = ReturnType<typeof parseValidatorQuorum>;
export type ValidatorParticipation = ReturnType<typeof parseValidatorParticipation>;
export type NetworkUpgrades = ReturnType<typeof parseNetworkUpgrades>;
