"use client";

import type { ReactNode } from "react";
import { HERO, Spark } from "./_parts";
import { MetricNumber } from "./_analytics-parts";
import { FigureTile, reading } from "./figure-tile";

/** Stellar · small. The selected period's own figure (its total, its daily mean or its last observation) with rolling digits over the daily line. */
export function AnalyticsTotalWidget({
  index,
  icon,
  tint,
  label,
  value,
  unit,
  note,
  values,
  loading,
}: {
  index?: number;
  icon: ReactNode;
  tint: string;
  /** How the period is summarised: "Period total", "Mean daily value"… */
  label: string;
  value: number | null;
  unit: string;
  note: string;
  /** Daily values across the period, oldest first; gaps stay gaps. */
  values: (number | null)[];
  loading: boolean;
}) {
  return (
    <FigureTile
      index={index}
      label={label}
      icon={icon}
      tint={tint}
      title={label}
      subtitle={unit}
      figure={reading(value, loading, "No complete observation")}
      draw={(shown) => <MetricNumber value={shown} unit={unit} className={HERO} />}
      note={loading ? "Loading the period…" : note}
    >
      <Spark values={loading ? [] : values} tint={tint} index={index} height={62} live={false} />
    </FigureTile>
  );
}
