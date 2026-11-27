"use client";

import { Timer20Filled } from "@fluentui/react-icons";
import { Address } from "@/components/explorer/address";
import type { ClaimantReading, ClaimTrack } from "@/lib/claim-detail";
import { Widget, WidgetHeader } from "@/motion/widget";
import { cn } from "@/registry/antuikit/lib/utils";
import { claimClock, claimUntil } from "./_claims-parts";
import { Placeholder } from "./_parts";

const ROLE = { recipient: "Recipient", sponsor: "Sponsor", marker: "Marker" } as const;
const ROWS = 4;

const state = (reading: ClaimantReading, now: number) =>
  reading.state === "open"
    ? reading.closesAt === null
      ? "Open, no deadline"
      : `Open · closes ${claimUntil(reading.closesAt, now)}`
    : reading.state === "later"
      ? `Opens ${claimUntil(reading.opensAt!, now)}`
      : reading.state === "closed"
        ? "Window closed"
        : reading.state === "never"
          ? "Can never claim"
          : "Could not be verified";

/**
 * Stellar · large. When each claimant can claim, on one time scale from the
 * balance's last change: a filled stretch is an open window (blue for a
 * recipient, teal for the reserve sponsor) and the tick is now.
 */
export function ClaimWindowsWidget({ index, readings, track, now }: { index?: number; readings: ClaimantReading[] | null; track: ClaimTrack | null; now: number }) {
  const shown = readings?.slice(0, ROWS) ?? [];
  const span = track ? track.to - track.from : 0;
  return (
    <Widget size="large" index={index} label="Claim windows">
      <WidgetHeader icon={<Timer20Filled />} tint="var(--ios-blue)" title="Claim windows" subtitle="When each claimant can claim" />
      {!readings || !track ? (
        <Placeholder className="mt-3 min-h-0 w-full flex-1 rounded-xl" />
      ) : (
        <>
          <ol className="mt-2 flex min-h-0 flex-1 flex-col" aria-label="Claimants and their claim windows">
            {shown.map((reading, row) => (
              <li key={reading.destination + row} className="flex max-h-[132px] min-h-0 min-w-0 flex-1 flex-col justify-center gap-2.5 border-split not-first:border-t-[0.5px]">
                <div className="flex min-w-0 items-center gap-2 text-[12px] leading-[18px]">
                  <span className="min-w-0 truncate font-medium text-heading">
                    <Address id={reading.destination} chars={4} />
                  </span>
                  <span className="shrink-0 text-tertiary">{ROLE[reading.role]}</span>
                  <span className={cn("ml-auto shrink-0 tabular", reading.state === "open" ? "font-medium text-ios-green" : "text-secondary")}>{state(reading, now)}</span>
                </div>
                <div aria-hidden="true" className="relative h-2.5 shrink-0 rounded-full bg-fill-secondary">
                  {track.open[row]?.map(([from, to]) => (
                    <span
                      key={from}
                      className={cn("absolute inset-y-0 min-w-[3px] rounded-full", reading.role === "sponsor" ? "bg-ios-teal" : "bg-ios-blue")}
                      style={{ left: `${from * 100}%`, width: `${(to - from) * 100}%` }}
                    />
                  ))}
                  <span className="absolute top-1/2 h-4 w-[2px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-[var(--ant-color-text-heading)] ring-2 ring-widget-surface" style={{ left: `${track.now * 100}%` }} />
                </div>
              </li>
            ))}
          </ol>
          <div className="mt-2 flex items-center justify-between gap-2 text-[10px] leading-none text-tertiary tabular">
            <span>{claimClock(track.from, span)}</span>
            <span>{readings.length > ROWS ? `${readings.length - ROWS} more below · tick is now` : "Tick is now"}</span>
            <span>{claimClock(track.to, span)}</span>
          </div>
        </>
      )}
    </Widget>
  );
}
