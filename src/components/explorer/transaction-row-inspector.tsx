"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { ArrowRight, Check, CircleX } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { useExplorerRead } from "@/hooks/use-explorer-query";
import type { Collection } from "@/lib/explorer-discovery";
import type {
  EvidenceOperation,
  EvidenceTransaction,
} from "@/lib/transaction-evidence";
import {
  number,
  relativeTime,
  stroopsToXlm,
} from "@/lib/stellar-model";
import { cn } from "@/lib/utils";
import { Address } from "./address";
import { QueryError } from "./discovery-ui";
import { CopyButton } from "./entity-controls";
import { MAX_OPERATIONS, OperationMixBar } from "./operation-mix";
import { OperationRows } from "./operation-activity-row";
import type { TransactionRowData } from "./transaction-activity-row";

/** Expanded transaction preview used inside every transaction row. */
export function TransactionRowDetails({
  tx,
  now,
  operations: supplied,
}: {
  tx: TransactionRowData;
  now: number;
  operations?: EvidenceOperation[];
}) {
  const metadata = useExplorerRead<EvidenceTransaction>(
    "memo_type" in tx ? null : "/transactions/" + tx.hash,
    { refreshInterval: 0 },
  );
  const read = useExplorerRead<Collection<EvidenceOperation>>(
    supplied
      ? null
      : "/transactions/" +
          tx.hash +
          "/operations?limit=200&order=asc&include_failed=true",
    { refreshInterval: 0 },
  );
  const record = (metadata.data ?? tx) as Partial<EvidenceTransaction> &
    TransactionRowData;
  const operations = supplied ?? read.data?._embedded.records ?? [];
  const failed = record.successful === false;
  const fee =
    record.fee_charged && /^\d+$/.test(record.fee_charged)
      ? stroopsToXlm(record.fee_charged)
      : null;
  const feePayer = record.fee_account ?? record.source_account;
  const memo = record.memo_type
    ? record.memo
      ? record.memo
      : "None"
    : metadata.loading
      ? null
      : "Unavailable";
  return (
    <div className="flex min-w-0 flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-medium">Transaction details</h3>
        <div className="flex items-center gap-1">
          <CopyButton value={tx.hash} label="Copy transaction hash" iconOnly />
          <Button variant="outline" size="sm" asChild>
            <Link href={"/transactions/" + tx.hash} prefetch={false}>
              Full transaction
              <ArrowRight data-icon="inline-end" />
            </Link>
          </Button>
        </div>
      </div>

      <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border bg-border sm:grid-cols-3 lg:grid-cols-6">
        <Tile label="Status">
          <span
            className={cn(
              "inline-flex items-center gap-1.5",
              failed ? "text-destructive" : "text-success",
            )}
          >
            {failed ? (
              <CircleX className="size-3.5" />
            ) : (
              <Check className="size-3.5" />
            )}
            {failed ? "Failed" : record.successful ? "Successful" : "Unknown"}
          </span>
        </Tile>
        <Tile label="Fee charged">
          {fee ? (
            <span className="font-mono">
              {fee} <span className="font-sans text-muted-foreground">XLM</span>
            </span>
          ) : metadata.loading ? (
            <Skeleton className="h-4 w-16" />
          ) : (
            <span className="text-muted-foreground">Unavailable</span>
          )}
        </Tile>
        <Tile label="Operations">
          <span className="flex flex-col gap-1.5">
            <span>
              {number(record.operation_count)}
              <span className="text-muted-foreground"> / {MAX_OPERATIONS}</span>
            </span>
            <Progress
              value={(record.operation_count / MAX_OPERATIONS) * 100}
              aria-label={`${record.operation_count} of ${MAX_OPERATIONS} possible operations`}
              className="h-1"
            />
          </span>
        </Tile>
        <Tile label="Ledger">
          <Link
            href={"/ledgers/" + record.ledger}
            prefetch={false}
            className="hover:underline"
          >
            #{number(record.ledger)}
          </Link>
        </Tile>
        <Tile label="Time">
          <time
            dateTime={record.created_at}
            title={new Date(record.created_at).toUTCString()}
          >
            {now > 0 ? relativeTime(record.created_at, now) : "…"}
          </time>
        </Tile>
        <Tile
          label={
            record.memo_type && record.memo_type !== "none"
              ? `Memo · ${record.memo_type}`
              : "Memo"
          }
        >
          {memo === null ? (
            <Skeleton className="h-4 w-16" />
          ) : (
            <span
              className={cn(
                "block truncate",
                (memo === "None" || memo === "Unavailable") &&
                  "text-muted-foreground",
              )}
              title={memo}
            >
              {memo}
            </span>
          )}
        </Tile>
      </dl>

      <div className="grid gap-x-4 gap-y-2 text-sm sm:grid-cols-2">
        <Party label="Source">
          <Address id={record.source_account} copy />
        </Party>
        <Party label="Fee payer">
          <Address id={feePayer} copy />
          {feePayer !== record.source_account && (
            <span className="text-xs text-muted-foreground">fee bump</span>
          )}
        </Party>
      </div>

      <QueryError error={metadata.error} retry={metadata.retry} />
      <QueryError error={read.error} retry={read.retry} />

      <section className="flex min-w-0 flex-col gap-3" aria-label="Operations">
        <div className="flex items-center justify-between gap-2">
          <h4 className="text-xs font-medium text-muted-foreground">
            Operations
            {operations.length > 0 && ` · ${number(operations.length)}`}
          </h4>
        </div>
        {operations.length > 0 && <OperationMixBar operations={operations} />}
        {read.loading ? (
          <div className="flex flex-col gap-2">
            {Array.from({ length: Math.min(3, record.operation_count || 1) }, (_, i) => (
              <Skeleton key={i} className="h-11 w-full" />
            ))}
          </div>
        ) : (
          <OperationRows
            operations={operations}
            now={now}
            label="Transaction operations"
            showTransaction={false}
            className="overflow-hidden rounded-lg border"
          />
        )}
      </section>
    </div>
  );
}

function Tile({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-1 bg-card p-3">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="min-w-0 text-sm font-medium tabular-nums">{children}</dd>
    </div>
  );
}

function Party({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex min-w-0 items-center justify-between gap-3 rounded-lg border px-3 py-2">
      <span className="text-xs text-muted-foreground">{label}</span>
      <span className="flex min-w-0 items-center gap-2">{children}</span>
    </div>
  );
}
