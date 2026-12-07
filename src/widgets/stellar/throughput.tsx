"use client";

import { Flash20Filled } from "@fluentui/react-icons";
import { useMemo } from "react";
import { useStellar } from "@/components/explorer/stellar-provider";
import { overviewLedgerWindow } from "@/lib/overview-model";
import { OpenLink, Spark } from "./_parts";
import { FigureTile, reading } from "./figure-tile";

/** Stellar · small. Transactions per second across the live window, with rolling digits over a per-ledger sparkline. */
export function ThroughputWidget({ index }: { index?: number }) {
  const { ledgers, error } = useStellar();
  const model = useMemo(() => overviewLedgerWindow(ledgers), [ledgers]);
  const loading = model.tps === null && !ledgers.length && !error;
  return (
    <FigureTile
      index={index}
      label="Throughput"
      icon={<Flash20Filled />}
      tint="var(--ios-orange)"
      title="Throughput"
      subtitle={`Last ${model.points.length || "…"} ledgers`}
      extra={<OpenLink href="/transactions" label="Open transactions" />}
      figure={reading(model.tps, loading, "Throughput unavailable")}
      format={{ minimumFractionDigits: 1, maximumFractionDigits: 1 }}
      unit="tx/s"
    >
      <Spark values={model.points.map((point) => point.total)} tint="var(--ios-orange)" index={index} height={76} />
    </FigureTile>
  );
}
