"use client";

import type { ReactNode } from "react";
import { AnimatedNumber } from "@/motion/animated-number";
import { Widget, WidgetHeader } from "@/motion/widget";
import { Tooltip } from "@/widgets/stellar/_controls";
import { cn } from "@/registry/antuikit/lib/utils";
import { ChangePill, HERO, META, Placeholder, Spark } from "./_parts";
import { NARROW_HIDE, NARROW_TITLE } from "./_assets-parts";

/** Stellar · small. One daily figure for assets on the network: the latest value in compact form, its change on the prior completed day, and a line over the completed days before it. */
export function AssetNetworkStatWidget({
  index,
  title,
  subtitle,
  icon,
  tint,
  value,
  sign = false,
  change,
  series,
  note,
  help,
  loading,
}: {
  index?: number;
  title: string;
  subtitle: string;
  icon: ReactNode;
  tint: string;
  /** The latest figure; null when the source does not report it. */
  value: number | null;
  /** Show a plus sign on a positive figure (for growth). */
  sign?: boolean;
  /** Change on the prior completed day, as a percentage. */
  change?: number | null;
  /** Completed days, oldest first. */
  series: (number | null)[];
  note: string;
  /** How the figure is defined, on hover of the title. */
  help?: string;
  loading: boolean;
}) {
  return (
    <Widget size="small" index={index} label={title}>
      <div className="@container flex min-h-0 flex-1 flex-col">
        <WidgetHeader
          icon={icon}
          tint={tint}
          title={
            help ? (
              <Tooltip title={help}>
                <span className={cn("cursor-help underline decoration-[var(--ant-color-text-quaternary)] decoration-dotted underline-offset-4", NARROW_TITLE)}>{title}</span>
              </Tooltip>
            ) : (
              <span className={NARROW_TITLE}>{title}</span>
            )
          }
          subtitle={<span className={NARROW_HIDE}>{subtitle}</span>}
        />
        <div className="mt-2.5 flex min-w-0 items-center">
          {loading && value === null ? (
            <Placeholder className="h-7 w-20" />
          ) : value === null ? (
            <span className={HERO}>—</span>
          ) : (
            <span title={value.toLocaleString("en-US")}>
              <AnimatedNumber
                value={value}
                format={Math.abs(value) < 10000 ? { signDisplay: sign ? "exceptZero" : "auto" } : { notation: "compact", maximumFractionDigits: 2, signDisplay: sign ? "exceptZero" : "auto" }}
                className={HERO}
              />
            </span>
          )}
        </div>
        <p className={cn(META, "mt-1 flex items-center gap-1.5")}>
          <ChangePill value={change} />
          <span className="truncate">{value === null && !loading ? "Unavailable from the source" : note}</span>
        </p>
        <Spark values={series} tint={tint} index={index} height={54} live={false} />
      </div>
    </Widget>
  );
}
