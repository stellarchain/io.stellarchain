"use client";

import type { ReactNode } from "react";
import { Widget, WidgetHeader } from "@/motion/widget";
import { cn } from "@/registry/antuikit/lib/utils";
import { HERO, META, Placeholder } from "./_parts";

/**
 * Stellar · small. One summary figure of an aggregate metric, exactly as the
 * source states it, over a visual of what it is made of. The figure is plain
 * text, not rolling digits: these are exact strings (byte sizes, tiny means,
 * "n / m") whose wording matters more than their motion.
 */
export function AnalyticsFigureWidget({
  index,
  icon,
  tint,
  label,
  subtitle,
  value,
  exact,
  note,
  loading,
  className,
  children,
}: {
  index?: number;
  icon: ReactNode;
  tint: string;
  label: string;
  subtitle?: ReactNode;
  /** The figure in the source's own wording; a dash when unavailable. */
  value: string;
  /** The unrounded figure, for the tooltip. */
  exact?: string | null;
  note?: ReactNode;
  loading?: boolean;
  className?: string;
  /** The visual at the foot of the cell. */
  children?: ReactNode;
}) {
  return (
    <Widget size="small" index={index} label={label} className={className}>
      <WidgetHeader icon={icon} tint={tint} title={label} subtitle={subtitle} />
      <dl className="mt-2.5 min-w-0">
        <dt className="sr-only">{label}</dt>
        {loading ? (
          <dd>
            <Placeholder className="h-7 w-24" />
          </dd>
        ) : (
          <dd className={cn(HERO, "truncate tabular", value.length > 9 && "text-[22px] leading-7")} title={exact ?? undefined}>
            {value}
          </dd>
        )}
      </dl>
      {note && <p className={META}>{loading ? "Loading the period…" : note}</p>}
      {children && <div className="mt-auto min-w-0">{children}</div>}
    </Widget>
  );
}
