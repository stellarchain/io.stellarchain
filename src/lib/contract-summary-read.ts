import { StrKey } from "@stellar/stellar-sdk/base";
import { isContractSha256, type ContractDetail } from "./contract-detail";
import { isLedgerSequence } from "./ledger-sequence";

type SummaryIdentity = "canonical" | "id-alias";
type RecordFields = Record<string, unknown>;

function object(value: unknown): value is RecordFields {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

const optionalText = (value: unknown) => value == null || typeof value === "string";
const optionalBoolean = (value: unknown) => value == null || typeof value === "boolean";
const optionalCount = (value: unknown) => value == null || typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
// Legacy records can use zero for an unavailable ledger.
const optionalLedger = (value: unknown) => value == null || value === 0 || isLedgerSequence(value);

function optionalRows(value: unknown, valid: (row: RecordFields) => boolean): boolean {
  return value == null || Array.isArray(value) && value.every(row => object(row) && valid(row));
}

export function contractSummaryPath(id: string): string | null {
  return StrKey.isValidContract(id) ? `/contracts/${id}` : null;
}

/** Keep the exact contract address and any supplied row ID as independent witnesses. */
export function contractSummaryIdentity(value: unknown, requested: string): SummaryIdentity | null {
  if (!StrKey.isValidContract(requested) || !object(value) || (value.id != null && value.id !== requested)) return null;
  const cursor = value.paging_token;
  if (typeof cursor === "string" && cursor !== requested && StrKey.isValidContract(cursor)) return null;
  if (value.contract_id === requested) return "canonical";
  return value.contract_id == null && value.id === requested ? "id-alias" : null;
}

/** Admit the optional view collections and scalars consumed by contract displays. */
export function hasContractSummaryShape(value: unknown): boolean {
  return object(value) && (value.wasm_hash == null || value.wasm_hash === "" || isContractSha256(value.wasm_hash)) &&
    optionalCount(value.wasm_size_bytes) && optionalCount(value.storage_entries_count) &&
    optionalLedger(value.created_ledger) && optionalLedger(value.last_modified_ledger) && optionalLedger(value.live_until_ledger) &&
    optionalBoolean(value.archived) && optionalBoolean(value.state_observed) &&
    (value.instance_storage == null || Array.isArray(value.instance_storage) && value.instance_storage.every(object)) &&
    optionalRows(value.functions, fn => typeof fn.name === "string" && optionalText(fn.doc) &&
      optionalText(fn.return_type) && optionalRows(fn.args, arg => optionalText(arg.name) && optionalText(arg.type))) &&
    optionalRows(value.function_mix_24h, row => optionalText(row.function_name) && optionalText(row.fn));
}

export function parseContractSummary(value: unknown, requested: string, { allowIdAlias = false } = {}): ContractDetail {
  const identity = contractSummaryIdentity(value, requested);
  if (identity === null || (identity === "id-alias" && !allowIdAlias))
    throw new Error("Contract identity does not match the requested address.");
  if (!hasContractSummaryShape(value))
    throw new Error("The source did not return a valid summary for this contract. Please try again.");
  const summary = value as ContractDetail;
  return identity === "canonical" ? summary : { ...summary, contract_id: requested };
}
