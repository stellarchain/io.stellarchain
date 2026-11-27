"use client";

import { Fragment, useMemo, useState, type ReactNode } from "react";
import Link from "next/link";
import { ChevronDown, CircleX } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { Spinner } from "@/components/ui/spinner";
import { useExplorerRead } from "@/hooks/use-explorer-query";
import {
  decodeInvocation,
  decodeOperationValue,
  transactionMovements,
  type EvidenceOperation,
  type EvidenceTransaction,
  type OperationValue,
} from "@/lib/transaction-evidence";
import {
  number,
  relativeTime,
  shorten,
  stroopsToXlm,
} from "@/lib/stellar-model";
import { Address, isAddress } from "./address";
import { QueryError } from "./discovery-ui";

const skipped = new Set([
  "_links",
  "id",
  "paging_token",
  "source_account",
  "type",
  "type_i",
  "transaction_successful",
  "transaction_hash",
  "created_at",
  "function",
  "parameters",
  "asset_balance_changes",
]);

function Field({ name, children }: { name: string; children: ReactNode }) {
  return (
    <div className="grid min-w-0 grid-cols-1 items-start gap-x-3 py-1 sm:grid-cols-[10rem_minmax(0,1fr)]">
      <dt className="text-muted-foreground">{name}</dt>
      <dd className="min-w-0 [overflow-wrap:anywhere]">{children}</dd>
    </div>
  );
}

function RecordLink({
  href,
  title,
  children,
}: {
  href: string;
  title: string;
  children: ReactNode;
}) {
  return (
    <Button
      variant="subtle-link"
      size="xs"
      asChild
      className="h-auto max-w-full justify-start p-0 align-baseline"
    >
      <Link href={href} title={title} prefetch={false}>
        <span className="min-w-0 font-mono text-sm font-normal [overflow-wrap:anywhere]">
          {children}
        </span>
      </Link>
    </Button>
  );
}

function DecodedValue({ value }: { value: OperationValue }) {
  const label =
    value.type +
    (value.children
      ? "[" + value.children.length + "]"
      : value.entries
        ? "[" + value.entries.length + "]"
        : "");
  return (
    <div
      className="flex min-w-0 flex-wrap items-start gap-x-1.5 gap-y-1"
      data-slot="decoded-operation-value"
    >
      <Badge
        variant="contract"
        className="h-auto px-1 py-0 font-mono"
      >
        {label}
      </Badge>
      {value.type === "address" && value.value && isAddress(value.value) ? (
        <Address id={value.value} />
      ) : value.value && value.type !== "void" ? (
        <span className="min-w-0 break-all font-mono">{value.value}</span>
      ) : null}
      {value.children && (
        <div className="flex w-full min-w-0 flex-col gap-2 pl-3">
          {value.children.map((child, i) => (
            <DecodedValue key={i} value={child} />
          ))}
        </div>
      )}
      {value.entries && (
        <div className="flex w-full min-w-0 flex-col gap-2 pl-3">
          {value.entries.map((entry, i) => (
            <div key={i} className="flex min-w-0 flex-wrap items-start gap-2">
              <DecodedValue value={entry.key} />
              <span className="text-muted-foreground" aria-hidden="true">
                →
              </span>
              <span className="sr-only">maps to</span>
              <DecodedValue value={entry.value} />
            </div>
          ))}
        </div>
      )}
      {value.encoded && (
        <Collapsible className="w-full min-w-0">
          <CollapsibleTrigger asChild>
            <Button variant="subtle-link" size="xs">
              Raw XDR
            </Button>
          </CollapsibleTrigger>
          <CollapsibleContent>
            <pre className="whitespace-pre-wrap break-all font-mono">
              {value.encoded}
            </pre>
          </CollapsibleContent>
        </Collapsible>
      )}
    </div>
  );
}

function RawValue({ value }: { value: unknown }) {
  if (typeof value === "string" && isAddress(value))
    return <Address id={value} />;
  if (Array.isArray(value))
    return (
      <div className="flex min-w-0 flex-col gap-2">
        {value.length ? (
          value.map((entry, i) => <RawValue key={i} value={entry} />)
        ) : (
          <span className="font-mono">[]</span>
        )}
      </div>
    );
  if (value && typeof value === "object")
    return (
      <span className="break-all font-mono">
        {JSON.stringify(value, (_, v) =>
          typeof v === "bigint" ? v.toString() : v,
        )}
      </span>
    );
  return (
    <span className="break-all font-mono">
      {value === null ? "null" : String(value)}
    </span>
  );
}

function TransactionContext({ hash }: { hash: string }) {
  const [open, setOpen] = useState(false);
  const read = useExplorerRead<EvidenceTransaction>(
    open ? "/transactions/" + hash : null,
    { refreshInterval: 0 },
  );
  return (
    <Collapsible open={open} onOpenChange={setOpen} className="min-w-0">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <RecordLink href={"/transactions/" + hash} title={hash}>
          {shorten(hash, 8)}
        </RecordLink>
        <CollapsibleTrigger asChild>
          <Button
            variant="subtle-link"
            size="xs"
            aria-label="Transaction fee and ledger"
          >
            Details <ChevronDown data-icon="inline-end" />
          </Button>
        </CollapsibleTrigger>
      </div>
      <CollapsibleContent className="pt-1">
        {read.loading && <Spinner aria-label="Loading transaction details" />}
        <QueryError error={read.error} retry={read.retry} />
        {read.data && (
          <dl className="grid grid-cols-[auto_minmax(0,1fr)] items-baseline gap-x-3 gap-y-1">
            <dt className="text-muted-foreground">ledger</dt>
            <dd>
              <RecordLink
                href={"/ledgers/" + read.data.ledger}
                title={String(read.data.ledger)}
              >
                #{number(read.data.ledger)}
              </RecordLink>
            </dd>
            <dt className="text-muted-foreground">fee paid</dt>
            <dd
              className="font-mono"
              title="Fee paid by the parent transaction, not a per-operation charge"
            >
              {stroopsToXlm(read.data.fee_charged)} XLM{" "}
              <span className="font-sans text-muted-foreground">
                · transaction
              </span>
            </dd>
          </dl>
        )}
      </CollapsibleContent>
    </Collapsible>
  );
}

export function AccountOperationDetails({
  op,
  now,
  showTransaction = true,
}: {
  op: EvidenceOperation;
  now: number;
  showTransaction?: boolean;
}) {
  const call = useMemo(() => decodeInvocation(op), [op]);
  const args = useMemo(
    () =>
      (op.parameters ?? [])
        .slice(call ? 2 : 0)
        .map((p) => decodeOperationValue(p.value)),
    [op.parameters, call],
  );
  const moves = useMemo(
    () => transactionMovements({ successful: op.transaction_successful }, [op]),
    [op],
  );
  const extra = Object.entries(op).filter(
    ([key, value]) =>
      !skipped.has(key) &&
      value !== undefined &&
      value !== null &&
      value !== "" &&
      !(key === "from" && value === op.source_account),
  );
  return (
    <div
      className="flex min-w-0 flex-col gap-2 text-sm leading-5"
      data-slot="account-operation-details"
    >
      {op.transaction_successful === false && (
        <Alert variant="destructive">
          <CircleX />
          <AlertTitle>Execution failed</AlertTitle>
          <AlertDescription>
            These operation changes were not committed. The transaction fee
            still applies.
          </AlertDescription>
        </Alert>
      )}
      <dl className="flex min-w-0 flex-col gap-0.5">
        <Field name="source">
          <Address id={op.source_account} />
        </Field>
        <Field name="operation">
          <RecordLink href={"/operations/" + op.id} title={op.id}>
            {op.id}
          </RecordLink>
        </Field>
        <Field name="time">
          <span className="tabular-nums text-muted-foreground">
            {now > 0 ? relativeTime(String(op.created_at), now) + " · " : ""}
            <time
              dateTime={String(op.created_at)}
              title={String(op.created_at)}
            >
              {new Date(String(op.created_at)).toLocaleString("en-GB", {
                day: "2-digit",
                month: "short",
                year: "numeric",
                hour: "2-digit",
                minute: "2-digit",
                second: "2-digit",
                timeZone: "UTC",
              })}{" "}
              UTC
            </time>
          </span>
        </Field>
        {(call !== null || typeof op.function === "string") && (
          <Field name="hostFunction">
            <span className="font-mono">
              {call ? "invoke_contract" : String(op.function)}
            </span>
          </Field>
        )}
        {call && (
          <>
            <Field name="contract">
              <Address id={call.contract} />
            </Field>
            <Field name="fn">
              <span className="font-mono">{call.functionName}</span>
            </Field>
          </>
        )}
        {args.length > 0 && (
          <Field name="args">
            <div className="flex min-w-0 flex-col gap-2">
              {args.map((arg, i) => (
                <DecodedValue key={i} value={arg} />
              ))}
            </div>
          </Field>
        )}
        {extra.map(([key, value]) => (
          <Field key={key} name={key}>
            <RawValue value={value} />
          </Field>
        ))}
        {moves.length > 0 && (
          <Field name="movements">
            <div className="flex min-w-0 flex-col gap-2">
              {moves.map((move, i) => (
                <Fragment key={i}>
                  <div className="flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-1">
                    <Address id={move.from} />
                    <span className="text-muted-foreground">→</span>
                    <Address id={move.to} />
                    <span className="font-mono">{move.amount}</span>
                    <RecordLink
                      href={"/assets/" + encodeURIComponent(move.asset)}
                      title={move.asset}
                    >
                      {move.asset.split(":")[0]}
                    </RecordLink>
                  </div>
                </Fragment>
              ))}
            </div>
          </Field>
        )}
        {showTransaction && (
          <Field name="transaction">
            <TransactionContext hash={op.transaction_hash} />
          </Field>
        )}
      </dl>
    </div>
  );
}
