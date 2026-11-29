"use client";

import { Cube20Filled } from "@fluentui/react-icons";
import Link from "next/link";
import { useMemo, useRef, useState } from "react";
import { useStellar } from "@/components/explorer/stellar-provider";
import { useSteadyStatus } from "@/hooks/use-steady-status";
import { pulseBars, type PulseBar } from "@/lib/overview-pulse";
import { number, relativeTime } from "@/lib/stellar-model";
import { AnimatedNumber } from "@/motion/animated-number";
import { Widget, WidgetHeader } from "@/motion/widget";
import { cn } from "@/registry/antuikit/lib/utils";
import { Placeholder, StatusPill, type Tone } from "./_parts";

const STATUS: Record<string, { label: string; tone: Tone }> = {
  live: { label: "Live", tone: "green" },
  connecting: { label: "Connecting", tone: "neutral" },
  reconnecting: { label: "Reconnecting", tone: "yellow" },
  offline: { label: "Offline", tone: "red" },
  paused: { label: "Paused", tone: "neutral" },
};

/** Stellar · large. The latest ledger with rolling digits over the last 60 ledgers; hover or drag a bar to read it. */
export function LedgerNowWidget({ index }: { index?: number }) {
  const network = useStellar();
  const { ledgers, paused } = network;
  const bars = useMemo(() => pulseBars(ledgers, 60), [ledgers]);
  const [hovered, setHovered] = useState<number | null>(null);
  const selected = bars.find((bar) => bar.sequence === hovered) ?? bars.at(-1) ?? null;
  // Bars are a few pixels wide: touch scrubs them to inspect a ledger instead of
  // navigating on a tap; the selected ledger's number below opens it.
  const touched = useRef(false);
  const scrub = (event: React.PointerEvent<HTMLDivElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    const at = Math.min(bars.length - 1, Math.max(0, Math.floor(((event.clientX - rect.left) / rect.width) * bars.length)));
    if (bars[at]) setHovered(bars[at].sequence);
  };
  const max = Math.max(1, ...bars.map((bar) => bar.successful + bar.failed));
  const latest = ledgers[0];
  const steady = useSteadyStatus(network.status);
  const live = steady === "live" && !paused;
  const status = STATUS[paused ? "paused" : steady] ?? STATUS.connecting;
  return (
    <Widget size="large" index={index}>
      <div role="region" aria-label="Live network" className="flex min-h-0 flex-1 flex-col">
        <h2 className="sr-only">Live network</h2>
        <WidgetHeader
          icon={<Cube20Filled />}
          tint="var(--ios-yellow)"
          title="Latest ledger"
          subtitle={
            latest ? (
              <>
                Protocol {latest.protocol_version} · closed {relativeTime(latest.closed_at, network.now)}
                <span className="@max-[419px]:hidden"> · red is failed</span>
              </>
            ) : (
              "Waiting for the network"
            )
          }
          extra={
            <StatusPill tone={status.tone} live={live}>
              {status.label}
            </StatusPill>
          }
        />

        {latest ? (
          <Link
            href={`/ledgers/${latest.sequence}`}
            prefetch={false}
            aria-label={`Latest ledger ${number(latest.sequence)}`}
            className="mt-3 w-fit rounded-md text-[34px] leading-none font-semibold tracking-tight text-heading outline-none focus-visible:ring-2 focus-visible:ring-ios-blue"
          >
            <AnimatedNumber value={latest.sequence} prefix="#" trend={1} />
          </Link>
        ) : (
          <Placeholder className="mt-3 h-[34px] w-56" />
        )}

        {bars.length < 2 ? (
          <Placeholder className="mt-4 min-h-0 w-full flex-1 rounded-xl" />
        ) : (
          <div
            className="mt-4 flex min-h-0 flex-1 touch-pan-y items-end gap-px sm:gap-0.5"
            onPointerLeave={(event) => {
              if (event.pointerType === "mouse") setHovered(null);
            }}
            onPointerDown={(event) => {
              touched.current = event.pointerType !== "mouse";
              if (touched.current) scrub(event);
            }}
            onPointerMove={(event) => {
              if (event.pointerType !== "mouse" && event.buttons) scrub(event);
            }}
            onClickCapture={(event) => {
              if (touched.current && event.detail !== 0) event.preventDefault();
            }}
            role="list"
            aria-label={`Last ${bars.length} ledgers by transaction count`}
            data-touch-scrub=""
          >
            {bars.map((bar, i) => (
              <LedgerBar key={bar.sequence} bar={bar} max={max} active={selected?.sequence === bar.sequence} newest={i === bars.length - 1} onHover={() => setHovered(bar.sequence)} />
            ))}
          </div>
        )}

        <div className="mt-3 flex min-h-6 items-center">
          <Readout bar={selected} />
        </div>
        {/* Touch has no hover: say how the bars are read. */}
        {bars.length >= 2 && <p className="mt-1 hidden text-[11px] leading-[18px] text-tertiary pointer-coarse:block">Tap or drag across the bars to inspect a ledger.</p>}
      </div>
    </Widget>
  );
}

function LedgerBar({ bar, max, active, newest, onHover }: { bar: PulseBar; max: number; active: boolean; newest: boolean; onHover: () => void }) {
  const total = bar.successful + bar.failed;
  const failedShare = total ? (bar.failed / total) * 100 : 0;
  return (
    <div role="listitem" className="flex h-full min-w-0 flex-1">
      <Link
        href={`/ledgers/${bar.sequence}`}
        prefetch={false}
        onMouseEnter={onHover}
        onFocus={onHover}
        aria-label={`Ledger ${number(bar.sequence)}: ${number(total)} transactions, ${number(bar.failed)} failed, ${number(bar.operations)} operations`}
        className="group relative flex h-full min-w-0 flex-1 items-end rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ios-blue"
      >
        <span
          className={cn(
            "flex w-full origin-bottom flex-col overflow-hidden rounded-t-[3px] transition-[height,opacity] duration-700 ease-fluid",
            newest && "animate-in fade-in slide-in-from-bottom-2 duration-700",
            active || newest ? "opacity-100" : "opacity-55 group-hover:opacity-100",
          )}
          style={{ height: `${Math.max(4, (total / max) * 100)}%` }}
        >
          <span className="w-full bg-ios-red" style={{ height: `${failedShare}%` }} />
          <span className={cn("w-full flex-1", newest ? "bg-ios-yellow" : "bg-ios-blue")} />
        </span>
      </Link>
    </div>
  );
}

/** The selected ledger in words; announced politely as it changes. */
function Readout({ bar }: { bar: PulseBar | null }) {
  if (!bar) return <Placeholder className="h-[18px] w-56" />;
  const stat = (label: string, value: string, tone?: string) => (
    <div className="flex items-baseline gap-1">
      <dd className={cn("font-medium tabular", tone ?? "text-heading")}>{value}</dd>
      <dt className="text-secondary">{label}</dt>
    </div>
  );
  // One line: a stat that does not fit wraps onto a second, hidden line, so none is cut mid-word.
  return (
    <dl className="flex h-6 min-w-0 flex-wrap items-center gap-x-3 overflow-hidden text-[11px] leading-[18px] whitespace-nowrap" aria-live="polite">
      <div>
        <dt className="sr-only">Ledger</dt>
        <dd>
          <Link href={`/ledgers/${bar.sequence}`} prefetch={false} className="inline-flex min-h-6 items-center rounded-sm font-semibold text-heading tabular outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ios-blue">
            #{number(bar.sequence)}
          </Link>
        </dd>
      </div>
      {stat("tx", number(bar.successful + bar.failed))}
      {stat("failed", number(bar.failed), bar.failed ? "text-ios-red" : undefined)}
      {stat("ops", number(bar.operations))}
      {bar.close !== null && stat("close", `${bar.close.toFixed(1)}s`)}
    </dl>
  );
}
