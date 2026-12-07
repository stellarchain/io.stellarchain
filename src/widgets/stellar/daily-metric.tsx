"use client";

import type { ReactNode } from "react";
import { useStellar } from "@/components/explorer/stellar-provider";
import { overviewDailyMetric } from "@/lib/overview-model";
import type { Statistic } from "@/lib/stellar-model";
import { AnimatedNumber } from "@/motion/animated-number";
import { Widget, WidgetHeader } from "@/motion/widget";
import { ChangePill, HERO, OpenLink, Placeholder, Spark } from "./_parts";

const dayLabel = (key: string) => new Date(key + "T00:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });

/** Stellar · small. One daily metric for the latest completed UTC day: the figure in compact form, its change on the prior day and a two-week line. */
export function DailyMetricWidget({
  index,
  title,
  icon,
  tint,
  source,
  field,
  metric,
  label = title,
}: {
  index?: number;
  title: string;
  icon: ReactNode;
  tint: string;
  /** Which analytics series the figure comes from. */
  source: "payments" | "accounts" | "contracts";
  field: string;
  /** The analytics metric this widget opens. */
  metric: string;
  /** The metric's full name, for the accessible label; `title` may be shorter. */
  label?: string;
}) {
  const { analytics, now } = useStellar();
  const rows = analytics[source] as Statistic[];
  const today = now ? new Date(now).toISOString().slice(0, 10) : "";
  const model = overviewDailyMetric(rows, field, today);
  const failed = analytics.errors.includes(source);
  return (
    <Widget size="small" index={index} label={label}>
      <WidgetHeader
        icon={icon}
        tint={tint}
        title={title}
        subtitle={model ? `${dayLabel(model.key)} · UTC` : "Completed UTC day"}
        extra={<OpenLink href={`/analytics?metric=${metric}`} label={`Open ${label.toLowerCase()} analytics`} />}
      />
      <div className="mt-2.5 flex items-center gap-2">
        {model ? (
          <AnimatedNumber value={model.value} format={{ notation: "compact", maximumFractionDigits: 2 }} className={HERO} />
        ) : rows.length || failed ? (
          <span className={HERO}>—</span>
        ) : (
          <Placeholder className="h-7 w-20" />
        )}
        {/* Beside the figure; in a 171px phone cell there is no room, so it joins the note below. */}
        <ChangePill animate="roll" value={model?.change} className="@max-[419px]:hidden" />
      </div>
      <p className="flex min-w-0 items-center gap-1.5 text-[11px] leading-[18px] text-tertiary tabular">
        <ChangePill animate="roll" value={model?.change} className="hidden @max-[419px]:inline-flex" />
        <span className="truncate">{model ? (model.change === null ? "Comparison unavailable" : "vs prior day") : failed ? "Temporarily unavailable" : rows.length ? "No completed day yet" : "Loading daily activity…"}</span>
      </p>
      <Spark values={model?.points.map((point) => point.value) ?? []} tint={tint} index={index} height={58} live={false} />
    </Widget>
  );
}
