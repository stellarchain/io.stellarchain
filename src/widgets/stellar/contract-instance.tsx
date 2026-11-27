"use client";

import { HourglassHalf20Filled } from "@fluentui/react-icons";
import { motion } from "motion/react";
import Link from "next/link";
import { number } from "@/lib/stellar-model";
import { AnimatedNumber } from "@/motion/animated-number";
import { Widget, WidgetHeader } from "@/motion/widget";
import { entranceDelay, HERO, OpenLink, StatusPill, type Tone, UNIT } from "./_parts";
import { TIGHT_HIDE } from "./_contracts-parts";

const TONES: Record<string, Tone> = { Available: "green", Archived: "red", "Status changed": "yellow", Unknown: "neutral" };
// Stellar's target close interval, for an approximate reading of ledgers as days.
const LEDGER_SECONDS = 5;

/** Stellar · medium. The contract instance's lifetime: ledgers left before it must be extended, on a track from its last modification to the ledger it lives through, with a NOW marker. Lifetime is reported in ledgers; days are approximate. */
export function ContractInstanceWidget({
  index,
  status,
  liveUntil,
  head,
  modified,
  created,
  storageHref,
}: {
  index?: number;
  status: { label: string; remaining: number | null };
  liveUntil?: number;
  /** The latest ledger the explorer has seen. */
  head?: number;
  modified?: number;
  created?: number | null;
  storageHref: string;
}) {
  const start = modified && head && modified <= head ? modified : created && head && created <= head ? created : null;
  // Where NOW sits between the start and the end of the lifetime, 0 to 1.
  // In half-percent steps, so the bar is not re-animated on every new ledger.
  const elapsed = start !== null && head && liveUntil && liveUntil > start ? Math.round(Math.min(1, Math.max(0, (head - start) / (liveUntil - start))) * 200) / 200 : null;
  const days = status.remaining !== null ? (status.remaining * LEDGER_SECONDS) / 86400 : null;
  const ledger = (value: number | null | undefined, label: string) =>
    value ? (
      <Link href={"/ledgers/" + value} prefetch={false} className="inline-flex min-h-6 items-center rounded-sm font-mono outline-none hover:text-heading hover:underline focus-visible:ring-2 focus-visible:ring-ios-blue" aria-label={`${label} ledger ${number(value)}`}>
        #{number(value)}
      </Link>
    ) : (
      <span>not provided</span>
    );
  return (
    <Widget size="medium" index={index} label="Contract instance lifetime">
      <WidgetHeader
        icon={<HourglassHalf20Filled />}
        tint="var(--ios-mint)"
        title="Instance"
        subtitle={liveUntil ? `Lives through #${number(liveUntil)}` : "Lifetime in ledgers"}
        extra={
          <div className="flex shrink-0 items-center gap-1.5">
            <StatusPill tone={TONES[status.label] ?? "neutral"}>{status.label}</StatusPill>
            <OpenLink href={storageHref} label="Inspect storage" />
          </div>
        }
      />
      <div className="mt-2.5 flex items-baseline gap-1.5">
        {status.remaining === null ? <span className={HERO}>—</span> : <AnimatedNumber value={status.remaining} className={HERO} />}
        <span className={UNIT}>{status.remaining === null ? "Lifetime is reported in ledgers." : "ledgers remaining"}</span>
        {days !== null && <span className={`ml-auto truncate text-[11px] text-tertiary tabular ${TIGHT_HIDE}`}>≈ {days >= 2 ? Math.round(days) + " days" : Math.max(1, Math.round(days * 24)) + " hours"}</span>}
      </div>
      <div className="mt-auto flex flex-col gap-1">
        <div className="relative h-2 rounded-full bg-fill-secondary" aria-hidden>
          {elapsed !== null && (
            <>
              <motion.span
                className="absolute inset-y-0 right-0 rounded-full bg-ios-mint"
                initial={{ width: 0 }}
                animate={{ width: `${(1 - elapsed) * 100}%` }}
                transition={{ delay: entranceDelay(index), type: "spring", stiffness: 90, damping: 20 }}
              />
              <motion.span
                className="absolute top-1/2 h-3.5 w-0.5 -translate-y-1/2 rounded-full bg-[var(--ant-color-text)]"
                initial={{ left: "0%" }}
                animate={{ left: `${elapsed * 100}%` }}
                transition={{ delay: entranceDelay(index), type: "spring", stiffness: 90, damping: 20 }}
              />
            </>
          )}
        </div>
        <div className="flex items-center justify-between gap-2 text-[10px] leading-none text-tertiary tabular">
          <span className="flex min-w-0 items-center gap-1 truncate">
            {modified ? "Modified" : "Deployed"} {ledger(modified ?? created, modified ? "Last modified" : "Deployment")}
          </span>
          {created && modified ? (
            <span className="hidden min-w-0 items-center gap-1 truncate xs:flex">Deployed {ledger(created, "Deployment")}</span>
          ) : null}
          <span className="shrink-0">{liveUntil ? "live through" : "end unknown"}</span>
        </div>
      </div>
    </Widget>
  );
}
