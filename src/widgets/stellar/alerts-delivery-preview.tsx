"use client";

import { Chat16Regular, Mail16Regular, Phone16Regular, PlugConnected16Regular, Send20Filled } from "@fluentui/react-icons";
import type { ReactNode } from "react";
import { PREVIEW_ALERT_CHANNELS, PREVIEW_ALERT_DELIVERY, type PreviewAlertChannel } from "@/lib/preview/monitoring";
import { Widget, WidgetHeader } from "@/motion/widget";
import { cn } from "@/registry/antuikit/lib/utils";
import { META, PreviewPill } from "./_parts";

const ICON: Record<PreviewAlertChannel["id"], ReactNode> = {
  email: <Mail16Regular />,
  webhook: <PlugConnected16Regular />,
  chat: <Chat16Regular />,
  push: <Phone16Regular />,
};

/**
 * Stellar · medium, PREVIEW (R-MON-1). Where alerts would be delivered and how
 * the sample week went, per channel. Nothing here connects a channel: the
 * preview has no field for an address, a number or a token, and stores none.
 * Sample figures until an alert service delivers and reports.
 */
export function AlertsDeliveryPreviewWidget({ index, className }: { index?: number; className?: string }) {
  const delivery = PREVIEW_ALERT_DELIVERY;
  return (
    <Widget size="medium" index={index} label="Alert delivery (preview, sample data)" className={className}>
      <WidgetHeader icon={<Send20Filled />} tint="var(--ios-indigo)" title="Alert delivery" subtitle="Channels, and a sample week" extra={<PreviewPill requirement="R-MON-1" />} />
      <ul className="mt-2.5 grid min-h-0 flex-1 grid-cols-4 gap-2" aria-label="Sample delivery channels">
        {PREVIEW_ALERT_CHANNELS.map((channel) => (
          <li key={channel.id} className="flex min-w-0 flex-col items-center justify-center gap-1 rounded-2xl border-[0.5px] border-dashed border-split px-0.5" title="Preview: no channel can be connected. No contact detail is collected.">
            <span aria-hidden className="grid size-7 shrink-0 place-items-center rounded-full bg-fill-tertiary text-secondary">
              {ICON[channel.id]}
            </span>
            <span className="max-w-full truncate text-[11px] leading-[14px] font-medium text-secondary">{channel.name}</span>
            <span className="max-w-full truncate text-[11px] leading-[14px] text-tertiary tabular">{channel.delivered} sent</span>
          </li>
        ))}
      </ul>
      <p className={cn(META, "mt-1.5")}>
        {delivery.delivered} delivered · {delivery.failed} failed · {delivery.medianDelaySeconds}s after close · no contact detail collected
      </p>
    </Widget>
  );
}
