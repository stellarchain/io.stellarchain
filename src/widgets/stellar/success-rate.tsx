"use client";

import { CheckmarkCircle20Filled } from "@fluentui/react-icons";
import { useMemo } from "react";
import { useStellar } from "@/components/explorer/stellar-provider";
import { overviewLedgerWindow } from "@/lib/overview-model";
import { number } from "@/lib/stellar-model";
import { AnimatedNumber } from "@/motion/animated-number";
import { Widget, WidgetHeader } from "@/motion/widget";
import { META, OpenLink, successTint } from "./_parts";
import { HalfGauge } from "./_records-parts";

/** Stellar · small. The share of transactions that succeeded in the live window, on a half gauge that fills with a spring. */
export function SuccessRateWidget({ index }: { index?: number }) {
  const { ledgers } = useStellar();
  const model = useMemo(() => overviewLedgerWindow(ledgers), [ledgers]);
  const failed = model.points.reduce((sum, point) => sum + point.failed, 0);
  const { total, successRate } = model;
  const rate = successRate === null ? null : successRate / 100;
  return (
    <Widget size="small" index={index} label="Execution success rate">
      <WidgetHeader
        icon={<CheckmarkCircle20Filled />}
        tint="var(--ios-green)"
        title="Success rate"
        subtitle={`Last ${model.points.length || "…"} ledgers`}
        extra={<OpenLink href="/transactions?result=failed" label="Open failed transactions" />}
      />
      <HalfGauge value={rate} tint={successTint(successRate)} index={index} className="mt-auto">
        {rate === null ? "—" : <AnimatedNumber value={rate} format={{ style: "percent", minimumFractionDigits: 1, maximumFractionDigits: 1 }} />}
      </HalfGauge>
      <p className={`${META} mt-auto text-center`}>{total ? `${number(failed)} failed of ${number(total)}` : "Waiting for ledgers"}</p>
    </Widget>
  );
}
