"use client";

import { Add16Regular, Alert20Filled, ArrowSwap16Regular, Code16Regular, DataTrending16Regular, Wallet16Regular } from "@fluentui/react-icons";
import type { ReactNode } from "react";
import { PREVIEW_ALERT_RULES, type PreviewAlertKind } from "@/lib/preview/monitoring";
import { Widget, WidgetHeader } from "@/motion/widget";
import { cn } from "@/registry/antuikit/lib/utils";
import { META, PreviewPill } from "./_parts";

const KIND: Record<PreviewAlertKind, { icon: ReactNode; tint: string; label: string }> = {
  balance: { icon: <Wallet16Regular />, tint: "bg-ios-teal/15 text-ios-teal", label: "Balance" },
  payment: { icon: <ArrowSwap16Regular />, tint: "bg-ios-blue/15 text-ios-blue", label: "Payment" },
  executable: { icon: <Code16Regular />, tint: "bg-ios-purple/15 text-ios-purple", label: "Executable" },
  price: { icon: <DataTrending16Regular />, tint: "bg-ios-green/15 text-ios-green", label: "Price" },
};
const UNAVAILABLE = "Preview: alerts are not available. Nothing is stored or sent.";

/**
 * Stellar · large, PREVIEW (R-MON-1). An alert rule builder for watched
 * records: a rule is a watched record, a condition and a threshold, with a
 * switch. Sample rules and inert controls until an alert service exists to
 * store rules, evaluate them against new ledgers and deliver them. The live
 * counterpart today is "Since you last looked", which compares on a visit.
 */
export function AlertsRulesPreviewWidget({ index, className }: { index?: number; className?: string }) {
  return (
    <Widget size="large" index={index} label="Alert rules (preview, sample data)" className={className}>
      <WidgetHeader icon={<Alert20Filled />} tint="var(--ios-orange)" title="Alert rules" subtitle="Be told when a watched record changes" extra={<PreviewPill requirement="R-MON-1" />} />
      <ul className="mt-2.5 flex min-h-0 flex-1 flex-col" aria-label="Sample alert rules">
        {PREVIEW_ALERT_RULES.map((rule, order) => (
          <li key={rule.kind} className={cn("flex min-h-0 flex-1 items-center gap-2.5", order > 0 && "border-t-[0.5px] border-split")}>
            <span aria-hidden className={cn("grid size-7 shrink-0 place-items-center rounded-full", KIND[rule.kind].tint)}>
              {KIND[rule.kind].icon}
            </span>
            <span className="flex min-w-0 flex-1 flex-col leading-tight">
              <span className="truncate text-[13px] font-medium text-heading">{rule.subject}</span>
              <span className="truncate text-[11px] text-tertiary">
                {rule.condition} <span className="rounded-[5px] border-[0.5px] border-dashed border-split px-1 font-medium text-secondary tabular">{rule.threshold}</span>
              </span>
            </span>
            {/* The look of a switch, without the role: there is nothing to switch. */}
            <span title={UNAVAILABLE} className="relative h-4 w-7 shrink-0 rounded-full border-[0.5px] border-dashed border-split bg-fill-quaternary">
              <span aria-hidden className={cn("absolute top-[1.5px] size-3 rounded-full", rule.enabled ? "right-[1.5px] bg-[var(--ant-color-text-tertiary)]" : "left-[1.5px] bg-fill-secondary")} />
              <span className="sr-only">{rule.enabled ? "On" : "Off"} in the sample; not operable</span>
            </span>
          </li>
        ))}
      </ul>
      <div className="mt-2 flex items-center gap-2">
        <button
          type="button"
          disabled
          title={UNAVAILABLE}
          className="inline-flex h-6 shrink-0 cursor-not-allowed items-center gap-1 rounded-full border-[0.5px] border-dashed border-split px-2 text-[11px] font-medium text-tertiary"
        >
          <Add16Regular aria-hidden />
          New rule
        </button>
        <p className={cn(META, "min-w-0 flex-1")}>Not available yet: nothing is stored or sent</p>
      </div>
    </Widget>
  );
}
