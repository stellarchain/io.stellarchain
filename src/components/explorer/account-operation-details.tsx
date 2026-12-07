"use client";

import { useMemo, useState, type ReactNode } from "react";
import Link from "next/link";
import { ChevronDown16Regular, DismissCircle16Regular } from "@fluentui/react-icons";
import { Button } from "@/components/ui/button";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { Spinner } from "@/components/ui/spinner";
import { useOperationParent } from "@/hooks/use-operation-parent";
import { operationParentContext } from "@/lib/transaction-detail-model";
import {
  decodeInvocation,
  operationParameters,
  transactionMovements,
  UNAVAILABLE_ASSET_IDENTITY,
  type EvidenceOperation,
} from "@/lib/transaction-evidence";
import { decodeOperationValue } from "@/lib/transaction-xdr";
import { fieldLabel, number, shorten, stroopsToXlm } from "@/lib/stellar-model";
import { Address } from "./address";
import { QueryError } from "./discovery-ui";
import { DecodedOperationValue, OperationFieldValue, operationSourceFields } from "./operation-field-value";
import { Facts, FactTime, IdentifierValue, RowDetails, type Fact } from "./row-details";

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
  "asset_balance_changes",
]);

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

function TransactionContext({ op }: { op: EvidenceOperation }) {
  const hash = op.transaction_hash;
  const [open, setOpen] = useState(false);
  const read = useOperationParent(open ? hash : undefined, 0);
  const { parent, conflict } = operationParentContext(op, read.data);
  const error = read.error ?? (conflict === "parent" ? "The reported parent transaction does not match this operation's recorded position." : undefined);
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
            Details <ChevronDown16Regular data-icon="inline-end" />
          </Button>
        </CollapsibleTrigger>
      </div>
      <CollapsibleContent className="pt-1">
        {read.loading && <Spinner aria-label="Loading transaction details" />}
        <QueryError error={error} retry={read.retry} />
        {conflict === "outcome" && (
          <p className="text-xs text-muted-foreground" role="status">The operation and its parent transaction report different outcomes.</p>
        )}
        {parent && (
          <dl className="grid grid-cols-[auto_minmax(0,1fr)] items-baseline gap-x-3 gap-y-1">
            <dt className="text-tertiary">Ledger</dt>
            <dd>
              <RecordLink
                href={"/ledgers/" + parent.ledger}
                title={String(parent.ledger)}
              >
                #{number(parent.ledger)}
              </RecordLink>
            </dd>
            <dt className="text-tertiary">Fee</dt>
            <dd
              className="font-mono"
              title="Fee paid by the parent transaction, not a per-operation charge"
            >
              {stroopsToXlm(parent.fee_charged)} XLM{" "}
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
  showTransaction = true,
}: {
  op: EvidenceOperation;
  /** The row shows the age; kept so callers need not change. */
  now?: number;
  showTransaction?: boolean;
}) {
  const call = useMemo(() => decodeInvocation(op), [op]);
  const parameters = useMemo(() => operationParameters(op), [op]);
  const args = useMemo(
    () =>
      (call?.arguments ?? parameters ?? []).map((p) => decodeOperationValue(p.value)),
    [parameters, call],
  );
  const moves = useMemo(
    () => transactionMovements({ successful: op.transaction_successful }, [op]),
    [op],
  );
  const extra = operationSourceFields(op).filter(
    ([key, value]) =>
      !skipped.has(key) &&
      !(key === "parameters" && parameters) &&
      !(key === "from" && value === op.source_account),
  );
  const facts: Fact[] = [
    { label: "Operation ID", value: <IdentifierValue value={op.id} label="Copy operation ID" /> },
    // Inside a transaction (no transaction row) every operation has the transaction's time.
    ...(showTransaction ? [{ label: "Time", value: <FactTime value={String(op.created_at)} /> }] : []),
    { label: "Source", value: <Address id={op.source_account} copy /> },
  ];
  if (call !== null || typeof op.function === "string")
    facts.push({
      label: "Host function",
      value: <span className="font-mono">{call ? "invoke_contract" : String(op.function)}</span>,
    });
  if (call)
    facts.push(
      { label: "Contract", value: <Address id={call.contract} /> },
      { label: "Function", value: <span className="font-mono">{call.functionName}</span> },
    );
  if (args.length)
    facts.push({
      label: "Arguments",
      value: (
        <div className="flex min-w-0 flex-col gap-2">
          {args.map((arg, i) => (
            <DecodedOperationValue key={i} value={arg} />
          ))}
        </div>
      ),
    });
  for (const [key, value] of extra)
    facts.push({ label: fieldLabel(key), value: <OperationFieldValue operationType={op.type} field={key} value={value} /> });
  if (moves.length)
    facts.push({
      label: "Movements",
      value: (
        <div className="flex min-w-0 flex-col gap-2">
          {moves.map((move, i) => (
            <div key={i} className="flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-1">
              <Address id={move.from} />
              <span className="text-tertiary">→</span>
              <Address id={move.to} />
              <span className="font-mono">{move.amount}</span>
              {move.asset === UNAVAILABLE_ASSET_IDENTITY ? <span className="text-tertiary">{move.asset}</span> : (
                <RecordLink href={"/assets/" + encodeURIComponent(move.asset)} title={move.asset}>
                  {move.asset.split(":")[0]}
                </RecordLink>
              )}
            </div>
          ))}
        </div>
      ),
    });
  if (showTransaction)
    facts.push({ label: "Transaction", value: <TransactionContext op={op} /> });
  return (
    <RowDetails
      label={"Operation " + op.id + " details"}
      slot="account-operation-details"
      href={"/operations/" + op.id}
      linkLabel="Full operation"
    >
      {op.transaction_successful === false && (
        <Alert variant="destructive">
          <DismissCircle16Regular />
          <AlertTitle>Execution failed</AlertTitle>
          <AlertDescription>
            These operation changes were not committed. The transaction fee
            still applies.
          </AlertDescription>
        </Alert>
      )}
      <Facts rows={facts} columns />
    </RowDetails>
  );
}
