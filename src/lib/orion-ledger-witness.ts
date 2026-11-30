import { hash, xdr } from "@stellar/stellar-sdk/base";
import { effectIdentity } from "./effects";
import { readCloseValue } from "./ledger-close-value";
import { isLedgerCloseRecord, reportedLedgerTimeAgrees } from "./ledger-detail-read";
import { isLedgerSequence, parseLedgerSequence } from "./ledger-sequence";
import { operationParentToken, parseOperationToid, parseTransactionToid } from "./operation-toid";
import { EXPLORER_NETWORK, ORION_ORIGIN } from "./orion-origin.mjs";
import { recordedChainTime } from "./recorded-chain-time";
import { createSingleFlight } from "./request-control";

const MAX_LEDGER_WINDOW = 200;
const RPC_BATCH_SIZE = 20;
const RPC_PARALLELISM = 3;
const MAX_PENDING_RPC = 9;
const MAX_HELD_LEDGERS = 400;
const MAX_HELD_MEMBERSHIPS = 12;
const NETWORK_LEASE_MS = 15_000;
const digest = /^[a-f0-9]{64}$/i;

type Member = { hash: string; innerHash?: string; operationCount: number };
type Witness = { hash: string; previousHash: string; closeMs: number; headerXdr: string; members?: Member[] };
type Scope = { kind: "detail"; sequence: number } | { kind: "children"; sequence: number; collection: string } |
  { kind: "page"; cutoff?: string };
type Verdict = "verified" | "conflict" | "unverified";

type EpochLease = {
  networkUntil: number;
  witnesses: Map<number, Witness>;
  rpc: ReturnType<typeof createSingleFlight>;
};

type ReadJson = (url: string, options: RequestInit) => Promise<unknown>;

const object = (value: unknown) => value && typeof value === "object" && !Array.isArray(value)
  ? value as Record<string, unknown> : undefined;

export function ledgerWitnessScope(path: string[], url: URL): Scope | null {
  if (path[0] !== "ledgers") return null;
  if (path.length === 1) return { kind: "page", cutoff: url.searchParams.get("closed_at_lte") ?? undefined };
  const sequence = parseLedgerSequence(path[1]);
  if (sequence === null) return null;
  return path.length === 2 ? { kind: "detail", sequence }
    : { kind: "children", sequence, collection: path[2] };
}

const hex = (value: Uint8Array) => Buffer.from(value).toString("hex");

function resultMembers(metadataXdr: unknown, header: xdr.LedgerHeader, headerHash: string): Member[] | null {
  if (typeof metadataXdr !== "string") return null;
  const meta = xdr.LedgerCloseMeta.fromXDR(metadataXdr, "base64").value;
  if (hex(meta.ledgerHeader.hash.value) !== headerHash ||
      hex(hash(meta.ledgerHeader.header.toXDR())) !== headerHash) return null;
  const results = meta.txProcessing.map(processing => processing.result);
  if (hex(hash(new xdr.TransactionResultSet({ results }).toXDR())) !== hex(header.txSetResultHash.value)) return null;
  return results.map(pair => {
    const result = pair.result.result;
    const inner = "innerResultPair" in result ? result.innerResultPair : undefined;
    const applied = inner?.result.result ?? result;
    return { hash: hex(pair.transactionHash.value), innerHash: inner && hex(inner.transactionHash.value),
      operationCount: "results" in applied ? applied.results.length : 0 };
  });
}

function parseWitness(row: Record<string, unknown>, withMembers: boolean): Witness | null {
  const { sequence, hash: digestHex, ledgerCloseTime, headerXdr } = row;
  if (!isLedgerSequence(sequence) || typeof digestHex !== "string" || !digest.test(digestHex) ||
      typeof ledgerCloseTime !== "string" || !/^\d{1,12}$/.test(ledgerCloseTime) ||
      typeof headerXdr !== "string" || headerXdr.length > 4096) return null;
  try {
    const entry = xdr.LedgerHeaderHistoryEntry.fromXDR(headerXdr, "base64");
    const header = entry.header;
    const computed = hex(hash(header.toXDR()));
    if (header.ledgerSeq !== sequence || computed !== digestHex.toLowerCase() ||
        computed !== hex(entry.hash.value) ||
        header.scpValue.closeTime !== BigInt(ledgerCloseTime)) return null;
    const canonical = header.toXDR("base64");
    const close = readCloseValue(canonical);
    if (!close || !Number.isSafeInteger(close.closeMs) || Math.floor(close.closeMs / 1000) !== Number(ledgerCloseTime)) return null;
    const members = withMembers ? resultMembers(row.metadataXdr, header, computed) : undefined;
    if (members === null) return null;
    return { hash: computed, previousHash: hex(header.previousLedgerHash.value),
      closeMs: close.closeMs, headerXdr: canonical, members };
  } catch {
    return null;
  }
}

function ledgerAgrees(value: unknown, sequence: number, witness: Witness) {
  const row = object(value);
  return !!row && isLedgerCloseRecord(row, sequence) && typeof row.hash === "string" &&
    row.hash.toLowerCase() === witness.hash && reportedLedgerTimeAgrees(row.closed_at, witness.closeMs) &&
    (row.closed_at_ms === undefined || row.closed_at_ms === witness.closeMs) &&
    (row.prev_hash === undefined || (typeof row.prev_hash === "string" && row.prev_hash.toLowerCase() === witness.previousHash)) &&
    (row.header_xdr == null || row.header_xdr === witness.headerXdr);
}

function transactionIndex(token: string) {
  return Number((BigInt(token) >> BigInt(12)) & BigInt(0xfffff)) - 1;
}

function childAgrees(child: Record<string, unknown>, kind: string, sequence: number, witness: Witness) {
  const timestamp = recordedChainTime.safeParse(child.created_at);
  if (!timestamp.success || !reportedLedgerTimeAgrees(timestamp.data, witness.closeMs) ||
      (child.ledger !== undefined && child.ledger !== sequence) ||
      (child.ledger_sequence !== undefined && child.ledger_sequence !== sequence)) return false;

  if (kind === "transactions") {
    const toid = parseTransactionToid(child.paging_token);
    const member = toid && toid.ledger === sequence ? witness.members?.[transactionIndex(toid.id)] : undefined;
    return !!member && typeof child.hash === "string" && child.hash.toLowerCase() === member.hash &&
      (child.id === undefined || (typeof child.id === "string" && child.id.toLowerCase() === member.hash));
  }
  if (typeof child.id !== "string") return false;
  const effect = kind === "effects" ? effectIdentity(child.id) : null;
  if (kind === "effects" && !effect) return false;
  const op = parseOperationToid(effect?.operation ?? child.id);
  const parent = op?.ledger === sequence ? operationParentToken(op) : null;
  const member = parent && witness.members?.[transactionIndex(parent)];
  if (!member || !op || op.position > member.operationCount) return false;
  if (effect) {
    if (child.id !== effect.id || child.paging_token !== effect.cursor) return false;
    const link = object(object(child._links)?.operation)?.href;
    if (link === undefined) return true;
    if (typeof link !== "string") return false;
    const target = new URL(link, ORION_ORIGIN);
    return target.origin === ORION_ORIGIN && target.pathname === `/operations/${op.id}`;
  }
  if (child.paging_token !== undefined &&
      (typeof child.paging_token !== "string" || parseOperationToid(child.paging_token)?.id !== op.id)) return false;
  const txHash = typeof child.transaction_hash === "string" ? child.transaction_hash.toLowerCase() : undefined;
  return txHash !== undefined && (txHash === member.hash || txHash === member.innerHash);
}

function rowsOf(value: unknown): unknown[] | null {
  const rows = object(object(value)?._embedded)?.records;
  return Array.isArray(rows) ? rows : null;
}

/** Cross-check the sandbox ledger REST data against that deployment's retained RPC chain. */
export function createOrionLedgerWitness(readJson: ReadJson, now: () => number) {
  const leases = new WeakMap<AbortSignal, EpochLease>();
  let pending = 0;

  const rpc = async (method: "getNetwork" | "getLedgers", signal: AbortSignal, params?: unknown) => {
    if (pending >= MAX_PENDING_RPC) return undefined;
    pending++;
    try {
      const envelope = object(await readJson(ORION_ORIGIN + "/rpc", {
        method: "POST", signal, cache: "no-store", redirect: "error",
        headers: { accept: "application/json", "content-type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, ...(params === undefined ? {} : { params }) }),
      }));
      return envelope?.jsonrpc === "2.0" && envelope.id === 1 && envelope.error == null
        ? object(envelope.result) : undefined;
    } finally {
      pending--;
    }
  };

  async function verifyNetwork(lease: EpochLease, signal: AbortSignal): Promise<Verdict> {
    if (lease.networkUntil > now()) return "verified";
    return lease.rpc("network", async () => {
      const result = await rpc("getNetwork", signal);
      const passphrase = result?.passphrase;
      if (typeof passphrase !== "string") return "unverified";
      if (passphrase !== EXPLORER_NETWORK.networkPassphrase) return "conflict";
      if (signal.aborted) return "unverified";
      lease.networkUntil = now() + NETWORK_LEASE_MS;
      return "verified";
    });
  }

  async function verifyRange(lease: EpochLease, first: number, last: number, signal: AbortSignal, withMembers = false) {
    return lease.rpc(`${first}:${last}:${withMembers}`, async () => {
      const result = await rpc("getLedgers", signal, { startLedger: first, pagination: { limit: last - first + 1 } });
      const ledgers = result?.ledgers;
      if (!Array.isArray(ledgers) || ledgers.length > last - first + 1 || signal.aborted) return;
      const verified = new Map<number, Witness>();
      let previousSequence = first - 1;
      for (const value of ledgers) {
        const row = object(value);
        if (!row || !isLedgerSequence(row.sequence) || row.sequence <= previousSequence || row.sequence > last) return;
        const witness = parseWitness(row, withMembers);
        if (!witness) return;
        const previous = lease.witnesses.get(row.sequence);
        if (previous && previous.hash !== witness.hash) return;
        verified.set(row.sequence, previous?.members ? previous : witness);
        previousSequence = row.sequence;
      }
      for (const [sequence, witness] of verified) {
        lease.witnesses.set(sequence, witness);
        while (lease.witnesses.size > MAX_HELD_LEDGERS) {
          const oldest = lease.witnesses.keys().next().value!;
          lease.witnesses.delete(oldest);
        }
      }
      if (withMembers) {
        const members = [...lease.witnesses.values()].filter(witness => witness.members !== undefined);
        for (const witness of members.slice(0, Math.max(0, members.length - MAX_HELD_MEMBERSHIPS))) {
          witness.members = undefined;
        }
      }
      return isLedgerSequence(result?.latestLedger) ? result.latestLedger : undefined;
    });
  }

  return async function verify(scope: Scope, source: unknown, epoch: AbortSignal, signal: AbortSignal): Promise<Verdict> {
    let lease = leases.get(epoch);
    if (!lease) {
      lease = { networkUntil: 0, witnesses: new Map(), rpc: createSingleFlight() };
      leases.set(epoch, lease);
    }
    try {
      let records: unknown[];
      const children = scope.kind === "children" ? rowsOf(source) : null;
      if (scope.kind === "children") {
        if (!children || children.length > MAX_LEDGER_WINDOW ||
            !["transactions", "operations", "payments", "effects"].includes(scope.collection)) return "unverified";
        const parent = await readJson(ORION_ORIGIN + "/ledgers/" + scope.sequence, {
          signal, cache: "no-store", redirect: "error", headers: { accept: "application/json" },
        });
        if (object(parent)?.sequence !== scope.sequence) return "unverified";
        records = [parent];
      } else if (scope.kind === "detail") {
        if (object(source)?.sequence !== scope.sequence) return "unverified";
        records = [source];
      } else {
        const page = rowsOf(source);
        if (!page || (scope.cutoff !== undefined && page.length !== 1)) return "unverified";
        if (!page.length) return object(object(source)?.coverage)?.complete === true ? "unverified" : "verified";
        records = page;
      }

      if (records.length > MAX_LEDGER_WINDOW) return "unverified";
      const bySequence = new Map<number, unknown>();
      for (const row of records) {
        const sequence = object(row)?.sequence;
        if (!isLedgerSequence(sequence) || bySequence.has(sequence)) return "unverified";
        bySequence.set(sequence, row);
      }
      const sequences = [...bySequence.keys()].sort((a, b) => a - b);
      if (sequences.at(-1)! - sequences[0] >= MAX_LEDGER_WINDOW) return "unverified";

      const identity = await verifyNetwork(lease, signal);
      if (identity !== "verified") return identity;
      const withMembers = !!children?.length;
      const missing = sequences.filter(sequence => withMembers
        ? !lease.witnesses.get(sequence)?.members : !lease.witnesses.has(sequence));
      for (let offset = 0; offset < missing.length;) {
        const batch: Promise<number | undefined>[] = [];
        while (offset < missing.length && batch.length < RPC_PARALLELISM) {
          const first = missing[offset++];
          let last = first;
          while (offset < missing.length && missing[offset] - first < RPC_BATCH_SIZE) last = missing[offset++];
          batch.push(verifyRange(lease, first, last, signal, withMembers));
        }
        await Promise.all(batch);
      }

      if (signal.aborted) return "unverified";
      for (const [sequence, row] of bySequence) {
        const witness = lease.witnesses.get(sequence);
        if (!witness) return "unverified";
        if (!ledgerAgrees(row, sequence, witness)) return "conflict";
        if (scope.kind === "page" && scope.cutoff !== undefined) {
          const cutoff = recordedChainTime.safeParse(scope.cutoff);
          if (!cutoff.success) return "unverified";
          const time = Date.parse(cutoff.data);
          const network = object(source)?.network;
          if (witness.closeMs > time || (network !== undefined && network !== EXPLORER_NETWORK.id)) return "conflict";
          const tip = !lease.witnesses.has(sequence + 1) && isLedgerSequence(sequence + 1)
            ? await verifyRange(lease, sequence, sequence + 1, signal) : undefined;
          const next = lease.witnesses.get(sequence + 1);
          if (next && (next.previousHash !== witness.hash || next.closeMs <= time)) return "conflict";
          if (!next && tip !== sequence) return "unverified";
        }
        if (scope.kind === "children" && withMembers) {
          if (!witness.members) return "unverified";
          for (const value of children!) {
            const child = object(value);
            if (!child || !childAgrees(child, scope.collection, sequence, witness)) return "conflict";
          }
        }
      }
      return "verified";
    } catch {
      return "unverified";
    }
  };
}
