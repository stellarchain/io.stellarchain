import { StrKey } from "@stellar/stellar-sdk/base";
import { reportsPartialArchiveCoverage } from "./archive-coverage";
import { isClaimableDetailRecord, hasClaimableBalanceIdentity, type ClaimableDetailRecord } from "./claimable-detail-read";
import { isLedgerSequence, parseLedgerSequence } from "./ledger-sequence";
import { operationParentToken, parseOperationToid } from "./operation-toid";
import { ORION_ORIGIN } from "./orion-origin.mjs";
import { recordedChainTime, recordedChainTimeAfter, sameRecordedChainTime } from "./recorded-chain-time";
import { isClassicLedgerAmount, parseUnsignedStellarAmount } from "./stellar-amount";
import { claimableBalanceHex, isCanonicalClassicAssetId } from "./stellar-model";
import { isTransactionHash } from "./transaction-identity";

const PAGE_SIZE = 50;
const terminalTypes = { claimed: "claim_claimable_balance", clawed_back: "clawback_claimable_balance" } as const;
type TerminalState = keyof typeof terminalTypes;

export type ClaimableLifecycleEvent = {
  id: string;
  ledger: number;
  at: string;
  actor: string;
  transaction: string;
} & (
  { type: "create_claimable_balance"; asset: string; amount: string; sponsor?: string } |
  { type: "revoke_sponsorship" | typeof terminalTypes[TerminalState] }
);

type LastKnown = Partial<Pick<ClaimableDetailRecord, "asset" | "amount">>;
type Creation = { createdAt?: string | null; createdLedger: number | null; createdBy?: string };
interface ClaimableTerminal extends Creation {
  state: TerminalState;
  id: string;
  removal: ClaimableLifecycleEvent;
  lastKnown: LastKnown;
}
export type ClaimableLifecycleDetail = ClaimableTerminal | (Creation & { state: "open"; balance: ClaimableDetailRecord });

const isObject = (value: unknown): value is Record<string, unknown> => value !== null && typeof value === "object" && !Array.isArray(value);
const account = (value: unknown): value is string => typeof value === "string" && StrKey.isValidEd25519PublicKey(value);
const asset = (value: unknown): value is string => typeof value === "string" && isCanonicalClassicAssetId(value);
const ledger = (value: unknown) => isLedgerSequence(value) ? value : typeof value === "string" ? parseLedgerSequence(value) : null;
const time = (value: unknown): value is string => recordedChainTime.safeParse(value).success;
function operation(value: unknown) {
  const toid = typeof value === "string" ? parseOperationToid(value) : null;
  return toid && operationParentToken(toid) ? toid : null;
}

function creation(value: Record<string, unknown>, through: number, lastAt?: string | null): Creation {
  const at = value.created_at, seq = ledger(value.created_ledger);
  if ((at != null && (!time(at) || (lastAt && recordedChainTimeAfter(at, lastAt)))) ||
      (value.created_ledger != null && (seq === null || seq > through)) ||
      (value.created_by != null && !account(value.created_by))) return { createdAt: null, createdLedger: null };
  return { createdAt: time(at) ? at : at === undefined ? undefined : null, createdLedger: seq,
    createdBy: account(value.created_by) ? value.created_by : undefined };
}

function readTerminal(value: unknown, id: string): ClaimableTerminal | null {
  if (!hasClaimableBalanceIdentity(value, id) || (value.state !== "claimed" && value.state !== "clawed_back")) return null;
  const { state, operation_id, removed_at, removed_by, transaction_hash, last_known, snapshot } = value;
  const toid = operation(operation_id), seq = ledger(value.removed_ledger);
  if (!toid || seq !== toid.ledger || !time(removed_at) || !account(removed_by) || !isTransactionHash(transaction_hash)) return null;
  if (snapshot != null && (!isObject(snapshot) || (ledger(snapshot.through_ledger) ?? 0) < seq)) return null;
  if (last_known != null && (!isObject(last_known) ||
      (last_known.asset != null && !asset(last_known.asset)) ||
      (last_known.amount != null && !isClassicLedgerAmount(last_known.amount)))) return null;
  const previous = isObject(last_known) ? last_known : {};
  return {
    id, state, ...creation(value, seq, removed_at),
    removal: { id: toid.id, ledger: seq, at: removed_at, actor: removed_by, transaction: transaction_hash, type: terminalTypes[state] },
    lastKnown: {
      asset: asset(previous.asset) ? previous.asset : undefined,
      amount: isClassicLedgerAmount(previous.amount) ? previous.amount : undefined,
    },
  };
}

export function isClaimableTerminalRecord(value: unknown, id: string): boolean {
  return readTerminal(value, id) !== null;
}

export function parseClaimableLifecycleDetail(value: unknown, id: string): ClaimableLifecycleDetail {
  const terminal = readTerminal(value, id);
  if (terminal) return terminal;
  if (hasClaimableBalanceIdentity(value, id) && (value.state == null || value.state === "open") && isClaimableDetailRecord(value, id))
    return { state: "open", balance: value, ...creation(value, value.last_modified_ledger, value.last_modified_time) };
  throw Error("The source did not return a valid record for this claimable balance. Please try again.");
}

export function claimableHistoryPath(id: string, cursor?: string): string {
  return `/claimable_balances/${id}/operations?limit=${PAGE_SIZE}&order=asc${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`;
}

export interface ClaimableHistoryRequest { id: string; cursor: string | null }

export function claimableHistoryRequest(url: URL): ClaimableHistoryRequest | null {
  if (url.origin !== ORION_ORIGIN || url.hash || url.username || url.password) return null;
  const match = /^\/claimable_balances\/([^/]+)\/operations$/.exec(url.pathname);
  const id = claimableBalanceHex(match?.[1]);
  const args = url.searchParams, cursor = args.has("cursor") ? args.get("cursor") || null : null;
  if (!id || args.size !== (args.has("cursor") ? 3 : 2) || args.get("limit") !== String(PAGE_SIZE) || args.get("order") !== "asc" ||
      (cursor !== null && !operation(cursor))) return null;
  return { id, cursor };
}

export interface ClaimableHistoryPage {
  events: ClaimableLifecycleEvent[];
  next: string | null;
  coverage: "partial" | "observed";
}

const historyError = () => Error("The source returned inconsistent claimable balance history. Please try again.");

function historyLink(value: unknown, request: ClaimableHistoryRequest): string | null {
  if (!isObject(value) || typeof value.href !== "string") throw historyError();
  const path = new URL(claimableHistoryPath(request.id, request.cursor ?? undefined), ORION_ORIGIN);
  let linked: ClaimableHistoryRequest | null;
  try { linked = claimableHistoryRequest(new URL(value.href, path)); }
  catch { throw historyError(); }
  if (!linked || linked.id !== request.id) throw historyError();
  return linked.cursor;
}

export function parseClaimableHistoryPage(value: unknown, request: ClaimableHistoryRequest): ClaimableHistoryPage {
  if (!isObject(value) || !isObject(value._embedded) || !Array.isArray(value._embedded.records) ||
      value._embedded.records.length > PAGE_SIZE || (value.has_more != null && typeof value.has_more !== "boolean") ||
      (value._links != null && !isObject(value._links)) || (value.coverage != null && !isObject(value.coverage))) throw historyError();
  const links = isObject(value._links) ? value._links : {};
  const scopedSelf = links.self != null;
  if (scopedSelf && historyLink(links.self, request) !== request.cursor) throw historyError();
  let previous = request.cursor === null ? BigInt(0) : BigInt(request.cursor);
  let lastAt: string | null = null;
  let tail: string | null = null;
  const events: ClaimableLifecycleEvent[] = [];

  for (const raw of value._embedded.records) {
    if (!isObject(raw)) throw historyError();
    const { type, paging_token, created_at, source_account, transaction_hash } = raw;
    const toid = operation(raw.id), token = operation(paging_token);
    if (!toid || !token || token.id !== toid.id || BigInt(toid.id) <= previous ||
        (raw.ledger != null && ledger(raw.ledger) !== toid.ledger) ||
        raw.transaction_successful !== true || !time(created_at) ||
        !account(source_account) || !isTransactionHash(transaction_hash) ||
        (lastAt !== null && recordedChainTimeAfter(lastAt, created_at))) throw historyError();
    const references = [raw.balance_id, raw.claimable_balance_id].filter(ref => ref != null);
    if (references.some(ref => claimableBalanceHex(ref) !== request.id) ||
        (!references.length && (type !== "create_claimable_balance" || !scopedSelf))) throw historyError();
    const event = { id: toid.id, ledger: toid.ledger, at: created_at, actor: source_account, transaction: transaction_hash };
    if (type === "create_claimable_balance") {
      if (!asset(raw.asset) || !isClassicLedgerAmount(raw.amount) || (raw.sponsor != null && !account(raw.sponsor))) throw historyError();
      events.push({ ...event, type, asset: raw.asset, amount: raw.amount, sponsor: raw.sponsor === null ? undefined : raw.sponsor });
    } else if (type === "claim_claimable_balance") {
      if (!account(raw.claimant) || raw.claimant !== source_account) throw historyError();
      events.push({ ...event, type });
    } else if (type === "clawback_claimable_balance" || type === "revoke_sponsorship") {
      events.push({ ...event, type });
    } else throw historyError();
    previous = BigInt(toid.id);
    lastAt = created_at;
    tail = typeof paging_token === "string" ? paging_token : null;
  }

  const nextCursor = links.next == null ? null : historyLink(links.next, request);
  if ((links.next != null && nextCursor !== (tail ?? request.cursor)) || (!events.length && value.has_more === true)) throw historyError();
  // Horizon may return an empty terminal page with its own cursor as next.
  const next = tail !== null && value.has_more !== false &&
    (nextCursor !== null || value.has_more === true || events.length === PAGE_SIZE) ? claimableHistoryPath(request.id, tail) : null;
  const coverage = isObject(value.coverage) ? value.coverage : undefined;
  return { events, next,
    coverage: reportsPartialArchiveCoverage(coverage) || coverage?.status === "partial" ? "partial" : "observed" };
}

/** Cross-check independently published facts before applying a history page to the detail. */
export function validateClaimableHistory(events: readonly ClaimableLifecycleEvent[], detail: ClaimableLifecycleDetail): void {
  const known = detail.state === "open" ? detail.balance : detail.lastKnown;
  let prior: ClaimableLifecycleEvent | undefined;
  let hasRemoval = false;
  for (const event of events) {
    if (hasRemoval || (prior && (BigInt(event.id) <= BigInt(prior.id) || recordedChainTimeAfter(prior.at, event.at)))) throw historyError();
    if (event.type === "create_claimable_balance") {
      if (prior || (detail.createdAt && !sameRecordedChainTime(event.at, detail.createdAt)) ||
          (detail.createdLedger !== null && event.ledger !== detail.createdLedger) ||
          (detail.createdBy && event.actor !== detail.createdBy) || (known.asset && event.asset !== known.asset) ||
          (known.amount && parseUnsignedStellarAmount(event.amount) !== parseUnsignedStellarAmount(known.amount))) throw historyError();
    }
    hasRemoval = event.type === "claim_claimable_balance" || event.type === "clawback_claimable_balance";
    if (detail.state !== "open" && (BigInt(event.id) > BigInt(detail.removal.id) ||
        (hasRemoval !== (event.id === detail.removal.id)) || (hasRemoval &&
          (event.type !== detail.removal.type || !sameRecordedChainTime(event.at, detail.removal.at) ||
           event.actor !== detail.removal.actor || event.transaction.toLowerCase() !== detail.removal.transaction.toLowerCase())))) throw historyError();
    prior = event;
  }
}
