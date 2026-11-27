"use client";

import { History20Filled } from "@fluentui/react-icons";
import { PREVIEW_CLAIM_LIFECYCLE } from "@/lib/preview/markets";
import { Widget, WidgetHeader } from "@/motion/widget";
import { cn } from "@/registry/antuikit/lib/utils";
import { PreviewPill } from "./_parts";

/**
 * Stellar · medium · preview (R-MKT-4). A claimable balance's history as
 * steps: created, reserve sponsored, claimed. Orion returns the open balance
 * only, so every value here is sample data.
 */
export function ClaimLifecyclePreviewWidget({ index }: { index?: number }) {
  return (
    <Widget size="medium" index={index} label="Balance history, preview with sample data">
      <WidgetHeader icon={<History20Filled />} tint="var(--ios-indigo)" title="History" subtitle="Created, sponsored, claimed" extra={<PreviewPill requirement="R-MKT-4" />} />
      <ol className="my-auto grid min-w-0 grid-cols-3 gap-2">
        {PREVIEW_CLAIM_LIFECYCLE.map((item, order) => (
          <li key={item.step} className="relative flex min-w-0 flex-col gap-1 pt-4">
            <span aria-hidden="true" className={cn("absolute top-[5px] right-0 left-0 h-[2px] rounded-full", order < 2 ? "bg-ios-indigo/60" : "bg-fill-secondary")} />
            <span aria-hidden="true" className={cn("absolute top-0 left-0 size-3 rounded-full ring-2 ring-widget-surface", order < 2 ? "bg-ios-indigo" : "bg-[var(--ant-color-text-quaternary)]")} />
            <span className="truncate text-[12px] leading-[18px] font-semibold text-heading">{item.step}</span>
            <span className="truncate text-[11px] leading-4 text-secondary tabular">{item.when}</span>
            <span className="line-clamp-2 text-[11px] leading-4 text-tertiary">{item.detail}</span>
          </li>
        ))}
      </ol>
    </Widget>
  );
}
