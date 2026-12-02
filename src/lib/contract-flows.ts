import { StrKey } from "@stellar/stellar-sdk/base";
import { z } from "zod";
import { assetContractId } from "./contract-token";
import { isLedgerSequence, parseCanonicalLedgerSequence } from "./ledger-sequence";
import { EXPLORER_NETWORK, ORION_ORIGIN } from "./orion-origin.mjs";
import { operationParentToken, parseOperationToid, parseTransactionToid } from "./operation-toid";
import { recordedChainTime, recordedChainTimeAfter, recordedUtcDay, sameRecordedChainTime } from "./recorded-chain-time";
import { decodeMuxedContract, isCanonicalClassicAssetId } from "./stellar-model";
import { isTransactionHash } from "./transaction-identity";
import { dayOffset, validDay } from "./utc-day";

const DAYS = 14;
const LIMIT = 8;
const flowScope = z.enum(["both", "participant", "caused"]);
export type ContractFlowScope = z.infer<typeof flowScope>;
type ContractFlowRequest = { id: string; from: string; to: string; scope: ContractFlowScope };
const networkSchema = EXPLORER_NETWORK.id === "mainnet"
  ? z.enum(["pubnet", "public"])
  : z.literal(EXPLORER_NETWORK.id);
const midnight = (day: string) => day + "T00:00:00Z";

export function contractFlowPath(id: string, scope: ContractFlowScope, now: number): string | null {
  if (!StrKey.isValidContract(id) || !Number.isFinite(now) || now <= 0) return null;
  const to = new Date(now).toISOString().slice(0, 10);
  const params = new URLSearchParams({ from: dayOffset(to, 1 - DAYS), to, granularity: "1d", scope, order: "desc", limit: String(LIMIT) });
  return `/contracts/${id}/flows?${params}`;
}

export function contractFlowRequest(url: URL): ContractFlowRequest | null {
  const id = /^\/contracts\/([^/]+)\/flows$/.exec(url.pathname)?.[1];
  if (!id || !StrKey.isValidContract(id) || url.origin !== ORION_ORIGIN || url.username || url.password || url.hash) return null;
  const p = url.searchParams, from = p.get("from"), to = p.get("to"), scope = flowScope.safeParse(p.get("scope"));
  if (p.size !== 6 || p.get("granularity") !== "1d" || p.get("order") !== "desc" || p.get("limit") !== String(LIMIT) ||
      !from || !validDay(from) || !to || !validDay(to) || dayOffset(from, DAYS - 1) !== to || !scope.success) return null;
  return { id, from, to, scope: scope.data };
}

const decimal = z.string().regex(/^\d{1,40}(?:\.\d{1,38})?$/);
const natural = z.number().int().nonnegative().safe();
const ledger = z.number().refine(isLedgerSequence);
const shortText = z.string().min(1).max(160);
const flowId = z.string().regex(/^\d{10}-\d{5}-\d{5}-\d{5}$/);
const address = z.string().refine(value =>
  StrKey.isValidEd25519PublicKey(value) || StrKey.isValidContract(value) ||
  StrKey.isValidMed25519PublicKey(value) || StrKey.isValidMuxedContract(value),
);
const usd = z.object({
  available: z.boolean(),
  price_usd: decimal.nullable(),
  price_timestamp: recordedChainTime.nullable(),
  value_usd: decimal.nullable(),
  provenance: shortText.nullable(),
  reason: shortText.nullable(),
});
const movement = z.object({
  movement_id: flowId,
  event_id: flowId,
  operation_id: z.string().max(19),
  transaction_hash: z.string().refine(isTransactionHash),
  ledger_sequence: ledger,
  closed_at: recordedChainTime,
  canonical_id: z.string().max(80),
  asset_type: shortText,
  token_contract_id: z.string().refine(StrKey.isValidContract),
  decimals: z.number().int().min(0).max(38),
  amount: decimal,
  amount_atomic: z.string().regex(/^\d{1,39}$/),
  from: address,
  to: address,
  direction: z.enum(["inbound", "outbound", "self", "caused_transfer"]),
  is_participant: z.boolean(),
  is_caused_by_contract: z.boolean(),
  execution_status: z.literal("committed"),
  usd_valuation: usd,
});
const bucket = z.object({
  date: z.string(),
  start: recordedChainTime,
  end: recordedChainTime,
  status: z.enum(["measured", "provisional", "unavailable"]),
  complete: z.boolean(),
  movement_count: natural,
  inbound_usd: decimal.nullable(),
  outbound_usd: decimal.nullable(),
  caused_usd: decimal.nullable(),
  usd_complete: z.boolean(),
});
const page = z.object({
  definition_version: z.literal("contract-flows-v1"),
  network: networkSchema,
  contract_id: z.string(),
  scope: flowScope,
  range: z.object({ from: recordedChainTime, to: recordedChainTime, granularity: z.literal("1d") }),
  snapshot: z.object({ id: shortText, through_ledger: z.string(), closed_at: recordedChainTime }),
  coverage: z.object({
    complete: z.boolean(), minimum_ledger: ledger, valid_through: ledger,
    missing_ranges: z.array(z.object({ from_ledger: ledger, to_ledger: ledger })).max(1000),
    observed_at: recordedChainTime, reason: shortText.nullable(), source: shortText, usd_complete: z.boolean(),
  }),
  usd_coverage: z.object({ complete: z.boolean(), priced_movements: natural, unpriced_movements: natural, reason: shortText.nullable() }),
  buckets: z.array(bucket).length(DAYS),
  has_more: z.boolean(),
  next_cursor: z.union([z.literal(""), z.string().regex(/^cflow1:[a-zA-Z0-9_-]{1,1024}$/), z.null()]),
  _embedded: z.object({ records: z.array(movement).max(LIMIT).nullable() }),
});

type ContractFlowMovement = z.infer<typeof movement>;

function matchesMovement(row: ContractFlowMovement, { id, from, to, scope }: ContractFlowRequest) {
  const sender = row.from === id || decodeMuxedContract(row.from)?.contractId === id;
  const recipient = row.to === id || decodeMuxedContract(row.to)?.contractId === id;
  const participant = sender || recipient;
  const direction = sender ? recipient ? "self" : "outbound" : recipient ? "inbound" : "caused_transfer";
  if (row.is_participant !== participant || row.direction !== direction || (!participant && !row.is_caused_by_contract) ||
      (scope === "participant" && !participant) || (scope === "caused" && !row.is_caused_by_contract)) return false;

  const day = recordedUtcDay(row.closed_at);
  const [eventLedger, eventTransaction, eventOperation] = row.event_id.split("-");
  if (!day || day < from || day > to || row.movement_id !== row.event_id || Number(eventLedger) !== row.ledger_sequence) return false;
  const eventParent = (BigInt(row.ledger_sequence) << BigInt(32)) + (BigInt(eventTransaction) << BigInt(12));
  if (eventOperation === "00000") {
    const parent = parseTransactionToid(row.operation_id);
    if (!parent || parent.id !== row.operation_id || BigInt(parent.id) !== eventParent) return false;
  } else {
    const op = parseOperationToid(row.operation_id);
    const parent = op && operationParentToken(op);
    if (!op || op.id !== row.operation_id || Number(eventOperation) !== op.position ||
        !parent || BigInt(parent) !== eventParent) return false;
  }

  const asset = row.canonical_id;
  if (isCanonicalClassicAssetId(asset)) {
    const expectedType = asset === "native" ? "native" : asset.split(":")[0].length <= 4 ? "credit_alphanum4" : "credit_alphanum12";
    if (row.asset_type !== expectedType || row.decimals !== 7 ||
        assetContractId(asset === "native" ? "XLM" : asset) !== row.token_contract_id) return false;
  } else if (asset !== row.token_contract_id && asset !== "contract:" + row.token_contract_id) return false;
  const [whole, fraction = ""] = row.amount.split(".");
  return fraction.length <= row.decimals && BigInt(whole + fraction.padEnd(row.decimals, "0")) === BigInt(row.amount_atomic);
}

/** Verify single-window evidence before keeping either the preview rows or the daily coverage. */
export function parseContractFlows(value: unknown, request: ContractFlowRequest) {
  const error = () => new Error("Orion's contract movements could not be verified. Try again.");
  const parsed = page.safeParse(value);
  if (!parsed.success) throw error();
  const data = parsed.data;
  const { coverage, snapshot, usd_coverage: usdCoverage } = data;
  const through = parseCanonicalLedgerSequence(snapshot.through_ledger);
  if (data.contract_id !== request.id || data.scope !== request.scope ||
      !sameRecordedChainTime(data.range.from, midnight(request.from)) ||
      !sameRecordedChainTime(data.range.to, midnight(dayOffset(request.to, 1))) ||
      through === null || coverage.valid_through !== through || coverage.minimum_ledger > through ||
      !sameRecordedChainTime(coverage.observed_at, snapshot.closed_at) ||
      (coverage.complete && coverage.missing_ranges.length > 0) ||
      coverage.missing_ranges.some(range => range.from_ledger > range.to_ledger || range.to_ledger > through) ||
      coverage.usd_complete !== usdCoverage.complete ||
      usdCoverage.complete !== (usdCoverage.unpriced_movements === 0) ||
      data.has_more !== Boolean(data.next_cursor)) throw error();

  const counts = new Map<string, number>();
  const rawRecords = data._embedded.records ?? [];
  const records: ContractFlowMovement[] = [];
  let previous: string | undefined;
  let priced = 0;
  for (const row of rawRecords) {
    if (!matchesMovement(row, request) || row.ledger_sequence < coverage.minimum_ledger || row.ledger_sequence > through ||
        coverage.missing_ranges.some(range => row.ledger_sequence >= range.from_ledger && row.ledger_sequence <= range.to_ledger) ||
        recordedChainTimeAfter(row.closed_at, snapshot.closed_at) || (previous !== undefined && row.movement_id >= previous)) throw error();
    const value = row.usd_valuation;
    if (value.available) {
      if (!value.price_usd || !value.price_timestamp || !value.value_usd || !value.provenance ||
          recordedChainTimeAfter(value.price_timestamp, snapshot.closed_at)) throw error();
      priced++;
    } else if (value.value_usd !== null) throw error();
    previous = row.movement_id;
    const date = recordedUtcDay(row.closed_at)!;
    counts.set(date, (counts.get(date) ?? 0) + 1);
    // Transaction-level event rows can mirror an operation transfer. Admit
    // them as raw evidence but reserve the movement list for operation IDs.
    if (parseOperationToid(row.operation_id)) records.push(row);
  }

  const matchesCount = (loaded: number, reported: number) => data.has_more ? loaded <= reported : loaded === reported;
  for (const [index, day] of data.buckets.entries()) {
    const expected = dayOffset(request.from, index);
    if (day.date !== expected || !sameRecordedChainTime(day.start, midnight(expected)) ||
        !sameRecordedChainTime(day.end, midnight(dayOffset(expected, 1))) ||
        day.complete !== (day.status === "measured") ||
        !matchesCount(counts.get(day.date) ?? 0, day.movement_count) ||
        (day.status === "unavailable" && [day.inbound_usd, day.outbound_usd, day.caused_usd].some(value => value !== null))) throw error();
  }
  if ((data.has_more && !rawRecords.length) ||
      !matchesCount(priced, usdCoverage.priced_movements) ||
      !matchesCount(rawRecords.length - priced, usdCoverage.unpriced_movements)) throw error();

  return {
    range: data.range, snapshot, coverage, usdCoverage, days: data.buckets, records,
    hasMore: data.has_more, transactionEventCount: rawRecords.length - records.length,
  };
}
