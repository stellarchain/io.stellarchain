import type { ReactNode } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { METRIC_SKELETON, METRIC_VALUE } from "@/lib/ui-classes";
import { cn } from "@/lib/utils";

const columnClass = {
  2: "sm:grid-cols-2",
  3: "sm:grid-cols-3",
  4: "lg:grid-cols-4",
  5: "sm:grid-cols-3 lg:grid-cols-5",
} as const;

/**
 * Key figures that have no visual of their own, as one wide widget surface
 * parted by hairlines. A figure with a chart, ring or strip deserves its own
 * `Widget` in a bento instead.
 */
export function StatBand({ children, columns = 4 }: { children: ReactNode; columns?: keyof typeof columnClass }) {
  return (
    <div data-slot="stat-band" className="surface-widget overflow-hidden">
      {/* The grid's tint shows through the 1px gaps as hairlines between opaque cells. */}
      <div className={cn("grid grid-cols-2 gap-[0.5px] bg-split", columnClass[columns])}>{children}</div>
    </div>
  );
}

export function Stat({ label, value, note, loading = false }: { label: ReactNode; value: ReactNode; note?: ReactNode; loading?: boolean }) {
  return (
    <div data-slot="stat" className="relative flex min-w-0 flex-col gap-1.5 bg-widget-surface p-4">
      <div className="flex min-h-5 items-center gap-1 text-[0.6875rem] font-medium text-tertiary">
        <span className="truncate">{label}</span>
      </div>
      <div className="flex min-w-0 flex-wrap items-baseline gap-x-1.5 gap-y-1">
        {loading ? <Skeleton className={METRIC_SKELETON} /> : <span className={cn("min-w-0 break-words", METRIC_VALUE)}>{value}</span>}
      </div>
      {note && <div className="text-[0.6875rem] text-tertiary">{note}</div>}
    </div>
  );
}
