"use client";

import { Timer20Filled } from "@fluentui/react-icons";
import { motion } from "motion/react";
import { useState } from "react";
import { TARGET_CLOSE_MS } from "@/lib/overview-pulse";
import { AnimatedNumber } from "@/motion/animated-number";
import { Widget, WidgetHeader } from "@/motion/widget";
import { cn } from "@/registry/antuikit/lib/utils";
import { entranceDelay, HERO, META, Placeholder, UNIT } from "./_parts";
import type { LedgerWindowPoint } from "./ledger-window";

const TARGET = TARGET_CLOSE_MS / 1000;
const BUCKETS = [
  { label: "≤4s", test: (close: number) => close < 4.5 },
  { label: "5s", test: (close: number) => close >= 4.5 && close < 5.5 },
  { label: "6s", test: (close: number) => close >= 5.5 && close < 6.5 },
  { label: "7s", test: (close: number) => close >= 6.5 && close < 7.5 },
  { label: "8s+", test: (close: number) => close >= 7.5 },
];

/** Stellar · large. How the window's close intervals fall around the 5-second target: the share that closed on target as the figure, then one row per bucket with its bar, count and share. Hovering a row reads it in the figure. */
export function LedgerCloseDistributionWidget({ index, data, loading }: { index?: number; data: LedgerWindowPoint[]; loading: boolean }) {
  const [hover, setHover] = useState<number | null>(null);
  const closes = data.map((point) => point.close).filter((value): value is number => value !== null && value > 0);
  const counts = BUCKETS.map((bucket) => closes.filter(bucket.test).length);
  const max = Math.max(1, ...counts);
  const slowest = closes.length ? Math.max(...closes) : null,
    fastest = closes.length ? Math.min(...closes) : null;
  const slowestAt = slowest === null ? null : data.find((point) => point.close === slowest)?.sequence;
  const shown = hover ?? 1;
  const share = closes.length ? (counts[shown] / closes.length) * 100 : null;
  const seconds = (value: number) => (Number.isInteger(value) ? `${value}s` : `${value.toFixed(1)}s`);
  return (
    <Widget size="large" index={index} label="Close interval distribution">
      <WidgetHeader icon={<Timer20Filled />} tint="var(--ios-teal)" title={<h2>Close intervals</h2>} subtitle={`${closes.length || "…"} closes against the ${TARGET}s target`} />
      <div className="mt-3 flex items-baseline gap-1.5">
        {loading ? <Placeholder className="h-7 w-20" /> : share === null ? <span className={HERO}>—</span> : <AnimatedNumber value={share} format={{ maximumFractionDigits: 1 }} suffix="%" className={HERO} />}
        <span className={UNIT}>{hover === null ? "closed on target" : `closed in ${BUCKETS[shown].label}`}</span>
      </div>
      <p className={META}>{fastest !== null && slowest !== null ? `Fastest ${seconds(fastest)} · slowest ${seconds(slowest)}${slowestAt ? ` at #${String(slowestAt).slice(-4)}` : ""}` : "Waiting for adjacent ledgers"}</p>
      <ul className="mt-3 flex min-h-0 flex-1 flex-col justify-between border-t-[0.5px] border-split pt-3" onMouseLeave={() => setHover(null)}>
        {BUCKETS.map((bucket, i) => (
          <li key={bucket.label} className={cn("grid grid-cols-[2.25rem_minmax(0,1fr)_1.75rem_3rem] items-center gap-3 text-[12px] transition-opacity duration-200", hover !== null && hover !== i && "opacity-45")} onMouseEnter={() => setHover(i)}>
            <span className="text-tertiary">{bucket.label}</span>
            <div className="h-2 overflow-hidden rounded-full bg-fill-secondary" aria-hidden>
              <motion.div
                className="h-full rounded-full"
                style={{ background: i <= 1 ? "var(--ios-teal)" : i === 2 ? "var(--ios-yellow)" : "var(--ios-orange)" }}
                initial={{ width: 0 }}
                animate={{ width: `${counts[i] ? Math.max(3, (counts[i] / max) * 100) : 0}%` }}
                transition={{ delay: entranceDelay(index) + i * 0.06, type: "spring", stiffness: 90, damping: 20 }}
              />
            </div>
            <span className="text-right font-medium text-heading tabular">{counts[i]}</span>
            <span className="text-right text-tertiary tabular">{closes.length ? `${((counts[i] / closes.length) * 100).toFixed(0)}%` : "—"}</span>
          </li>
        ))}
      </ul>
    </Widget>
  );
}
