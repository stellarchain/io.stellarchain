"use client";

import { motion } from "motion/react";
import { type ReactNode, useState } from "react";
import { Widget, WidgetHeader } from "@/motion/widget";
import { cn } from "@/registry/antuikit/lib/utils";
import { entranceDelay, META, Placeholder } from "./_parts";

export interface ProfileBar {
  /** The short label under the axis. */
  label: string;
  /** The reading shown in the hero while the bar is hovered. */
  reading: string;
  value: number | null;
  color?: string;
}

/** Stellar · medium. One breakdown of an aggregate metric as columns that rise with a spring; the peak is the hero, and hovering a column reads that column instead. */
export function AnalyticsProfileWidget({
  index,
  icon,
  tint,
  title,
  subtitle,
  bars,
  unit,
  loading,
  /** Show every nth axis label; 1 shows them all. */
  every = 1,
}: {
  index?: number;
  icon: ReactNode;
  tint: string;
  title: string;
  subtitle?: ReactNode;
  bars: ProfileBar[];
  /** What the peak is a peak of, e.g. "busiest hour". */
  unit: string;
  loading?: boolean;
  every?: number;
}) {
  const [hovered, setHovered] = useState<number | null>(null);
  const known = bars.filter((bar) => bar.value !== null);
  const max = Math.max(0, ...known.map((bar) => bar.value ?? 0)) || 1;
  const peak = bars.reduce((best, bar, i) => ((bar.value ?? -1) > (bars[best]?.value ?? -1) ? i : best), 0);
  const shown = hovered ?? peak;
  const reading = known.length ? bars[shown] : null;
  return (
    <Widget size="medium" index={index} label={title}>
      <WidgetHeader icon={icon} tint={tint} title={title} subtitle={subtitle} />
      <div className="mt-2.5 flex min-h-0 flex-1 gap-4">
        <div className="flex w-[34%] min-w-0 shrink-0 flex-col">
          {loading ? <Placeholder className="h-6 w-20" /> : <span className="truncate text-[22px] leading-7 font-semibold tracking-tight text-heading tabular">{reading ? reading.reading : "—"}</span>}
          <p className={META}>{loading ? "Loading…" : reading ? (hovered === null ? `${unit} · ${reading.label}` : reading.label) : "No complete observations"}</p>
        </div>
        <div className="flex min-w-0 flex-1 flex-col gap-1" onMouseLeave={() => setHovered(null)}>
          <div className="flex min-h-0 flex-1 items-end gap-[3px]">
            {bars.map((bar, i) => (
              <motion.span
                key={i}
                aria-hidden
                onMouseEnter={() => setHovered(i)}
                className={cn("min-w-0 flex-1 origin-bottom rounded-[3px] transition-opacity duration-mid", hovered !== null && hovered !== i && "opacity-40")}
                style={{
                  height: bar.value === null ? "6%" : `${Math.max(6, (bar.value / max) * 100)}%`,
                  background: bar.value === null ? "var(--ant-color-fill-secondary)" : (bar.color ?? tint),
                  opacity: hovered === null && !bar.color && i !== peak ? 0.45 : undefined,
                }}
                initial={{ scaleY: 0 }}
                animate={{ scaleY: 1 }}
                transition={{ delay: entranceDelay(index) + i * 0.012, type: "spring", stiffness: 260, damping: 26 }}
              />
            ))}
          </div>
          <div className="flex gap-[3px] text-[9px] leading-none text-tertiary tabular" aria-hidden>
            {bars.map((bar, i) => (
              <span key={i} className="min-w-0 flex-1 overflow-visible text-center whitespace-nowrap">
                {i % every === 0 ? bar.label : ""}
              </span>
            ))}
          </div>
        </div>
      </div>
      {/* The columns are decorative; the same readings are stated for assistive technology. */}
      <ul className="sr-only">
        {bars.map((bar, i) => (
          <li key={i}>
            {bar.label}: {bar.value === null ? "unavailable" : bar.reading}
          </li>
        ))}
      </ul>
    </Widget>
  );
}
