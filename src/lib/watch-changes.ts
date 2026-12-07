import { StrKey } from "./strkey";
import { z } from "zod";
import type { EvidenceSection } from "./evidence-bundle.mjs";
import { isLedgerSequence, MAX_LEDGER_SEQUENCE } from "./ledger-sequence";
import { parseOperationToid } from "./operation-toid";
import { EXPLORER_NETWORK, IS_MAINNET, ORION_ORIGIN } from "./orion-origin.mjs";
import { recordedChainTime } from "./recorded-chain-time";
import { sha256 } from "./sha256";

export const WATCH_CHANGES_PATH = "/watch/changes";
export const WATCH_CHANGE_LEDGER_LIMIT = 4096;
const PAGE_SIZE = 20;
const KIND = "contract_executable_changed";
const NETWORK = IS_MAINNET ? "pubnet" : EXPLORER_NETWORK.id;
const cursorPattern = /^wchg1:[A-Za-z0-9_-]{1,480}$/;
const uint32 = z.number().int().min(0).max(MAX_LEDGER_SEQUENCE);
const ledger = uint32.min(1);
const hash = z.string().regex(/^[a-f0-9]{64}$/);
const eventId = z.string().regex(/^wchg:\d{1,10}:\d{1,10}:\d{1,10}:\d{1,10}:contract_executable_changed:[a-f0-9]{8}$/);
const invalid = () => Error("Orion returned inconsistent recorded-change evidence.");

export type WatchChangeScope = { contract: string; first: number; through: number };

function canonicalSequence(value: string | null) {
  if (value === null || !/^(?:0|[1-9]\d{0,9})$/.test(value)) return null;
  const sequence = Number(value);
  return sequence <= MAX_LEDGER_SEQUENCE ? sequence : null;
}

export function watchChangeScope(contract: string, first: string, through: string): WatchChangeScope | null {
  const start = canonicalSequence(first), end = canonicalSequence(through);
  return StrKey.isValidContract(contract) && isLedgerSequence(start) && isLedgerSequence(end) &&
    start <= end && end - start < WATCH_CHANGE_LEDGER_LIMIT ? { contract, first: start, through: end } : null;
}

export function watchChangePath(scope: WatchChangeScope, cursor?: string) {
  const params = new URLSearchParams({ entities: "contract:" + scope.contract, since_ledger: String(scope.first - 1),
    through_ledger: String(scope.through), kinds: KIND, limit: String(PAGE_SIZE) });
  if (cursor) params.set("cursor", cursor);
  return WATCH_CHANGES_PATH + "?" + params;
}

type Position = [ledger: number, tx: number, operation: number, event: number, id: string];
const cursorSchema = z.strictObject({ sl: uint32, tl: ledger, eh: z.string().regex(/^[a-f0-9]{16}$/), k: z.literal(KIND),
  ll: ledger, lx: uint32, lo: uint32, le: uint32, li: eventId });

function compare(a: Position, b: Position) {
  return a[0] - b[0] || a[1] - b[1] || a[2] - b[2] || a[3] - b[3] || (a[4] < b[4] ? -1 : a[4] === b[4] ? 0 : 1);
}

/** Orion includes truncated SHA-256 fingerprints for the selector and change values. */
function fingerprint(value: string, bytes: number) {
  return Array.from(sha256(new TextEncoder().encode(value)).subarray(0, bytes), byte => byte.toString(16).padStart(2, "0")).join("");
}

function readCursor(value: string, scope: WatchChangeScope): Position | null {
  if (!cursorPattern.test(value)) return null;
  try {
    const decoded = cursorSchema.safeParse(JSON.parse(atob(value.slice(6).replaceAll("-", "+").replaceAll("_", "/"))));
    if (!decoded.success) return null;
    const { sl, tl, ll, lx, lo, le, li, eh } = decoded.data;
    if (sl !== scope.first - 1 || tl !== scope.through || ll < scope.first || ll > scope.through || eh !== fingerprint("contract:" + scope.contract, 8) ||
        !li.startsWith(`wchg:${ll}:${lx}:${lo}:${le}:${KIND}:`)) return null;
    return [ll, lx, lo, le, li];
  } catch {
    return null;
  }
}

const queryKeys = new Set(["entities", "since_ledger", "through_ledger", "kinds", "limit", "cursor"]);
type WatchRequest = { scope: WatchChangeScope; after: ReturnType<typeof readCursor>; cursor: string | null };

export function readWatchChangeRequest(url: URL): WatchRequest | null {
  const params = url.searchParams;
  if (url.origin !== ORION_ORIGIN || url.pathname !== WATCH_CHANGES_PATH || url.username || url.password || url.hash ||
      [...params.keys()].some(key => !queryKeys.has(key) || params.getAll(key).length !== 1) ||
      params.get("kinds") !== KIND || params.get("limit") !== String(PAGE_SIZE)) return null;
  const entity = params.get("entities"), since = canonicalSequence(params.get("since_ledger"));
  if (!entity?.startsWith("contract:") || since === null) return null;
  const scope = watchChangeScope(entity.slice(9), String(since + 1), params.get("through_ledger") ?? "");
  if (!scope) return null;
  const cursor = params.get("cursor"), after = cursor === null ? null : readCursor(cursor, scope);
  return cursor === null || after ? { scope, after, cursor } : null;
}

const range = z.object({ from_ledger: ledger, to_ledger: ledger });
const record = z.object({ event_id: eventId, entity: z.string(), entity_type: z.literal("contract"), kind: z.literal(KIND),
  field: z.literal("wasm_hash"), ledger_sequence: ledger, tx_index: uint32, op_index: uint32, event_index: uint32,
  closed_at: recordedChainTime, before: hash, after: hash, transaction_hash: hash.optional(), operation_id: z.string().optional() });
const page = z.object({ definition_version: z.literal("watch-changes-v1"), network: z.literal(NETWORK),
  since_ledger: uint32, through_ledger: ledger, has_more: z.boolean(), _embedded: z.object({ records: z.array(record).max(PAGE_SIZE) }),
  _links: z.object({ next: z.object({ href: z.string().max(1200) }).optional() }),
  replay_watermark: z.object({ since_ledger: uint32, through_ledger: ledger, next_since_ledger: ledger,
    cursor: z.string().max(486), has_more: z.boolean() }),
  coverage: z.object({ complete: z.boolean(), source: z.literal("ledger_close_meta_watch_log"),
    since_ledger: uint32, valid_through: ledger, entities_count: z.literal(1) }),
  entity_coverage: z.tuple([z.object({ entity: z.string(), entity_type: z.literal("contract"),
    status: z.enum(["covered", "unindexed"]), reason: z.string().min(1).max(100).nullable(), minimum_ledger: ledger.optional(),
    valid_through: ledger.optional(), matched_events: uint32, missing_ranges: z.array(range).max(2) })]),
});

function missingRanges({ first, through }: WatchChangeScope, minimum?: number, validThrough?: number) {
  if (minimum === undefined || validThrough === undefined) return [{ first, through }];
  const ranges = [];
  if (first < minimum) ranges.push({ first, through: Math.min(through, minimum - 1) });
  if (through > validThrough) ranges.push({ first: Math.max(first, validThrough + 1), through });
  return ranges;
}

function nextRequest(href: string) {
  try { return readWatchChangeRequest(new URL(href)); } catch { return null; }
}

export function parseWatchChangePage(value: unknown, request: WatchRequest) {
  const parsed = page.safeParse(value);
  if (!parsed.success) throw invalid();
  const { scope, after, cursor } = request;
  const wire = parsed.data;
  const { coverage, replay_watermark: watermark, entity_coverage: [source] } = wire;
  const since = scope.first - 1, through = scope.through;
  const entity = "contract:" + scope.contract;
  if (wire.since_ledger !== since || wire.through_ledger !== through || coverage.since_ledger !== since ||
      coverage.valid_through !== through || watermark.since_ledger !== since || watermark.through_ledger !== through ||
      wire.has_more !== watermark.has_more || source.entity !== entity ||
      (source.minimum_ledger === undefined) !== (source.valid_through === undefined) ||
      (source.minimum_ledger ?? 0) > (source.valid_through ?? 0)) throw invalid();

  const gaps = missingRanges(scope, source.minimum_ledger, source.valid_through);
  // The legacy log derives its endpoints from observations, not consecutive ledger checkpoints.
  const status = source.minimum_ledger === undefined ? "unindexed" : gaps.length ? "partial" : "unverified";
  const covered = status === "unverified";
  if (covered !== coverage.complete || covered !== (source.status === "covered") ||
      covered !== (source.reason === null) || gaps.length !== source.missing_ranges.length ||
      gaps.some((gap, index) => gap.first !== source.missing_ranges[index].from_ledger || gap.through !== source.missing_ranges[index].to_ledger) ||
      (status === "unindexed" && source.matched_events !== 0)) throw invalid();

  let previous: Position | null = after;
  const records = wire._embedded.records.map(row => {
    const position: Position = [row.ledger_sequence, row.tx_index, row.op_index, row.event_index, row.event_id];
    const [seq, tx, op, event, id] = position;
    const operation = row.operation_id ? parseOperationToid(row.operation_id) : null;
    if (id !== `wchg:${seq}:${tx}:${op}:${event}:${KIND}:${fingerprint(`${entity}|wasm_hash|${row.before}|${row.after}`, 4)}` ||
        row.entity !== entity || row.before === row.after ||
        seq < scope.first || seq > through || gaps.some(gap => seq >= gap.first && seq <= gap.through) ||
        (previous && compare(position, previous) <= 0) || (row.operation_id &&
          (!operation || operation.id !== row.operation_id || operation.ledger !== seq || (op !== 0 && operation.position !== op)))) throw invalid();
    previous = position;
    return { id, ledger: seq, txIndex: tx, operationIndex: op, eventIndex: event, closedAt: row.closed_at, before: row.before, after: row.after,
      transactionHash: row.transaction_hash, operationId: operation?.id };
  });

  const next = watermark.cursor || null;
  const count = source.matched_events;
  if (records.length > count || (after && records.length === 0)) throw invalid();
  if (wire.has_more) {
    const nextLink = wire._links.next && nextRequest(wire._links.next.href);
    if (!nextLink?.after || nextLink.cursor !== next || nextLink.scope.contract !== scope.contract ||
        nextLink.scope.first !== scope.first || nextLink.scope.through !== through || !previous ||
        compare(nextLink.after, previous) !== 0 ||
        watermark.next_since_ledger !== previous[0] || records.length !== PAGE_SIZE || count <= records.length) throw invalid();
  } else if (next || wire._links.next || watermark.next_since_ledger !== through || (!after && records.length !== count)) {
    throw invalid();
  }
  return { scope, cursor, firstAvailable: source.minimum_ledger, availableThrough: source.valid_through, status, count, gaps, records, next } as const;
}

export type WatchChangePage = ReturnType<typeof parseWatchChangePage>;

/** A moving retained log cannot extend a replay if its scope or advertised result count changes. */
export function appendWatchChanges(replay: WatchChangePage, continuation: WatchChangePage): WatchChangePage {
  if (!replay.next || continuation.cursor !== replay.next || continuation.scope.contract !== replay.scope.contract ||
      continuation.scope.first !== replay.scope.first || continuation.scope.through !== replay.scope.through ||
      continuation.count !== replay.count || continuation.status !== replay.status ||
      JSON.stringify(continuation.gaps) !== JSON.stringify(replay.gaps)) throw invalid();
  const records = [...replay.records, ...continuation.records];
  if (new Set(records.map(event => event.id)).size !== records.length || (continuation.next ? records.length >= replay.count : records.length !== replay.count)) throw invalid();
  return { ...replay, records, next: continuation.next };
}

export function watchChangeEvidence(result: WatchChangePage): EvidenceSection {
  const { scope, status, count, gaps, records, next, firstAvailable, availableThrough } = result;
  return {
    name: "Recorded contract changes", state: "partial",
    path: watchChangePath(scope), representation: "json",
    detail: "Orion’s retained executable observations. Complete ledger coverage and the order of changes within a ledger are unverified.",
    data: { coverage: status, scope, gaps, firstAvailable, availableThrough, matchedEvents: count, hasMore: !!next, records },
  };
}
