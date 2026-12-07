"use client";

import { useMemo } from "react";
import type { BalanceEntry } from "@/lib/entity-breakdown";
import { accountBalanceIdentity, accountValuationError, valueAccountBalances } from "@/lib/account-balances";
import type { Collection, PriceDay } from "@/lib/explorer-discovery";
import { useExplorerRead } from "./use-explorer-query";
import { useVisibleAssetQuotes } from "./use-visible-asset-quotes";
import { useCexLatest } from "./use-cex-prices";
import { IS_MAINNET } from "@/lib/orion-origin.mjs";
import { quoteIsStale } from "@/lib/cex-prices";

export function useAccountValuation(balances: BalanceEntry[]) {
  const cex = useCexLatest();
  const xlmUsd = cex.data?.quote.usd.price ?? null;
  const prices = useExplorerRead<Collection<PriceDay>>(IS_MAINNET ? "/statistics/markets/vwap?limit=1&order=desc" : null);
  const quoteDay = prices.data?._embedded.records[0];
  const primaryPairs = useMemo(() => quoteDay?.breakdown ?? [], [quoteDay]);
  const assetKeys = useMemo(() => balances.map((balance) => accountBalanceIdentity(balance).key), [balances]);
  const extra = useVisibleAssetQuotes(balances, primaryPairs, assetKeys, IS_MAINNET && !prices.loading);
  const model = useMemo(() => valueAccountBalances(balances, [...primaryPairs, ...extra.pairs], xlmUsd), [balances, primaryPairs, extra.pairs, xlmUsd]);
  const quoteTimes = [...(quoteDay ? [Date.parse(quoteDay.timestamp)] : []), ...extra.timestamps].filter(Number.isFinite);
  const quoteTimestamp = quoteTimes.length ? Math.min(...quoteTimes) : undefined;
  const loading = prices.loading || extra.loading || cex.loading;
  const cexTimestamp = cex.data?.quote.usd.last_updated_at;
  const stale = !!cex.data && (cex.stale || quoteIsStale(cex.data, cex.updatedAt ?? 0));
  // A per-asset quote that could not be read is a gap in the valuation like the two shared reads.
  const error = accountValuationError({ prices: prices.error, cex: cex.error, quotesIncomplete: extra.incomplete });
  return useMemo(() => ({
    model,
    loading,
    error,
    quoteTimestamp,
    cexTimestamp,
    stale,
  }), [model, loading, error, quoteTimestamp, cexTimestamp, stale]);
}

export type AccountValuation = ReturnType<typeof useAccountValuation>;
