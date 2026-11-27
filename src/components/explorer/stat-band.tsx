import type { ReactNode } from "react";
import Link from "next/link";
import { ArrowUpRight, Info } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { METRIC_SKELETON, METRIC_VALUE } from "@/lib/ui-classes";
import { cn } from "@/lib/utils";

const columnClass = {
  2: "sm:grid-cols-2",
  3: "sm:grid-cols-3",
  4: "lg:grid-cols-4",
  5: "sm:grid-cols-3 lg:grid-cols-5",
  6: "sm:grid-cols-3 xl:grid-cols-6",
} as const;

/**
 * Key figures that have no visual of their own, as one wide widget surface
 * parted by hairlines. A figure with a chart, ring or strip deserves its own
 * `Widget` in a bento instead.
 */
export function StatBand({
  children,
  columns = 4,
  className,
  ...props
}: {
  children: ReactNode;
  columns?: keyof typeof columnClass;
  className?: string;
} & React.ComponentProps<"div">) {
  return (
    <div data-slot="stat-band" className={cn("surface-widget overflow-hidden", className)} {...props}>
      {/* The grid's tint shows through the 1px gaps as hairlines between opaque cells. */}
      <div className={cn("grid grid-cols-2 gap-[0.5px] bg-split", columnClass[columns])}>{children}</div>
    </div>
  );
}

export function Stat({
  label,
  help,
  value,
  unit,
  note,
  href,
  trend,
  loading = false,
  emphasis = false,
  children,
  className,
}: {
  label: ReactNode;
  /** Explains how the figure is derived; opens from an info control. */
  help?: string;
  value: ReactNode;
  unit?: ReactNode;
  note?: ReactNode;
  /** Makes the note a link to the evidence behind the figure. */
  href?: string;
  /** A delta chip or badge beside the value. */
  trend?: ReactNode;
  loading?: boolean;
  /** One cell per band may carry the brand marker. */
  emphasis?: boolean;
  /** A sparkline or meter under the figure. */
  children?: ReactNode;
  className?: string;
}) {
  return (
    <div data-slot="stat" className={cn("relative flex min-w-0 flex-col gap-1.5 bg-widget-surface p-4", className)}>
      {emphasis && <span aria-hidden="true" className="absolute top-4 left-0 h-4 w-0.5 rounded-full bg-ios-yellow" />}
      <div className="flex min-h-5 items-center gap-1 text-[0.6875rem] font-medium text-tertiary">
        <span className="truncate">{label}</span>
        {help && (
          <Tooltip>
            <TooltipTrigger className="-m-1 inline-flex size-6 shrink-0 items-center justify-center rounded-full outline-none focus-visible:ring-2 focus-visible:ring-ring" aria-label={`About ${typeof label === "string" ? label : "this figure"}`}>
              <Info className="size-3.5 opacity-70" />
            </TooltipTrigger>
            <TooltipContent className="max-w-72">{help}</TooltipContent>
          </Tooltip>
        )}
      </div>
      <div className="flex min-w-0 flex-wrap items-baseline gap-x-1.5 gap-y-1">
        {loading ? <Skeleton className={METRIC_SKELETON} /> : <span className={cn("min-w-0 break-words", METRIC_VALUE)}>{value}</span>}
        {unit && !loading && <span className="text-xs font-medium text-tertiary">{unit}</span>}
        {trend}
      </div>
      {note &&
        (href ? (
          <Link href={href} className="group/stat inline-flex w-fit max-w-full items-center gap-1 rounded-sm text-[0.6875rem] text-tertiary outline-none transition-colors duration-mid hover:text-heading focus-visible:ring-2 focus-visible:ring-ring">
            <span className="truncate">{note}</span>
            <ArrowUpRight className="size-3 shrink-0 transition-transform duration-300 ease-fluid group-hover/stat:translate-x-0.5 group-hover/stat:-translate-y-0.5" />
          </Link>
        ) : (
          <div className="text-[0.6875rem] text-tertiary">{note}</div>
        ))}
      {children}
    </div>
  );
}
