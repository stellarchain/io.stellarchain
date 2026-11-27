"use client";

import { DataPie20Filled } from "@fluentui/react-icons";
import { type ReactNode, useState } from "react";
import { shorten } from "@/lib/stellar-model";
import { AnimatedNumber } from "@/motion/animated-number";
import { Widget, WidgetHeader } from "@/motion/widget";
import { cn } from "@/registry/antuikit/lib/utils";
import { Tooltip } from "@/widgets/stellar/_controls";
import { HERO, Placeholder, UNIT } from "./_parts";
import { DotPill, SegmentBar, SERIES_TINTS } from "./_assets-parts";

export interface HolderShare {
  /** The holder's address; null for all remaining loaded addresses. */
  address: string | null;
  /** Share of the combined loaded balance, 0 to 100. */
  share: number;
  /** Whether the balance behind the share is above zero. */
  positive: boolean;
}

const percentage = (share: number, positive = true) => (share < 0.01 && positive ? "<0.01%" : `${share.toFixed(2)}%`);

/** Stellar · medium. The balances loaded from an asset's holder index: their combined amount, and a segmented track of the five largest and the rest. Hover a holder to read its share; shares compare loaded balances, never total supply. */
export function AssetHolderSharesWidget({
  index,
  className,
  code,
  total,
  exact,
  shares,
  coverage,
  loading,
  empty,
  extra,
}: {
  index?: number;
  className?: string;
  code: string;
  /** The combined loaded balance as a number, or null when it cannot be summed. */
  total: number | null;
  /** The same amount, exact, for the hover title. */
  exact: string;
  shares: HolderShare[];
  /** What the source says about its index; null until it has answered. */
  coverage: "complete" | "partial" | null;
  loading: boolean;
  /** Why there is no distribution, when there is none. */
  empty: string;
  /** Controls for the header, such as a refresh button. */
  extra?: ReactNode;
}) {
  const [active, setActive] = useState<string | null>(null);
  const rows = shares.map((share, i) => ({ ...share, key: share.address ?? "other", tint: share.address ? SERIES_TINTS[i % SERIES_TINTS.length] : "var(--ant-color-text-quaternary)" }));
  const focus = rows.find((row) => row.key === active) ?? null;
  return (
    <Widget size="medium" index={index} className={className} label="Loaded holder balances">
      {/* Its own container: the legend is one row when the widget is four cells wide. */}
      <div className="@container flex min-h-0 flex-1 flex-col">
        <WidgetHeader
          icon={<DataPie20Filled />}
          tint="var(--ios-blue)"
          title={
            <Tooltip title="Each balance is divided by the combined loaded balance. This is not a percentage of total supply or a global concentration measure.">
              <h2 tabIndex={0} className="cursor-help truncate rounded-sm underline decoration-[var(--ant-color-text-quaternary)] decoration-dotted underline-offset-4 outline-none focus-visible:ring-2 focus-visible:ring-ios-blue">
                Loaded balances
              </h2>
            </Tooltip>
          }
          subtitle="Shares compare loaded balances, not total supply"
          extra={
            <div className="flex shrink-0 items-center gap-1.5">
              {coverage && <DotPill tint={coverage === "complete" ? "var(--ios-green)" : "var(--ios-yellow)"}>{coverage === "complete" ? "Complete index" : "Partial index"}</DotPill>}
              {extra}
            </div>
          }
        />
        <div className="mt-2.5 flex min-w-0 items-baseline gap-1.5" title={focus ? undefined : `${exact} ${code}`}>
          {loading ? (
            <Placeholder className="h-7 w-28" />
          ) : focus ? (
            <AnimatedNumber value={focus.share / 100} format={{ style: "percent", minimumFractionDigits: 2, maximumFractionDigits: 2 }} className={HERO} />
          ) : total === null ? (
            <span className={HERO}>—</span>
          ) : (
            <AnimatedNumber value={total} format={{ notation: "compact", maximumFractionDigits: 2 }} className={HERO} />
          )}
          <span className={cn(UNIT, "truncate")}>{focus ? `of loaded balances · ${focus.address ? shorten(focus.address, 4) : "all other loaded addresses"}` : `${code} combined`}</span>
        </div>
        {loading ? (
          <Placeholder className="mt-auto h-3 w-full rounded-full" />
        ) : rows.length ? (
          <section aria-label="Loaded balance distribution" className="mt-auto flex min-w-0 flex-col gap-2">
            <div role="img" aria-label="Largest five loaded balances and all remaining loaded balances">
              <SegmentBar segments={rows.map((row) => ({ key: row.key, label: row.address ? shorten(row.address, 4) : "Others", share: row.share, tint: row.tint }))} index={index} active={active} onActive={setActive} className="h-3" />
            </div>
            <ul className="grid grid-cols-3 gap-x-4 gap-y-0.5 @min-[700px]:grid-cols-6" onMouseLeave={() => setActive(null)}>
              {rows.map((row) => (
                <li
                  key={row.key}
                  onMouseEnter={() => setActive(row.key)}
                  title={row.address ?? "All remaining loaded addresses"}
                  className={cn("flex min-w-0 items-center gap-1.5 text-[11px] leading-[18px] transition-opacity duration-200", active && active !== row.key && "opacity-50")}
                >
                  <span aria-hidden className="size-1.5 shrink-0 rounded-full" style={{ background: row.tint }} />
                  <span className="truncate font-mono text-tertiary">{row.address ? shorten(row.address, 3) : "Others"}</span>
                  <span className="ml-auto shrink-0 font-medium text-heading tabular">{percentage(row.share, row.positive)}</span>
                </li>
              ))}
            </ul>
          </section>
        ) : (
          <p className="mt-auto rounded-xl bg-fill-quaternary px-3 py-2 text-[11px] text-tertiary">{empty}</p>
        )}
      </div>
    </Widget>
  );
}
