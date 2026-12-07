"use client";

import { Drop20Filled } from "@fluentui/react-icons";
import { InfoTooltip } from "@/components/ui/info-tooltip";
import type { PriceDay } from "@/lib/explorer-discovery";
import { poolSummary, type PoolDirectoryRow } from "@/lib/pool-directory";
import { Widget, WidgetHeader } from "@/motion/widget";
import { Figure, SplitBar } from "./_markets-parts";
import { HERO, META, Placeholder, UNIT } from "./_parts";

const TINTS = ["var(--ios-blue)", "var(--ios-teal)", "var(--ios-indigo)", "var(--ant-color-text-quaternary)"];

/**
 * Stellar · large. Estimated USD liquidity of the pools in view with rolling
 * digits, how many pools could be priced, and how the three largest pools and
 * the rest share it as a split bar with its legend. A total for the loaded
 * view, never the whole network.
 */
const USD = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", notation: "compact", maximumFractionDigits: 2 });

export function PoolLiquidityWidget({ index, rows, quote, loading, scope }: { index?: number; rows: PoolDirectoryRow[]; quote: PriceDay | null; loading: boolean; scope: string }) {
  const summary = poolSummary(rows);
  const ranked = rows.filter((row) => row.liquidity !== null && row.liquidity > 0).sort((a, b) => b.liquidity! - a.liquidity!);
  const split = ranked.slice(0, 3).map((row) => ({ key: row.id, label: row.pair, value: row.liquidity! }));
  if (ranked.length > 3) split.push({ key: "other", label: ranked.length === 4 ? ranked[3].pair : "Other pools", value: ranked.slice(3).reduce((sum, row) => sum + row.liquidity!, 0) });
  const total = summary.liquidity;
  const referenceDate = quote ? new Date(quote.timestamp).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }) : null;
  const partial = quote?.complete === false || quote?.timestamp.slice(0, 10) === new Date().toISOString().slice(0, 10);
  return (
    <Widget size="large" index={index} label="Estimated liquidity in this view">
      <WidgetHeader
        icon={<Drop20Filled />}
        tint="var(--ios-blue)"
        title="Liquidity in this view"
        subtitle={scope}
        extra={
          <InfoTooltip label="About priced liquidity">
            Estimated value of both reserves in each fully valued pool. Unpriced pools are excluded. This is a total for the loaded view, not the whole network.
          </InfoTooltip>
        }
      />
      <div className="mt-3 flex items-baseline gap-1.5">
        {loading ? (
          <Placeholder className="h-[34px] w-36" />
        ) : total === null ? (
          <span className={`${HERO} text-[34px]`}>—</span>
        ) : (
          <Figure value={total} format={{ style: "currency", currency: "USD", notation: "compact", maximumFractionDigits: 2 }} className={`${HERO} text-[34px]`} />
        )}
        <span className={UNIT}>USD estimate</span>
      </div>
      <p className={`${META} mt-1`}>{loading ? "Reading reserves and reference prices…" : `${summary.priced} of ${rows.length} pools priced`}</p>

      {loading ? (
        <Placeholder className="mt-4 min-h-0 w-full flex-1 rounded-xl" />
      ) : total !== null && total > 0 && split.length > 0 ? (
        <div className="mt-4 flex min-h-0 flex-1 flex-col gap-3">
          <SplitBar index={index} className="h-3" parts={split.map((part, i) => ({ ...part, color: TINTS[i] }))} />
          {/* Rows share the height that is left, so a short view fills the cell instead of leaving it bare. */}
          <ul aria-label="Share of priced liquidity" className="flex min-h-0 flex-1 flex-col">
            {split.map((part, i) => (
              <li key={part.key} className="flex max-h-12 min-h-7 min-w-0 flex-1 items-center gap-2 border-split text-[12px] not-first:border-t-[0.5px]">
                <span aria-hidden="true" className="size-2 shrink-0 rounded-full" style={{ background: TINTS[i] }} />
                <span className="min-w-0 flex-1 truncate text-secondary">{part.label}</span>
                <span className="shrink-0 text-tertiary tabular">{USD.format(part.value)}</span>
                <span className="w-12 shrink-0 text-right font-medium text-heading tabular">{((part.value / total) * 100).toFixed(1)}%</span>
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <p className="my-auto text-[12px] leading-[18px] text-tertiary">No pool in this view could be priced.</p>
      )}
      <p className="mt-auto truncate pt-2 text-[10px] leading-none text-tertiary" title="Estimates from reported reserves; unpriced pools are excluded.">
        {referenceDate ? `Reference prices: ${referenceDate} · UTC${partial ? " · day in progress" : ""}` : "Reference prices unavailable"}
      </p>
    </Widget>
  );
}
