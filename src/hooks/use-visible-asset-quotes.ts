"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import type { BalanceEntry } from "@/lib/entity-breakdown";
import { accountBalanceIdentity, assetQuotesIncomplete } from "@/lib/account-balances";
import { USDC, type MarketPair } from "@/lib/explorer-discovery";
import { DAY } from "@/lib/asset-price-history";
import { marketHistoryWindowPath, parseMarketHistory } from "@/lib/market-detail";
import { readFailure } from "@/lib/orion-error";
import { rateLimitNotice } from "@/lib/rate-limit-notice";
import { issuedAssetId } from "@/lib/stellar-model";
import { quoteInXlm } from "@/lib/cex-prices";
import { cachedRead } from "./use-explorer-query";
import { useExplorerPaused } from "./explorer-pause-context";
import { usePageVisible } from "./use-page-visible";

interface Quote {
  pair: MarketPair | null;
  timestamp: number;
  readAt: number;
  /** The last read of this quote did not complete, so the pair is what an earlier read left, if anything. */
  failed?: true;
}
class InvalidQuoteEvidence extends Error {}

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
    const bucket = await cachedRead(path, false, (raw) => {
      try {
        return parseMarketHistory(raw, path).records[0];
      } catch (cause) {
        throw new InvalidQuoteEvidence("Invalid market history for this quote.", { cause });
      }
    }).catch((error: unknown) => {
      // Only rejected observations fall back. Transport failures reach the scheduler.
      if (!(error instanceof InvalidQuoteEvidence)) throw error;
    });
    if (bucket && Number(bucket.avg) > 0) return {
      pair: { base_asset: base, counter_asset: counter, value: bucket.avg },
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
  const candidates = useRef(new Map<string, BalanceEntry>());
  const allowed = useRef(false);
  const pump = useRef<() => void>(() => {});
  const releaseRecovery = useRef<(() => void) | null>(null);
  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
      releaseRecovery.current?.();
      releaseRecovery.current = null;
    };
  }, []);
  useEffect(() => {
    allowed.current = ready && pageVisible && !paused;
    const next = new Map<string, BalanceEntry>();
    for (const balance of balances) {
      const key = accountBalanceIdentity(balance).key;
      if ((!visible.includes(key) && balance.asset_type !== "native") ||
        balance.liquidity_pool_id || !(Number(balance.balance) > 0) ||
        quoteInXlm(key, known) !== null) continue;
      next.set(key, balance);
    }
    candidates.current = next;
    const canRead = () => active.current && allowed.current && !document.hidden && releaseRecovery.current === null;
    pump.current = () => {
      if (!canRead()) return;
      for (const [key, balance] of candidates.current) {
        if (inFlight.current.size >= 2) break;
        const previous = cache.current.get(key);
        if (inFlight.current.has(key) || (previous && Date.now() - previous.readAt < 60000)) continue;
        inFlight.current.add(key);
        setLoading(true);
        void readTradeQuote(balance, () => canRead() && candidates.current.has(key)).then((quote) => {
          if (!quote || !active.current || !candidates.current.has(key)) return;
          cache.current.set(key, quote);
          setQuotes((previous) => ({ ...previous, [key]: quote }));
        }).catch((error: unknown) => {
          if (!active.current) return;
          // A read that did not complete keeps what an earlier one found and is marked: it is not "no price".
          if (candidates.current.has(key)) setQuotes((previous) => ({
            ...previous, [key]: { ...(previous[key] ?? { pair: null, timestamp: 0, readAt: Date.now() }), failed: true },
          }));
          if (readFailure(error).status === 429) {
            // Hold both new assets and fallback legs before this slot is released.
            releaseRecovery.current ??= rateLimitNotice.registerRetry(() => {
              releaseRecovery.current?.();
              releaseRecovery.current = null;
              pump.current();
            });
          } else if (candidates.current.has(key)) {
            cache.current.set(key, { pair: null, timestamp: 0, readAt: Date.now() });
          }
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
    timestamps: Object.values(quotes).filter((quote) => quote.pair).map((quote) => quote.timestamp),
    incomplete: assetQuotesIncomplete(quotes, balances, known) }), [quotes, loading, balances, known]);
}
