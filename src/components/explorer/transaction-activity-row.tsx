"use client";
import { SPAM_RULES, type SpamReason } from "@/lib/spam";
import { memo, type ReactNode } from "react";
import Link from "next/link";
import { Checkmark16Regular, Dismiss16Regular } from "@fluentui/react-icons";
import { Badge } from "@/components/ui/badge";
import { formatAccountBalance } from "@/lib/account-balances";
import { number, relativeTime, shorten, stroopsToXlm } from "@/lib/stellar-model";
import type { TransactionRecord } from "@/lib/transaction-records";
import { cn } from "@/lib/utils";
import { OperationMeter } from "./operation-mix";
import { Address } from "./address";
import { RecordRow } from "./record-row";
import { useFreshRows } from "@/hooks/use-fresh-rows";
import { TransactionValue } from "./transaction-value";

export interface TransactionRowData {
  hash: string;
  successful?: boolean;
  source_account: string;
  operation_count: number;
  ledger: number;
  created_at: string;
  /** Optional extras that make the row richer when the source provides them. */
  fee_charged?: string;
  paging_token?: string;
}
type JoinedEvidence = Pick<TransactionRecord, "operations" | "first" | "amount">;

export function TransactionRows<T extends TransactionRowData>(props: {
  transactions: T[];
  now: number;
  label?: string;
  /** Omit secondary facts when the row is shown beside another overview panel. */
  compact?: boolean;
  /** Every row belongs to one ledger, named by the page: do not repeat it per row. */
  hideLedger?: boolean;
  renderDetails?: (tx: T) => ReactNode;
  joinedEvidence?: (tx: T) => JoinedEvidence;
  openHash?: string;
  onOpenChange?: (tx: T, open: boolean) => void;
  /** Rules met by rows shown although they are likely spam, by transaction hash. */
  spam?: ReadonlyMap<string, SpamReason | null>;
}) {
  const fresh = useFreshRows(props.transactions.map((tx) => tx.hash));
  return (
    <ul aria-label={props.label ?? "Transactions"} className="min-w-0 divide-y">
      {props.transactions.map((tx) => (
        <TransactionActivityRow
          key={tx.hash}
          tx={tx}
          evidence={props.joinedEvidence?.(tx)}
          compact={props.compact}
          hideLedger={props.hideLedger}
          fresh={fresh.has(tx.hash)}
          spam={props.spam?.get(tx.hash) ?? undefined}
          now={props.now}
          open={props.onOpenChange ? props.openHash === tx.hash : undefined}
          onOpenChange={
            props.onOpenChange
              ? (open) => props.onOpenChange!(tx, open)
              : undefined
          }
        >
          {props.renderDetails?.(tx)}
        </TransactionActivityRow>
      ))}
    </ul>
  );
}

export const TransactionActivityRow = memo(function TransactionActivityRow({
  tx,
  evidence,
  now,
  children,
  open,
  onOpenChange,
  fresh,
  compact = false,
  hideLedger = false,
  spam,
}: {
  /** The spam rule the row meets, when likely spam is shown rather than hidden. */
  spam?: SpamReason;
  compact?: boolean;
  hideLedger?: boolean;
  fresh?: boolean;
  tx: TransactionRowData;
  evidence?: JoinedEvidence;
  now: number;
  children?: ReactNode;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}) {
  const result =
    tx.successful === true
      ? "Successful"
      : tx.successful === false
        ? "Failed"
        : "Result unavailable";
  const action = evidence?.first?.label;
  const amount = evidence?.amount;
  const operations = evidence?.operations;
  const { hash, ledger, operation_count, paging_token, successful } = tx;
  const fee =
    tx.fee_charged && /^\d+$/.test(tx.fee_charged)
      ? stroopsToXlm(tx.fee_charged)
      : null;
  return (
    <RecordRow
      identity={
        <Link
          href={"/transactions/" + tx.hash}
          title={tx.hash}
          prefetch={false}
          aria-description={tx.hash}
          data-slot="activity-hash"
          className="inline-flex min-h-6 shrink-0 items-center rounded-sm font-mono text-foreground outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
        >
          <span className="sr-only">Open transaction </span>{shorten(tx.hash, 6)}
        </Link>
      }
      status={
        <span className="inline-flex sm:w-[6rem]">
        <Badge
          variant={
            tx.successful === true
              ? "success"
              : tx.successful === false
                ? "destructive"
                : "outline"
          }
          className="gap-1"
          data-slot="activity-result"
        >
          {tx.successful === true ? (
            <Checkmark16Regular aria-hidden="true" />
          ) : tx.successful === false ? (
            <Dismiss16Regular aria-hidden="true" />
          ) : null}
          {result}
        </Badge>
        </span>
      }
      meta={
        <>
          {spam && (
            <Badge variant="outline" data-slot="spam-mark" title={`Likely spam · ${SPAM_RULES[spam].label}: ${SPAM_RULES[spam].rule}`}>
              Spam<span className="sr-only">, {SPAM_RULES[spam].label.toLowerCase()}</span>
            </Badge>
          )}
          {!compact && action && (
            <span
              className="hidden min-w-0 max-w-56 items-center gap-1 truncate text-foreground lg:inline-flex"
              title={action}
            >
              <span className="truncate">{action}</span>
              {amount && (
                <span
                  className={cn(
                    "shrink-0 font-mono tabular-nums",
                    amount.attempted && "text-muted-foreground line-through",
                  )}
                >
                  {formatAccountBalance(amount.value)}{" "}
                  <span className="font-sans">
                    {amount.asset.split(":")[0]}
                  </span>
                </span>
              )}
            </span>
          )}
          <Address id={tx.source_account} slot="activity-source" />
          <span className="inline-flex" data-slot="activity-operation-count">
            <OperationMeter count={tx.operation_count} operations={operations} labelled={!compact} />
          </span>
        </>
      }
      trailing={
        <>
          {!compact && fee && (
            <span
              className="hidden whitespace-nowrap font-mono tabular-nums lg:inline"
              title="Fee charged"
            >
              {fee} <span className="font-sans">XLM</span>
            </span>
          )}
          {!compact && !hideLedger && (
            <Link
              href={"/ledgers/" + tx.ledger}
              prefetch={false}
              data-slot="activity-ledger"
              className="hidden rounded-sm tabular-nums outline-none hover:text-foreground hover:underline focus-visible:ring-2 focus-visible:ring-ring md:inline"
            >
              #{number(tx.ledger)}
            </Link>
          )}
          <span className="flex flex-col items-end gap-0.5">
            <TransactionValue
              transaction={{ hash, ledger, operation_count, paging_token, successful }}
              createdAt={tx.created_at}
              fee={fee}
              amount={amount}
              operations={operations && {
                data: { records: operations, complete: true },
                loading: false,
              }}
            >
              <time
                dateTime={tx.created_at}
                className="w-12 whitespace-nowrap text-right tabular-nums"
                data-slot="activity-age"
              >
                {now > 0 ? relativeTime(tx.created_at, now) : "…"}
              </time>
            </TransactionValue>
            {!compact && fee && (
              <span className="font-mono text-[0.6875rem] leading-4 whitespace-nowrap tabular-nums lg:hidden" title="Fee charged, XLM">
                {fee}
              </span>
            )}
          </span>
        </>
      }
      details={children}
      fresh={fresh}
      toggleLabel={"Preview transaction " + tx.hash}
      open={open}
      onOpenChange={onOpenChange}
      itemProps={{
        "data-slot": "transaction-activity-row",
        "data-transaction-hash": tx.hash,
        "data-failed": tx.successful === false,
        "data-spam": spam,
      }}
    />
  );
});
