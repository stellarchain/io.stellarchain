"use client";

import { Timer20Filled } from "@fluentui/react-icons";
import { useEffect, useMemo, useState } from "react";
import { useStellar } from "@/components/explorer/stellar-provider";
import { usePageVisible } from "@/hooks/use-page-visible";
import { advanceFeedClock, type FeedClock, INITIAL_FEED_CLOCK } from "@/lib/live-status";
import { nextClose, pulseBars } from "@/lib/overview-pulse";
import { number } from "@/lib/stellar-model";
import { Widget, WidgetHeader } from "@/motion/widget";
import { META } from "./_parts";

const R = 30,
  C = 2 * Math.PI * R;

/** Stellar · small. A ring that fills toward the next ledger close; it turns red when the close is overdue and holds while updates are paused. */
export function NextCloseWidget({ index }: { index?: number }) {
  const { ledgers, paused } = useStellar();
  const bars = useMemo(() => pulseBars(ledgers, 60), [ledgers]);
  const latest = bars.at(-1);
  const sequence = latest?.sequence,
    closedAt = latest?.closedAt;
  // Owns the fast clock, so only this ring re-renders four times a second. The
  // ring glides between ticks; the figure counts whole seconds, because a
  // tenths digit changing ten times a second is a flicker, not a reading.
  //
  // The feed delivers a ledger a few seconds after it closed. Counted from the
  // chain's close time, every next ledger would already be overdue on arrival,
  // so the clock is set back by the feed's measured delay (`advanceFeedClock`).
  const [clock, setClock] = useState<FeedClock>(INITIAL_FEED_CLOCK);
  const visible = usePageVisible();
  useEffect(() => {
    if (!visible || paused) return;
    const tick = () => {
      const now = Date.now();
      setClock((previous) => advanceFeedClock(previous, now, sequence !== undefined && closedAt !== undefined ? { sequence, closedAt } : null));
    };
    tick();
    const id = window.setInterval(tick, 250);
    return () => window.clearInterval(id);
  }, [visible, paused, sequence, closedAt]);
  const next = clock.now && !paused ? nextClose(bars, clock.now - clock.lag) : null;
  // Until one ledger has arrived while watching, the delay is unknown and the
  // count would read as overdue; the ring waits, without the red alarm.
  const settling = next !== null && !clock.synced;
  const tint = next?.overdue && !settling ? "var(--ios-red)" : "var(--ios-teal)";
  return (
    <Widget size="small" index={index} label="Next ledger close">
      <WidgetHeader icon={<Timer20Filled />} tint="var(--ios-teal)" title="Next ledger" subtitle={next ? `#${number(next.sequence)}` : "Sequence pending"} />
      <div className="relative mx-auto mt-auto grid size-[84px] place-items-center">
        <svg viewBox="0 0 72 72" className="absolute inset-0 size-full -rotate-90" aria-hidden>
          <circle cx="36" cy="36" r={R} fill="none" strokeWidth="6" className="stroke-fill-secondary" />
          <circle
            cx="36"
            cy="36"
            r={R}
            fill="none"
            strokeWidth="6"
            strokeLinecap="round"
            stroke={tint}
            strokeDasharray={C}
            strokeDashoffset={C * (1 - (settling ? 0 : (next?.progress ?? 0)))}
            className="transition-[stroke-dashoffset,stroke] duration-[250ms] ease-linear motion-reduce:transition-none"
          />
        </svg>
        <span className="relative text-[22px] leading-none font-semibold tracking-tight text-heading tabular">{next ? (next.overdue || settling ? "…" : Math.ceil(next.remaining / 1000)) : "—"}</span>
      </div>
      <p className={`${META} mt-auto text-center`}>
        {paused ? "Updates paused" : !next ? "Waiting for ledgers" : settling ? "Syncing with the feed" : next.stale ? "Waiting for the network" : next.overdue ? "Closing now" : "seconds to close"}
      </p>
    </Widget>
  );
}
