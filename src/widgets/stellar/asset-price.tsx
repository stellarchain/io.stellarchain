"use client";

import { formatUtcDay } from "@/lib/date-format";
import { DataLine20Filled } from "@fluentui/react-icons";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { AnimatedNumber } from "@/motion/animated-number";
import { Widget, WidgetHeader } from "@/motion/widget";
import { cn } from "@/lib/utils";
import { Segmented } from "@/widgets/stellar/_controls";
import { ChangePill, OpenLink, Placeholder, UNIT } from "./_parts";
import { priceFormat } from "./asset-xlm-price";
import { TrendArea, type TrendPoint } from "./_assets-parts";

/** Stellar · extra large. An issued asset's DEX reference price in USDC: rolling digits over an edge-to-edge line for the chosen range; move across the line to read a day or week, and periods without a quote stay gaps. */
export function AssetPriceWidget({
  index,
  className,
  code,
  period,
  ranges,
  onPeriod,
  points,
  weekly,
  connect,
  routeNote,
  incomplete,
  loading,
  error,
  retry,
  historyHref,
}: {
  index?: number;
  className?: string;
  code: string;
  period: string;
  ranges: readonly { value: string; label: string }[];
  onPeriod: (period: string) => void;
  /** `viaXlm` marks a price bridged through XLM because the asset's USDC market did not trade. */
  points: (TrendPoint & { viaXlm?: boolean })[];
  /** Whether each point is a week rather than a day. */
  weekly: boolean;
  /** Whether observations are joined across missing periods (sparse long histories). */
  connect?: boolean;
  /** How prices bridged through XLM are described; empty when every price is the asset's own USDC market. */
  routeNote: string;
  /** Whether the source said its history is incomplete. */
  incomplete: boolean;
  loading: boolean;
  error?: string;
  retry: () => void;
  /** Where the exact values are listed. */
  historyHref?: string;
}) {
  const [hovered, setHovered] = useState<number | null>(null);
  const observations = points.filter((point) => point.value !== null);
  const latest = observations.at(-1),
    first = observations[0];
  const focus = hovered !== null && points[hovered]?.value !== null ? points[hovered] : null;
  const shown = focus ?? latest;
  const change = latest && first && first !== latest ? (latest.value! / first.value! - 1) * 100 : null;
  const today = new Date().toISOString().slice(0, 10);
  const partial = (point: TrendPoint) => (point.provisional || point.label === today ? (weekly ? " · week in progress" : " · day in progress") : "");
  const unit = weekly ? "weeks" : "days";
  return (
    <Widget size="xlarge" index={index} className={cn("@max-[420px]:row-span-3", className)}>
      <div role="region" aria-label={`${code} price`} className="flex min-h-0 flex-1 flex-col">
        <WidgetHeader
          icon={<DataLine20Filled />}
          tint="var(--ios-blue)"
          title={<h2>Price</h2>}
          subtitle={`${code} / USDC · ${weekly ? "weekly" : "daily"} VWAP${routeNote ? ` · ${routeNote}` : ""}`}
          extra={
            <div className="flex shrink-0 items-center gap-1.5">
              <Segmented size="small" aria-label="Price history period" value={period} onChange={(value) => onPeriod(String(value))} options={ranges.map((range) => ({ value: range.value, label: range.label }))} />
              {historyHref && <OpenLink href={historyHref} label={`Open ${code} price history`} />}
            </div>
          }
        />
        <div className="mt-3 flex flex-wrap items-baseline gap-x-2 gap-y-1">
          {loading ? (
            <Placeholder className="h-[34px] w-40" />
          ) : shown ? (
            <AnimatedNumber value={shown.value!} format={priceFormat(shown.value!)} className="text-[34px] leading-none font-semibold tracking-tight text-heading" />
          ) : (
            <span className="text-[34px] leading-none font-semibold tracking-tight text-heading">—</span>
          )}
          <span className={UNIT}>USDC</span>
          {!focus && !loading && <ChangePill animate="roll" value={change} />}
        </div>
        <p className="mt-1.5 truncate text-[11px] leading-[18px] text-tertiary tabular">
          {loading
            ? "Loading reference prices…"
            : focus
              ? `${weekly ? "Week of " : ""}${formatUtcDay(focus.label, true)} · UTC${focus.viaXlm ? " · via XLM" : ""}${partial(focus)}`
              : latest
                ? `${latest.label === today ? "Today’s DEX reference" : "Last observed DEX price"}${latest.viaXlm ? " via XLM" : ""} · ${formatUtcDay(latest.label, true)}${partial(latest)}${change !== null ? ` · change since ${formatUtcDay(first!.label)}` : ""}`
                : "No observed quote in this window"}
        </p>
        {error ? (
          <div className="mt-3 flex min-h-0 flex-1 flex-col items-center justify-center gap-2 rounded-xl bg-fill-quaternary px-4 text-center">
            <p className="text-[13px] font-medium text-heading">Price data unavailable</p>
            <p className="max-w-sm text-[11px] text-tertiary">{error}</p>
            <Button variant="outline" size="xs" onClick={retry}>
              Try again
            </Button>
          </div>
        ) : loading ? (
          <Placeholder className="mt-3 min-h-0 w-full flex-1 rounded-xl" />
        ) : observations.length === 0 ? (
          <div className="mt-3 flex min-h-0 flex-1 flex-col items-center justify-center gap-1 rounded-xl bg-fill-quaternary px-4 text-center">
            <p className="text-[13px] font-medium text-heading">No price observations</p>
            <p className="max-w-sm text-[11px] text-tertiary">No USDC reference quote was returned for this asset in the selected period.</p>
          </div>
        ) : (
          <TrendArea
            points={points}
            tint="var(--ios-blue)"
            index={index}
            hovered={hovered}
            onHover={setHovered}
            minSpan={0.02}
            axis
            connect={connect}
            className="-mx-4 mt-3 min-h-0 flex-1"
            label={`${code} ${weekly ? "weekly" : "daily"} price in USDC. ${observations.length} of ${points.length} ${unit} have observations. Missing ${unit} are gaps. Exact values are available in Price history.`}
          />
        )}
        <div className="-mx-4 -mb-4 flex items-center justify-between gap-3 px-4 pt-1.5 pb-3 text-[10px] leading-none text-tertiary tabular">
          <span className="truncate">
            {points[0] ? formatUtcDay(points[0].label, true) : "—"} – {points.at(-1) ? formatUtcDay(points.at(-1)!.label, true) : "—"}
          </span>
          <span className="shrink-0">
            {observations.length}/{points.length} {unit} observed{incomplete ? " · incomplete history" : ""}
            <span className="hidden sm:inline"> · DEX observations, not a live quote</span>
          </span>
        </div>
      </div>
    </Widget>
  );
}
