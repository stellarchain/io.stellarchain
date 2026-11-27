"use client";

import { ArrowSwap20Filled } from "@fluentui/react-icons";
import { useState } from "react";
import { AnimatedNumber } from "@/motion/animated-number";
import { Widget, WidgetHeader } from "@/motion/widget";
import { cn } from "@/registry/antuikit/lib/utils";
import { HERO, Placeholder, UNIT } from "./_parts";
import { SegmentBar, SERIES_TINTS } from "./_assets-parts";

export interface TransferKind {
  /** The evidence behind a transfer, as the index names it: Payment, Path payment, Mint and so on. */
  kind: string;
  count: number;
}

/** Stellar · medium. The transfers loaded for an asset, by the evidence behind them: the count, and a segmented track of payments, path payments, Soroban transfers, mints and the rest. Hover a kind to read its count. */
export function AssetTransferMixWidget({ index, kinds, loading, partial }: { index?: number; kinds: TransferKind[]; loading: boolean; /** Whether the source said its transfer history is partial. */ partial: boolean }) {
  const [active, setActive] = useState<string | null>(null);
  const total = kinds.reduce((sum, row) => sum + row.count, 0);
  const rows = [...kinds].sort((a, b) => b.count - a.count).map((row, i) => ({ ...row, tint: SERIES_TINTS[i % SERIES_TINTS.length], share: total ? (row.count / total) * 100 : 0 }));
  const focus = rows.find((row) => row.kind === active) ?? null;
  return (
    <Widget size="medium" index={index} label="Loaded transfers by evidence">
      <div className="@container flex min-h-0 flex-1 flex-col">
        <WidgetHeader icon={<ArrowSwap20Filled />} tint="var(--ios-blue)" title={<h2>Loaded transfers</h2>} subtitle={`By evidence · ${partial ? "partial history" : "indexed history"} · newest first`} />
        <div className="mt-2.5 flex min-w-0 items-baseline gap-1.5">
          {loading ? <Placeholder className="h-7 w-20" /> : <AnimatedNumber value={focus ? focus.count : total} className={HERO} />}
          <span className={cn(UNIT, "truncate")}>{focus ? `${focus.kind.toLowerCase()} · ${focus.share.toFixed(1)}% of loaded` : total === 1 ? "transfer on this page" : "transfers on this page"}</span>
        </div>
        {loading ? (
          <Placeholder className="mt-auto h-3 w-full rounded-full" />
        ) : rows.length ? (
          <div className="mt-auto flex min-w-0 flex-col gap-2">
            {/* Whole percents: the list is live, and a track that re-springs on every ledger for a fraction of a percent never rests. */}
            <SegmentBar segments={rows.map((row) => ({ key: row.kind, label: row.kind, share: Math.round(row.share), tint: row.tint }))} index={index} active={active} onActive={setActive} className="h-3" />
            <ul className="grid grid-cols-2 gap-x-4 gap-y-0.5 @min-[520px]:grid-cols-4" onMouseLeave={() => setActive(null)}>
              {rows.slice(0, 4).map((row) => (
                <li key={row.kind} onMouseEnter={() => setActive(row.kind)} className={cn("flex min-w-0 items-center gap-1.5 text-[11px] leading-[18px] transition-opacity duration-200", active && active !== row.kind && "opacity-50")}>
                  <span aria-hidden className="size-1.5 shrink-0 rounded-full" style={{ background: row.tint }} />
                  <span className="truncate text-secondary">{row.kind}</span>
                  <span className="ml-auto shrink-0 font-medium text-heading tabular">{row.count.toLocaleString("en-US")}</span>
                </li>
              ))}
            </ul>
          </div>
        ) : (
          <p className="mt-auto rounded-xl bg-fill-quaternary px-3 py-2 text-[11px] text-tertiary">No transfer has loaded for this asset yet.</p>
        )}
      </div>
    </Widget>
  );
}
