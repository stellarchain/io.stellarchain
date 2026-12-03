"use client";

import { useMemo } from "react";
import { riskDirectory, subjectRiskSignals, transactionRiskSignals } from "@/lib/risk-signals";
import type { EvidenceOperation } from "@/lib/transaction-evidence";
import { useDirectory } from "./use-directory";

/** The risk rules' view of the shared Directory snapshot, and when it was read; null until it loads. */
export function useRiskDirectory() {
  const { index } = useDirectory();
  return useMemo(() => (index ? { directory: riskDirectory(index), snapshot: { fetchedAt: index.fetchedAt, stale: index.stale } } : null), [index]);
}

/** Warnings about a transaction's participants, assets and memo. */
export function useTransactionRisk(
  tx: { source_account: string; fee_account?: string; memo_type?: string; memo?: string } | null | undefined,
  ops: readonly EvidenceOperation[],
) {
  const read = useRiskDirectory();
  const signals = useMemo(() => (tx ? transactionRiskSignals(tx, ops, read?.directory ?? null) : []), [tx, ops, read]);
  return { signals, snapshot: read?.snapshot ?? null };
}

/** Warnings about one operation's participants and assets. */
export function useOperationRisk(op: EvidenceOperation | null | undefined) {
  const read = useRiskDirectory();
  const signals = useMemo(() => (op ? transactionRiskSignals({ source_account: op.source_account }, [op], read?.directory ?? null) : []), [op, read]);
  return { signals, snapshot: read?.snapshot ?? null };
}

/** Warnings about the account, contract or asset a page shows. */
export function useSubjectRisk(kind: "account" | "contract" | "asset", id: string) {
  const read = useRiskDirectory();
  const signals = useMemo(() => subjectRiskSignals(kind, id, read?.directory ?? null), [kind, id, read]);
  return { signals, snapshot: read?.snapshot ?? null };
}
