"use client";
import { useCallback, useId, useMemo, useState, type ReactNode } from "react";
import {
  Area,
  AreaChart,
  Bar,
  CartesianGrid,
  ComposedChart,
  XAxis,
  YAxis,
} from "recharts";
import { ArrowRepeatAll20Filled, DataArea20Filled, Money20Filled, TopSpeed20Filled } from "@fluentui/react-icons";
import { ChevronLeft, ChevronRight } from "lucide-react";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
} from "@/components/ui/chart";
import { cachedRead, useExplorerQuery, useExplorerRead } from "@/hooks/use-explorer-query";
import type { Collection } from "@/lib/explorer-discovery";
import { reportsCompleteArchiveCoverage } from "@/lib/archive-coverage";
import {
  ANALYTICS_DAYS,
  analyticsDays,
  analyticsLabel,
  analyticsRange,
  dayChunks,
  trimLeadingIdle,
  contractCohortsPath,
  contractFeesPath,
  contractStatisticsPath,
  parseCohorts,
  cohortReachedWeeks,
  parseContractDays,
  parseFeeDays,
  sumFeeAmounts,
  type CohortCollection,
  type FeeCollection,
  type StatisticsCollection,
} from "@/lib/contract-analytics";
import { compact, number } from "@/lib/stellar-model";
import { useAccountQuery } from "./account-query";
import { QueryError } from "./discovery-ui";
import { RecordEmpty } from "./record-feed";
import { CHART_STANDARD } from "@/lib/ui-classes";
import { useStellar } from "./stellar-provider";
import { cn } from "@/lib/utils";
import { WidgetHeader } from "@/motion/widget";
import { ContractCallsWidget } from "@/widgets/stellar/contract-calls";
import { ContractNetFeesWidget } from "@/widgets/stellar/contract-net-fees";
import { ContractPeakDayWidget } from "@/widgets/stellar/contract-peak-day";
import { ContractSuccessWidget } from "@/widgets/stellar/contract-success";

const day = (s: string) =>
  new Date(s + "T00:00:00Z").toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  });
const fullDay = (s: string) =>
  new Date(s + "T00:00:00Z").toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
const sum = (values: (number | null)[]) =>
  values.length && values.every((value): value is number => value !== null)
    ? values.reduce((total, value) => total + value, 0) : null;
const feeValue = (value: number) => value > 0 && value < 0.01
  ? value.toLocaleString("en-US", { maximumSignificantDigits: 3 }) : value.toFixed(2);
/** A fee total as a hero figure: grouped, two decimals, or three significant digits when tiny. */
const feeFigure = (value: number) => value > 0 && value < 0.01
  ? value.toLocaleString("en-US", { maximumSignificantDigits: 3 })
  : value.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const coverageNote = (gaps: number, total: number) =>
  gaps === 0
    ? null
    : gaps === total
      ? "Not indexed for this range yet."
      : `${gaps} of ${total} days not indexed yet; shown as gaps.`;

/** Per-contract history: calls, resources, fee composition and cohorts. */
export function ContractAnalytics({ id }: { id: string }) {
  const { params, change } = useAccountQuery(),
    { now } = useStellar();
  const days = analyticsDays(params.get("range"));
  // Anchor the range to the day, so live clock ticks don't refetch.
  const today = now > 0 ? new Date(now).toISOString().slice(0, 10) : null;
  const range = useMemo(
    () => (today ? analyticsRange(Date.parse(today), days) : null),
    [today, days],
  );
  // One read per series for the whole section: the charts and the figure widgets share it.
  const stats = useDailyRead<StatisticsCollection>(contractStatisticsPath, id, range);
  const fees = useDailyRead<FeeCollection>(contractFeesPath, id, range);
  const statDays = useMemo(() => trimLeadingIdle(parseContractDays(stats.data?._embedded.records ?? [])), [stats.data]);
  const feeDays = useMemo(() => parseFeeDays(fees.data?._embedded.records ?? []), [fees.data]);
  const calls = sum(statDays.map((d) => d.calls)),
    failed = sum(statDays.map((d) => d.failed));
  const net = sumFeeAmounts(feeDays.map((d) => d.exact.net)),
    refunded = sumFeeAmounts(feeDays.map((d) => d.exact.refunded));
  const period = analyticsLabel(days);
  const statsLoading = stats.loading || !range;
  return (
    <section className="explorer-section" aria-label="Contract analytics">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs text-tertiary">
          Daily history in UTC
          {range
            ? ` · ${fullDay(range.from)} – ${fullDay(range.to)}`
            : ""} · today is
          provisional
        </p>
        <ToggleGroup
          type="single"
          value={days}
          onValueChange={(v) => v && change({ range: v === "30" ? null : v })}
          aria-label="Analytics period"
        >
          {ANALYTICS_DAYS.map((n) => (
            <ToggleGroupItem
              key={n}
              value={n}
              aria-label={n === "all" ? "All history" : analyticsLabel(n)}
            >
              {analyticsLabel(n)}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      </div>
      <div className="shelf-grid">
        <div className="bento">
          <CallsPanel read={stats} data={statDays} loading={statsLoading} calls={calls} failed={failed} />
          <ContractCallsWidget
            index={1}
            calls={statDays.length ? calls : null}
            failed={failed}
            period={period}
            note={statsLoading ? "Loading daily history…" : statDays.length ? "Daily history · UTC" : "No history in this range"}
          />
          <ContractSuccessWidget
            index={2}
            rate={calls && failed !== null ? ((calls - failed) / calls) * 100 : null}
            loading={statsLoading}
            subtitle={period}
            note={!statDays.length ? "No history in this range" : calls === 0 ? "No calls observed" : failed === null ? "Outcome unavailable" : number(failed) + " failed calls"}
          />
          <ContractPeakDayWidget index={3} days={statDays} loading={statsLoading} period={period} />
          <ContractNetFeesWidget index={4} net={net} refunded={refunded} loading={fees.loading || !range} period={period} format={feeFigure} />
        </div>
      </div>
      <div className="grid min-w-0 items-start gap-4 lg:grid-cols-2">
        <FootprintPanel read={stats} data={statDays} loading={statsLoading} />
        <FeeComposition read={fees} data={feeDays} loading={fees.loading || !range} net={net} refunded={refunded} />
      </div>
      <Cohorts id={id} range={range} />
    </section>
  );
}

function Panel({
  title,
  description,
  footer,
  loading,
  empty = false,
  error,
  retry,
  icon,
  tint,
  className,
  fill = false,
  children,
}: {
  title: string;
  description?: ReactNode;
  footer?: ReactNode;
  loading: boolean;
  /** Loaded without any rows for the selected range. */
  empty?: boolean;
  error?: string;
  retry: () => void;
  icon: ReactNode;
  tint: string;
  className?: string;
  /** The panel is a grid cell of fixed height: its chart takes what is left. */
  fill?: boolean;
  children: ReactNode;
}) {
  const height = fill ? "min-h-0 flex-1" : CHART_STANDARD;
  return (
    <Card className={cn("min-w-0 gap-2.5", className)}>
      <CardHeader>
        <WidgetHeader
          icon={icon}
          tint={tint}
          title={<CardTitle>{title}</CardTitle>}
          subtitle={description && <CardDescription className="truncate">{description}</CardDescription>}
        />
      </CardHeader>
      <CardContent className={cn("flex min-w-0 flex-col gap-2.5", fill && "min-h-0 flex-1")}>
        <QueryError error={error} retry={retry} />
        {loading ? (
          <Skeleton className={`w-full ${height}`} />
        ) : error ? null : empty ? (
          <RecordEmpty
            title="No history in this range"
            description="No contract activity is indexed for the selected period."
            className={`min-h-0 py-6 ${height}`}
          />
        ) : (
          children
        )}
      </CardContent>
      {footer && (
        <CardFooter className="text-[0.6875rem] text-tertiary">{footer}</CardFooter>
      )}
    </Card>
  );
}

type Range = { from: string; to: string } | null;

/** Reads a daily endpoint across any range, in API-sized yearly chunks. */
function useDailyRead<T extends Collection<unknown>>(
  path: (id: string, range: { from: string; to: string }) => string,
  id: string,
  range: Range,
) {
  const from = range?.from,
    to = range?.to;
  const loader = useCallback(async () => {
    const results = await Promise.allSettled(
      dayChunks({ from: from!, to: to! }).map((chunk) =>
        cachedRead<T>(path(id, chunk)),
      ),
    );
    const pages = results.flatMap((r) => (r.status === "fulfilled" ? [r.value] : []));
    // Keep the periods that loaded; fail only if none did.
    if (!pages.length) throw (results[0] as PromiseRejectedResult).reason;
    return {
      ...pages[0],
      failedChunks: results.length - pages.length,
      _embedded: { records: pages.flatMap((p) => p._embedded.records) },
    } as T & { failedChunks: number };
  }, [path, id, from, to]);
  return useExplorerQuery<T & { failedChunks?: number }>(
    from && to ? path(id, { from, to }) : null,
    loader,
    { refreshInterval: 60000 },
  );
}

type StatsRead = ReturnType<typeof useDailyRead<StatisticsCollection>>;
type StatDay = ReturnType<typeof parseContractDays>[number];

/** The lead cell of the analytics board: daily calls, failures and distinct callers. */
function CallsPanel({ read, data, loading, calls, failed }: { read: StatsRead; data: StatDay[]; loading: boolean; calls: number | null; failed: number | null }) {
  const callerGaps = data.filter((d) => d.calls && d.callers === null).length;
  return (
      <Panel
        icon={<DataArea20Filled />}
        tint="var(--ios-blue)"
        className="rise col-span-(--xl-span) row-span-2"
        fill
        title="Calls & outcomes"
        description={
          data.length
            ? calls === null ? "Call count unavailable"
              : calls === 0 ? "No calls observed"
              : `${number(calls)} calls · ${failed === null ? "Outcome unavailable" : (((calls - failed) / calls) * 100).toFixed(2) + "% successful"}`
            : undefined
        }
        footer={
          read.data?.failedChunks
            ? `${read.data.failedChunks} yearly period${read.data.failedChunks === 1 ? "" : "s"} failed to load from the API; showing the rest.`
            : coverageNote(callerGaps, data.length) &&
              "Distinct callers: " + coverageNote(callerGaps, data.length)
        }
        loading={loading}
        empty={!data.length}
        error={read.error}
        retry={read.retry}
      >
        <ChartContainer
          className="aspect-auto min-h-0 w-full flex-1"
          config={{
            calls: { label: "Calls", color: "var(--ios-blue)" },
            failed: { label: "Failed", color: "var(--ios-red)" },
            callers: { label: "Distinct callers", color: "var(--ios-teal)" },
          }}
          role="img"
          aria-label="Daily contract calls, failed calls and distinct callers"
        >
          <ComposedChart data={data} accessibilityLayer margin={{ left: 0, right: 4, top: 8, bottom: 0 }}>
            <CartesianGrid vertical={false} strokeDasharray="3 4" />
            <XAxis dataKey="date" tickFormatter={day} tickLine={false} axisLine={false} minTickGap={40} />
            <YAxis width={40} tickFormatter={(v) => compact(Number(v))} tickLine={false} axisLine={false} />
            <ChartTooltip
              content={
                <ChartTooltipContent
                  labelFormatter={(v, payload) =>
                    day(String(v)) + (payload?.[0]?.payload?.complete === false ? " · provisional" : "")
                  }
                />
              }
            />
            <Area dataKey="calls" type="monotone" stroke="var(--ios-blue)" fill="var(--ios-blue)" fillOpacity={0.14} strokeWidth={2} dot={false} isAnimationActive={false} />
            <Area dataKey="callers" type="monotone" stroke="var(--ios-teal)" fill="none" strokeWidth={1.5} strokeDasharray="4 3" dot={false} connectNulls={false} isAnimationActive={false} />
            <Bar dataKey="failed" fill="var(--ios-red)" radius={[3, 3, 0, 0]} maxBarSize={20} isAnimationActive={false} />
          </ComposedChart>
        </ChartContainer>
      </Panel>
  );
}

/** Median resources a successful call uses, by day. */
function FootprintPanel({ read, data, loading }: { read: StatsRead; data: StatDay[]; loading: boolean }) {
  const { params, change } = useAccountQuery();
  const resource = ["read_bytes", "write_bytes"].includes(params.get("resource") ?? "")
    ? (params.get("resource") as "read_bytes" | "write_bytes")
    : "instructions";
  const resourceGaps = data.filter((d) => d.calls && d[resource] === null).length;
  return (
      <Panel
        icon={<TopSpeed20Filled />}
        tint="var(--ios-teal)"
        title="Execution footprint"
        description="Median resources per successful invocation"
        footer={
          coverageNote(resourceGaps, data.length) ??
          "CPU instructions are not fees, and fees are not application revenue."
        }
        loading={loading}
        empty={!data.length}
        error={read.error}
        retry={read.retry}
      >
        <ToggleGroup
          type="single"
          value={resource}
          onValueChange={(v) => v && change({ resource: v === "instructions" ? null : v })}
          size="sm"
          aria-label="Resource metric"
          className="justify-start"
        >
          <ToggleGroupItem value="instructions">CPU</ToggleGroupItem>
          <ToggleGroupItem value="read_bytes">Read</ToggleGroupItem>
          <ToggleGroupItem value="write_bytes">Write</ToggleGroupItem>
        </ToggleGroup>
        <ChartContainer
          className={`aspect-auto w-full ${CHART_STANDARD}`}
          config={{
            [resource]: {
              label:
                resource === "instructions"
                  ? "Median CPU instructions"
                  : resource === "read_bytes"
                    ? "Median read bytes"
                    : "Median written bytes",
              color: "var(--ios-teal)",
            },
          }}
          role="img"
          aria-label="Median contract resource use per day"
        >
          <ComposedChart data={data} accessibilityLayer margin={{ left: 0, right: 4, top: 8, bottom: 0 }}>
            <CartesianGrid vertical={false} strokeDasharray="3 4" />
            <XAxis dataKey="date" tickFormatter={day} tickLine={false} axisLine={false} minTickGap={40} />
            <YAxis width={44} tickFormatter={(v) => compact(Number(v))} tickLine={false} axisLine={false} />
            <ChartTooltip content={<ChartTooltipContent labelFormatter={(v) => day(String(v))} />} />
            <Bar dataKey={resource} fill="var(--ios-teal)" radius={[3, 3, 0, 0]} maxBarSize={24} isAnimationActive={false} />
          </ComposedChart>
        </ChartContainer>
      </Panel>
  );
}

const feeSeries = [
  { id: "compute", label: "Compute", color: "var(--ios-blue)" },
  { id: "ledger", label: "Ledger I/O", color: "var(--ios-teal)" },
  { id: "rent", label: "Storage rent", color: "var(--ios-orange)" },
  { id: "other", label: "Other", color: "var(--ant-color-text-quaternary)" },
] as const;

function FeeComposition({
  read,
  data,
  loading,
  net,
  refunded,
}: {
  read: ReturnType<typeof useDailyRead<FeeCollection>>;
  data: ReturnType<typeof parseFeeDays>;
  loading: boolean;
  net: string | null;
  refunded: string | null;
}) {
  const gradient = useId().replaceAll(":", "");
  const [series, setSeries] = useState<string[]>(feeSeries.map((s) => s.id));
  const gaps = data.filter((d) => d.net === null).length;
  const componentGaps = data.filter(d => feeSeries.some(series => d[series.id] === null)).length;
  return (
    <Panel
      icon={<Money20Filled />}
      tint="var(--ios-purple)"
      title="Where resource fees go"
      description={
          data.length > 0
          ? <><span title={net ?? undefined}>{net === null ? "Net charged unavailable" : feeValue(Number(net)) + " XLM net charged"}</span> · <span title={refunded ?? undefined}>{refunded === null ? "Refunds unavailable" : feeValue(Number(refunded)) + " XLM refunded"}</span></>
          : "Fee components in XLM"
      }
      footer={
        <span className="flex flex-col gap-1">
          {!!read.data?.failedChunks && <span>{read.data.failedChunks} yearly fee periods failed to load; showing observed history.</span>}
          {componentGaps > 0 && <span>Fee components unavailable for {componentGaps} of {data.length} returned days.</span>}
          {coverageNote(gaps, data.length) && <span>{coverageNote(gaps, data.length)}</span>}
          <span>
            Refund-aware, attributed per invocation. Paid costs are not application revenue.
          </span>
        </span>
      }
      loading={loading}
      empty={!data.length}
      error={read.error}
      retry={read.retry}
    >
      <ToggleGroup
        type="multiple"
        value={series}
        onValueChange={(next) => next.length > 0 && setSeries(next)}
        size="sm"
        aria-label="Fee components"
        className="flex-wrap justify-start"
      >
        {feeSeries.map((s) => (
          <ToggleGroupItem key={s.id} value={s.id}>
            <span aria-hidden="true" className="size-2 rounded-full" style={{ backgroundColor: s.color }} />
            {s.label}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
      <ChartContainer
        className={`aspect-auto w-full ${CHART_STANDARD}`}
        config={Object.fromEntries(feeSeries.map((s) => [s.id, { label: s.label, color: s.color }]))}
        role="img"
        aria-label="Daily contract resource fee composition in XLM"
      >
        <AreaChart data={data} margin={{ left: 0, right: 4, top: 8, bottom: 0 }} accessibilityLayer>
          <defs>
            {feeSeries.map((s) => (
              <linearGradient key={s.id} id={gradient + s.id} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={s.color} stopOpacity={0.45} />
                <stop offset="100%" stopColor={s.color} stopOpacity={0.15} />
              </linearGradient>
            ))}
          </defs>
          <CartesianGrid vertical={false} strokeDasharray="3 4" />
          <XAxis dataKey="date" tickFormatter={day} tickLine={false} axisLine={false} minTickGap={35} />
          <YAxis width={52} tickFormatter={(v) => Number(v) > 0 && Number(v) < 0.01 ? Number(v).toExponential(1) : compact(Number(v))} tickLine={false} axisLine={false} />
          <ChartTooltip
            content={
              <ChartTooltipContent
                labelFormatter={(v) => day(String(v))}
                className="max-w-80"
                formatter={(_, name, item) => {
                  const series = feeSeries.find(series => series.id === name);
                  return <span className="break-all font-mono">{series?.label} · {series ? item.payload.exact[series.id] ?? "Unavailable" : "Unavailable"} XLM</span>;
                }}
              />
            }
          />
          {feeSeries
            .filter((s) => series.includes(s.id))
            .map((s) => (
              <Area key={s.id} dataKey={s.id} stackId="fees" type="monotone" stroke={s.color} fill={"url(#" + gradient + s.id + ")"} strokeWidth={1.5} dot={false} isAnimationActive={false} />
            ))}
        </AreaChart>
      </ChartContainer>
    </Panel>
  );
}

function Cohorts({ id, range }: { id: string; range: Range }) {
  const path = range ? contractCohortsPath(id, range) : null;
  const read = useExplorerRead<CohortCollection>(path, {
    refreshInterval: 0,
  });
  const [position, setPosition] = useState({ key: path, page: 0 });
  const coverageComplete = reportsCompleteArchiveCoverage(read.data?.coverage);
  const cohorts = useMemo(
    () =>
      parseCohorts(
        read.data?._embedded.records ?? [],
        coverageComplete,
      ).reverse(),
    [read.data, coverageComplete],
  );
  const pages = Math.max(1, Math.ceil(cohorts.length / 12));
  const page = Math.min(position.key === path ? position.page : 0, pages - 1);
  const visible = cohorts.slice(page * 12, (page + 1) * 12);
  const weeks = Math.max(0, ...visible.map((c) => range ? cohortReachedWeeks(c.start, range.to) : 0));
  const partial = !!read.data && !coverageComplete;
  return (
    <Panel
      icon={<ArrowRepeatAll20Filled />}
      tint="var(--ios-indigo)"
      title="Do accounts come back?"
      description="Weekly cohorts in the selected period · share returning in later weeks"
      footer="Accounts are not unique people. * week in progress · — not reached or not indexed."
      loading={read.loading || !range}
      empty={!cohorts.length && !partial}
      error={read.error}
      retry={read.retry}
    >
      {partial && (
        <p role="status" className="text-xs text-secondary">
          Partial caller history. Earlier first calls and returns may be missing
          {read.data?.coverage?.reason === "historical_caller_backfill_incomplete"
            ? " while Orion backfills historical callers."
            : "."}
        </p>
      )}
      <Table aria-label="Returning caller cohorts">
        <TableHeader>
          <TableRow>
            <TableHead>Cohort</TableHead>
            <TableHead className="text-right">New callers</TableHead>
            {Array.from({ length: weeks }, (_, i) => (
              <TableHead key={i} className="text-center">
                W{i + 1}
              </TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {visible.map((c) => (
            <TableRow key={c.start}>
              <TableCell className="font-medium">{fullDay(c.start)}</TableCell>
              <TableCell className="text-right font-mono text-xs">
                {c.accounts === null ? (
                  <span className="text-muted-foreground" title="Not indexed yet">—</span>
                ) : (
                  number(c.accounts)
                )}
              </TableCell>
              {Array.from({ length: weeks }, (_, index) => {
                const week = index + 1;
                const w = range && week <= cohortReachedWeeks(c.start, range.to)
                  ? c.weeks.find(value => value.week === week) : undefined;
                const returned = w?.returned ?? null;
                const pct =
                  returned !== null && c.accounts ? (returned / c.accounts) * 100 : null;
                return (
                  <TableCell key={week} className="p-1 text-center">
                    {pct === null ? (
                      <span className="text-muted-foreground">—</span>
                    ) : (
                      <span
                        className="block rounded-md px-2 py-1 tabular-nums"
                        title={`${number(returned!)} of ${number(c.accounts!)} accounts returned in week ${week}${w?.complete ? "" : " (week in progress)"}`}
                        style={{
                          backgroundColor:
                            "color-mix(in oklab, var(--ios-indigo) " + Math.round(pct * 0.55) + "%, var(--widget-surface))",
                        }}
                      >
                        {pct.toFixed(0)}%{w?.complete ? "" : "*"}
                      </span>
                    )}
                  </TableCell>
                );
              })}
            </TableRow>
          ))}
        </TableBody>
      </Table>
      {pages > 1 && (
        <nav aria-label="Cohort pages" className="flex flex-wrap items-center justify-end gap-2 text-xs text-muted-foreground">
          <Button size="icon-sm" variant="ghost" aria-label="Previous cohort page" disabled={page === 0}
            onClick={() => setPosition({ key: path, page: page - 1 })}>
            <ChevronLeft />
          </Button>
          <span className="tabular-nums">Page {page + 1} of {pages}</span>
          <Button size="icon-sm" variant="ghost" aria-label="Next cohort page" disabled={page + 1 >= pages}
            onClick={() => setPosition({ key: path, page: page + 1 })}>
            <ChevronRight />
          </Button>
        </nav>
      )}
    </Panel>
  );
}
