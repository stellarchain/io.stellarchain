"use client";

import { CurrencyDollarEuro20Filled } from "@fluentui/react-icons";
import type { CexLatest } from "@/lib/cex-prices";
import { marketUtc } from "@/lib/market-detail";
import { Figure, Meter } from "./_markets-parts";
import { HERO } from "./_parts";
import { FigureTile, reading } from "./figure-tile";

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
    <FigureTile
      index={index}
      label="XLM to USD reference price"
      icon={<CurrencyDollarEuro20Filled />}
      tint="var(--ios-yellow)"
      title="XLM / USD"
      subtitle="Orion CEX reference"
      figure={reading(usd?.price, loading, "No current quote")}
      draw={(price) => (
        <span title={usd ? `Observed ${marketUtc(usd.last_updated_at)}` : undefined} className="min-w-0 leading-none">
          <Figure value={price} prefix="$" format={{ minimumFractionDigits: 4, maximumFractionDigits: 4 }} className={HERO} />
        </span>
      )}
      note={!usd ? "Reading the reference…" : quoteStale ? "Stale reference" : moved === null ? "24h change unavailable" : `${moved > 0 ? "+" : ""}${moved.toFixed(2)}% in 24 hours`}
    >
      <Meter value={moved} band={BAND} index={index} labels={[`−${BAND}%`, "24h", `+${BAND}%`]} className="mt-auto" />
    </FigureTile>
  );
}
