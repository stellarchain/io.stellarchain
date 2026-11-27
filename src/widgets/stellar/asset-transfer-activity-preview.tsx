"use client";

import { DataBarVertical20Filled } from "@fluentui/react-icons";
import { useState } from "react";
import { PREVIEW_ASSET_TRANSFER_DAYS } from "@/lib/preview/assets";
import { Widget, WidgetHeader } from "@/motion/widget";
import { cn } from "@/registry/antuikit/lib/utils";
import { HERO, PreviewPill, UNIT } from "./_parts";

const DAYS = PREVIEW_ASSET_TRANSFER_DAYS;
const PEAK = Math.max(...DAYS.map((day) => day.transfers));
const AVERAGE = Math.round(DAYS.reduce((sum, day) => sum + day.transfers, 0) / DAYS.length);
const ago = (days: number) => (days === 0 ? "last complete day" : days === 1 ? "1 day earlier" : `${days} days earlier`);

/** Stellar · medium · preview. An asset's transfers per UTC day over thirty days, with distinct senders: sample data, drawn ahead of requirement R-AST-1. Hover or tap a day to read it. */
export function AssetTransferActivityPreviewWidget({ index, code }: { index?: number; code: string }) {
  const [hovered, setHovered] = useState<number | null>(null);
  const focus = hovered === null ? null : DAYS[hovered];
  return (
    <Widget size="medium" index={index} label={`${code} daily transfer activity, preview with sample data`}>
      <WidgetHeader icon={<DataBarVertical20Filled />} tint="var(--ios-orange)" title={<h2>Transfers per day</h2>} subtitle="30 UTC days · distinct senders" extra={<PreviewPill requirement="R-AST-1" />} />
      <div className="mt-2.5 flex min-w-0 items-baseline gap-1.5">
        <span className={cn(HERO, "tabular")}>{(focus ? focus.transfers : AVERAGE).toLocaleString("en-US")}</span>
        <span className={cn(UNIT, "truncate")}>{focus ? `transfers · ${focus.senders.toLocaleString("en-US")} senders · ${ago(focus.daysAgo)}` : "transfers a day on average"}</span>
      </div>
      <div className="mt-auto flex h-[58px] touch-pan-y items-end gap-[3px]" role="img" aria-label="Sample daily transfer counts for thirty days" onPointerLeave={() => setHovered(null)}>
        {DAYS.map((day, i) => (
          <span key={day.daysAgo} className="flex h-full min-w-0 flex-1 items-end" onPointerEnter={() => setHovered(i)} onPointerDown={() => setHovered(i)}>
            <span className={cn("w-full rounded-t-[2px] bg-ios-orange transition-opacity duration-200", hovered !== null && hovered !== i ? "opacity-35" : "opacity-90")} style={{ height: `${Math.max(6, (day.transfers / PEAK) * 100)}%` }} />
          </span>
        ))}
      </div>
    </Widget>
  );
}
