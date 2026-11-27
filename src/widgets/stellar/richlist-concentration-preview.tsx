"use client";

import { DataTrending20Filled } from "@fluentui/react-icons";
import { PREVIEW_CONCENTRATION } from "@/lib/preview/accounts";
import { Widget, WidgetHeader } from "@/motion/widget";
import { PreviewPill, smoothPath } from "./_parts";

const TINTS: Record<string, string> = { top10: "var(--ios-yellow)", top100: "var(--ios-blue)", top1000: "var(--ios-purple)" };
const W = 100,
  H = 40;

/**
 * Stellar · medium · PREVIEW (R-ACC-2). How the share of circulating XLM held
 * by the top 10, 100 and 1,000 accounts moved over twelve month ends, drawn as
 * the change since the first: is the supply concentrating or spreading out. The figures are sample data until
 * Orion keeps dated rich-list snapshots; see docs/ORION-DATA-REQUIREMENTS.md.
 */
export function RichlistConcentrationPreviewWidget({ index }: { index?: number }) {
  const { months, ranks } = PREVIEW_CONCENTRATION;
  // Drawn as the change since the first month, in percentage points: on one
  // scale of shares the three lines sit 30 points apart and look flat.
  const series = ranks.map((rank) => ({ ...rank, change: rank.values.map((value) => value - rank.values[0]) }));
  const all = series.flatMap((rank) => rank.change);
  const low = Math.min(0, ...all),
    high = Math.max(0, ...all),
    span = high - low || 1;
  const y = (change: number) => 3 + ((high - change) / span) * (H - 6);
  const point = (change: number, i: number): [number, number] => [(i / (months.length - 1)) * W, y(change)];
  return (
    <Widget size="medium" index={index} label="Concentration over time, preview with sample data">
      <WidgetHeader icon={<DataTrending20Filled />} tint="var(--ios-indigo)" title="Concentration over time" subtitle="Share of circulating XLM · change since the first month" extra={<PreviewPill requirement="R-ACC-2" />} />
      <div className="mt-2 flex min-h-0 flex-1 items-stretch gap-5">
        <div className="relative flex min-w-0 flex-1 flex-col">
          <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="min-h-0 w-full flex-1 overflow-visible" aria-hidden>
            {/* The first month's level: every line starts here. */}
            <line x1="0" x2={W} y1={y(0)} y2={y(0)} stroke="var(--ant-color-text-quaternary)" strokeWidth="1" vectorEffect="non-scaling-stroke" strokeDasharray="2 3" />
            {series.map((rank) => (
              <path key={rank.key} d={smoothPath(rank.change.map(point))} fill="none" stroke={TINTS[rank.key]} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
            ))}
          </svg>
          <div className="mt-1.5 flex justify-between text-[10px] leading-none text-tertiary" aria-hidden>
            <span>{months[0]}</span>
            <span className="hidden @min-[832px]:inline">{months[Math.floor(months.length / 2)]}</span>
            <span>{months[months.length - 1]}</span>
          </div>
        </div>
        <ul className="flex w-[42%] max-w-[240px] min-w-0 shrink-0 flex-col justify-end" aria-label="Sample share by rank, first month to last">
          {ranks.map((rank, i) => {
            const first = rank.values[0],
              last = rank.values[rank.values.length - 1],
              change = last - first;
            return (
              <li key={rank.key} className={"flex min-w-0 items-center gap-2 py-[5px] text-[12px] leading-[18px]" + (i > 0 ? " border-t-[0.5px] border-split" : "")}>
                <span className="size-2 shrink-0 rounded-full" style={{ background: TINTS[rank.key] }} aria-hidden />
                <span className="min-w-0 flex-1 truncate text-secondary">{rank.label}</span>
                <span className="shrink-0 font-semibold text-heading tabular">{last.toFixed(1)}%</span>
                <span className={"w-10 shrink-0 text-right text-[11px] tabular " + (change < 0 ? "text-ios-green" : change > 0 ? "text-ios-orange" : "text-tertiary")} title="Change over the twelve months, in percentage points">
                  {change > 0 ? "+" : change < 0 ? "−" : ""}
                  {Math.abs(change).toFixed(1)}
                </span>
              </li>
            );
          })}
        </ul>
      </div>
    </Widget>
  );
}
