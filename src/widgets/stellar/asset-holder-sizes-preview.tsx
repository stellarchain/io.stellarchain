"use client";

import { DataHistogram20Filled } from "@fluentui/react-icons";
import { useState } from "react";
import { PREVIEW_HOLDER_BUCKETS } from "@/lib/preview/assets";
import { Widget, WidgetHeader } from "@/motion/widget";
import { cn } from "@/registry/antuikit/lib/utils";
import { HERO, PreviewPill, UNIT } from "./_parts";

const BUCKETS = PREVIEW_HOLDER_BUCKETS;
const MOST = Math.max(...BUCKETS.map((bucket) => bucket.accounts));
const ALL = BUCKETS.reduce((sum, bucket) => sum + bucket.accounts, 0);
const compact = new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 });

/** Stellar · medium · preview. An asset's trustline accounts grouped by the size of their balance, and the share of supply each group holds: sample data, drawn ahead of requirement R-AST-2. Hover or tap a group to read it. */
export function AssetHolderSizesPreviewWidget({ index, code }: { index?: number; code: string }) {
  const [hovered, setHovered] = useState<number | null>(null);
  const focus = hovered === null ? null : BUCKETS[hovered];
  return (
    <Widget size="medium" index={index} label={`${code} holders by balance size, preview with sample data`}>
      <WidgetHeader icon={<DataHistogram20Filled />} tint="var(--ios-teal)" title={<h2>Holders by balance size</h2>} subtitle={`Every trustline · ${code}`} extra={<PreviewPill requirement="R-AST-2" />} />
      <div className="mt-2.5 flex min-w-0 items-baseline gap-1.5">
        <span className={cn(HERO, "tabular")}>{compact.format(focus ? focus.accounts : ALL)}</span>
        <span className={cn(UNIT, "truncate")}>{focus ? `accounts hold ${focus.label} ${code} · ${focus.supplyShare.toFixed(1)}% of supply` : "trustline accounts in six size groups"}</span>
      </div>
      <div className="mt-auto flex touch-pan-y items-end gap-1.5" role="img" aria-label="Sample count of holders in each balance range" onPointerLeave={() => setHovered(null)}>
        {BUCKETS.map((bucket, i) => (
          <span key={bucket.label} className="flex min-w-0 flex-1 flex-col gap-1" onPointerEnter={() => setHovered(i)} onPointerDown={() => setHovered(i)}>
            <span className="flex h-[40px] items-end">
              <span className={cn("w-full rounded-t-[3px] bg-ios-teal transition-opacity duration-200", hovered !== null && hovered !== i ? "opacity-35" : "opacity-90")} style={{ height: `${Math.max(6, (bucket.accounts / MOST) * 100)}%` }} />
            </span>
            <span className="truncate text-center text-[10px] leading-3 text-tertiary tabular">{bucket.label}</span>
          </span>
        ))}
      </div>
    </Widget>
  );
}
