"use client";

import { useMemo } from "react";
import {
  ArrowDown16Regular,
  ArrowSort16Regular,
  ArrowUp16Regular,
  ChevronLeft16Regular,
  ChevronRight16Regular,
} from "@fluentui/react-icons";
import { flexRender, getCoreRowModel, getSortedRowModel, useReactTable, type ColumnDef, type SortingState } from "@tanstack/react-table";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Skeleton } from "@/components/ui/skeleton";
import type { AnalyticsPeriod } from "@/lib/analytics-breakdown";
import type { AnalyticsRange } from "@/lib/analytics-model";
import { calendarPeriodCoverage } from "@/lib/chart-periods";
import { compact } from "@/lib/stellar-model";
import { cn } from "@/lib/utils";
import { ChangePill } from "@/widgets/stellar/_parts";

const shortDate = (date: string) => new Date(date).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const periodLabel = (period: AnalyticsPeriod) => period.from === period.to ? shortDate(period.from) : `${shortDate(period.from)} – ${shortDate(period.to)}`;
const valueLabel = (value: number | null, unit: string) => value === null ? "—" : unit === "ratio" ? `${(value * 100).toLocaleString("en-GB", { maximumFractionDigits: 2 })}%` : compact(value);
const exactValue = (value: number | null, unit: string) => value === null ? "No complete observation" : unit === "ratio" ? `${value * 100}%` : `${value} ${unit}`;

interface Props {
  rows: AnalyticsPeriod[]; granularity: AnalyticsRange["granularity"]; anchor?: string;
  title: string; unit: string; previous: boolean; selected?: string;
  sort: string | null; page: string | null; loading: boolean;
  onSelect: (date: string) => void;
  update: (changes: Record<string, string | null>) => void;
}

/** The selected period, row by row: a sortable, paged table sheet under the board. Rows select the period on the chart, the calendar and the highlight widgets. */
export function AnalyticsPeriodBreakdown({ rows, granularity, anchor, title, unit, previous, selected, sort, page, loading, onSelect, update }: Props) {
  // TanStack's mutable table instance must not be memoized by React Compiler.
  "use no memo";
  const columns = useMemo<ColumnDef<AnalyticsPeriod>[]>(() => [
    { id: "date", accessorKey: "date", header: "Date", sortingFn: "alphanumeric" },
    { id: "value", accessorFn: row => row.value ?? undefined, header: "Value", sortingFn: "basic", sortUndefined: "last" },
    { id: "previous", accessorFn: row => row.previous ?? undefined, header: "Previous", sortingFn: "basic", sortUndefined: "last" },
    { id: "change", accessorFn: row => row.change ?? undefined, header: "Change", sortingFn: "basic", sortUndefined: "last" },
  ], []);
  const [sortId, direction] = sort?.split(":") ?? [];
  const validSort = ["date", "value", ...(previous ? ["previous", "change"] : [])].includes(sortId);
  const sorting: SortingState = [{ id: validSort ? sortId : "date", desc: validSort ? direction !== "asc" : true }];
  // eslint-disable-next-line react-hooks/incompatible-library -- Explicitly excluded from compilation above; the mutable instance stays within this component.
  const table = useReactTable({
    data: rows, columns, getRowId: row => row.date,
    state: { sorting, columnVisibility: { previous, change: previous } },
    // Paging is derived from the selected row/URL, not TanStack's internal state.
    manualPagination: true, autoResetPageIndex: false,
    getCoreRowModel: getCoreRowModel(), getSortedRowModel: getSortedRowModel(),
    enableSortingRemoval: false,
    onSortingChange: next => {
      const result = typeof next === "function" ? next(sorting) : next;
      update({ detail_sort: `${result[0].id}:${result[0].desc ? "desc" : "asc"}`, detail_page: null });
    },
  });
  const sorted = table.getRowModel().rows, pageSize = 10;
  const selectedIndex = sorted.findIndex(row => row.id === selected);
  const pageCount = Math.max(1, Math.ceil(sorted.length / pageSize));
  const requestedPage = page && /^\d{1,4}$/.test(page) ? Number(page) - 1 : selectedIndex >= 0 ? Math.floor(selectedIndex / pageSize) : 0;
  const pageIndex = Math.max(0, Math.min(pageCount - 1, requestedPage));
  const visible = sorted.slice(pageIndex * pageSize, (pageIndex + 1) * pageSize);
  const interval = granularity === "1d" ? "Daily" : granularity === "1w" ? "Weekly" : "Monthly";
  const periodName = granularity === "1d" ? "day" : granularity === "1w" ? "week" : "month";
  return <Card size="sm" role="region" aria-label="Period breakdown" data-slot="analytics-breakdown" aria-busy={loading}>
    <CardHeader>
      <CardTitle>Period breakdown</CardTitle>
      <CardDescription>Selected period only · {interval.toLowerCase()} rows · {unit}</CardDescription>
    </CardHeader>
    <CardContent className="flex min-w-0 flex-col gap-3">
      {loading ? <div className="flex flex-col gap-1" role="status" aria-label="Loading period breakdown">{Array.from({ length: 6 }, (_, index) => <Skeleton key={index} className="h-10 w-full" />)}</div> :
        <Table aria-label={`${title} period breakdown`}>
          <TableHeader>
            {table.getHeaderGroups().map(group => <TableRow key={group.id}>
              {group.headers.map(header => {
                const sort = header.column.getIsSorted(), Icon = sort === "asc" ? ArrowUp16Regular : sort === "desc" ? ArrowDown16Regular : ArrowSort16Regular;
                return <TableHead key={header.id} className={cn(header.id !== "date" && "text-right", header.id === "previous" && "hidden sm:table-cell")} aria-sort={sort === "asc" ? "ascending" : sort === "desc" ? "descending" : "none"}>
                  <Button variant="ghost" size="sm" onClick={header.column.getToggleSortingHandler()} aria-label={`Sort ${String(header.column.columnDef.header).toLowerCase()}`}>
                    {flexRender(header.column.columnDef.header, header.getContext())}<Icon data-icon="inline-end" />
                  </Button>
                </TableHead>;
              })}
            </TableRow>)}
          </TableHeader>
          <TableBody>
            {visible.map(row => {
              const period = row.original;
              const unavailable = period.value === null ? "This period has missing or incomplete days" : period.previous === null ? "The previous period has missing or incomplete days" : "Previous period is zero; percentage change is undefined";
              return <TableRow key={row.id} data-state={selected === row.id ? "selected" : undefined} data-period-date={row.id} onClick={() => onSelect(row.id)} className="cursor-pointer">
                <TableCell className="whitespace-normal">
                  <div className="flex flex-wrap items-center gap-1"><Button variant="ghost" size="sm" className="h-auto min-h-8 justify-start whitespace-normal text-left" aria-label={`Highlight ${periodLabel(period)}`} aria-pressed={selected === row.id} onClick={event => { event.stopPropagation(); onSelect(row.id); }}>{periodLabel(period)}</Button>{period.partial && <Badge variant="outline">{(anchor && calendarPeriodCoverage(period.from, period.to, granularity, anchor)?.label) || `Range-edge ${periodName}`}</Badge>}</div>
                </TableCell>
                <TableCell className="text-right font-mono tabular-nums" title={exactValue(period.value, unit)}>{valueLabel(period.value, unit)}{period.value === null && <span className="sr-only"> Unavailable</span>}</TableCell>
                {previous && <>
                  <TableCell className="hidden text-right font-mono tabular-nums sm:table-cell" title={`${period.previousFrom} – ${period.previousTo}: ${exactValue(period.previous, unit)}`}>{valueLabel(period.previous, unit)}{period.previous === null && <span className="sr-only"> Unavailable</span>}</TableCell>
                  <TableCell className="text-right"><span className="inline-flex flex-col items-end gap-1"><ChangePill value={period.change} unavailable={unavailable} /><span className="text-xs text-muted-foreground sm:hidden">Prev {valueLabel(period.previous, unit)}</span></span></TableCell>
                </>}
              </TableRow>;
            })}
          </TableBody>
        </Table>}
    </CardContent>
    <CardFooter className="flex flex-wrap items-center justify-between gap-2">
      {loading ? <Skeleton className="h-4 w-24" aria-hidden /> : <p className="text-xs text-muted-foreground" role="status">{sorted.length ? pageIndex * pageSize + 1 : 0}–{Math.min((pageIndex + 1) * pageSize, sorted.length)} of {sorted.length} {granularity === "1d" ? "days" : granularity === "1w" ? "weeks" : "months"}</p>}
      <div className="flex items-center gap-1" role="group" aria-label="Period pages">
        <Button variant="ghost" size="icon-sm" aria-label="Previous period page" disabled={loading || pageIndex === 0} onClick={() => update({ detail_page: String(pageIndex) })}><ChevronLeft16Regular /></Button>
        {loading ? <Skeleton className="mx-2 h-4 w-8" aria-hidden /> : <span className="px-2 text-xs text-muted-foreground tabular-nums">{pageIndex + 1} / {pageCount}</span>}
        <Button variant="ghost" size="icon-sm" aria-label="Next period page" disabled={loading || pageIndex + 1 === pageCount} onClick={() => update({ detail_page: String(pageIndex + 2) })}><ChevronRight16Regular /></Button>
      </div>
    </CardFooter>
  </Card>;
}
