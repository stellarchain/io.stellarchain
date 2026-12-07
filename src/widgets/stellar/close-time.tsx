"use client";

import { Clock20Filled } from "@fluentui/react-icons";
import { motion } from "motion/react";
import { useMemo } from "react";
import { useStellar } from "@/components/explorer/stellar-provider";
import { overviewLedgerWindow } from "@/lib/overview-model";
import { TARGET_CLOSE_MS, pulseBars } from "@/lib/overview-pulse";
import { cn } from "@/lib/utils";
import { entranceDelay, OpenLink } from "./_parts";
import { FigureTile, reading } from "./figure-tile";

const TARGET = TARGET_CLOSE_MS / 1000;

/** Stellar · small. Mean seconds between ledger closes, over a strip of the latest intervals; a close slower than the target stands out in orange. */
export function CloseTimeWidget({ index, href = "/ledgers" }: { index?: number; href?: string }) {
  const { ledgers, error } = useStellar();
  const model = useMemo(() => overviewLedgerWindow(ledgers), [ledgers]);
  const closes = useMemo(
    () =>
      pulseBars(ledgers, 28)
        .map((bar) => bar.close)
        .filter((close): close is number => close !== null && close > 0),
    [ledgers],
  );
  const loading = model.closeTime === null && !ledgers.length && !error;
  const max = Math.max(TARGET * 1.4, ...closes);
  return (
    <FigureTile
      index={index}
      label="Ledger close time"
      icon={<Clock20Filled />}
      tint="var(--ios-blue)"
      title="Close time"
      subtitle={`Target ${TARGET}s`}
      extra={<OpenLink href={href} label="Open ledgers" />}
      figure={reading(model.closeTime, loading, "Close times unavailable")}
      format={{ minimumFractionDigits: 2, maximumFractionDigits: 2 }}
      unit="sec"
      note="Mean between closes"
    >
      <div className="mt-auto flex h-10 items-end gap-[3px]" aria-hidden>
        {closes.map((close, i) => (
          <motion.span
            key={i}
            className={cn("min-w-0 flex-1 origin-bottom rounded-full", close > TARGET * 1.2 ? "bg-ios-orange" : "bg-ios-blue")}
            initial={{ scaleY: 0 }}
            animate={{ scaleY: 1 }}
            transition={{ delay: entranceDelay(index) + i * 0.012, type: "spring", stiffness: 260, damping: 26 }}
            style={{ height: `${Math.max(12, (close / max) * 100)}%` }}
          />
        ))}
      </div>
    </FigureTile>
  );
}
