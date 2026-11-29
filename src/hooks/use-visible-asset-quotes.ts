"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import type { BalanceEntry } from "@/lib/entity-breakdown";
import { accountBalanceIdentity } from "@/lib/account-balances";
import { USDC, type MarketPair } from "@/lib/explorer-discovery";
import { DAY } from "@/lib/asset-price-history";
import { marketHistoryWindowPath, parseMarketHistory } from "@/lib/market-detail";
import { issuedAssetId } from "@/lib/stellar-model";
import { quoteInXlm } from "@/lib/cex-prices";
import { cachedRead } from "./use-explorer-query";
import { useExplorerPaused } from "./explorer-pause-context";
import { usePageVisible } from "./use-page-visible";

interface Quote { pair: MarketPair | null; timestamp: number; readAt: number }
async function readTradeQuote(balance: BalanceEntry, canRead: () => boolean): Promise<Quote | null> {
  const today = Math.floor(Date.now() / DAY) * DAY;
  const base = balance.asset_type === "native" ? "native"
    : balance.asset_type === "credit_alphanum4" || balance.asset_type === "credit_alphanum12"
      ? issuedAssetId(balance.asset_code, balance.asset_issuer, balance.asset_type)
      : null;
  if (base) for (const counter of base === "native" ? [USDC] : ["native", USDC]) {
    if (base === counter) continue;
    // A shared read may finish after suspension. Do not start its fallback.
    if (!canRead()) return null;
    const path = marketHistoryWindowPath({ base, counter }, today - 6 * DAY, today + DAY, DAY, { limit: 1, order: "desc" });
    const raw = await cachedRead<unknown>(path);
    try {
      const bucket = parseMarketHistory(raw, path).records[0];
      if (bucket && Number(bucket.avg) > 0) return {
        pair: { base_asset: base, counter_asset: counter, value: bucket.avg },
        timestamp: Number(bucket.timestamp), readAt: Date.now(),
      };
    } catch {
      // An unusable observation leaves this leg unresolved. Try the supported fallback.
    }
  }
  return { pair: null, timestamp: today, readAt: Date.now() };
}

export function useVisibleAssetQuotes(balances: BalanceEntry[], known: MarketPair[], visible: string[], ready: boolean) {
  const paused = useExplorerPaused();
  const pageVisible = usePageVisible();
  const [quotes, setQuotes] = useState<Record<string, Quote>>({});
  const [loading, setLoading] = useState(false);
  const cache = useRef(new Map<string, Quote>());
  const active = useRef(false);
  const inFlight = useRef(new Set<string>());
  const allowed = useRef(false);
  const pump = useRef<() => void>(() => {});
  useEffect(() => { active.current = true; return () => { active.current = false; }; }, []);
  useEffect(() => {
    allowed.current = ready && pageVisible && !paused;
    const canRead = () => active.current && allowed.current && !document.hidden;
    pump.current = () => {
      if (!canRead()) return;
      for (const balance of balances) {
        if (inFlight.current.size >= 2) break;
        const key = accountBalanceIdentity(balance).key;
        const previous = cache.current.get(key);
        if ((!visible.includes(key) && balance.asset_type !== "native") ||
          balance.liquidity_pool_id || !(Number(balance.balance) > 0) ||
          quoteInXlm(key, known) !== null || inFlight.current.has(key) ||
          (previous && Date.now() - previous.readAt < 60000)) continue;
        inFlight.current.add(key);
        setLoading(true);
        void readTradeQuote(balance, canRead).then((quote) => {
          if (!quote) return;
          cache.current.set(key, quote);
          if (active.current) setQuotes((previous) => ({ ...previous, [key]: quote }));
        }).catch(() => {
          cache.current.set(key, { pair: null, timestamp: 0, readAt: Date.now() });
        }).finally(() => {
          inFlight.current.delete(key);
          // Use the current scheduler after a pause, visibility or input change.
          if (active.current) { pump.current(); setLoading(inFlight.current.size > 0); }
        });
      }
    };
    pump.current();
    return () => { allowed.current = false; };
  }, [balances, known, visible, ready, paused, pageVisible]);
  return useMemo(() => ({ loading, pairs: Object.values(quotes).flatMap((quote) => quote.pair ? [quote.pair] : []),
    timestamps: Object.values(quotes).filter((quote) => quote.pair).map((quote) => quote.timestamp) }), [quotes, loading]);
}
