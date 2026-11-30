import { StrKey } from "@stellar/stellar-sdk/base";
import { z } from "zod";
import type { ContractCall } from "./contract-detail";
import { parseCanonicalLedgerSequence } from "./ledger-sequence";
import { recordedChainTime, recordedChainTimeAfter, sameRecordedChainTime } from "./recorded-chain-time";
import { isTransactionHash } from "./transaction-identity";

const SAMPLE_SIZE = 3;
const MAX_FRAMES = 512;
const MAX_DEPTH = 32;

const traceSchema = z.object({
  definition_version: z.literal("1"),
  network: z.literal("public"),
  transaction_hash: z.string().refine(isTransactionHash),
  ledger: z.string(),
  created_at: recordedChainTime,
  successful: z.boolean(),
  coverage: z.object({
    complete: z.literal(true),
    source: z.literal("transaction_meta_diagnostic_events"),
    status: z.literal("measured"),
  }),
  snapshot: z.object({ id: z.string(), through_ledger: z.string(), closed_at: recordedChainTime }),
  root: z.unknown(),
});

const frameSchema = z.object({
  contract_id: z.string().refine(StrKey.isValidContract),
  function: z.string().regex(/^[A-Za-z0-9_]{1,32}$/),
  depth: z.number().int().min(0).max(MAX_DEPTH),
  success: z.boolean(),
  children: z.array(z.unknown()).max(MAX_FRAMES),
});

type TraceFrame = {
  contract: string;
  functionName: string;
  path: string;
  order: number;
  parent: string | null;
};

type InvocationTrace = {
  hash: string;
  ledger: number;
  time: string;
  successful: boolean;
  frames: TraceFrame[];
};

type EdgeEvidence = { hash: string; ledger: number; path: string; order: number };

export type ContractRelation = {
  peer: string;
  direction: "in" | "out" | "self";
  calls: number;
  evidence: EdgeEvidence[];
};

export function transactionInvocationTracePath(hash: string) {
  if (!isTransactionHash(hash)) throw Error("Invalid transaction hash.");
  return `/transactions/${hash.toLowerCase()}/invocations`;
}

/** Only nested, measured diagnostic execution traces can supply edges. */
export function parseTransactionInvocationTrace(value: unknown, hash: string): InvocationTrace {
  const error = () => Error("The recorded invocation trace could not be verified.");
  const parsed = traceSchema.safeParse(value);
  if (!parsed.success) throw error();
  const trace = parsed.data;
  const ledger = parseCanonicalLedgerSequence(trace.ledger);
  const through = parseCanonicalLedgerSequence(trace.snapshot.through_ledger);
  if (ledger === null || trace.transaction_hash.toLowerCase() !== hash.toLowerCase() ||
      through === null || through < ledger || trace.snapshot.id !== trace.snapshot.through_ledger ||
      recordedChainTimeAfter(trace.created_at, trace.snapshot.closed_at)) throw error();

  const frames: TraceFrame[] = [];
  const visit = (raw: unknown, depth: number, path: string, parent: string | null) => {
    const result = frameSchema.safeParse(raw);
    if (!result.success || result.data.depth !== depth || frames.length >= MAX_FRAMES) throw error();
    const frame = result.data;
    frames.push({ contract: frame.contract_id, functionName: frame.function, path, order: frames.length + 1, parent });
    frame.children.forEach((child, index) => visit(child, depth + 1, `${path}.${index + 1}`, frame.contract_id));
  };
  visit(trace.root, 0, "1", null);
  return { hash: hash.toLowerCase(), ledger, time: trace.created_at, successful: trace.successful, frames };
}

export function contractRelationSample(id: string, calls: readonly ContractCall[]) {
  const sample = new Map<string, ContractCall>();
  for (const call of calls) {
    if (call.contract_id !== id || !isTransactionHash(call.transaction_hash)) continue;
    const hash = call.transaction_hash.toLowerCase();
    if (!sample.has(hash)) sample.set(hash, call);
    if (sample.size === SAMPLE_SIZE) break;
  }
  return [...sample.values()];
}

export function traceMatchesContractCall(trace: InvocationTrace, call: ContractCall) {
  return trace.hash === call.transaction_hash.toLowerCase() && trace.ledger === call.ledger_sequence &&
    sameRecordedChainTime(trace.time, call.closed_at) &&
    (call.successful === undefined || trace.successful === call.successful) &&
    trace.frames.some(frame => frame.contract === call.contract_id && frame.functionName === call.function_name);
}

export function contractRelations(id: string, sample: readonly ContractCall[], traces: readonly InvocationTrace[]) {
  const byHash = new Map(traces.map(trace => [trace.hash, trace]));
  const edges = new Map<string, ContractRelation>();
  let verified = 0;
  for (const call of sample) {
    const trace = byHash.get(call.transaction_hash.toLowerCase());
    if (!trace || call.contract_id !== id || !traceMatchesContractCall(trace, call)) continue;
    verified++;
    for (const frame of trace.frames) {
      if (!frame.parent || (frame.parent !== id && frame.contract !== id)) continue;
      const direction = frame.parent === id ? (frame.contract === id ? "self" : "out") : "in";
      const peer = direction === "in" ? frame.parent : frame.contract;
      const key = `${direction}:${peer}`;
      const edge = edges.get(key) ?? { peer, direction, calls: 0, evidence: [] };
      edge.calls++;
      edge.evidence.push({ hash: trace.hash, ledger: trace.ledger, path: frame.path, order: frame.order });
      edges.set(key, edge);
    }
  }
  return {
    verified,
    edges: [...edges.values()].sort((a, b) => b.calls - a.calls || a.peer.localeCompare(b.peer) || a.direction.localeCompare(b.direction)),
  };
}
