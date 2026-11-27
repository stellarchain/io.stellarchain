"use client";

import { Flash20Filled } from "@fluentui/react-icons";
import { useMemo } from "react";
import { useStellar } from "@/components/explorer/stellar-provider";
import { overviewLedgerWindow } from "@/lib/overview-model";
import { AnimatedNumber } from "@/motion/animated-number";
import { Widget, WidgetHeader } from "@/motion/widget";
import { HERO, OpenLink, Placeholder, Spark, UNIT } from "./_parts";

/** Stellar · small. Transactions per second across the live window, with rolling digits over a per-ledger sparkline. */
export function ThroughputWidget({ index }: { index?: number }) {
  const { ledgers, error } = useStellar();
  const model = useMemo(() => overviewLedgerWindow(ledgers), [ledgers]);
  const loading = model.tps === null && !ledgers.length && !error;
  return (
    <Widget size="small" index={index} label="Throughput">
      <WidgetHeader
        icon={<Flash20Filled />}
        tint="var(--ios-orange)"
        title="Throughput"
        subtitle={`Last ${model.points.length || "…"} ledgers`}
        extra={<OpenLink href="/transactions" label="Open transactions" />}
      />
      <div className="mt-2.5 flex items-baseline gap-1">
        {loading ? <Placeholder className="h-7 w-20" /> : model.tps === null ? <span className={HERO}>—</span> : <AnimatedNumber value={model.tps} format={{ minimumFractionDigits: 1, maximumFractionDigits: 1 }} className={HERO} />}
        <span className={UNIT}>tx/s</span>
      </div>
      <Spark values={model.points.map((point) => point.total)} tint="var(--ios-orange)" index={index} height={76} />
    </Widget>
  );
}
