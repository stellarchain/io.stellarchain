"use client";

import { Clock20Filled } from "@fluentui/react-icons";
import { motion } from "motion/react";
import { relativeTime } from "@/lib/stellar-model";
import { Widget, WidgetHeader } from "@/motion/widget";
import { entranceDelay, META } from "./_parts";

const R = 30;

/** Stellar · small. When the record was written: how long ago as the figure, the exact UTC time under it, and the time of day on a 24-hour dial. */
export function TxTimeWidget({ index, at, now, title = "Time" }: { index?: number; at: string; now: number; title?: string }) {
  const date = new Date(at);
  const valid = Number.isFinite(date.getTime());
  const dayShare = valid ? (date.getUTCHours() * 60 + date.getUTCMinutes()) / 1440 : 0;
  const angle = dayShare * 2 * Math.PI - Math.PI / 2;
  const clock = valid ? date.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "UTC" }) : "—";
  return (
    <Widget size="small" index={index} label={title}>
      <WidgetHeader icon={<Clock20Filled />} tint="var(--ios-orange)" title={title} subtitle={valid ? date.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }) + " · UTC" : "Time unavailable"} />
      <div className="mt-auto flex items-center gap-3">
        <div className="relative grid size-[70px] shrink-0 place-items-center">
          <svg viewBox="0 0 72 72" className="absolute inset-0 size-full" aria-hidden>
            <circle cx="36" cy="36" r={R} fill="none" strokeWidth="5" className="stroke-fill-secondary" />
            {[0, 6, 12, 18].map((hour) => {
              const a = (hour / 24) * 2 * Math.PI - Math.PI / 2;
              return <line key={hour} x1={36 + Math.cos(a) * (R - 5)} y1={36 + Math.sin(a) * (R - 5)} x2={36 + Math.cos(a) * (R - 9)} y2={36 + Math.sin(a) * (R - 9)} strokeWidth="1.5" strokeLinecap="round" className="stroke-[var(--ant-color-text-tertiary)]" />;
            })}
            {valid && (
              <motion.circle
                cx={36 + Math.cos(angle) * R}
                cy={36 + Math.sin(angle) * R}
                r="5"
                fill="var(--ios-orange)"
                stroke="var(--widget-surface)"
                strokeWidth="2"
                initial={{ scale: 0, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                style={{ transformOrigin: `${36 + Math.cos(angle) * R}px ${36 + Math.sin(angle) * R}px` }}
                transition={{ delay: entranceDelay(index), type: "spring", stiffness: 400, damping: 40 }}
              />
            )}
          </svg>
          <span className="relative text-[13px] font-semibold text-heading tabular">{clock}</span>
        </div>
        <div className="min-w-0 leading-tight">
          <time dateTime={at} title={at} className="block truncate text-[17px] font-semibold tracking-tight text-heading tabular">
            {valid && now > 0 ? relativeTime(at, now) : "…"}
          </time>
          <div className="truncate text-[11px] text-tertiary">{valid ? date.toLocaleDateString("en-GB", { weekday: "long", timeZone: "UTC" }) : "UTC"}</div>
        </div>
      </div>
      <p className={`${META} mt-auto`}>
        {valid ? date.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", second: "2-digit", timeZone: "UTC" }) + " UTC" : "No timestamp returned"}
      </p>
    </Widget>
  );
}
