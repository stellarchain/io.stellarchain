"use client";

import { Layer20Filled } from "@fluentui/react-icons";
import { useState } from "react";
import { Bar, CartesianGrid, ComposedChart, ReferenceLine, XAxis, YAxis } from "recharts";
import { ChartContainer, ChartTooltip, ChartTooltipContent } from "@/components/ui/chart";
import { number } from "@/lib/stellar-model";
import { AnimatedNumber } from "@/motion/animated-number";
import { Widget, WidgetHeader } from "@/motion/widget";
import { Segmented } from "@/widgets/stellar/_controls";
import { Placeholder } from "./_parts";
import { Dot } from "./_records-parts";

export interface LedgerWindowPoint {
  sequence: number;
  successful: number;
  failed: number;
  operations: number;
  close: number | null;
}

/** Stellar · extra large. The live window of closed ledgers as bars: transactions split by outcome, or applied operations against their mean. Switch the measure in the header; hover a ledger to read it. */
export function LedgerWindowWidget({ index, data, loading }: { index?: number; data: LedgerWindowPoint[]; loading: boolean }) {
  const [measure, setMeasure] = useState<"transactions" | "operations">("transactions");
  const totals = data.reduce((sum, point) => ({ successful: sum.successful + point.successful, failed: sum.failed + point.failed, operations: sum.operations + point.operations }), { successful: 0, failed: 0, operations: 0 });
  const transactions = totals.successful + totals.failed;
  const meanOperations = totals.operations / Math.max(1, data.length);
  const closes = data.map((point) => point.close).filter((value): value is number => value !== null);
  const slow = closes.filter((value) => value > 6).length;
  return (
    <Widget size="xlarge" index={index}>
      <WidgetHeader
        icon={<Layer20Filled />}
        tint="var(--ios-blue)"
        title={<h2>{measure === "transactions" ? "Transactions per ledger" : "Operations per ledger"}</h2>}
        subtitle={measure === "transactions" ? `Last ${data.length} closes · successful and failed` : `Last ${data.length} closes · provider-reported applied operations`}
        extra={
          <Segmented
            size="small"
            value={measure}
            onChange={(value) => setMeasure(value as typeof measure)}
            options={[
              { label: "Transactions", value: "transactions" },
              { label: "Operations", value: "operations" },
            ]}
            aria-label="Ledger window measure"
          />
        }
      />
      <div className="mt-2.5 flex flex-wrap items-end justify-between gap-x-3 gap-y-1">
        <div className="flex items-baseline gap-2">
          {loading ? (
            <Placeholder className="h-[34px] w-28" />
          ) : (
            <AnimatedNumber value={measure === "transactions" ? transactions : totals.operations} className="text-[34px] leading-none font-semibold tracking-tight text-heading" />
          )}
          <span className="text-[12px] text-secondary">
            {measure === "transactions" ? (transactions ? `transactions · ${((totals.successful / transactions) * 100).toFixed(1)}% successful` : "transactions") : `operations · ${number(Math.round(meanOperations))} per ledger`}
          </span>
        </div>
        {measure === "transactions" && (
          <div className="flex gap-3 text-[11px] text-secondary">
            <span className="inline-flex items-center gap-1.5">
              <Dot tint="var(--ios-blue)" />
              Successful
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Dot tint="var(--ios-red)" />
              Failed
            </span>
          </div>
        )}
      </div>
      <div className="mt-2 min-h-0 flex-1">
        {loading ? (
          <Placeholder className="size-full rounded-xl" />
        ) : (
          <ChartContainer
            config={{ successful: { label: "Successful", color: "var(--ios-blue)" }, failed: { label: "Failed", color: "var(--ios-red)" }, operations: { label: "Operations", color: "var(--ios-indigo)" } }}
            className="aspect-auto size-full"
            role="group"
            aria-label={`${measure === "transactions" ? "Transactions" : "Operations"} in each of the last ${data.length} ledgers`}
          >
            <ComposedChart data={data} accessibilityLayer margin={{ top: 8, left: 0, right: 4, bottom: 0 }}>
              <CartesianGrid vertical={false} strokeDasharray="3 3" />
              <XAxis dataKey="sequence" tickFormatter={(value) => "#" + String(value).slice(-4)} tickLine={false} axisLine={false} minTickGap={32} tickMargin={8} />
              <YAxis tickLine={false} axisLine={false} width={36} allowDecimals={false} tickCount={4} />
              {measure === "operations" && <ReferenceLine y={meanOperations} stroke="var(--ant-color-text-tertiary)" strokeDasharray="4 4" />}
              <ChartTooltip
                cursor={{ fill: "var(--ant-color-fill-tertiary)" }}
                content={
                  <ChartTooltipContent
                    labelFormatter={(_, payload) => "Ledger " + number(Number(payload?.[0]?.payload?.sequence ?? 0))}
                    formatter={(value, key) => (
                      <div className="flex w-full justify-between gap-4">
                        <span>{key === "successful" ? "Successful" : key === "failed" ? "Failed" : "Operations"}</span>
                        <strong className="font-mono tabular-nums">{number(Number(value))}</strong>
                      </div>
                    )}
                  />
                }
              />
              {measure === "transactions" ? (
                <>
                  <Bar dataKey="successful" stackId="outcome" fill="var(--color-successful)" maxBarSize={14} isAnimationActive={false} />
                  <Bar dataKey="failed" stackId="outcome" fill="var(--color-failed)" radius={[2, 2, 0, 0]} maxBarSize={14} isAnimationActive={false} />
                </>
              ) : (
                <Bar dataKey="operations" fill="var(--color-operations)" radius={[2, 2, 0, 0]} maxBarSize={14} isAnimationActive={false} />
              )}
            </ComposedChart>
          </ChartContainer>
        )}
      </div>
      <div className="mt-1.5 flex flex-wrap items-center justify-between gap-x-3 text-[11px] leading-[18px] text-tertiary tabular">
        <span>{closes.length ? `${slow} of ${closes.length} closes took more than 6s${measure === "operations" ? " · dashed line is the mean" : ""}` : "Live window"}</span>
        {data.length > 1 && (
          <span>
            #{number(data[0].sequence)} – #{number(data[data.length - 1].sequence)}
          </span>
        )}
      </div>
    </Widget>
  );
}
