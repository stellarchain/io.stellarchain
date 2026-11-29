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
import {
  historicalReference,
  parseCexCandles,
  referenceValue,
} from "@/lib/cex-prices";
import {
  transactionMovements,
  type EvidenceOperation,
} from "@/lib/transaction-evidence";
import { assetKey } from "@/lib/explorer-discovery";
import type { TransactionOperationParent } from "@/lib/transaction-operation-read";
import {
  parseTransactionDexHistory,
  transactionCandlePath,
  transactionDexPath,
  transactionDexReference,
  formatTransactionUsdValue,
} from "@/lib/transaction-value";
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

export function TransactionValue({
  children,
  createdAt,
  fee,
  amount,
  transaction,
  operations,
  label = "Transaction value then and now",
}: ValuationProps & {
  children: ReactNode;
  label?: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <Tooltip open={open} onOpenChange={setOpen}>
      <TooltipTrigger asChild>
        <button
          type="button"
          onClick={(event) => {
            event.preventDefault();
            setOpen(true);
          }}
          className="inline-flex min-h-6 items-center rounded-sm text-left decoration-dotted underline-offset-4 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
          data-slot="transaction-value-trigger"
        >
          {children}
          <span className="sr-only"> {label}</span>
        </button>
      </TooltipTrigger>
      <TooltipContent
        side="bottom"
        sideOffset={8}
        className="block max-w-[min(22rem,calc(100vw-2rem))] p-3"
      >
        {open && (
          <TransactionValueContent
            createdAt={createdAt}
            fee={fee}
            amount={amount}
            transaction={transaction}
            operations={operations}
          />
        )}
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
  const path = transactionCandlePath(createdAt);
  const loader = useCallback(
    (fresh: boolean) => cachedRead(path!, fresh, value => parseCexCandles(value, "15m", "USD")),
    [path],
  );
  const history = useExplorerQuery(path, loader, { refreshInterval: 0 });
  const current = useCexLatest();
  const then = historicalReference(history.data?.records ?? [], createdAt);
  const price = current.data?.quote.usd;
  const stale = current.quoteStale;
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
  const loadingAmounts = !amount && operations.loading;
  const amountError = !amount && operations.error;
  const loading = history.loading || current.loading || loadingAmounts;
  return (
    <div
      className="space-y-3"
      data-slot="transaction-value-content"
      aria-live="polite"
    >
      <div className="font-medium">USD reference value</div>
      <p className="text-xs opacity-75">Transaction · {utc(createdAt)}</p>
      {values.length ? (
        values.map((item, i) => (
          <ValueComparison
            key={i}
            item={item}
            createdAt={createdAt}
            then={then?.price ?? null}
            price={price?.price ?? null}
            quoteTime={price?.last_updated_at}
            loading={loading}
            stale={stale}
          />
        ))
      ) : !amountError && (
        <p>
          {loadingAmounts
            ? "Loading reported amounts…"
            : "No transfer amount or charged fee was returned."}
        </p>
      )}
      {!amount && operations.data && !operations.data.complete && (
        <p>
          {operations.data.records.length} of {transaction.operation_count} operations returned.
        </p>
      )}
      {movements.length > 3 && (
        <p>
          {movements.length - 3} additional transfers. Open transaction details
          for the full list.
        </p>
      )}
      <div className="space-y-1 text-xs leading-relaxed opacity-75">
        <p>
          {then
            ? "Then: 15m candle open · " + utc(then.timestamp)
            : "Historical reference unavailable for this time."}
        </p>
        {price && <p>Now: Orion CEX · {utc(price.last_updated_at)}</p>}
        {values.some((v) => assetKey(v.asset) !== "native") && (
          <p>
            Issued assets use a completed 15m DEX average into XLM. Missing
            issuer-specific quotes stay unavailable.
          </p>
        )}
        <p>
          Estimates, not execution prices.
          {!values.some((v) => v.label !== "Fee charged") &&
            " No proven transfer amount was returned; fee is shown separately."}
        </p>
      </div>
      {amountError && (
        <p>
          {supplied
            ? "Reported transfers could not be verified. Retry in Operations."
            : "Reported transfers could not be verified. Close and reopen to retry."}
        </p>
      )}
      {(history.error || current.error) && (
        <p>Some prices could not be loaded. Close and reopen to retry.</p>
      )}
    </div>
  );
}

function ValueComparison({
  item,
  createdAt,
  then,
  price,
  quoteTime,
  loading,
  stale,
}: {
  item: { label: string; amount: string; asset: string };
  createdAt: string;
  then: number | null;
  price: number | null;
  quoteTime?: string;
  loading: boolean;
  stale: boolean;
}) {
  const native = assetKey(item.asset) === "native";
  const historicalAt = Date.parse(createdAt);
  const currentAt = quoteTime ? Date.parse(quoteTime) : NaN;
  const historicalDex = useTransactionDex(native ? null : transactionDexPath(item.asset, historicalAt));
  const currentDex = useTransactionDex(native ? null : transactionDexPath(item.asset, currentAt));
  const oldRate = native ? 1 : transactionDexReference(historicalDex.data, historicalAt)?.price;
  const newRate = native ? 1 : transactionDexReference(currentDex.data, currentAt)?.price;
  const format = (xlm: number | null, rate?: number) => {
    const value =
      xlm !== null && rate
        ? referenceValue(item.amount, String(xlm * rate))
        : null;
    return value === null
      ? loading || historicalDex.loading || currentDex.loading
        ? "Loading…"
        : "Unavailable"
      : formatTransactionUsdValue(value);
  };
  return (
    <div className="space-y-1">
      <div className="opacity-75">
        {item.label} · {item.amount} {native ? "XLM" : item.asset.split(":")[0]}
      </div>
      <dl className="grid grid-cols-2 gap-x-4 gap-y-1 tabular-nums">
        <dt>At transaction</dt>
        <dd className="text-right">{format(then, oldRate)}</dd>
        <dt>Now{stale ? " · stale" : ""}</dt>
        <dd className="text-right">{format(price, newRate)}</dd>
      </dl>
      {(historicalDex.error || currentDex.error) && (
        <p>Some DEX prices could not be loaded. Close and reopen to retry.</p>
      )}
    </div>
  );
}

function useTransactionDex(path: string | null) {
  const load = useCallback((fresh: boolean) => cachedRead(
    path!, fresh, (value, capturedAt) => parseTransactionDexHistory(value, path!, capturedAt),
  ), [path]);
  return useExplorerQuery(path, load, { refreshInterval: 0 });
}
