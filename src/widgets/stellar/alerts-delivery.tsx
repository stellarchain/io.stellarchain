"use client";

import { Send20Filled } from "@fluentui/react-icons";
import { useAlerts } from "@/hooks/use-alerts";
import { alertChannel, deliveriesNote } from "@/lib/alerts-store";
import { Widget, WidgetHeader } from "@/motion/widget";
import { cn } from "@/lib/utils";
import { META, Placeholder, StatusPill } from "./_parts";

export function AlertsDeliveryWidget({ index, className }: { index?: number; className?: string }) {
  const { loading, status, listsRead, deliveries, error } = useAlerts();

  // Each channel says what the latest status read gave; nothing is claimed for a status that was not read.
  const webhook = alertChannel(status, "webhook");
  const webhookLive = webhook.live;
  const channels = [
    { name: "Webhook", ...webhook },
    { name: "Email", ...alertChannel(status, "email") },
    { name: "Chat / Push", label: "Not configured", live: false },
  ];
  // Only a completed read of an empty list is "no deliveries".
  const note = deliveriesNote({ status, listsRead, error, deliveries: deliveries.length });

  return (
    <Widget size="medium" index={index} className={className} label="Alert delivery">
      <WidgetHeader
        icon={<Send20Filled />}
        tint="var(--ios-indigo)"
        title="Alert delivery"
        subtitle="Channel capabilities & recent deliveries"
        extra={
          error ? (
            // The latest read failed, so nothing below is current.
            <StatusPill tone="red">Read failed</StatusPill>
          ) : status ? (
            <StatusPill tone={webhookLive ? "green" : "neutral"} live={webhookLive}>
              {webhookLive ? "Webhook live" : "Limited"}
            </StatusPill>
          ) : null
        }
      />

      <div className="mt-2.5 flex min-h-0 flex-1 flex-col justify-between gap-2">
        {loading ? (
          <div className="flex flex-col gap-2">
            <Placeholder className="h-6 w-full" />
            <Placeholder className="h-10 w-full" />
          </div>
        ) : (
          <>
            <ul className="grid grid-cols-3 gap-1.5" aria-label="Alert delivery channels">
              {channels.map(ch => (
                <li
                  key={ch.name}
                  className="flex flex-col rounded-lg border border-[var(--ant-color-split)] bg-fill-quaternary px-2 py-1.5"
                >
                  <span className="text-[11px] font-semibold text-heading">{ch.name}</span>
                  <span className={cn("truncate text-[10px] font-medium", ch.live ? "text-ios-green" : "text-tertiary")}>
                    {ch.label}
                  </span>
                </li>
              ))}
            </ul>

            {note ? (
              <p className={META} title={note}>{note}</p>
            ) : (
              <ul className="divide-y divide-[var(--ant-color-split)] overflow-y-auto" aria-label="Recent alert deliveries">
                {deliveries.slice(0, 3).map(delivery => (
                  <li key={delivery.id} className="flex items-center justify-between gap-2 py-1 text-[11px]">
                    <span className="truncate text-heading">
                      {delivery.rule_name ?? delivery.rule_id} · {delivery.kind ?? "event"}
                    </span>
                    <span
                      className={cn(
                        "shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-semibold",
                        delivery.status === "delivered"
                          ? "bg-ios-green/15 text-ios-green"
                          : delivery.status === "failed"
                            ? "bg-ios-red/15 text-ios-red"
                            : "bg-fill-tertiary text-secondary",
                      )}
                    >
                      {delivery.last_http_status ? `${delivery.status} (${delivery.last_http_status})` : delivery.status}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </div>
    </Widget>
  );
}
