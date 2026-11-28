"use client";

import { ArrowSwap20Filled } from "@fluentui/react-icons";
import { PREVIEW_TOKEN_TRANSFERS } from "@/lib/preview/contracts";
import { Widget, WidgetHeader } from "@/motion/widget";
import { cn } from "@/registry/antuikit/lib/utils";
import { HERO, META, PreviewPill, UNIT } from "./_parts";
import { TIGHT_HIDE } from "./_contracts-parts";

/**
 * Stellar · medium · PREVIEW (R-CON-6). A contract token's transfers per UTC
 * day, with the latest day's mints and burns. Sample data: Orion does not yet
 * expose a token's transfer events as daily totals.
 */
export function ContractTokenTransfersPreviewWidget({ index }: { index?: number }) {
  const days = PREVIEW_TOKEN_TRANSFERS;
  const latest = days[days.length - 1];
  const peak = Math.max(...days.map((day) => day.transfers));
  return (
    <Widget size="medium" index={index} label="Token transfers (preview, sample data)">
      <WidgetHeader icon={<ArrowSwap20Filled />} tint="var(--ios-green)" title="Token transfers" subtitle="Per UTC day · sample data" extra={<PreviewPill requirement="R-CON-6" />} />
      <div className="mt-2.5 flex min-w-0 items-baseline gap-1.5">
        <span className={HERO}>{latest.transfers.toLocaleString("en-US")}</span>
        <span className={cn(UNIT, "truncate")}>transfers on the latest day</span>
      </div>
      <p className={cn(META, TIGHT_HIDE)}>
        {latest.mints} mints · {latest.burns} burns · {days.length} sample days
      </p>
      <div className="mt-auto flex h-[44px] min-h-0 items-end gap-[3px]" aria-hidden>
        {days.map((day, at) => (
          <span key={at} className={cn("min-w-0 flex-1 rounded-t-[3px] bg-ios-green", at < days.length - 1 && "opacity-45")} style={{ height: `${(day.transfers / peak) * 100}%` }} />
        ))}
      </div>
    </Widget>
  );
}
