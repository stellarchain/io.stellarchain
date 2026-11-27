"use client";

import { ArrowUpRight16Regular } from "@fluentui/react-icons";
import { type ReactNode, type Ref, useId } from "react";
import { NavigationLink } from "@/components/explorer/navigation-link";
import { Widget } from "@/motion/widget";
import { ChangePill, HERO, META, Placeholder, Spark, UNIT } from "./_parts";
import { MetricNumber, categoryChip, shortDay } from "./_analytics-parts";

/**
 * The link every directory widget carries. It is named "Explore" and described
 * by the metric's title, and it covers the whole widget, so the face opens the
 * metric. The round arrow is its visible affordance where the cell has room.
 */
export function ExploreLink({ href, describedBy }: { href: string; describedBy: string }) {
  return (
    <>
      <span aria-hidden className="grid size-6 shrink-0 place-items-center rounded-full bg-fill-tertiary text-secondary transition-colors duration-mid group-hover:bg-ios-blue group-hover:text-white @max-[831px]:hidden">
        <ArrowUpRight16Regular />
      </span>
      <NavigationLink href={href} aria-label="Explore" aria-describedby={describedBy} className="absolute inset-0 z-[1] rounded-[inherit] outline-none focus-visible:ring-2 focus-visible:ring-ios-blue focus-visible:ring-inset" />
    </>
  );
}

/**
 * Stellar · small. One daily metric in the directory: its latest complete UTC
 * day as rolling digits, the change on the day before, and thirty days of trend
 * edge to edge. The whole widget opens the metric's chart. The header keeps the
 * kit's chip and type but lets a metric's name take two lines: in a directory
 * the name is the thing being looked for.
 */
export function AnalyticsMetricWidget({
  index,
  id,
  category,
  title,
  unit,
  href,
  state,
  latest,
  values,
  series,
  loading,
  error,
  container,
}: {
  index?: number;
  /** The metric's catalog id, "category/metric". */
  id: string;
  category: string;
  title: string;
  unit: string;
  href: string;
  state: "loading" | "ready" | "stale" | "error" | "unavailable";
  latest: { date: string; value: number | null; exact: string | null } | null;
  /** Thirty completed UTC days, oldest first; gaps stay gaps. */
  values: (number | null)[];
  /** The one named series a breakdown preview follows. */
  series?: { label: string; description: string } | null;
  loading: boolean;
  /** An error with its retry control, shown in place of the trend. */
  error?: ReactNode;
  container?: Ref<HTMLDivElement>;
}) {
  const chip = categoryChip(category),
    titleId = useId();
  const known = values.filter((value): value is number => value !== null);
  const prior = known.length > 1 ? known[known.length - 2] : null;
  const change = latest?.value != null && prior ? (latest.value / prior - 1) * 100 : null;
  return (
    <Widget size="small" index={index}>
      <div ref={container} data-metric-preview={id} data-preview-state={state} aria-busy={loading} className="group flex min-h-0 flex-1 flex-col">
        <div className="flex min-h-7 items-center gap-2">
          <span aria-hidden className="grid size-7 shrink-0 place-items-center self-start rounded-full text-[15px] text-white" style={{ background: `color-mix(in oklab, ${chip.tint}, black 18%)` }}>
            {chip.icon}
          </span>
          <span id={titleId} className="line-clamp-2 min-w-0 flex-1 text-[13px] leading-[15px] font-semibold text-heading" title={title}>
            {title}
          </span>
          <span className="self-start">
            <ExploreLink href={href} describedBy={titleId} />
          </span>
        </div>
        <div className="mt-2 flex min-w-0 items-baseline gap-1">
          {loading ? (
            <Placeholder className="h-7 w-24" />
          ) : (
            <span className={HERO} title={latest?.exact != null ? `${latest.exact} ${unit}` : undefined}>
              <MetricNumber value={latest?.value ?? null} unit={unit} />
            </span>
          )}
          {/* A phone cell is too narrow for the figure and its unit side by side: there the unit leads the line below, whole, instead of being cut here. */}
          {!loading && unit !== "ratio" && <span className={`${UNIT} min-w-0 truncate @max-[420px]:hidden`}>{unit}</span>}
        </div>
        <p className={`${META} flex min-w-0 items-center gap-1.5`}>
          {!loading && <ChangePill value={change} className="h-[18px]" />}
          <span className="min-w-0 truncate" title={series?.description}>
            {loading ? (
              "Loading 30 days…"
            ) : latest?.value != null ? (
              series ? (
                series.label
              ) : (
                <>
                  {unit !== "ratio" && <span className="hidden @max-[420px]:inline">{unit} · </span>}
                  {shortDay(latest.date)}
                  <span className="@max-[420px]:hidden"> · UTC day</span>
                </>
              )
            ) : error ? (
              "Preview unavailable"
            ) : (
              "No complete day in the last 30"
            )}
          </span>
        </p>
        {error && !loading ? <div className="relative z-10 mt-auto min-w-0 text-[11px]">{error}</div> : <Spark values={loading ? [] : values} tint={chip.tint} index={index} height={56} live={false} />}
      </div>
    </Widget>
  );
}
