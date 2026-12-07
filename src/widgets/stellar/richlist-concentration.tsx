"use client";

import { DataTrending20Filled } from "@fluentui/react-icons";
import { useState } from "react";
import { useXlmConcentration } from "@/hooks/use-xlm-concentration";
import { xlmConcentrationTrend, type XlmConcentrationTierKey } from "@/lib/xlm-concentration";
import { AnimatedNumber } from "@/motion/animated-number";
import { Widget, WidgetHeader } from "@/motion/widget";
import { cn } from "@/lib/utils";
import { HERO, META, Placeholder, StatusPill, UNIT, smoothPath } from "./_parts";

type TierKey = XlmConcentrationTierKey;

const TIERS: readonly { key: TierKey; label: string }[] = [
  { key: "top_10", label: "Top 10" },
  { key: "top_100", label: "Top 100" },
  { key: "top_1000", label: "Top 1,000" },
];

export function RichlistConcentrationWidget({ index, className }: { index?: number; className?: string }) {
  const [tier, setTier] = useState<TierKey>("top_100");
  const { data, error, loading } = useXlmConcentration(12);

  // Only measured months are drawn or compared; the rest of the window stays empty (see `xlmConcentrationTrend`).
  const trend = data ? xlmConcentrationTrend(data, tier) : null;
  const slots = trend?.slots ?? [];
  const latest = trend?.latest ?? null;
  const latestShare = latest?.share ?? null;
  const deltaPp = trend?.change ?? null;

  // Build SVG coordinates for active tier
  const W = 180;
  const H = 48;
  const values = slots.flatMap((slot) => (slot ? [slot.share] : []));
  const minVal = values.length ? Math.min(...values) : 0;
  const maxVal = values.length ? Math.max(...values) : 100;
  const span = Math.max(maxVal - minVal, 0.5);
  const points = slots.map((slot, i): [number, number] | null => slot && [
    slots.length > 1 ? (i / (slots.length - 1)) * (W - 8) + 4 : W / 2,
    H - 6 - ((slot.share - minVal) / span) * (H - 12),
  ]);
  // A month without a measurement breaks the line: each run of measured months is its own stroke.
  const runs: [number, number][][] = [[]];
  for (const point of points) {
    if (point) runs.at(-1)!.push(point);
    else if (runs.at(-1)!.length) runs.push([]);
  }
  const line = runs.filter((run) => run.length >= 2).map(smoothPath).join(" ");
  const lastPoint = points.findLastIndex((point) => point !== null);

  return (
    <Widget size="medium" index={index} className={className} label="Concentration over time">
      <WidgetHeader
        icon={<DataTrending20Filled />}
        tint="var(--ios-indigo)"
        title="Concentration over time"
        subtitle={trend?.coverage || "Share of circulating XLM"}
        extra={
          trend && latest ? (
            <StatusPill tone={trend.partial || trend.provisional ? "yellow" : "green"} live={!trend.partial && !trend.provisional}>
              {trend.partial ? "Partial" : trend.provisional ? "Provisional" : "Measured"}
            </StatusPill>
          ) : null
        }
      />

      <div className="mt-2.5 flex min-h-0 flex-1 flex-col gap-2">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-baseline gap-1.5">
              {loading ? (
                <Placeholder className="h-7 w-20" />
              ) : latestShare !== null ? (
                <>
                  <AnimatedNumber
                    value={latestShare}
                    format={{ maximumFractionDigits: 2, minimumFractionDigits: 1 }}
                    className={HERO}
                  />
                  <span className={UNIT}>%</span>
                </>
              ) : (
                <span className={HERO}>—</span>
              )}
              {deltaPp !== null && Number.isFinite(deltaPp) && (
                <span
                  className={cn(
                    "inline-flex h-5 items-center rounded-full px-1.5 text-[11px] font-semibold tabular",
                    deltaPp >= 0 ? "bg-ios-orange/15 text-ios-orange" : "bg-ios-green/15 text-ios-green",
                  )}
                >
                  {deltaPp >= 0 ? "+" : ""}
                  {deltaPp.toFixed(2)} pp
                </span>
              )}
            </div>
            <p className={META}>
              {error
                ? error
                : latest
                  ? `${TIERS.find(t => t.key === tier)?.label}: ${latest.holders.toLocaleString("en-US")} holders · #${latest.ledger.toLocaleString("en-US")}`
                  : trend ? "No month in this window was measured." : "Reading monthly XLM snapshots…"}
            </p>
          </div>

          <div className="flex shrink-0 items-center gap-1" role="group" aria-label="Rich list concentration tier">
            {TIERS.map(item => (
              <button
                key={item.key}
                type="button"
                aria-pressed={tier === item.key}
                onClick={() => setTier(item.key)}
                className={cn(
                  "h-6 rounded-full px-2 text-[11px] font-medium transition-colors",
                  tier === item.key
                    ? "bg-ios-indigo text-white"
                    : "bg-fill-tertiary text-secondary hover:bg-fill-secondary hover:text-heading",
                )}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>

        <div className="mt-auto flex items-end justify-between gap-3">
          {values.length >= 2 ? (
            <svg viewBox={`0 0 ${W} ${H}`} className="h-11 min-w-0 flex-1 overflow-visible" aria-hidden>
              {line && <path d={line} fill="none" stroke="var(--ios-indigo)" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />}
              {points.map((point, i) => point && (
                <circle
                  key={slots[i]!.month}
                  cx={point[0]}
                  cy={point[1]}
                  r={i === lastPoint ? 3 : 2}
                  fill={slots[i]!.provisional ? "var(--ios-orange)" : "var(--ios-indigo)"}
                />
              ))}
            </svg>
          ) : (
            <div className="h-11 flex-1" />
          )}
          <div className="shrink-0 text-right text-[10px] leading-tight text-tertiary tabular">
            {trend?.first && latest ? (
              <>
                <div>{trend.first === latest ? latest.label : `${trend.first.label} → ${latest.label}`}</div>
                {trend.note ? <div className="max-w-[14rem] truncate" title={trend.gaps.length ? "Not measured: " + trend.gaps.join(", ") : undefined}>{trend.note}</div> : null}
              </>
            ) : null}
          </div>
        </div>
      </div>
    </Widget>
  );
}
