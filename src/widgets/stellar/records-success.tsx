"use client";

import { CheckmarkCircle20Filled } from "@fluentui/react-icons";
import { formatExactCount } from "@/lib/analytics-aggregates";
import { compact } from "@/lib/stellar-model";
import { AnimatedNumber } from "@/motion/animated-number";
import { Widget, WidgetHeader } from "@/motion/widget";
import { META, OpenLink } from "./_parts";
import { HalfGauge } from "./_records-parts";

/** Stellar · small. The share of the period's transactions that succeeded, on a half gauge that fills with a spring; the note gives the exact failed count. */
export function RecordsSuccessWidget({ index, success, failed, total, loading }: { index?: number; /** A formatted percentage such as "71.83%", or a dash. */ success: string; failed?: string | null; total?: string | null; loading: boolean }) {
  const rate = /^\d/.test(success) ? parseFloat(success) : null;
  const tint = rate === null ? "var(--ant-color-text-quaternary)" : rate >= 85 ? "var(--ios-green)" : rate >= 65 ? "var(--ios-orange)" : "var(--ios-red)";
  return (
    <Widget size="small" index={index} label="Success rate">
      <WidgetHeader icon={<CheckmarkCircle20Filled />} tint="var(--ios-green)" title="Success rate" subtitle="Successful / all" extra={<OpenLink href="/transactions?view=records&result=failed" label="Open failed transactions" />} />
      <HalfGauge value={rate === null ? null : rate / 100} tint={tint} index={index} className="mt-auto">
        {rate === null ? "—" : <AnimatedNumber value={rate / 100} format={{ style: "percent", minimumFractionDigits: 1, maximumFractionDigits: 1 }} />}
      </HalfGauge>
      {/* Compact figures fit a phone cell; the exact counts are in the title. */}
      <p className={`${META} mt-auto text-center`} title={failed != null && total != null ? `${formatExactCount(failed)} failed of ${formatExactCount(total)}` : undefined}>
        {loading ? "Loading the period…" : failed != null && total != null ? `${compact(Number(failed))} failed of ${compact(Number(total))}` : "Complete period required"}
      </p>
    </Widget>
  );
}
