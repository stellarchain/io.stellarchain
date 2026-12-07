"use client";
import { useState } from "react";
import {
  CalendarLtr16Regular,
  ChevronLeft16Regular,
  ChevronRight16Regular,
  DataArea20Regular,
  DataBarVertical16Regular,
  DataLine16Regular,
} from "@fluentui/react-icons";
import { Button } from "@/components/ui/button";
import {
  Popover,
  PopoverTrigger,
  PopoverContent,
} from "@/components/ui/popover";
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectGroup,
  SelectItem,
} from "@/components/ui/select";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import {
  FieldGroup,
  Field,
  FieldLabel,
  FieldError,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Separator } from "@/components/ui/separator";
import { STELLAR_HISTORY_START } from "@/lib/chain-history";
import {
  shiftAnalyticsWindow,
  type AnalyticsRange,
} from "@/lib/analytics-model";
import { dayOffset, validDay } from "@/lib/utc-day";
/** How the lead chart draws the series. The day-by-day heat view is the calendar widget. */
export type AnalyticsChartView = "area" | "line" | "bars";
export function AnalyticsRangeControls({
  range,
  anchor,
  previous,
  update,
  showComparison = true,
  showGranularity = true,
}: {
  range: AnalyticsRange;
  anchor: string;
  previous: boolean;
  update: (changes: Record<string, string | null>) => void;
  showComparison?: boolean;
  showGranularity?: boolean;
}) {
  const [open, setOpen] = useState(false),
    [error, setError] = useState<string>();
  const shift = (direction: -1 | 1) => {
    const next = shiftAnalyticsWindow(range, direction, anchor);
    if (next) update(next);
  };
  const format = (day: string) =>
    new Date(day + "T00:00:00Z").toLocaleDateString("en-GB", {
      day: "numeric",
      month: "short",
      year: "numeric",
      timeZone: "UTC",
    });
  const rangeLabel = range.preset === "all" ? "All history" : format(range.from) + (range.days > 1 ? " – " + format(range.to) : "");
  return (
    <div
      role="group"
      aria-label="Analytical controls"
      className="flex min-w-0 max-w-full flex-wrap items-center gap-1.5"
    >
      <div className="flex min-w-0 items-center gap-0.5 rounded-full bg-fill-tertiary max-sm:w-full">
        <Button
          size="icon-sm"
          variant="ghost"
          aria-label="Previous date window"
          disabled={!shiftAnalyticsWindow(range, -1, anchor)}
          onClick={() => shift(-1)}
        >
          <ChevronLeft16Regular />
        </Button>
        <Popover
          open={open}
          onOpenChange={(v) => {
            setOpen(v);
            setError(undefined);
          }}
        >
          <PopoverTrigger asChild>
            <Button
              variant="ghost"
              size="sm"
              className="min-w-0 px-1.5 max-sm:flex-1"
              aria-label={"Analytical date range: " + rangeLabel}
              title={format(range.from) + " – " + format(range.to) + " · UTC"}
            >
              <CalendarLtr16Regular data-icon="inline-start" />
              <span className="truncate">
                {rangeLabel}
              </span>
            </Button>
          </PopoverTrigger>
          <PopoverContent
            align="start"
            className="w-80 max-w-[calc(100vw-2rem)]"
          >
            <div className="flex flex-col gap-3">
              <p className="text-sm font-medium">Completed UTC days</p>
              <ToggleGroup
                type="single"
                value={range.preset}
                onValueChange={(v) => {
                  if (v) {
                    update({ range: v, from: null, to: null, day: null });
                    setOpen(false);
                  }
                }}
                variant="outline"
                size="sm"
                className="grid w-full grid-cols-4"
                spacing={1}
                aria-label="Analytical range"
              >
                {["24h", "7d", "30d", "90d", "1y", "2y", "5y", "10y"].map(
                  (v) => (
                    <ToggleGroupItem key={v} value={v}>
                      {v.toUpperCase()}
                    </ToggleGroupItem>
                  ),
                )}
                <ToggleGroupItem value="all" className="col-span-4">
                  All history
                </ToggleGroupItem>
              </ToggleGroup>
              <Separator />
              <form
                className="flex flex-col gap-3"
                onSubmit={(event) => {
                  event.preventDefault();
                  const data = new FormData(event.currentTarget);
                  const from = String(data.get("from")),
                    to = String(data.get("to"));
                  if (
                    !validDay(from) ||
                    !validDay(to) ||
                    from > to ||
                    to >= anchor ||
                    from < STELLAR_HISTORY_START
                  ) {
                    setError(
                      "Choose completed UTC dates from 30 September 2015 onward, with the start before the end.",
                    );
                    return;
                  }
                  update({ range: "custom", from, to, day: null });
                  setOpen(false);
                }}
              >
                <FieldGroup className="gap-3">
                  <Field>
                    <FieldLabel htmlFor="range-from">From · UTC</FieldLabel>
                    <Input
                      id="range-from"
                      name="from"
                      type="date"
                      min={STELLAR_HISTORY_START}
                      defaultValue={range.from}
                      max={dayOffset(anchor, -1)}
                      required
                      aria-invalid={!!error}
                    />
                  </Field>
                  <Field>
                    <FieldLabel htmlFor="range-to">To · UTC</FieldLabel>
                    <Input
                      id="range-to"
                      name="to"
                      type="date"
                      min={STELLAR_HISTORY_START}
                      defaultValue={range.to}
                      max={dayOffset(anchor, -1)}
                      required
                      aria-invalid={!!error}
                    />
                  </Field>
                  {error && <FieldError>{error}</FieldError>}
                </FieldGroup>
                <Button type="submit" size="sm">
                  Apply range
                </Button>
              </form>
            </div>
          </PopoverContent>
        </Popover>
        <Button
          size="icon-sm"
          variant="ghost"
          aria-label="Next date window"
          disabled={!shiftAnalyticsWindow(range, 1, anchor)}
          onClick={() => shift(1)}
        >
          <ChevronRight16Regular />
        </Button>
      </div>
      {showGranularity && (
          <Select
            value={range.granularity}
            onValueChange={(v) => update({ granularity: v })}
          >
            <SelectTrigger
              size="sm"
              aria-label="Chart granularity"
              className="w-[6.5rem]"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                <SelectItem value="1d">Daily</SelectItem>
                <SelectItem value="1w">Weekly</SelectItem>
                <SelectItem value="1mo">Monthly</SelectItem>
              </SelectGroup>
            </SelectContent>
          </Select>
        )}
        {showComparison && range.preset !== "all" && (
          <Select
            value={previous ? "previous" : "none"}
            onValueChange={(v) =>
              update({ compare: v === "previous" ? null : "0" })
            }
          >
            <SelectTrigger
              size="sm"
              aria-label="Comparison period"
              className="w-[9.5rem]"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                <SelectItem value="previous">Previous period</SelectItem>
                <SelectItem value="none">No comparison</SelectItem>
              </SelectGroup>
            </SelectContent>
          </Select>
        )}
    </div>
  );
}
export function AnalyticsChartControls({
  value,
  onChange,
}: {
  value: AnalyticsChartView;
  onChange: (view: AnalyticsChartView) => void;
}) {
  return (
    <ToggleGroup
      type="single"
      value={value}
      onValueChange={(v) => v && onChange(v as AnalyticsChartView)}
      size="sm"
      aria-label="Analytics visualization"
    >
      {(
        [
          ["area", "Area chart", DataArea20Regular],
          ["line", "Line chart", DataLine16Regular],
          ["bars", "Bar chart", DataBarVertical16Regular],
        ] as const
      ).map(([id, label, Icon]) => (
        <ToggleGroupItem key={id} value={id} aria-label={label} title={label}>
          <Icon />
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  );
}
