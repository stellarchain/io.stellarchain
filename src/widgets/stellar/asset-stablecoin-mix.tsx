"use client";

import { DataPie20Filled } from "@fluentui/react-icons";
import Link from "next/link";
import { useState } from "react";
import { AnimatedNumber } from "@/motion/animated-number";
import { Widget, WidgetHeader } from "@/motion/widget";
import { cn } from "@/registry/antuikit/lib/utils";
import { Tooltip } from "@/widgets/stellar/_controls";
import { HERO, Placeholder, UNIT } from "./_parts";
import { SegmentBar, SERIES_TINTS } from "./_assets-parts";

export interface StablecoinTransfers {
  /** `CODE:ISSUER`, the asset's full identity. */
  asset: string;
  code: string;
  count: number;
}

/** Stellar · medium. The day's stablecoin transfers split by asset: a segmented track that grows per asset, each in its own colour; hover or focus an asset to read its count and share. */
export function AssetStablecoinMixWidget({
  index,
  transfers,
  subtitle,
  loading,
  unavailable,
}: {
  index?: number;
  /** Per-asset transfer counts; null when the source reported a value it cannot be summed from. */
  transfers: StablecoinTransfers[] | null;
  subtitle: string;
  loading: boolean;
  /** Why the mix cannot be shown, when it cannot. */
  unavailable?: string;
}) {
  const [active, setActive] = useState<string | null>(null);
  const total = transfers?.reduce((sum, row) => sum + row.count, 0) ?? null;
  const rows = (transfers ?? []).map((row, i) => ({ ...row, tint: SERIES_TINTS[i % SERIES_TINTS.length], share: total ? (row.count / total) * 100 : null }));
  // The asset under the pointer, or the one that carries most of the day.
  const lead = rows.reduce<(typeof rows)[number] | null>((best, row) => (!best || row.count > best.count ? row : best), null);
  const focus = rows.find((row) => row.asset === active) ?? lead;
  return (
    <Widget size="medium" index={index} label="Stablecoin transfer mix">
      <WidgetHeader
        icon={<DataPie20Filled />}
        tint="var(--ios-mint)"
        title={
          <Tooltip title="Share of per-asset transfer counts for the tracked stablecoins. This is not a count of unique transactions.">
            <span className="cursor-help underline decoration-[var(--ant-color-text-quaternary)] decoration-dotted underline-offset-4">Stablecoin mix</span>
          </Tooltip>
        }
        subtitle={subtitle}
      />
      <div className="mt-2.5 flex items-baseline gap-1.5">
        {loading && !transfers ? (
          <Placeholder className="h-7 w-24" />
        ) : !focus || focus.share === null ? (
          <span className={HERO}>—</span>
        ) : (
          <AnimatedNumber value={focus.share / 100} format={{ style: "percent", minimumFractionDigits: 1, maximumFractionDigits: 1 }} className={HERO} />
        )}
        {focus && (
          <span className={cn(UNIT, "flex min-w-0 items-center gap-1 truncate")}>
            <span className="size-1.5 shrink-0 rounded-full" style={{ background: focus.tint }} />
            {focus.code} · {focus.count.toLocaleString("en-US")} of {total!.toLocaleString("en-US")} transfers
          </span>
        )}
      </div>
      {rows.length && total ? (
        <div className="mt-auto">
          <SegmentBar segments={rows.map((row) => ({ key: row.asset, label: row.code, share: row.share, tint: row.tint }))} index={index} active={active} onActive={setActive} className="h-3" />
          <ul className="mt-2 flex h-6 flex-wrap items-center gap-x-3 overflow-hidden" onMouseLeave={() => setActive(null)}>
            {rows.map((row) => (
              <li key={row.asset} className="min-w-0 shrink-0">
                <Link
                  href={"/assets/" + encodeURIComponent(row.asset)}
                  title={`${row.count.toLocaleString("en-US")} transfers · ${row.asset}`}
                  onMouseEnter={() => setActive(row.asset)}
                  onFocus={() => setActive(row.asset)}
                  onBlur={() => setActive(null)}
                  className={cn(
                    "flex min-h-6 items-center gap-1 rounded-sm text-[11px] whitespace-nowrap outline-none transition-colors duration-200 focus-visible:ring-2 focus-visible:ring-ios-blue",
                    active === row.asset ? "font-medium text-heading" : "text-tertiary hover:text-heading",
                  )}
                >
                  <span className="size-1.5 rounded-full" style={{ background: row.tint }} />
                  {row.code}
                  <span className="tabular">{row.share!.toFixed(1)}%</span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <p className="mt-auto rounded-xl bg-fill-quaternary px-3 py-2 text-[11px] text-tertiary">
          {loading && !transfers ? "Loading the transfer mix…" : (unavailable ?? (total === 0 ? "No transfers recorded." : "Transfer mix unavailable."))}
        </p>
      )}
    </Widget>
  );
}
