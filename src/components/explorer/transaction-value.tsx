"use client";
import { useCallback, useState, type ReactNode } from "react";
import {
  Tooltip,
  TooltipTrigger,
  TooltipContent,
} from "@/components/ui/tooltip";
import {
  cachedRead,
  useExplorerQuery,
} from "@/hooks/use-explorer-query";
import { useCexLatest } from "@/hooks/use-cex-prices";
import { useTransactionOperations } from "@/hooks/use-transaction-operations";
import { useDisplayCurrency } from "@/hooks/use-display-currency";
import { useTransactionDex } from "@/hooks/use-transaction-dex";
import {
  cexSpot,
  historicalReference,
  quoteIsStale,
  referenceValue,
} from "@/lib/cex-prices";
import {
  transactionMovements,
  type EvidenceOperation,
} from "@/lib/transaction-evidence";
import { assetKey } from "@/lib/explorer-discovery";
import { EXPLORER_NETWORK, IS_MAINNET } from "@/lib/orion-origin.mjs";
import type { FiatCurrency } from "@/lib/fiat-currency";
import type { ValuationItem } from "@/lib/operation-value";
import type { TransactionOperationParent } from "@/lib/transaction-operation-read";
import {
  formatTransactionFiatValue,
  parseTransactionCandleHistory,
  transactionCandlePath,
  transactionDexPath,
  transactionDexReference,
} from "@/lib/transaction-value";
import { cn } from "@/lib/utils";
const utc = (at: string) =>
  new Date(at).toLocaleString("en-GB", {
    timeZone: "UTC",
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }) + " UTC";

export interface ValuationOperations {
  data?: { records: readonly EvidenceOperation[]; complete: boolean };
  loading: boolean;
  error?: string;
}

interface ValuationProps {
  createdAt: string;
  fee?: string | null;
  transaction: TransactionOperationParent;
  operations?: ValuationOperations;
  amount?: {
    value: string;
    asset: string;
    attempted?: boolean;
    kind?: string;
    additional?: number;
  } | null;
}

interface OperationValuationProps {
  createdAt?: string;
  getOperationValues: () => readonly ValuationItem[];
}

export function TransactionValue({
  children,
  className,
  label,
  ...source
}: (ValuationProps | OperationValuationProps) & {
  children: ReactNode;
  className?: string;
  label?: string;
}) {
  const [open, setOpen] = useState(false);
  const operation = "getOperationValues" in source;
  const subject = operation ? "Operation" : "Transaction";
  const triggerLabel = IS_MAINNET ? label ?? subject + " value then and now" : subject + " reported amounts";
  return (
    <Tooltip open={open} onOpenChange={setOpen}>
      <TooltipTrigger asChild>
        <button
          type="button"
          onClick={(event) => {
            event.preventDefault();
            setOpen(true);
          }}
          className={cn("inline-flex min-h-6 items-center rounded-sm text-left decoration-dotted underline-offset-4 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring", className)}
          data-slot={operation ? "operation-value-trigger" : "transaction-value-trigger"}
        >
          {children}
          <span className="sr-only"> {triggerLabel}</span>
        </button>
      </TooltipTrigger>
      <TooltipContent
        side="bottom"
        sideOffset={8}
        className="block max-w-[min(22rem,calc(100vw-2rem))] p-3"
      >
        {open && (operation
          ? <ReferenceValues createdAt={source.createdAt} values={source.getOperationValues()} operation />
          : <TransactionValueContent {...source} />)}
      </TooltipContent>
    </Tooltip>
  );
}
function TransactionValueContent({
  createdAt,
  fee,
  amount,
  transaction,
  operations: supplied,
}: ValuationProps) {
  const read = useTransactionOperations(transaction, !amount && !supplied);
  const operations = supplied ?? read;
  const movements = amount ? [] : transactionMovements(transaction, operations.data?.records ?? []);
  const values = [
    ...(amount
      ? [
          {
            label: amount.attempted
              ? "Attempted amount · not transferred"
              : (amount.kind ?? "Reported amount") +
                (amount.additional
                  ? ` · +${amount.additional} other changes`
                  : ""),
            amount: amount.value,
            asset: amount.asset,
          },
        ]
      : movements.slice(0, 3).map((m, i) => ({
          label: `Reported transfer ${i + 1} of ${movements.length}`,
          amount: m.amount,
          asset: m.asset,
        }))),
    ...(fee ? [{ label: "Fee charged", amount: fee, asset: "native" }] : []),
  ];
  return (
    <ReferenceValues
      createdAt={createdAt}
      values={values}
      loadingAmounts={!amount && operations.loading}
      amountError={!amount && operations.error
        ? supplied
          ? "Reported transfers could not be verified. Retry in Operations."
          : "Reported transfers could not be verified. Close and reopen to retry."
        : undefined}
    >
      {!amount && operations.data && !operations.data.complete && (
        <p>{operations.data.records.length} of {transaction.operation_count} operations returned.</p>
      )}
      {movements.length > 3 && (
        <p>{movements.length - 3} additional transfers. Open transaction details for the full list.</p>
      )}
    </ReferenceValues>
  );
}

function ReferenceValues({ createdAt, values, operation, loadingAmounts, amountError, children }: {
  createdAt?: string;
  values: readonly ValuationItem[];
  operation?: boolean;
  loadingAmounts?: boolean;
  amountError?: string;
  children?: ReactNode;
}) {
  const currency = useDisplayCurrency();
  const path = values.length && createdAt ? transactionCandlePath(createdAt, currency) : null;
  const load = useCallback((fresh: boolean) => cachedRead(
    path!, fresh, value => parseTransactionCandleHistory(value, createdAt!, currency),
  ), [path, createdAt, currency]);
  const history = useExplorerQuery(path, load, { refreshInterval: 0 });
  const current = useCexLatest(values.length > 0);
  const then = createdAt ? historicalReference(history.data?.records ?? [], createdAt) : null;
  const price = cexSpot(current.data, currency);
  const stale = !!current.data && !!price &&
    (current.stale || quoteIsStale(current.data, current.updatedAt ?? 0, currency));
  const shown = operation ? values.slice(0, 3) : values;
  return (
    <div
      className="flex flex-col gap-3"
      data-slot="transaction-value-content"
      aria-live="polite"
    >
      <div className="font-medium">{IS_MAINNET ? `${currency} reference value` : `Reported amounts · Stellar ${EXPLORER_NETWORK.label}`}</div>
      {createdAt && Number.isFinite(Date.parse(createdAt)) && (
        <p className="text-xs opacity-75">Transaction · {utc(createdAt)}</p>
      )}
      {shown.length ? (
        shown.map((item, i) => (
          IS_MAINNET ? <ValueComparison
            key={i}
            item={item}
            currency={currency}
            createdAt={createdAt}
            then={then?.price ?? null}
            price={price?.price ?? null}
            quoteTime={price?.last_updated_at}
            historicalLoading={history.loading}
            currentLoading={current.loading}
            stale={stale}
          /> : (
            <p key={i}>{item.label} · {item.amount} {assetKey(item.asset) === "native" ? "XLM" : item.asset.split(":")[0]}</p>
          )
        ))
      ) : !amountError && (
        <p>
          {loadingAmounts
            ? "Loading reported amounts…"
            : operation ? "No verified amount for this operation." : "No transfer amount or charged fee was returned."}
        </p>
      )}
      {children}
      {operation && shown.length < values.length && (
        <p>{values.length - shown.length} more reported movements. Expand the operation for details.</p>
      )}
      {!IS_MAINNET && shown.length > 0 && <p className="text-xs opacity-75">Fiat estimates are unavailable on this network.</p>}
      {IS_MAINNET && shown.length > 0 && <div className="flex flex-col gap-1 text-xs leading-relaxed opacity-75">
        <p>
          {then
            ? "Then: 15m candle open · " + utc(then.timestamp)
            : "Historical reference unavailable for this time."}
        </p>
        {price && <p>Now: Orion CEX · {utc(price.last_updated_at)}</p>}
        {shown.some((v) => assetKey(v.asset) !== "native") && (
          <p>
            Issued assets use a completed 15m DEX average into XLM. Missing
            issuer-specific quotes stay unavailable.
          </p>
        )}
        <p>
          Estimates, not execution prices.
          {!operation && !shown.some((v) => v.label !== "Fee charged") &&
            " No proven transfer amount was returned; fee is shown separately."}
        </p>
      </div>}
      {amountError && <p>{amountError}</p>}
      {(history.error || current.error) && (
        <p>Some prices could not be loaded. Close and reopen to retry.</p>
      )}
    </div>
  );
}

function ValueComparison({
  item,
  currency,
  createdAt,
  then,
  price,
  quoteTime,
  historicalLoading,
  currentLoading,
  stale,
}: {
  item: ValuationItem;
  currency: FiatCurrency;
  createdAt?: string;
  then: number | null;
  price: number | null;
  quoteTime?: string;
  historicalLoading: boolean;
  currentLoading: boolean;
  stale: boolean;
}) {
  const native = assetKey(item.asset) === "native";
  const historicalAt = createdAt ? Date.parse(createdAt) : NaN;
  const currentAt = quoteTime ? Date.parse(quoteTime) : NaN;
  const historicalDex = useTransactionDex(native || then === null ? null : transactionDexPath(item.asset, historicalAt));
  const currentDex = useTransactionDex(native || price === null ? null : transactionDexPath(item.asset, currentAt));
  const oldRate = native ? 1 : transactionDexReference(historicalDex.data, historicalAt)?.price;
  const newRate = native ? 1 : transactionDexReference(currentDex.data, currentAt)?.price;
  const format = (xlm: number | null, rate: number | undefined, loading: boolean) => {
    const value =
      xlm !== null && rate
        ? referenceValue(item.amount, String(xlm * rate))
        : null;
    return value === null ? loading ? "Loading…" : "Unavailable" : formatTransactionFiatValue(value, currency);
  };
  return (
    <div className="flex flex-col gap-1">
      <div className="break-words opacity-75">
        {item.label} · {item.amount} {native ? "XLM" : item.asset.split(":")[0]}
      </div>
      <dl className="grid grid-cols-2 gap-x-4 gap-y-1 tabular-nums">
        <dt>At transaction</dt>
        <dd className="break-all text-right">{format(then, oldRate, historicalLoading || historicalDex.loading)}</dd>
        <dt>Now{stale ? " · stale" : ""}</dt>
        <dd className="break-all text-right">{format(price, newRate, currentLoading || currentDex.loading)}</dd>
      </dl>
      {(historicalDex.error || currentDex.error) && (
        <p>Some DEX prices could not be loaded. Close and reopen to retry.</p>
      )}
    </div>
  );
}
