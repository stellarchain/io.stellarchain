"use client";

import Link from "next/link";
import { useCallback } from "react";
import { DismissCircle16Regular } from "@fluentui/react-icons";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Skeleton } from "@/components/ui/skeleton";
import { useExplorerRead } from "@/hooks/use-explorer-query";
import type { EvidenceOperation } from "@/lib/transaction-evidence";
import { parseTransactionToid } from "@/lib/operation-toid";
import { parseTransactionDetail, type DetailTransaction } from "@/lib/transaction-detail-read";
import { parseTransactionOperations, transactionOperationsPath } from "@/lib/transaction-operation-read";
import { number, stroopsToXlm } from "@/lib/stellar-model";
import { Address } from "./address";
import { QueryError } from "./discovery-ui";
import { operationMix } from "./operation-mix";
import { OperationRows } from "./operation-activity-row";
import { FACT_LINK, Facts, FactTime, IdentifierValue, RowDetails, type Fact } from "./row-details";
import type { TransactionRowData } from "./transaction-activity-row";

/**
 * A transaction row's preview: the envelope facts the row has no room for, in
 * the order of the transaction page, then its operations.
 */
export function TransactionRowDetails({
  tx,
  now,
  operations: supplied,
  valuationAccount,
}: {
  tx: TransactionRowData;
  now: number;
  operations?: EvidenceOperation[];
  valuationAccount?: string;
}) {
  const { hash, ledger, operation_count, successful } = tx;
  const pagingToken = "paging_token" in tx ? parseTransactionToid(tx.paging_token)?.id ?? null : null;
  const decodeMetadata = useCallback((value: unknown) => {
    const parent = parseTransactionDetail(value, hash);
    const parentToken = parseTransactionToid(parent.paging_token)?.id ?? null;
    const matchingToken = pagingToken !== null && parentToken === pagingToken;
    if (parent.ledger !== ledger || parent.operation_count !== operation_count ||
        (successful !== undefined && parent.successful !== successful) ||
        (pagingToken !== null && parentToken !== null && !matchingToken) ||
        (parent.hash.toLowerCase() !== hash.toLowerCase() && !matchingToken))
      throw new Error("The source returned inconsistent transaction details. Please try again.");
    return parent;
  }, [hash, ledger, operation_count, successful, pagingToken]);
  const metadata = useExplorerRead(
    // A list row is not the whole record: the fee payer and the evidence its operations are checked against come with the envelope.
    "envelope_xdr" in tx ? null : "/transactions/" + hash,
    { refreshInterval: 0, decode: decodeMetadata },
  );
  const record = (metadata.data ?? tx) as Partial<DetailTransaction> & TransactionRowData;
  const decodeOperations = useCallback((value: unknown) => parseTransactionOperations(value, record), [record]);
  const read = useExplorerRead(
    supplied || metadata.loading ? null : transactionOperationsPath(hash),
    { refreshInterval: 0, decode: decodeOperations },
  );
  const operations = supplied ?? read.data?.records ?? [];
  const fee =
    record.fee_charged && /^\d+$/.test(record.fee_charged)
      ? stroopsToXlm(record.fee_charged)
      : null;
  const feePayer = record.fee_account ?? record.source_account;
  const pending = <Skeleton className="h-4 w-24" />;
  const unavailable = <span className="text-tertiary">Unavailable</span>;
  const mix = operationMix(operations);

  const facts: Fact[] = [
    { label: "Hash", value: <IdentifierValue value={tx.hash} label="Copy transaction hash" /> },
    {
      label: "Ledger",
      value: (
        <Link href={"/ledgers/" + record.ledger} prefetch={false} className={FACT_LINK}>
          {number(record.ledger)}
        </Link>
      ),
    },
    { label: "Time", value: <FactTime value={record.created_at} /> },
    { label: "Source", value: <Address id={record.source_account} copy /> },
    ...(feePayer !== record.source_account
      ? [{ label: "Fee payer", value: <Address id={feePayer} copy /> }]
      : []),
    {
      label: "Fee",
      value: fee ? (
        <span>
          <span className="font-mono tabular-nums">{fee}</span> XLM
        </span>
      ) : metadata.loading ? pending : unavailable,
    },
    {
      label: "Memo",
      value:
        record.memo_type && record.memo_type !== "none" ? (
          <span>
            <code className="break-all">{record.memo ?? "Unavailable"}</code>{" "}
            <span className="text-xs text-tertiary">({record.memo_type})</span>
          </span>
        ) : record.memo_type ? (
          <span className="text-tertiary">none</span>
        ) : metadata.loading ? pending : unavailable,
    },
    {
      label: "Operations",
      value: (
        <span className="tabular-nums">
          {number(record.operation_count)}
          {/* The mix only says something when the operations are of more than one kind. */}
          {mix.length > 1 && (
            <span className="text-tertiary">
              {" · "}
              {mix.map((segment) => `${segment.label} ${number(segment.count)}`).join(" · ")}
            </span>
          )}
        </span>
      ),
    },
  ];

  return (
    <RowDetails
      label="Transaction details"
      slot="transaction-details"
      href={"/transactions/" + tx.hash}
      linkLabel="Full transaction"
    >
      {record.successful === false && (
        <Alert variant="destructive">
          <DismissCircle16Regular />
          <AlertTitle>Execution failed</AlertTitle>
          <AlertDescription>
            None of its operation changes were committed. The fee still applies.
          </AlertDescription>
        </Alert>
      )}
      <Facts rows={facts} columns />
      <QueryError error={metadata.error} retry={metadata.retry} />
      <QueryError error={read.error} retry={read.retry} />
      {read.loading || (!supplied && metadata.loading) ? (
        <div className="flex flex-col gap-px overflow-hidden rounded-lg border border-split/60">
          {Array.from({ length: Math.min(3, record.operation_count || 1) }, (_, i) => (
            <Skeleton key={i} className="h-11 w-full rounded-none" />
          ))}
        </div>
      ) : (
        operations.length > 0 && (
          <OperationRows
            operations={operations}
            now={now}
            label="Transaction operations"
            showTransaction={false}
            showTime={false}
            valuationAccount={valuationAccount}
            valuationTime={record.created_at}
            className="overflow-hidden rounded-lg border border-split/60"
          />
        )
      )}
    </RowDetails>
  );
}
