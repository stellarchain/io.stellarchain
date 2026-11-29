"use client";

import { CurrencyDollarEuro20Filled } from "@fluentui/react-icons";
import type { CexLatest } from "@/lib/cex-prices";
import { marketUtc } from "@/lib/market-detail";
import { Widget, WidgetHeader } from "@/motion/widget";
import { Figure, Meter } from "./_markets-parts";
import { HERO, META, Placeholder } from "./_parts";

const BAND = 10;

/** Stellar · small. The XLM/USD reference every estimate on the page is priced with, with rolling digits, over a meter of its 24h change. */
export function PoolXlmReferenceWidget({ index, usd, loading, quoteStale }: {
  index?: number;
  usd: CexLatest["quote"]["usd"] | undefined;
  loading: boolean;
  quoteStale: boolean;
}) {
  const moved = usd?.percent_change_24h ?? null;
  return (
    <Widget size="small" index={index} label="XLM to USD reference price">
      <WidgetHeader icon={<CurrencyDollarEuro20Filled />} tint="var(--ios-yellow)" title="XLM / USD" subtitle="Orion CEX reference" />
      <div className="mt-2.5 min-w-0" title={usd ? `Observed ${marketUtc(usd.last_updated_at)}` : undefined}>
        {loading ? (
          <Placeholder className="h-7 w-24" />
        ) : usd ? (
          <Figure value={usd.price} prefix="$" format={{ minimumFractionDigits: 4, maximumFractionDigits: 4 }} className={HERO} />
        ) : (
          <span className={HERO}>—</span>
        )}
      </div>
      <p className={META}>
        {!usd ? (loading ? "Reading the reference…" : "No current quote") : quoteStale ? "Stale reference" : moved === null ? "24h change unavailable" : `${moved > 0 ? "+" : ""}${moved.toFixed(2)}% in 24 hours`}
      </p>
      <Meter value={moved} band={BAND} index={index} labels={[`−${BAND}%`, "24h", `+${BAND}%`]} className="mt-auto" />
    </Widget>
  );
}
