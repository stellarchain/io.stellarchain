import type { xdr } from "@stellar/stellar-sdk/base";
import { StrKey } from "./strkey";
import { z } from "zod";
import { isContractSha256 } from "./contract-detail";
import { isLedgerSequence, parseCanonicalLedgerSequence } from "./ledger-sequence";
import { parseTransactionToid } from "./operation-toid";
import { EXPLORER_NETWORK, ORION_ORIGIN } from "./orion-origin.mjs";
import { recordedChainTime } from "./recorded-chain-time";
import { decodeSorobanExecution, type StorageChange } from "./soroban-execution";
import { decodeTransactionMetaDetails } from "./transaction-detail-model";
import { parseTransactionDetail } from "./transaction-detail-read";
import { decodeTransactionOutcome } from "./transaction-xdr";

const MATCH_LIMIT = 12;
const MATCH_FIELDS = "contract_id,id,paging_token,wasm_hash,executable_type,archived";
const artifactNetwork = EXPLORER_NETWORK.id === "mainnet" ? "pubnet" : EXPLORER_NETWORK.id;
const contractId = z.string().refine(StrKey.isValidContract);
const artifactMatchPage = z.object({
  definition_version: z.literal("contract-analytics-v1"),
  network: z.literal(artifactNetwork),
  has_more: z.boolean(),
  snapshot: z.object({ id: z.string().min(1).max(150), through_ledger: z.string().max(10), closed_at: recordedChainTime.max(40) }),
  _links: z.object({ self: z.object({ href: z.string().max(2048) }) }),
  _embedded: z.object({ records: z.array(z.object({
    contract_id: contractId, id: contractId, paging_token: contractId,
    wasm_hash: z.string().refine(isContractSha256), executable_type: z.literal("wasm"), archived: z.boolean(),
  })).max(MATCH_LIMIT) }),
});

/** Query the bounded current catalog with a locally or historically witnessed SHA-256. */
export function contractArtifactMatchesPath(hash: string): string {
  if (!isContractSha256(hash)) throw new Error("Enter an exact WASM SHA-256.");
  return "/contracts?" + new URLSearchParams({ wasm_hash: hash, limit: String(MATCH_LIMIT), order: "asc", fields: MATCH_FIELDS });
}

export function parseContractArtifactMatches(value: unknown, hash: string) {
  const invalid = () => new Error("Orion did not return valid evidence for matching WASM deployments.");
  const parsed = artifactMatchPage.safeParse(value);
  if (!isContractSha256(hash) || !parsed.success) throw invalid();
  const { snapshot, _links, _embedded, has_more: hasMore } = parsed.data;
  const ledger = parseCanonicalLedgerSequence(snapshot.through_ledger);
  let href: URL;
  try { href = new URL(_links.self.href); } catch { throw invalid(); }
  const cursors = href.searchParams.getAll("cursor");
  if (ledger === null || href.origin !== ORION_ORIGIN || href.pathname !== "/contracts" ||
      href.hash || href.username || href.password || cursors.length !== 1 || cursors[0] !== "") throw invalid();
  href.searchParams.delete("cursor");
  href.searchParams.sort();
  const expected = new URL(contractArtifactMatchesPath(hash), ORION_ORIGIN);
  expected.searchParams.sort();
  if (href.search !== expected.search) throw invalid();

  const ids = new Set<string>();
  const records = _embedded.records;
  if (hasMore && !records.length) throw invalid();
  for (const row of records) {
    if (row.wasm_hash !== hash || row.contract_id !== row.id || row.contract_id !== row.paging_token || ids.has(row.contract_id)) throw invalid();
    ids.add(row.contract_id);
  }
  // Provider totals describe its catalog and can exceed the exact-filter matches.
  return { ledger, closedAt: snapshot.closed_at, hasMore, matches: records.map(row => ({ id: row.contract_id, archived: row.archived })) };
}

type RecordedExecutable = string;
type ExecutableChange = Pick<StorageChange, "phase" | "operation"> & {
  action: "created" | "replaced" | "restored" | "removed" | "unpaired";
  before: RecordedExecutable | null | undefined;
  after: RecordedExecutable | null | undefined;
};

function executable(entry: StorageChange["before"]): ExecutableChange["before"] {
  if (entry == null) return entry;
  const data = entry.data;
  if (data.type !== "contractData" || data.contractData.val.type !== "scvContractInstance") return undefined;
  const value = data.contractData.val.instance.executable;
  if (value.type === "contractExecutableStellarAsset") return "stellar_asset";
  if (value.type === "contractExecutableExternalRef") return "external_reference";
  return value.wasmHash.toString();
}

function belongsToContract(key: xdr.LedgerKey, contract: string): boolean {
  if (key.type !== "contractData") return false;
  const { contract: address, key: field, durability } = key.contractData;
  return address.type === "scAddressTypeContract" && field.type === "scvLedgerKeyContractInstance" && durability.name === "persistent" &&
    StrKey.encodeContract(address.contractId.toXdrObject()) === contract;
}

/** Show a point observation from one transaction, with its explicit before and after witnesses. */
export function readContractExecutableEvidence(value: unknown, hash: string, contract: string) {
  const tx = parseTransactionDetail(value, hash);
  const toid = parseTransactionToid(tx.paging_token);
  if (!StrKey.isValidContract(contract) || !isLedgerSequence(tx.ledger) || !toid || tx.ledger !== toid.ledger ||
      !recordedChainTime.safeParse(tx.created_at).success) {
    throw new Error("The transaction does not identify a recorded ledger position.");
  }
  const position = { hash: tx.hash, ledger: tx.ledger, closedAt: tx.created_at };
  const changes: ExecutableChange[] = [];
  if (!tx.successful) return { ...position, status: "failed" as const, changes };
  const outcome = decodeTransactionOutcome(tx.result_xdr);
  const metadata = decodeTransactionMetaDetails(tx.result_meta_xdr);
  const observed = outcome.operations.length === tx.operation_count && metadata?.operationCount === tx.operation_count
    ? decodeSorobanExecution(metadata.executionMeta, true) : null;
  if (!observed) return { ...position, status: "unavailable" as const, changes };

  for (const { key, action, operation, phase, before: previous, after: current } of observed.changes) {
    if (!belongsToContract(key, contract)) continue;
    const before = previous && previous.lastModifiedLedgerSeq > tx.ledger ? undefined : executable(previous);
    const after = current && (current.lastModifiedLedgerSeq > tx.ledger ||
      (action !== "restored" && current.lastModifiedLedgerSeq !== tx.ledger)) ? undefined : executable(current);
    if (action === "updated" && before !== undefined && before === after && before !== "external_reference") continue;
    const kind = action !== "updated" ? action : before != null && after != null && before !== after &&
      before !== "external_reference" && after !== "external_reference" ? "replaced" : "unpaired";
    changes.push({ action: kind, operation, phase, before, after });
  }
  return { ...position, status: "observed" as const, changes };
}
