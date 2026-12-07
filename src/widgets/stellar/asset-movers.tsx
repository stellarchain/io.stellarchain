"use client";

import { ArrowTrending20Filled } from "@fluentui/react-icons";
import { motion } from "motion/react";
import Link from "next/link";
import { useState } from "react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { directoryPrice, priceDayLabel, type MarketRow } from "@/components/explorer/asset-market-model";
import { shorten } from "@/lib/stellar-model";
import { Widget, WidgetHeader } from "@/motion/widget";
import { cn } from "@/lib/utils";
import { Segmented } from "@/widgets/stellar/_controls";
import { ChangePill, entranceDelay } from "./_parts";

const SIDES = ["Biggest", "Up", "Down"];
type Side = "Biggest" | "Up" | "Down";
const SW = 92,
  SH = 22;
/** A row's daily reference prices as a path; a missing day breaks the line. */
function trend(row: MarketRow) {
  const values = row.series.map((point) => point.value);
  const present = values.filter((value): value is number => value !== null);
  if (present.length < 2) return null;
  const low = Math.min(...present),
    span = Math.max(...present) - low || 1;
  let d = "",
    pen = false;
  values.forEach((value, i) => {
    if (value === null) {
      pen = false;
      return;
    }
    d += `${pen ? "L" : "M"}${((i / (values.length - 1)) * SW).toFixed(1)} ${(SH - 2 - ((value - low) / span) * (SH - 4)).toFixed(1)} `;
    pen = true;
  });
  return d;
}

/** Stellar · medium. The biggest price moves among the assets loaded in this view, between completed UTC days, as watchlist rows: icon, code and issuer, the period's line, price and change. Switch between the biggest moves, risers and fallers; each row opens its asset. */
export function AssetMoversWidget({ index, rows, period, loading }: { index?: number; rows: MarketRow[]; period: number; loading: boolean }) {
  const [side, setSide] = useState<Side>("Biggest");
  const priced = rows.filter((row) => row.change !== null && Number.isFinite(row.change) && row.id !== "XLM");
  // Biggest ranks by the size of the move in either direction; the other two keep one direction.
  const movers =
    side === "Biggest"
      ? [...priced].filter((row) => row.change !== 0).sort((a, b) => Math.abs(b.change!) - Math.abs(a.change!))
      : [...priced].sort((a, b) => (side === "Up" ? b.change! - a.change! : a.change! - b.change!)).filter((row) => (side === "Up" ? row.change! > 0 : row.change! < 0));
  const top = movers.slice(0, 3);
  // The day every change ends on: the latest completed UTC day, or an open one marked provisional.
  const day = priceDayLabel(rows.find((row) => row.priceDay)?.priceDay ?? null);
  const delay = entranceDelay(index);
  return (
    <Widget size="medium" index={index} label="Price movers among loaded assets">
      <WidgetHeader
        icon={<ArrowTrending20Filled />}
        tint="var(--ios-indigo)"
        title="Movers"
        subtitle={day ? `${period}D to ${day} · ${priced.length} priced` : `${period}D · ${priced.length} priced in view`}
        extra={<Segmented size="small" aria-label="Movers direction" value={side} onChange={(value) => setSide(value as Side)} options={SIDES} />}
      />
      {top.length ? (
        <ul className="mt-1.5 flex flex-col">
          {top.map((row, i) => {
            const d = trend(row);
            const up = row.change! >= 0;
            return (
              <li key={row.id} className={cn(i > 0 && "border-t-[0.5px] border-split")}>
                <Link
                  href={"/assets/" + encodeURIComponent(row.id)}
                  title={row.id}
                  prefetch={false}
                  className="-mx-2 flex h-[40px] items-center gap-2.5 rounded-[8px] px-2 outline-none transition-colors duration-200 hover:bg-fill-tertiary focus-visible:ring-2 focus-visible:ring-ios-blue"
                >
                  {/* The loaded row already carries its logo: no second read for the icon. */}
                  <Avatar className="size-6 shrink-0">
                    <AvatarImage src={row.image} alt="" />
                    <AvatarFallback className="text-[9px]">{row.code.slice(0, 2).toUpperCase()}</AvatarFallback>
                  </Avatar>
                  <span className="w-[76px] shrink-0 leading-tight">
                    <span className="block truncate text-[13px] font-semibold text-heading">{row.code}</span>
                    <span className="block truncate font-mono text-[10px] text-tertiary">{row.issuer ? shorten(row.issuer, 4) : "native"}</span>
                  </span>
                  <svg viewBox={`0 0 ${SW} ${SH}`} className="h-[22px] min-w-0 flex-1 overflow-visible" preserveAspectRatio="none" aria-hidden>
                    {d && (
                      <motion.path
                        d={d}
                        fill="none"
                        stroke={up ? "var(--ios-green)" : "var(--ios-red)"}
                        strokeWidth={1.5}
                        strokeLinejoin="round"
                        strokeLinecap="round"
                        vectorEffect="non-scaling-stroke"
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        transition={{ duration: 0.4, delay: delay + i * 0.04, ease: "easeOut" }}
                      />
                    )}
                  </svg>
                  {/* As wide as its digits: a long price takes room from the line, never from the change beside it. */}
                  <span className="min-w-[64px] shrink-0 text-right text-[13px] font-semibold text-heading tabular">{directoryPrice(row.price)}</span>
                  <ChangePill value={row.change} unavailable="Price comparison unavailable" className="w-[62px] justify-center" />
                </Link>
              </li>
            );
          })}
          {/* Fewer than three movers: say why the list is short instead of leaving the space blank. */}
          {top.length < 3 && (
            <li className="border-t-[0.5px] border-split pt-2 text-[11px] leading-4 text-tertiary">
              {movers.length === priced.length ? `Only ${priced.length} loaded ${priced.length === 1 ? "asset has" : "assets have"} a reference price for both ends of the period.` : `${top.length} of ${priced.length} priced assets in view ${side === "Up" ? "rose" : side === "Down" ? "fell" : "moved"} over the period.`}
            </li>
          )}
        </ul>
      ) : (
        <p className="mt-auto rounded-xl bg-fill-quaternary px-3 py-3 text-[11px] text-tertiary">
          {loading
            ? "Loading the assets in this view…"
            : priced.length
              ? `No ${side === "Up" ? "rising" : side === "Down" ? "falling" : "moving"} reference prices among the loaded assets.`
              : "No loaded asset has a daily reference price to compare."}
        </p>
      )}
    </Widget>
  );
}
