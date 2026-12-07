import { formatUtcDay } from "./date-format";
import { readCloseValue, type CloseValue } from "./ledger-close-value";
import type { QuorumRegistry } from "./quorum-registry";

/**
 * Who led recent ledgers. A validator leads a ledger when the value it
 * introduced (a transaction set and a close time) is the one the network
 * closes on; the ledger header keeps that validator's key and signature. This
 * is evidence of taking part, read from the chain itself. It is not a full
 * reading of consensus: a validator can vote on every ledger and lead none
 * for a while, so silence here is "led none", never "offline".
 */

/** The window every figure on the validators page is counted over, in ledgers. */
export const LEADER_WINDOW = 200;
/** A validator's window is drawn as this many equal slices, oldest first. */
export const STRIP_SLICES = 20;
/** Leading none is only called out once the window holds this many ledgers. */
export const QUIET_AFTER = 150;

/** One closed ledger, cut to what its header says about the close. */
export interface LedRecord extends CloseValue {
  sequence: number;
}

/** A ledger as a record of its close; null when it carries no readable header. */
export function toLedRecord(ledger: { sequence: number; header_xdr?: string | null }): LedRecord | null {
  if (!ledger.header_xdr) return null;
  const value = readCloseValue(ledger.header_xdr, ledger.sequence);
  return value ? { sequence: ledger.sequence, ...value } : null;
}

/**
 * The newest `size` records of both lists, oldest first. Returns `records`
 * itself when `incoming` adds nothing, so a caller can compare by identity.
 */
export function mergeLed(records: readonly LedRecord[], incoming: readonly LedRecord[], size = LEADER_WINDOW): readonly LedRecord[] {
  const known = new Set(records.map((record) => record.sequence));
  const oldest = records.length >= size ? records[0].sequence : -Infinity;
  const added = incoming.filter((record) => !known.has(record.sequence) && record.sequence > oldest);
  if (!added.length) return records;
  const bySequence = new Map([...records, ...added].map((record) => [record.sequence, record]));
  return [...bySequence.values()].sort((a, b) => a.sequence - b.sequence).slice(-size);
}

/** Whether the records are consecutive ledgers: a window with a hole in it miscounts. */
export const isContiguous = (records: readonly LedRecord[]) => records.every((record, index) => index === 0 || record.sequence === records[index - 1].sequence + 1);

/** `led`: introduced a closed value in the window. `quiet`: none, over a window long enough to expect some. `unseen`: none yet, in a short window. */
export type ValidatorState = "led" | "quiet" | "unseen";

export interface ValidatorStanding {
  key: string;
  /** The Directory's label, else the name in the published configuration; null for a key neither names. */
  name: string | null;
  host: string | null;
  /** The Directory verifies the label. */
  verified: boolean;
  /** Ledgers led in the window. */
  led: number;
  /** The newest ledger it led. */
  lastLed: number | null;
  /** Ledgers led in each slice of the window, oldest first; null where the window holds no ledger. */
  strip: (number | null)[];
  state: ValidatorState;
}
export interface OrganisationStanding {
  id: string;
  name: string;
  homeDomain: string | null;
  /** False for the group of keys that are not in the reviewed configuration. */
  listed: boolean;
  validators: ValidatorStanding[];
  led: number;
  lastLed: number | null;
  strip: (number | null)[];
}
export interface LeaderBoard {
  /** The configuration's organisations in its order, then the unlisted group when it has keys. */
  organisations: OrganisationStanding[];
  /** Ledgers in the window, and how many of them name a leader. */
  ledgers: number;
  signed: number;
  newest: LedRecord | null;
  oldest: LedRecord | null;
  validators: number;
  /** Validators that led at least one ledger. */
  leading: number;
  /** Ledgers led by keys outside the reviewed configuration: a sign it needs another review. */
  unlistedLedgers: number;
}

export const UNLISTED = "unlisted";
export interface DirectoryName {
  label: string | null;
  verified: boolean;
}

const sliceOf = (newest: number, sequence: number) => STRIP_SLICES - 1 - Math.floor((newest - sequence) / (LEADER_WINDOW / STRIP_SLICES));

/**
 * The standing of every known validator over `records`: the registry's
 * organisations, plus any key the Directory lists as a validator or that led a
 * ledger without being in the registry, kept apart as unlisted.
 */
export function leaderBoard(records: readonly LedRecord[], registry: QuorumRegistry | null, names: ReadonlyMap<string, DirectoryName> = new Map()): LeaderBoard {
  const newest = records.at(-1) ?? null;
  const covered = Array.from({ length: STRIP_SLICES }, () => false);
  const led = new Map<string, { count: number; last: number; strip: number[] }>();
  let signed = 0;
  for (const record of records) {
    const slice = sliceOf(newest!.sequence, record.sequence);
    if (slice < 0) continue;
    covered[slice] = true;
    if (!record.leader) continue;
    signed++;
    const entry = led.get(record.leader) ?? { count: 0, last: record.sequence, strip: Array.from({ length: STRIP_SLICES }, () => 0) };
    entry.count++;
    entry.last = Math.max(entry.last, record.sequence);
    entry.strip[slice]++;
    led.set(record.leader, entry);
  }
  const mask = (strip: number[] | undefined) => covered.map((has, slice) => (has ? (strip?.[slice] ?? 0) : null));
  const settled = records.length >= QUIET_AFTER;
  const standing = (key: string, configured: string | null, host: string | null): ValidatorStanding => {
    const entry = led.get(key), named = names.get(key);
    return { key, name: named?.label ?? configured, host, verified: named?.verified ?? false, led: entry?.count ?? 0, lastLed: entry?.last ?? null, strip: mask(entry?.strip), state: entry ? "led" : settled ? "quiet" : "unseen" };
  };
  const group = (id: string, name: string, homeDomain: string | null, listed: boolean, validators: ValidatorStanding[]): OrganisationStanding => ({
    id,
    name,
    homeDomain,
    listed,
    validators,
    led: validators.reduce((sum, validator) => sum + validator.led, 0),
    lastLed: validators.reduce<number | null>((last, validator) => (validator.lastLed !== null && (last === null || validator.lastLed > last) ? validator.lastLed : last), null),
    strip: covered.map((has, slice) => (has ? validators.reduce((sum, validator) => sum + (validator.strip[slice] ?? 0), 0) : null)),
  });
  const reviewed = registry?.organisations ?? [];
  const organisations = reviewed.map((organisation) =>
    group(organisation.id, organisation.name, organisation.homeDomain, true, organisation.validators.map((validator) => standing(validator.key, validator.name, validator.host))),
  );
  const configured = new Set(reviewed.flatMap((organisation) => organisation.validators.map((validator) => validator.key)));
  const outside = [...new Set([...names.keys(), ...led.keys()])].filter((key) => !configured.has(key)).sort();
  if (outside.length) organisations.push(group(UNLISTED, registry ? "Not in the reviewed configuration" : "Observed validator keys", null, false, outside.map((key) => standing(key, null, null))));
  const validators = organisations.flatMap((organisation) => organisation.validators);
  return {
    organisations,
    ledgers: records.length,
    signed,
    newest,
    oldest: records[0] ?? null,
    validators: validators.length,
    leading: validators.filter((validator) => validator.led > 0).length,
    unlistedLedgers: registry ? outside.reduce((sum, key) => sum + (led.get(key)?.count ?? 0), 0) : 0,
  };
}

/** The validator figure a summary may print, and what it rests on. */
export interface ValidatorCount {
  /** Null before anything is known: never a zero that was not observed. */
  value: number | null;
  unit: string;
  note: string;
  /** The date the registry behind the figure was reviewed; null when no registry covers the network. */
  asOf: string | null;
  detail: string;
}

/**
 * With the reviewed registry the figure is that configuration's own validators,
 * dated by the review; a key seen leading outside it is named beside the figure,
 * not added to it. The registry covers Mainnet only: elsewhere the validators
 * seen leading the loaded ledgers are all that is observed, and before any
 * ledger is loaded nothing is.
 */
export function validatorCount(board: Pick<LeaderBoard, "validators" | "leading" | "ledgers">, registry: Pick<QuorumRegistry, "reviewedAt" | "organisations"> | null, network: string): ValidatorCount {
  if (!registry) {
    return {
      value: board.ledgers > 0 ? board.leading : null,
      unit: "seen leading",
      note: `No registry for ${network}`,
      asOf: null,
      detail: `The reviewed validator registry covers Mainnet only. On ${network} this counts the validators that led the loaded ledgers, not every validator.`,
    };
  }
  const reviewed = formatUtcDay(registry.reviewedAt, true);
  const organisations = registry.organisations.length;
  const configured = registry.organisations.reduce((sum, organisation) => sum + organisation.validators.length, 0);
  const unlisted = Math.max(0, board.validators - configured);
  return {
    value: configured,
    unit: "validators",
    note: `${organisations} ${organisations === 1 ? "organisation" : "organisations"}${unlisted ? ` · ${unlisted} unlisted` : ""}`,
    asOf: `as of ${reviewed}`,
    detail: `Stellar's published validator configuration as reviewed on ${reviewed}. It is configuration, not an observation of what runs now.${unlisted ? ` ${unlisted} ${unlisted === 1 ? "key" : "keys"} seen leading ${unlisted === 1 ? "is" : "are"} not in it.` : ""}`,
  };
}

/** What is known of one validator key: its name, and the organisation the reviewed configuration puts it in. */
export function describeValidator(key: string, registry: QuorumRegistry | null, names: ReadonlyMap<string, DirectoryName> = new Map()): { name: string | null; organisation: string | null } {
  for (const organisation of registry?.organisations ?? []) {
    const validator = organisation.validators.find((item) => item.key === key);
    if (validator) return { name: names.get(key)?.label ?? validator.name, organisation: organisation.name };
  }
  return { name: names.get(key)?.label ?? null, organisation: null };
}

/** Organisations where the search text matches the organisation, its domain, or one of its validators' name, key or host. */
export function searchOrganisations(organisations: readonly OrganisationStanding[], query: string): OrganisationStanding[] {
  const needle = query.trim().toLowerCase();
  if (!needle) return [...organisations];
  const hit = (value: string | null) => !!value && value.toLowerCase().includes(needle);
  return organisations.filter((organisation) => hit(organisation.name) || hit(organisation.homeDomain) || organisation.validators.some((validator) => hit(validator.name) || hit(validator.key) || hit(validator.host)));
}

/** With no reviewed organisations, search each observed signing key independently. */
export function searchValidatorKeys(organisations: readonly OrganisationStanding[], query: string): ValidatorStanding[] {
  const needle = query.trim().toUpperCase();
  return organisations.flatMap(organisation => organisation.validators.filter(validator => validator.key.includes(needle)));
}

export interface CloseRhythm {
  /** Time between consecutive closes in milliseconds, oldest first. */
  intervals: number[];
  median: number | null;
  longest: number | null;
  shortest: number | null;
  /** Every close in the window is recorded to the millisecond. */
  precise: boolean;
  /** Ledgers that closed on an empty transaction set. */
  empty: number;
}

/** How regularly the window's ledgers closed, from the close times their headers record. */
export function closeRhythm(records: readonly LedRecord[]): CloseRhythm {
  const intervals: number[] = [];
  for (let index = 1; index < records.length; index++) {
    if (records[index].sequence === records[index - 1].sequence + 1) intervals.push(records[index].closeMs - records[index - 1].closeMs);
  }
  const sorted = [...intervals].sort((a, b) => a - b);
  return {
    intervals,
    median: sorted.length ? sorted[sorted.length >> 1] : null,
    longest: sorted.at(-1) ?? null,
    shortest: sorted[0] ?? null,
    precise: records.length > 0 && records.every((record) => record.precise),
    empty: records.filter((record) => record.empty).length,
  };
}

/** Where each validator sits on the roll: its organisation's lane and its track within it. */
export function rollTracks(board: LeaderBoard): Map<string, { lane: number; track: number }> {
  const tracks = new Map<string, { lane: number; track: number }>();
  board.organisations.forEach((organisation, lane) => organisation.validators.forEach((validator, track) => tracks.set(validator.key, { lane, track })));
  return tracks;
}
