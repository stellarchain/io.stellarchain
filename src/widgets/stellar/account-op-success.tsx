"use client";

import { CheckmarkCircle20Filled } from "@fluentui/react-icons";
import type { AccountActivityChartModel } from "@/lib/account-activity";
import { number } from "@/lib/stellar-model";
import { AnimatedNumber } from "@/motion/animated-number";
import { Widget, WidgetHeader } from "@/motion/widget";
import { FactRow, HalfGauge } from "./_accounts-parts";
import { META, Placeholder } from "./_parts";

/** The period's exact counts, as the activity aggregate reports them; null while coverage is partial. */
export interface ActivityCounts {
  operation_count: number | null;
  successful_operation_count: number | null;
  failed_operation_count: number | null;
  transaction_count: number | null;
}

/**
 * Stellar · small. The share of the account's operations that succeeded in the
 * selected period, on a half gauge; it warms as the rate falls. A cell wide
 * enough also lists the counts behind the rate.
 */
export function AccountOpSuccessWidget({ index, model, summary, loading, unavailable }: { index?: number; model?: AccountActivityChartModel; summary?: ActivityCounts; loading: boolean; /** The activity read failed. A paused or rate-limited read is not a failure: the shell's shared notice speaks for it. */ unavailable?: boolean }) {
  const rate = model?.successRate ?? null;
  const tint = rate === null ? "var(--ant-color-text-quaternary)" : rate >= 85 ? "var(--ios-green)" : rate >= 65 ? "var(--ios-orange)" : "var(--ios-red)";
  const count = (value: number | null | undefined) => (value == null ? "—" : number(value));
  const perTransaction = summary?.operation_count != null && summary.transaction_count ? summary.operation_count / summary.transaction_count : null;
  return (
    <Widget size="small" index={index} label="Operation success rate">
      <WidgetHeader icon={<CheckmarkCircle20Filled />} tint="var(--ios-green)" title="Success rate" subtitle="Operations" />
      {/* The body is the container, not the widget: the shared header sizes itself by the board. */}
      <div className="@container/w flex min-h-0 flex-1 flex-col">
      <div className="flex min-h-0 flex-1 items-stretch gap-5">
        <div className="flex min-w-0 flex-1 flex-col items-center @[268px]/w:w-[112px] @[268px]/w:flex-none">
          <HalfGauge value={rate} tint={tint} index={index} className="mt-auto">
            <span className="text-[22px] leading-none font-semibold tracking-tight text-heading">
              {rate !== null ? <AnimatedNumber value={rate / 100} format={{ style: "percent", maximumFractionDigits: 1 }} /> : !model && loading ? <Placeholder className="mx-auto h-[22px] w-12" /> : "—"}
            </span>
          </HalfGauge>
          <p className={`${META} mt-auto max-w-full text-center`}>
            {model?.operations != null ? `${number(model.operations)} operations` : model ? "Partial history" : loading ? "Loading activity…" : unavailable ? "Activity unavailable" : "Waiting for activity"}
          </p>
        </div>
        <ul className="hidden min-w-0 flex-1 flex-col justify-end @[268px]/w:flex" aria-label="Operation outcomes">
          <FactRow first label="Succeeded" value={count(summary?.successful_operation_count)} tone={summary?.successful_operation_count ? "text-ios-green" : undefined} />
          <FactRow label="Failed" value={count(summary?.failed_operation_count)} tone={summary?.failed_operation_count ? "text-ios-red" : undefined} />
          <FactRow label="Transactions" value={count(summary?.transaction_count)} />
          <FactRow label="Per transaction" value={perTransaction !== null ? `${perTransaction.toLocaleString("en-US", { maximumFractionDigits: 2 })} ${perTransaction === 1 ? "op" : "ops"}` : "—"} />
        </ul>
      </div>
      </div>
    </Widget>
  );
}
