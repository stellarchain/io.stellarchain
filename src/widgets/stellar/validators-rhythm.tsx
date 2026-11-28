"use client";

import { Timer20Filled } from "@fluentui/react-icons";
import type { CloseRhythm } from "@/lib/validators";
import { Widget, WidgetHeader } from "@/motion/widget";
import { HERO, META, Placeholder, UNIT } from "./_parts";

const W = 300,
  H = 48,
  MID = H / 2,
  // The trace swings between two guides, one scale late and one scale early.
  REACH = MID - 6;
const seconds = (ms: number, precise: boolean) => (ms / 1000).toFixed(precise ? 3 : 0);

/**
 * Stellar · medium. How regularly ledgers close, from the close times the
 * headers record (to the millisecond on current protocols). The figure is the
 * median time between closes; the drawing is a trace of each close against
 * that beat, up when it came late and down when early, between two guides one
 * scale apart from it. The scale is as fine as the closes are regular; a close
 * beyond it is held at the guide and marked orange.
 */
export function ValidatorsRhythmWidget({ index, rhythm, loading }: { index?: number; rhythm: CloseRhythm; loading: boolean }) {
  const { intervals, median, longest, precise } = rhythm;
  const drift = median === null ? [] : intervals.map((interval) => interval - median);
  // The scale holds nineteen closes in twenty with room to spare, and is never finer than 10 ms, or 2 s for a clock in seconds.
  const ranked = drift.map(Math.abs).sort((a, b) => a - b);
  const scale = Math.max(precise ? 10 : 2000, (ranked[Math.floor(ranked.length * 0.95)] ?? 0) * 1.5);
  const beyond = drift.filter((value) => Math.abs(value) > scale).length;
  const step = W / Math.max(1, drift.length);
  const y = (value: number) => MID - (Math.max(-scale, Math.min(scale, value)) / scale) * REACH;
  const trace = drift.map((value, at) => `${at ? "L" : "M"}${((at + 0.5) * step).toFixed(1)} ${y(value).toFixed(1)}`).join(" ");
  const unit = precise ? `${Math.round(scale)} ms` : `${seconds(scale, false)} s`;
  return (
    <Widget size="medium" index={index} label="Close rhythm">
      <WidgetHeader icon={<Timer20Filled />} tint="var(--ios-teal)" title="Close rhythm" subtitle={precise ? "Time between closes · header clock, ms" : "Time between closes · header clock"} />
      <div className="mt-2.5 flex items-baseline gap-1.5">
        {median !== null ? <span className={`${HERO} tabular`}>{seconds(median, precise)}</span> : loading ? <Placeholder className="h-7 w-16" /> : <span className={HERO}>—</span>}
        <span className={`${UNIT} whitespace-nowrap`}>
          s<span className="@max-[319px]:hidden"> median</span>
        </span>
        <span className={`${META} ml-auto`}>{longest !== null ? `longest ${seconds(longest, precise)} s` : loading ? "Reading headers" : "No closes read"}</span>
      </div>
      <div
        className="relative mt-2 min-h-0 flex-1"
        role="img"
        aria-label={median !== null ? `Each of the last ${intervals.length} closes against the median of ${seconds(median, precise)} seconds: the longest took ${seconds(longest!, precise)} seconds${beyond ? `, ${beyond} beyond ${unit} of the median` : ""}` : "Close rhythm"}
      >
        {drift.length > 0 && (
          <>
            <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="absolute inset-0 size-full" aria-hidden>
              <line x1={0} x2={W} y1={MID - REACH} y2={MID - REACH} stroke="var(--ant-color-split)" strokeWidth={1} strokeDasharray="2 4" vectorEffect="non-scaling-stroke" />
              <line x1={0} x2={W} y1={MID} y2={MID} stroke="var(--ant-color-split)" strokeWidth={1} vectorEffect="non-scaling-stroke" />
              <line x1={0} x2={W} y1={MID + REACH} y2={MID + REACH} stroke="var(--ant-color-split)" strokeWidth={1} strokeDasharray="2 4" vectorEffect="non-scaling-stroke" />
              <path d={trace} fill="none" stroke="var(--ios-teal)" strokeWidth={1.5} strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
              {drift.map((value, at) => (Math.abs(value) > scale ? <rect key={at} x={(at + 0.5) * step - 1} y={y(value) - 2} width={2} height={4} fill="var(--ios-orange)" /> : null))}
            </svg>
            <span aria-hidden className="absolute top-0 right-0 -translate-y-px bg-(--widget-surface) pl-1 text-[10px] leading-3 text-tertiary tabular">
              {unit} late
            </span>
            <span aria-hidden className="absolute right-0 bottom-0 translate-y-px bg-(--widget-surface) pl-1 text-[10px] leading-3 text-tertiary tabular">
              {unit} early
            </span>
          </>
        )}
      </div>
      <p className="mt-1 flex items-center justify-between gap-2 text-[10px] leading-[14px] text-tertiary tabular">
        <span className="shrink-0">{intervals.length ? `${intervals.length} closes` : ""}</span>
        <span className="truncate">
          {drift.length > 0 && (
            <>
              each close against the median
              {beyond > 0 && ` · ${beyond} beyond ${unit}`}
              {rhythm.empty > 0 && ` · ${rhythm.empty} on an empty set`}
            </>
          )}
        </span>
        <span className="shrink-0">newest</span>
      </p>
    </Widget>
  );
}
