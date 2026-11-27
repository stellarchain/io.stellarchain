"use client";

import { type ReactNode, type Ref, useId } from "react";
import { Widget, WidgetHeader } from "@/motion/widget";
import { HERO, META, Placeholder } from "./_parts";
import { categoryChip } from "./_analytics-parts";
import { ExploreLink } from "./analytics-metric";

/**
 * Stellar · medium. One research metric in the directory: the figure that sums
 * up its last thirty days beside a miniature of its own chart (a week of hours,
 * fee bands, a size line, stacked types). The whole widget opens the metric.
 */
export function AnalyticsAggregateWidget({
  index,
  id,
  category,
  title,
  href,
  state,
  value,
  exact,
  caption,
  loading,
  error,
  container,
  children,
}: {
  index?: number;
  id: string;
  category: string;
  title: string;
  href: string;
  state: "loading" | "ready" | "stale" | "error" | "partial" | "unavailable";
  /** The figure in the source's own wording; a dash when unavailable. */
  value: string;
  exact?: string | null;
  caption: string;
  loading: boolean;
  error?: ReactNode;
  container?: Ref<HTMLDivElement>;
  /** The miniature chart. */
  children?: ReactNode;
}) {
  const chip = categoryChip(category),
    titleId = useId();
  return (
    <Widget size="medium" index={index}>
      <div ref={container} data-metric-preview={id} data-preview-state={state} aria-busy={loading} className="group flex min-h-0 flex-1 flex-col">
        <WidgetHeader icon={chip.icon} tint={chip.tint} title={<span id={titleId}>{title}</span>} subtitle="Last 30 completed days" extra={<ExploreLink href={href} describedBy={titleId} />} />
        <div className="mt-2.5 flex min-h-0 flex-1 gap-4">
          <div className="flex w-[38%] min-w-0 shrink-0 flex-col">
            {loading ? (
              <Placeholder className="h-7 w-24" />
            ) : (
              <span className={`${HERO} truncate tabular`} title={exact ?? undefined}>
                {value}
              </span>
            )}
            <p className={`${META} line-clamp-2`}>{loading ? "Loading 30 days…" : caption}</p>
            {error && !loading && <div className="relative z-10 mt-auto min-w-0 text-[11px]">{error}</div>}
          </div>
          <div className="relative min-h-0 min-w-0 flex-1">{loading ? <Placeholder className="absolute inset-0 rounded-xl" /> : children}</div>
        </div>
      </div>
    </Widget>
  );
}
