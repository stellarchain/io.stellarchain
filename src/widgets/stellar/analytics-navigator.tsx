"use client";

import { Apps20Filled } from "@fluentui/react-icons";
import type { ReactNode } from "react";
import { Widget, WidgetHeader } from "@/motion/widget";
import { OpenLink } from "./_parts";

/** Stellar · large. Every analytical metric, grouped and searchable, with the one on the board marked. The list scrolls inside the cell; the header opens the metric directory. */
export function AnalyticsNavigatorWidget({ index, count, className, children }: { index?: number; count: number | null; className?: string; /** The metric list: search, groups and rows. */ children: ReactNode }) {
  return (
    <Widget size="large" index={index} className={className}>
      <aside aria-label="Analytics metrics" className="flex min-h-0 flex-1 flex-col">
        <WidgetHeader
          icon={<Apps20Filled />}
          tint="var(--ios-indigo)"
          title={<h2>Metrics</h2>}
          subtitle={count === null ? "Loading the catalog…" : `${count} metrics · pick one to chart`}
          extra={<OpenLink href="/analytics/metrics" label="Metric overview" />}
        />
        <div className="mt-2.5 flex min-h-0 flex-1 flex-col">{children}</div>
      </aside>
    </Widget>
  );
}
