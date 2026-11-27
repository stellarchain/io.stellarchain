"use client";

import { Payment20Filled } from "@fluentui/react-icons";
import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from "recharts";
import { ChartContainer, ChartTooltip, ChartTooltipContent } from "@/components/ui/chart";
import { AnimatedNumber } from "@/motion/animated-number";
import { Widget, WidgetHeader } from "@/motion/widget";
import { UNIT } from "./_parts";

const tick = (day: string) => new Date(day + "T00:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });

/** Stellar · large. The loaded classic payments and account funding of one account, counted per UTC day as bars; hover a day to read it. */
export function AccountPaymentsChartWidget({ index, history, total }: { index?: number; history: { day: string; count: number }[]; total: number }) {
  return (
    <Widget size="large" index={index} label="Recent payment activity">
      <WidgetHeader icon={<Payment20Filled />} tint="var(--ios-blue)" title="Recent payment activity" subtitle="Loaded payments by UTC day · partial history" />
      <div className="mt-3 flex items-baseline gap-1.5">
        <AnimatedNumber value={total} className="text-[34px] leading-none font-semibold tracking-tight text-heading" />
        <span className={UNIT}>{total === 1 ? "payment loaded" : "payments loaded"}</span>
      </div>
      <ChartContainer role="group" config={{ count: { label: "Payment operations", color: "var(--ios-blue)" } }} className="mt-3 aspect-auto min-h-0 w-full flex-1">
        <BarChart data={history} accessibilityLayer margin={{ left: 0, right: 4, top: 4, bottom: 0 }}>
          <CartesianGrid vertical={false} strokeDasharray="3 3" />
          <XAxis dataKey="day" tickLine={false} axisLine={false} tickMargin={8} minTickGap={32} tickFormatter={tick} />
          <YAxis allowDecimals={false} tickLine={false} axisLine={false} width={28} />
          <ChartTooltip cursor={{ fill: "var(--ant-color-fill-tertiary)" }} content={<ChartTooltipContent labelFormatter={(day) => tick(String(day)) + " · UTC"} />} />
          <Bar dataKey="count" fill="var(--color-count)" radius={[3, 3, 0, 0]} maxBarSize={28} isAnimationActive={false} />
        </BarChart>
      </ChartContainer>
    </Widget>
  );
}
