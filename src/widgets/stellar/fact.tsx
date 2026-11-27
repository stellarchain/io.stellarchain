"use client";

import type { ReactNode } from "react";
import { Widget, WidgetHeader } from "@/motion/widget";
import { cn } from "@/registry/antuikit/lib/utils";
import { HERO, META, OpenLink, UNIT } from "./_parts";

/**
 * Stellar · small. One fact of a record: its figure as the hero, an optional
 * unit and note, and a visual at the foot when the fact has one. For records
 * whose facts arrive as labelled values rather than series.
 */
export function FactWidget({
  index,
  icon,
  tint,
  title,
  subtitle,
  value,
  unit,
  meta,
  href,
  hrefLabel,
  compact = false,
  children,
}: {
  index?: number;
  icon: ReactNode;
  tint: string;
  title: string;
  subtitle?: ReactNode;
  value: ReactNode;
  unit?: ReactNode;
  meta?: ReactNode;
  /** Where the fact's evidence lives; adds the header's open control. */
  href?: string;
  hrefLabel?: string;
  /** For identifiers and long values that would not fit at hero size. */
  compact?: boolean;
  /** A visual for the foot of the cell. */
  children?: ReactNode;
}) {
  return (
    <Widget size="small" index={index} label={title}>
      <WidgetHeader icon={icon} tint={tint} title={title} subtitle={subtitle} extra={href ? <OpenLink href={href} label={hrefLabel ?? `Open ${title.toLowerCase()}`} /> : undefined} />
      <div className="mt-2.5 flex min-w-0 items-baseline gap-1">
        <div className={cn(HERO, "min-w-0 truncate tabular", compact && "text-[20px] leading-7")}>{value}</div>
        {unit && <span className={UNIT}>{unit}</span>}
      </div>
      {meta && <p className={META}>{meta}</p>}
      {children && <div className="mt-auto min-w-0">{children}</div>}
    </Widget>
  );
}
