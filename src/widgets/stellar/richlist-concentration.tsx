"use client";

import { DataTrending20Filled } from "@fluentui/react-icons";
import { useState } from "react";
import { useXlmConcentration } from "@/hooks/use-xlm-concentration";
import { AnimatedNumber } from "@/motion/animated-number";
import { Widget, WidgetHeader } from "@/motion/widget";
import { cn } from "@/registry/antuikit/lib/utils";
import { HERO, META, Placeholder, StatusPill, UNIT, smoothPath } from "./_parts";

type TierKey = "top_10" | "top_100" | "top_1000";

const TIERS: readonly { key: TierKey; label: string }[] = [
  { key: "top_10", label: "Top 10" },
  { key: "top_100", label: "Top 100" },
  { key: "top_1000", label: "Top 1,000" },
];

export function RichlistConcentrationWidget({ index, className }: { index?: number; className?: string }) {
  const [tier, setTier] = useState<TierKey>("top_100");
  const { data, error, loading } = useXlmConcentration(12);

  const records = data ? [...data.records].sort((a, b) => a.month.localeCompare(b.month)) : [];
  const latest = records.at(-1);
  const firstMeasured = records.find(r => r.status === "measured") ?? records[0];
  const latestShare = latest ? latest[tier].share_pct : null;
  const firstShare = firstMeasured ? firstMeasured[tier].share_pct : null;
  const deltaPp = latestShare !== null && firstShare !== null ? latestShare - firstShare : null;

  const isPartial = data ? (!data.coverage.complete || data.coverage.provisional_months > 0) : false;

  // Build SVG coordinates for active tier
  const W = 180;
  const H = 48;
  const values = records.map(r => r[tier].share_pct);
  const minVal = values.length ? Math.min(...values) : 0;
  const maxVal = values.length ? Math.max(...values) : 100;
  const span = Math.max(maxVal - minVal, 0.5);
  const points: [number, number][] = values.map((val, i) => [
    records.length > 1 ? (i / (records.length - 1)) * (W - 8) + 4 : W / 2,
    H - 6 - ((val - minVal) / span) * (H - 12),
  ]);
  const line = points.length >= 2 ? smoothPath(points) : "";

  return (
    <Widget size="medium" index={index} className={className} label="Concentration over time">
      <WidgetHeader
        icon={<DataTrending20Filled />}
        tint="var(--ios-indigo)"
        title="Concentration over time"
        subtitle={latest ? `${latest.month} · ${records.length} monthly snapshots` : "Share of circulating XLM"}
        extra={
          data ? (
            <StatusPill tone={isPartial ? "yellow" : "green"} live={!isPartial}>
              {isPartial ? "Provisional" : "Measured"}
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
                  ? `${TIERS.find(t => t.key === tier)?.label}: ${latest[tier].holders.toLocaleString("en-US")} holders · #${latest.snapshot_ledger.toLocaleString("en-US")}`
                  : "Reading monthly XLM snapshots…"}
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
          {line ? (
            <svg viewBox={`0 0 ${W} ${H}`} className="h-11 min-w-0 flex-1 overflow-visible" aria-hidden>
              <path d={line} fill="none" stroke="var(--ios-indigo)" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
              {points.map(([x, y], i) => {
                const provisional = records[i]?.status !== "measured";
                return (
                  <circle
                    key={records[i]?.month ?? i}
                    cx={x}
                    cy={y}
                    r={i === points.length - 1 ? 3 : 2}
                    fill={provisional ? "var(--ios-orange)" : "var(--ios-indigo)"}
                  />
                );
              })}
            </svg>
          ) : (
            <div className="h-11 flex-1" />
          )}
          <div className="shrink-0 text-right text-[10px] leading-tight text-tertiary tabular">
            {records[0] && latest ? (
              <>
                <div>{records[0].label} → {latest.label}</div>
                {data?.coverage.reason ? <div className="max-w-[14rem] truncate">{data.coverage.reason}</div> : null}
              </>
            ) : null}
          </div>
        </div>
      </div>
    </Widget>
  );
}
