"use client";

import { DataLine20Filled } from "@fluentui/react-icons";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { formatUtcDay } from "@/lib/date-format";
import { AnimatedNumber } from "@/motion/animated-number";
import { Widget, WidgetHeader } from "@/motion/widget";
import { Segmented } from "./_controls";
import { TrendArea, type TrendPoint } from "./_assets-parts";
import { ChangePill, Placeholder, UNIT } from "./_parts";
import { priceFormat } from "./asset-xlm-price";

const RANGES = [{ value: 7, label: "7D" }, { value: 30, label: "30D" }] as const;

/**
 * Stellar · large, widened by the page to tile its board. The pair's rate on each UTC day: rolling
 * digits over an edge-to-edge line; move across the line to read a day, and a
 * day either side lacks stays a gap. Currencies use the CEX daily close for
 * XLM, assets the Stellar DEX day average.
 */
export function ConverterHistoryWidget({
  index,
  className,
  from,
  to,
  days,
  onDays,
  points,
  loading,
  error,
  unavailable,
  retry,
}: {
  index?: number;
  className?: string;
  from: string;
  to: string;
  days: 7 | 30;
  onDays: (days: 7 | 30) => void;
  points: TrendPoint[];
  loading: boolean;
  error?: string;
  /** Why there is no history for this pair, when none is published. */
  unavailable?: string;
  retry: () => void;
}) {
  const [hovered, setHovered] = useState<number | null>(null);
  const observed = points.filter((point) => point.value !== null);
  const latest = observed.at(-1), first = observed[0];
  const focus = hovered !== null && points[hovered]?.value !== null ? points[hovered] : null;
  const shown = focus ?? latest;
  const change = latest && first && first !== latest ? (latest.value! / first.value! - 1) * 100 : null;
  const empty = unavailable ?? (error && !points.length ? error : !loading && !observed.length ? `No daily rate for ${from} in ${to} in these ${days} days.` : null);
  return (
    <Widget size="large" index={index} className={className} label={`${from} to ${to} rate history`}>
      <div className="flex min-h-0 flex-1 flex-col">
        <WidgetHeader
          icon={<DataLine20Filled />}
          tint="var(--ios-blue)"
          title={<h2>{from} to {to}</h2>}
          subtitle="Daily rate"
          extra={<Segmented size="small" aria-label="Rate history period" value={days} onChange={onDays} options={RANGES} />}
        />
        <div className="mt-3 flex flex-wrap items-baseline gap-x-2 gap-y-1">
          {loading ? <Placeholder className="h-[30px] w-36" /> : shown ? (
            <AnimatedNumber value={shown.value!} format={priceFormat(shown.value!)} className="text-[30px] leading-none font-semibold tracking-tight text-heading" />
          ) : <span className="text-[30px] leading-none font-semibold text-heading">—</span>}
          <span className={UNIT}>{to}</span>
          {!focus && !loading && <ChangePill animate="roll" value={change} />}
        </div>
        <p className="mt-1.5 truncate text-[11px] leading-[18px] text-tertiary tabular">
          {loading ? "Reading daily rates…" : shown
            ? `${formatUtcDay(shown.label, true)} UTC${shown.provisional ? " · today so far" : ""}${!focus && change !== null ? ` · change since ${formatUtcDay(first!.label)}` : ""}`
            : "No observed rate"}
        </p>
        {loading ? <Placeholder className="mt-3 min-h-0 w-full flex-1 rounded-xl" /> : empty ? (
          <div className="mt-3 flex min-h-0 flex-1 flex-col items-center justify-center gap-2 rounded-xl bg-fill-quaternary px-4 text-center">
            <p className="max-w-sm text-[12px] text-secondary">{empty}</p>
            {error && !unavailable && <Button variant="outline" size="xs" onClick={retry}>Try again</Button>}
          </div>
        ) : (
          <TrendArea
            points={points}
            index={index}
            hovered={hovered}
            onHover={setHovered}
            minSpan={0.02}
            axis
            className="-mx-4 mt-3 min-h-0 flex-1"
            label={`${from} in ${to}, one point per UTC day. ${observed.length} of ${points.length} days have a rate; missing days are gaps.`}
          />
        )}
        <p className="-mx-4 -mb-4 truncate px-4 pt-1.5 pb-3 text-[10px] leading-none text-tertiary tabular">
          {points[0] ? `${formatUtcDay(points[0].label, true)} – ${formatUtcDay(points.at(-1)!.label, true)} · ` : ""}
          CEX daily close for currencies, Stellar DEX day average for assets
        </p>
      </div>
    </Widget>
  );
}
