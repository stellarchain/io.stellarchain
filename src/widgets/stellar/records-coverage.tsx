"use client";

import { ShieldCheckmark20Filled } from "@fluentui/react-icons";
import { motion } from "motion/react";
import type { activityOverviewModel, ActivityTypesData } from "@/lib/activity-overview";
import { formatExactCount } from "@/lib/analytics-aggregates";
import type { AnalyticsRange } from "@/lib/analytics-model";
import { AnimatedNumber } from "@/motion/animated-number";
import { Widget, WidgetHeader } from "@/motion/widget";
import { entranceDelay, HERO, META, Placeholder, StatusPill, UNIT } from "./_parts";

type Model = ReturnType<typeof activityOverviewModel>;

/** Stellar · medium. How much of the selected period is covered by complete daily observations, as one cell per day (or per bucket of days); missing days stay hollow, and the snapshot ledger is named. */
export function RecordsCoverageWidget({ index, range, model, data, loading }: { index?: number; range: AnalyticsRange; model: Model; data?: ActivityTypesData; loading: boolean }) {
  const covered = model.points.map((point) => point.exact !== null);
  // One cell per day up to 60 days; longer periods bucket days so cells stay readable.
  const step = Math.max(1, Math.ceil(covered.length / 60));
  const cells = Array.from({ length: Math.ceil(covered.length / step) }, (_, i) => {
    const slice = covered.slice(i * step, (i + 1) * step);
    return slice.filter(Boolean).length / Math.max(1, slice.length);
  });
  const complete = model.covered === range.days && range.days > 0;
  return (
    <Widget size="medium" index={index} label="Period coverage">
      <WidgetHeader
        icon={<ShieldCheckmark20Filled />}
        tint="var(--ios-mint)"
        title="Coverage"
        subtitle="Complete daily observations"
        extra={
          !loading && (
            <StatusPill tone={complete ? "green" : model.covered ? "yellow" : "neutral"}>{complete ? "Complete" : model.covered ? "Partial" : "Unavailable"}</StatusPill>
          )
        }
      />
      <div className="mt-2.5 flex items-baseline gap-1">
        {loading ? <Placeholder className="h-7 w-20" /> : <AnimatedNumber value={model.covered} className={HERO} />}
        <span className={UNIT}>of {range.days} days</span>
      </div>
      <p className={META} title={data?.watermark.closed_at}>
        {data ? `Snapshot through ledger #${formatExactCount(data.watermark.through_ledger)}` : loading ? "Loading the period…" : "No snapshot returned"}
      </p>
      <div className="mt-auto flex h-7 items-stretch gap-[2px]" role="img" aria-label={`${model.covered} of ${range.days} days have complete observations`}>
        {cells.map((share, i) => (
          <motion.span
            key={i}
            className="min-w-0 flex-1 rounded-[2px]"
            style={{ background: share === 0 ? "var(--ant-color-fill-tertiary)" : "var(--ios-mint)", opacity: share === 0 ? 1 : 0.35 + share * 0.65 }}
            initial={{ scaleY: 0.2, opacity: 0 }}
            animate={{ scaleY: 1, opacity: share === 0 ? 1 : 0.35 + share * 0.65 }}
            transition={{ delay: entranceDelay(index) + i * 0.008, type: "spring", stiffness: 260, damping: 26 }}
          />
        ))}
      </div>
    </Widget>
  );
}
