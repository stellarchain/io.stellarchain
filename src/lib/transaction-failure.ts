import type { SorobanFailure } from "./soroban-execution";
import { explainStellarResult, stellarResultFix } from "./stellar-result-explanations";
import type { TransactionOperationOutcome, TransactionOutcome } from "./transaction-evidence";

/** One operation's recorded result, in transaction order. */
export interface FailureStep extends TransactionOperationOutcome {
  failed: boolean;
  /** Plain English for a known failure code; none for a success or an unknown code. */
  reason?: string;
}

/**
 * Where the failure is attributed:
 * - `operation`: operation results match the operation count, and at least one failed.
 * - `transaction`: the network rejected the transaction before applying any operation.
 * - `unattributed`: operations failed, but their results cannot be matched to positions.
 * - `unreadable`: the recorded result is missing or cannot be decoded.
 */
export type FailureScope = "operation" | "transaction" | "unattributed" | "unreadable";

export interface FailureDiagnosis {
  scope: FailureScope;
  /** The code the reason explains: the first failed operation's, else the transaction's. */
  code: string | null;
  reason: string;
  /** What to change before signing again, when the code has a general remedy. */
  fix?: string;
  /** The first failed operation. */
  first?: FailureStep;
  /** Every operation result in order, when they match the operation count. */
  steps: FailureStep[];
  failedCount: number;
  /** Operation results the result XDR holds, which may differ from the count. */
  resultCount: number;
  /** The outer result code, such as `txFailed` or `txFeeBumpInnerFailed`. */
  outer: string | null;
  /** The failure belongs to the inner transaction of a fee bump. */
  feeBump: boolean;
  /** The error a failed Soroban invocation raised, from its diagnostic events. */
  contract?: SorobanFailure;
  /**
   * The operations were applied, so the source sequence number was used: a
   * retry must be a newly signed transaction. Stated only for `txFailed`.
   */
  sequenceUsed: boolean;
}

const UNREADABLE = "The recorded result does not include a readable failure reason.";
const UNKNOWN = "Stellar recorded this failure code.";

/**
 * Explain a failed transaction from its decoded result. Operation results are
 * attributed only when their number matches the transaction's operation count;
 * a mismatch names no operation and no operation-level cause.
 */
export function diagnoseFailure(outcome: TransactionOutcome, operationCount: number, contract?: SorobanFailure | null): FailureDiagnosis {
  const outer = outcome.code;
  const base = { outer, feeBump: outer === "txFeeBumpInnerFailed", resultCount: outcome.operations.length, steps: [] as FailureStep[], failedCount: 0 };
  const { failure } = outcome;
  if (!failure) return { ...base, scope: "unreadable", code: null, reason: UNREADABLE, sequenceUsed: false };
  if (failure.code !== "txFailed") {
    return { ...base, scope: "transaction", code: failure.code, reason: explainStellarResult(failure.code) ?? UNKNOWN, fix: stellarResultFix(failure.code), sequenceUsed: false };
  }
  const failed = new Set(failure.operations.map(operation => operation.index));
  const steps = outcome.operations.map(operation => ({
    ...operation,
    failed: failed.has(operation.index),
    ...(failed.has(operation.index) && { reason: explainStellarResult(operation.code) }),
  }));
  const first = steps.find(step => step.failed);
  if (outcome.operations.length !== operationCount || !first) {
    return {
      ...base, scope: "unattributed", code: "txFailed",
      reason: `${explainStellarResult("txFailed")} A specific operation result could not be verified.`,
      sequenceUsed: true,
    };
  }
  return {
    ...base, scope: "operation", code: first.code, reason: first.reason ?? UNKNOWN, fix: stellarResultFix(first.code),
    first, steps, failedCount: failed.size, sequenceUsed: true,
    ...(contract && first.action === "invokeHostFunction" && { contract }),
  };
}

/** The results to show when only `limit` fit: failures first, then the earliest successes, in transaction order. */
export function traceSteps(steps: readonly FailureStep[], limit: number): FailureStep[] {
  const failed = steps.filter(step => step.failed).slice(0, Math.max(0, limit));
  const rest = steps.filter(step => !step.failed).slice(0, Math.max(0, limit - failed.length));
  return [...failed, ...rest].sort((a, b) => a.index - b.index);
}
