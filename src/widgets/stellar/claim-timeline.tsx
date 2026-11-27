"use client";

import { CalendarClock20Filled } from "@fluentui/react-icons";
import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from "recharts";
import { ChartContainer, ChartTooltip, ChartTooltipContent } from "@/components/ui/chart";
import { compact } from "@/lib/stellar-model";
import { Widget, WidgetHeader } from "@/motion/widget";
import { CLAIM_STATUS, CLAIM_STATUSES, claimClock, claimSpan, type ClaimModel } from "./_claims-parts";
import { Placeholder } from "./_parts";

/**
 * Stellar · xlarge. When the balances in view last changed on the ledger, as
 * stacked bars per interval coloured by what a recipient can do with each
 * balance today. Claimed balances are gone from the ledger and from the chart.
 */
export function ClaimTimelineWidget({ index, model, scope }: { index?: number; model: ClaimModel | null; /** What the bars count, for example "Sampled balances". */ scope: string }) {
  return (
    <Widget size="xlarge" index={index} label="Balances by last ledger update">
      <WidgetHeader
        icon={<CalendarClock20Filled />}
        tint="var(--ios-blue)"
        title={<h2 className="inline">Last ledger updates</h2>}
        subtitle={`${scope} by last modification per ${model ? claimSpan(model.step) : "interval"} (UTC)`}
        extra={model && model.xlm >= 0.01 ? <span className="shrink-0 text-[11px] leading-7 text-tertiary tabular">{compact(model.xlm)} XLM in this window</span> : undefined}
      />
      {!model ? (
        <Placeholder className="mt-3 min-h-0 w-full flex-1 rounded-xl" />
      ) : (
        <ChartContainer
          config={Object.fromEntries(CLAIM_STATUSES.map((key) => [key, { label: CLAIM_STATUS[key].label, color: CLAIM_STATUS[key].color }]))}
          className="mt-3 aspect-auto min-h-0 w-full flex-1"
          role="group"
          aria-label="Balances by last modification and current recipient claim status"
        >
          <BarChart data={model.timeline} accessibilityLayer margin={{ top: 6, left: 0, right: 4, bottom: 0 }}>
            <CartesianGrid vertical={false} stroke="var(--ant-color-split)" strokeDasharray="3 4" />
            <XAxis dataKey="time" tickFormatter={(time) => claimClock(Number(time), model.step)} tickLine={false} axisLine={false} minTickGap={36} tickMargin={8} />
            <YAxis tickLine={false} axisLine={false} width={34} allowDecimals={false} />
            <ChartTooltip content={<ChartTooltipContent labelFormatter={(_, payload) => claimClock(Number(payload?.[0]?.payload?.time ?? 0), model.step) + " UTC"} />} />
            {CLAIM_STATUSES.map((key, i) => (
              <Bar key={key} dataKey={key} stackId="status" fill={`var(--color-${key})`} radius={i === 2 ? [3, 3, 0, 0] : 0} maxBarSize={18} isAnimationActive={false} />
            ))}
          </BarChart>
        </ChartContainer>
      )}
      <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] leading-4 text-tertiary">
        {CLAIM_STATUSES.map((key) => (
          <span key={key} className="flex items-center gap-1.5" title={CLAIM_STATUS[key].note}>
            <span aria-hidden="true" className="size-2 rounded-full" style={{ background: CLAIM_STATUS[key].color }} />
            {CLAIM_STATUS[key].label}
          </span>
        ))}
        <span className="basis-full truncate sm:ml-auto sm:basis-auto">Claimed balances are excluded.</span>
      </div>
    </Widget>
  );
}
