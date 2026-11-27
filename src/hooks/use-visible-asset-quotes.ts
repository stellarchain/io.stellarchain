"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import type { BalanceEntry } from "@/lib/entity-breakdown";
import { accountBalanceIdentity } from "@/lib/account-balances";
import { USDC, type Collection, type MarketPair } from "@/lib/explorer-discovery";
import { quoteInXlm } from "@/lib/cex-prices";
import { cachedRead } from "./use-explorer-query";
import { useExplorerPaused } from "./explorer-pause-context";
import { usePageVisible } from "./use-page-visible";

interface TradeBucket { timestamp: string; avg: string }
interface Quote { pair: MarketPair | null; timestamp: number; readAt: number }
const DAY = 86400000;
async function readTradeQuote(balance: BalanceEntry, canRead: () => boolean): Promise<Quote | null> {
  const today = Math.floor(Date.now() / DAY) * DAY;
  const identity = accountBalanceIdentity(balance);
  const [, usdcIssuer] = USDC.split(":");
  for (const counter of balance.asset_type === "native" ? ["USDC"] : ["native", "USDC"]) {
    // A shared read may finish after suspension. Do not start its fallback.
    if (!canRead()) return null;
    const params = new URLSearchParams({ base_asset_type: balance.asset_type,
      counter_asset_type: counter === "native" ? "native" : "credit_alphanum4",
      start_time: String(today - 6 * DAY), end_time: String(today + DAY), resolution: String(DAY), limit: "1", order: "desc" });
    if (balance.asset_code && balance.asset_issuer) {
      params.set("base_asset_code", balance.asset_code); params.set("base_asset_issuer", balance.asset_issuer);
    }
    if (counter === "USDC") { params.set("counter_asset_code", "USDC"); params.set("counter_asset_issuer", usdcIssuer); }
    const page = await cachedRead<Collection<TradeBucket>>("/trade_aggregations?" + params);
    const bucket = page._embedded.records[0];
    if (bucket && Number.isFinite(Number(bucket.timestamp)) && Number.isFinite(Number(bucket.avg)) && Number(bucket.avg) > 0) return {
      pair: { base_asset: identity.key === "XLM" ? "native" : identity.key,
        counter_asset: counter === "native" ? "native" : USDC, value: bucket.avg },
      timestamp: Number(bucket.timestamp), readAt: Date.now(),
    };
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
