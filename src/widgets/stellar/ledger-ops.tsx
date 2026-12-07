"use client";

import { Flash20Filled } from "@fluentui/react-icons";
import { Spark } from "./_parts";
import { FigureTile, reading } from "./figure-tile";
import type { LedgerWindowPoint } from "./ledger-window";

/** Stellar · small. Mean applied operations per ledger in the live window, with rolling digits over a line of each ledger's count. */
export function LedgerOpsWidget({ index, data, loading }: { index?: number; data: LedgerWindowPoint[]; loading: boolean }) {
  const mean = data.length ? data.reduce((sum, point) => sum + point.operations, 0) / data.length : null;
  return (
    <FigureTile
      index={index}
      label="Operations per ledger"
      icon={<Flash20Filled />}
      tint="var(--ios-indigo)"
      title="Ops per ledger"
      subtitle={`Last ${data.length || "…"} closes`}
      figure={reading(mean, loading, "No closed ledgers to count")}
      format={{ maximumFractionDigits: 0 }}
      unit="ops"
    >
      <Spark values={data.map((point) => point.operations)} tint="var(--ios-indigo)" index={index} height={76} />
    </FigureTile>
  );
}
