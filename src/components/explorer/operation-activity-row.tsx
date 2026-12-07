"use client";
import { memo, useMemo, type ReactNode } from "react";
import Link from "next/link";
import {
  ArrowDownLeft16Regular,
  ArrowUpRight16Regular,
  CoinMultiple16Regular,
  DismissCircle16Regular,
  Record16Regular,
} from "@fluentui/react-icons";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Accordion,
  AccordionItem,
  AccordionTrigger,
  AccordionContent,
} from "@/components/ui/accordion";
import {
  accountOperationPresentation,
  operationFamily,
  operationTag,
  operationTitle,
  type AccountActionPart,
} from "@/lib/entity-breakdown";
import { formatAccountBalance } from "@/lib/account-balances";
import { relativeTime, utcDateTime } from "@/lib/stellar-model";
import { cn } from "@/lib/utils";
import { useFreshRows } from "@/hooks/use-fresh-rows";
import type { EvidenceOperation } from "@/lib/transaction-evidence";
import { SPAM_RULES, type SpamReason } from "@/lib/spam";
import { operationValuation } from "@/lib/operation-value";
import { AccountOperationDetails } from "./account-operation-details-lazy";
import { Address } from "./address";
import { TransactionValue } from "./transaction-value";
export interface OperationRowProps {
  op: EvidenceOperation;
  now: number;
  account?: string;
  index?: number;
  result?: string;
  showTransaction?: boolean;
  children?: ReactNode;
  summary?: { parts: AccountActionPart[]; description: string };
  details?: ReactNode;
  /** The row just arrived at the top of a live list. */
  fresh?: boolean;
  /** The spam rule the row meets, when likely spam is shown rather than hidden. */
  spam?: SpamReason;
  /** Show the operation's age. Inside one transaction every operation has the transaction's time. */
  showTime?: boolean;
  /** Account valuation can be enabled independently of the row's presentation. */
  valuationAccount?: string;
  valuationTime?: string;
}
export const OperationActivityRow = memo(function OperationActivityRow({
  op,
  now,
  account,
  index,
  result,
  showTransaction = true,
  children,
  summary,
  details,
  fresh = false,
  spam,
  showTime = true,
  valuationAccount = account,
  valuationTime,
}: OperationRowProps) {
  const d = useMemo(
    () => ({ ...accountOperationPresentation(op, account ?? ""), ...summary }),
    [op, account, summary],
  );
  const family = operationFamily(op.type),
    failed = op.transaction_successful === false;
  const unknown = typeof op.transaction_successful !== "boolean";
  const Icon = failed
    ? DismissCircle16Regular
    : d.direction === "incoming"
      ? ArrowDownLeft16Regular
      : d.direction === "outgoing"
        ? ArrowUpRight16Regular
        : Record16Regular;
  const category = failed
    ? "destructive"
    : family === "contracts"
      ? "contract"
      : family === "payments"
        ? "success"
        : family === "trading"
          ? "outline"
          : "secondary";
  const tag = spam ? "Spam" : failed ? "Failed" : operationTag(op.type);
  const showValue = valuationAccount !== undefined;
  return (
    <AccordionItem
      value={op.id}
      className={fresh ? "row-fresh" : undefined}
      data-slot="operation-activity-row"
      data-operation-id={op.id}
      data-spam={spam}
    >
      <div className="relative">
        <AccordionTrigger
          variant="row"
          className="absolute inset-0"
          aria-label={operationTitle(op.type) + " · operation " + op.id}
          title={d.description}
        >
          <span className="sr-only">
            {operationTitle(op.type)} · operation {op.id}
          </span>
        </AccordionTrigger>
        <div className={cn(
          "pointer-events-none relative grid min-h-14 items-center gap-x-3 gap-y-0.5 px-3 py-2 pr-10 sm:min-h-11",
          showValue
            ? "grid-cols-[1.5rem_minmax(0,1fr)_auto_1.5rem] sm:grid-cols-[1.5rem_5.875rem_minmax(0,1fr)_auto_auto_1.5rem]"
            : "grid-cols-[1.5rem_minmax(0,1fr)_auto] sm:grid-cols-[1.5rem_5.875rem_minmax(0,1fr)_auto_auto]",
        )}>
          <Badge
            variant={
              failed || d.direction === "outgoing"
                ? "destructive"
                : d.direction === "incoming"
                  ? "success"
                  : "secondary"
            }
            className="row-span-2 size-6 p-0 sm:row-span-1"
            role="img"
            aria-label={
              failed ? "Failed operation" : d.direction + " operation"
            }
          >
            <Icon />
          </Badge>
          <span className="hidden min-w-0 sm:flex">
            <Badge
              variant={spam || unknown ? "outline" : category}
              className="max-w-full"
              title={spam ? `Likely spam · ${SPAM_RULES[spam].label}: ${SPAM_RULES[spam].rule}` : operationTitle(op.type)}
            >
              <span className="truncate">{tag}</span>
            </Badge>
          </span>
          <span
            className="min-w-0 truncate text-xs text-muted-foreground sm:whitespace-normal"
            data-slot="activity-sentence"
          >
            <span className="sr-only sm:hidden">{tag}: </span>
            {spam && <span className="sr-only">Likely spam, {SPAM_RULES[spam].label.toLowerCase()}: </span>}
            {index !== undefined && (
              <span className="mr-2 font-mono text-muted-foreground">
                #{index}
              </span>
            )}
            {unknown && <span className="mr-2">Result unavailable ·</span>}
            {d.parts.map((part, i) => (
              <ActionPart key={i} part={part} />
            ))}
          </span>
          {showTime && (
            <time
              className="col-start-2 row-start-2 text-xs tabular-nums text-muted-foreground sm:col-start-4 sm:row-start-1 sm:whitespace-nowrap"
              dateTime={String(op.created_at)}
              title={utcDateTime(String(op.created_at))}
            >
              {now > 0 ? relativeTime(String(op.created_at), now) : "…"}
            </time>
          )}
          {d.delta && (
            <span
              className={cn(
                "col-start-3 row-start-1 max-w-36 truncate whitespace-nowrap font-mono text-xs tabular-nums sm:col-start-5",
                // Spam keeps full contrast but loses the colour of money moving.
                spam ? "text-muted-foreground" : d.delta.sign === "+" ? "text-success" : "text-destructive",
              )}
              // The chip has room for the code; its title names the asset whole, issuer included.
              title={
                d.delta.sign +
                d.delta.amount +
                " " +
                d.delta.asset +
                "; operation amount, excluding fees"
              }
            >
              {d.delta.sign}
              {formatAccountBalance(d.delta.amount)}{" "}
              <span className="font-sans">{d.delta.asset.split(":")[0]}</span>
              <span className="sr-only">
                {" "}
                · operation amount, excluding fees
              </span>
            </span>
          )}
          {showValue && (
            <TransactionValue
              className="pointer-events-auto col-start-4 row-start-1 size-6 justify-center text-tertiary hover:bg-fill-tertiary hover:text-heading sm:col-start-6"
              createdAt={valuationTime ?? (typeof op.created_at === "string" ? op.created_at : undefined)}
              getOperationValues={() => operationValuation(op, valuationAccount)}
            >
              <CoinMultiple16Regular aria-hidden="true" className="size-3.5" />
            </TransactionValue>
          )}
        </div>
      </div>
      <AccordionContent variant="row" className="px-3 sm:pl-12">
        {failed && result && (
          <Badge variant="destructive" className="mb-2">
            {result}
          </Badge>
        )}
        {details ?? (
          <AccountOperationDetails
            op={op}
            now={now}
            showTransaction={showTransaction}
          />
        )}
        {children}
      </AccordionContent>
    </AccordionItem>
  );
});
export function OperationRows(props: {
  operations: EvidenceOperation[];
  now: number;
  account?: string;
  label?: string;
  className?: string;
  showTransaction?: boolean;
  /** Rules met by rows shown although they are likely spam, by operation ID. */
  spam?: ReadonlyMap<string, SpamReason>;
  showTime?: boolean;
  valuationAccount?: string;
  valuationTime?: string;
}) {
  const fresh = useFreshRows(props.operations.map((op) => op.id));
  return (
    <Accordion
      type="multiple"
      className={props.className}
      aria-label={props.label ?? "Operations"}
    >
      {props.operations.map((op) => (
        <OperationActivityRow
          key={op.id}
          op={op}
          now={props.now}
          account={props.account}
          showTransaction={props.showTransaction}
          fresh={fresh.has(op.id)}
          spam={props.spam?.get(op.id)}
          showTime={props.showTime}
          valuationAccount={props.valuationAccount ?? props.account}
          valuationTime={props.valuationTime}
        />
      ))}
    </Accordion>
  );
}

function ActionPart({ part }: { part: AccountActionPart }) {
  if (part.kind === "text") return <>{part.text} </>;
  if (part.kind === "function")
    return (
      <>
        <span className="font-mono text-contract">{part.text}</span>{" "}
      </>
    );
  if (part.kind === "entity")
    return (
      <>
        <Address id={part.id} className="pointer-events-auto" />{" "}
      </>
    );
  const id = part.asset;
  return (
    <>
      <span className="font-mono text-foreground">
        {formatAccountBalance(part.amount)}
      </span>{" "}
      <Button
        variant="link"
        size="xs"
        asChild
        className="pointer-events-auto relative inline h-auto max-w-full p-0 align-baseline"
      >
        <Link href={"/assets/" + encodeURIComponent(id)} prefetch={false} title={id}>
          <span className="font-mono text-xs">{id.split(":")[0]}</span>
        </Link>
      </Button>{" "}
    </>
  );
}
