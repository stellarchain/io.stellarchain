"use client";

import type { ReactNode } from "react";
import { Widget, WidgetHeader } from "@/motion/widget";
import { cn } from "@/registry/antuikit/lib/utils";
import { Tooltip } from "@/widgets/stellar/_controls";
import { HERO, META, Placeholder, UNIT } from "./_parts";
import { NARROW_HIDE, NARROW_TITLE } from "./_assets-parts";

/**
 * Stellar · small. One defining figure of an asset as a term and its
 * descriptions: the figure, a one-line reading of the visual, and the visual
 * at the foot (a track, a segmented bar or squares that fill with a spring).
 * The title is the help control: it explains how the figure is derived.
 */
export function AssetFactWidget({
  index,
  icon,
  tint,
  label,
  subtitle,
  help,
  value,
  exact,
  unit,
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
  help: string;
  /** The figure as text; a dash when the source does not report it. */
  value: string;
  /** The exact figure, shown on hover. */
  exact?: string;
  unit?: ReactNode;
  note: ReactNode;
  loading?: boolean;
  className?: string;
  /** The visual at the foot of the cell. */
  children?: ReactNode;
}) {
  return (
    <Widget size="small" index={index} className={className}>
      {/* A description list: the header is the term, the figure, note and visual describe it. */}
      <dl className="@container flex min-h-0 flex-1 flex-col">
        <div className="flex min-h-0 flex-1 flex-col">
          <dt>
            <WidgetHeader
              icon={icon}
              tint={tint}
              title={
                <Tooltip title={help}>
                  <button
                    type="button"
                    className={cn("relative max-w-full cursor-help truncate rounded-sm underline decoration-[var(--ant-color-text-quaternary)] decoration-dotted underline-offset-4 outline-none after:absolute after:-inset-y-1.5 after:inset-x-0 focus-visible:ring-2 focus-visible:ring-ios-blue", NARROW_TITLE)}
                  >
                    {label}
                  </button>
                </Tooltip>
              }
              subtitle={subtitle ? <span className={NARROW_HIDE}>{subtitle}</span> : undefined}
            />
          </dt>
          {/* One line tall: a unit that does not fit beside the figure wraps out of sight instead of squeezing it. */}
          <dd className="mt-2.5 flex h-7 min-w-0 flex-wrap items-baseline gap-x-1 overflow-hidden">
            <span title={exact} className={cn(HERO, "max-w-full min-w-0 truncate tabular leading-7 @max-[170px]:text-[24px]")}>
              {loading ? <Placeholder className="h-7 w-20" /> : value}
            </span>
            {unit && <span className={cn(UNIT, "shrink-0")}>{unit}</span>}
          </dd>
          <dd className={META}>{note}</dd>
          {children && <dd className="mt-auto min-w-0">{children}</dd>}
        </div>
      </dl>
    </Widget>
  );
}
