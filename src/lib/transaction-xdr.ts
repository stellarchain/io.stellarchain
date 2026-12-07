import { scValToNative, xdr } from "@stellar/stellar-sdk/base";

/*
 * What a transaction says in XDR: its arguments as a tree and its result codes. This is the
 * part of reading a transaction that needs the SDK, kept apart from transaction-evidence so
 * that a list of records loads without it.
 */

export interface OperationValue {
  type: string;
  value?: string;
  invalidUtf8?: true;
  structured?: object;
  children?: OperationValue[];
  entries?: { key: OperationValue; value: OperationValue }[];
  encoded?: string;
}
/** Decode for display without inferring token units or rounding protocol integers. */
export function decodeOperationValue(encoded: string): OperationValue {
  try {
    if (encoded.length > 262144) throw new Error("Argument too large");
    let nodes = 0;
    function visit(value: xdr.ScVal, depth: number): OperationValue {
      if (++nodes > 256 || depth > 12) throw new Error("Argument too deeply nested");
      const type = value.type.slice(3).toLowerCase();
      if (value.type === "scvVec")
        return value.vec === null ? { type, value: "null" } : { type, children: value.vec.map(child => visit(child, depth + 1)) };
      if (value.type === "scvMap")
        return value.map === null ? { type, value: "null" } : { type, entries: value.map.map(entry => ({ key: visit(entry.key, depth + 1), value: visit(entry.val, depth + 1) })) };
      const native = scValToNative(value);
      if (native instanceof Uint8Array) {
        const hex = "0x" + Array.from(native, byte => byte.toString(16).padStart(2, "0")).join("");
        return value.type === "scvString" ? { type, value: hex, invalidUtf8: true } : { type, value: hex };
      }
      if (native === undefined || native === null) return { type, value: "void" };
      if (typeof native === "object") return { type, structured: native };
      return { type, value: String(native) };
    }
    return visit(xdr.ScVal.fromXdr(encoded, "base64"), 0);
  } catch {
    return { type: "undecoded", value: "Argument could not be decoded", encoded };
  }
}

function readTransactionResult(value: unknown) {
  if (typeof value !== "string" || !value) return null;
  try {
    const outer = xdr.TransactionResult.fromXdr(value, "base64").result;
    const pair = outer.type === "txFeeBumpInnerFailed" || outer.type === "txFeeBumpInnerSuccess"
      ? outer.innerResultPair : null;
    const inner = pair?.result.result;
    const successful = outer.type === "txSuccess" || outer.type === "txFeeBumpInnerSuccess";
    return {
      code: outer.type,
      result: inner ?? outer,
      successful,
      consistent: inner === undefined || (inner.type === "txSuccess") === successful,
      innerHash: pair?.transactionHash,
    };
  } catch {
    return null;
  }
}

/** Reconcile reported status and any declared inner identity against decoded result evidence. */
export function transactionResultAgrees(value: unknown, successful: boolean, innerHash?: string): boolean {
  const proof = readTransactionResult(value);
  if (!proof) return true;
  if (!proof.consistent || proof.successful !== successful) return false;
  if (!innerHash || !proof.innerHash) return true;
  const decodedHash = Array.from(proof.innerHash.toXdrObject(), byte => byte.toString(16).padStart(2, "0")).join("");
  return decodedHash === innerHash.toLowerCase();
}

export type TransactionOperationOutcome = { index: number; action: string; code: string };
export interface TransactionOutcome {
  code: string | null;
  operations: TransactionOperationOutcome[];
  failure?: { code: string; operations: TransactionOperationOutcome[] };
}

/** Decode the outer and effective transaction results and ordered operation codes. */
export function decodeTransactionOutcome(value?: string): TransactionOutcome {
  const proof = readTransactionResult(value);
  if (!proof?.consistent) return { code: null, operations: [] };
  const { code, result } = proof;
  try {
    const operations: TransactionOperationOutcome[] = [];
    const failedOperations: TransactionOperationOutcome[] = [];
    if (result.type === "txFailed" || result.type === "txSuccess") {
      for (const [index, op] of result.results.entries()) {
        const operation = {
          index: index + 1,
          action: op.type === "opInner" ? op.tr.type : "Operation",
          code: op.type === "opInner" ? op.tr.value.type : op.type,
        };
        operations.push(operation);
        if (!proof.successful && (op.type !== "opInner" || op.tr.value.toXdrObject().code < 0)) {
          failedOperations.push(operation);
        }
      }
    }
    return {
      code, operations,
      ...(!proof.successful && { failure: { code: result.type, operations: failedOperations } }),
    };
  } catch {
    return { code: null, operations: [] };
  }
}
