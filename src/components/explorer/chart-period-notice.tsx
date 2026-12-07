"use client";
import { CircleHint16Regular, Clock16Regular } from "@fluentui/react-icons";
import { Badge } from "@/components/ui/badge";
import {
  Tooltip,
  TooltipTrigger,
  TooltipContent,
} from "@/components/ui/tooltip";
import type { PeriodCoverage } from "@/lib/chart-periods";

export function PartialPeriodBadge({
  coverage,
}: {
  coverage?: PeriodCoverage;
}) {
  if (!coverage || coverage.calendarDays === 1) return null;
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Badge
          variant="outline"
          tabIndex={0}
          aria-label={coverage.label + ". " + coverage.description}
          className="cursor-help"
          data-slot="partial-period-badge"
        >
          <Clock16Regular />
          {coverage.label}
        </Badge>
      </TooltipTrigger>
      <TooltipContent className="max-w-72">
        {coverage.description}
      </TooltipContent>
    </Tooltip>
  );
}
export function PartialPeriodNotice({
  coverage,
  compact = false,
}: {
  coverage?: PeriodCoverage;
  compact?: boolean;
}) {
  if (coverage?.calendarDays === 1)
    return (
      <Tooltip>
        <TooltipTrigger asChild>
          <span
            role="note"
            tabIndex={0}
            data-slot="partial-period-note"
            className="inline-flex min-h-6 items-center gap-1.5 rounded-sm text-xs text-muted-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring"
            aria-label={"Provisional observation. " + coverage.description}
          >
            <CircleHint16Regular className="size-3.5" aria-hidden="true" />
            <span className={compact ? "sr-only" : undefined}>Provisional</span>
          </span>
        </TooltipTrigger>
        <TooltipContent className="max-w-72">
          {coverage.description}
        </TooltipContent>
      </Tooltip>
    );
  return coverage ? (
    <p
      role="note"
      className="text-xs text-muted-foreground"
      data-slot="partial-period-note"
    >
      {coverage.description}
    </p>
  ) : null;
}
