"use client";

import {
  ArrowSwap20Filled,
  ChartMultiple20Regular,
  DataArea20Regular,
  DataBarVertical16Regular,
} from "@fluentui/react-icons";
import { useMemo } from "react";
import dynamic from "next/dynamic";
import { useRouter, useSearchParams } from "next/navigation";
import { QueryError } from "@/components/explorer/discovery-ui";
import { PartialPeriodBadge, PartialPeriodNotice } from "@/components/explorer/chart-period-notice";
import { RecordEmpty } from "@/components/explorer/record-feed";
import { useStellar } from "@/components/explorer/stellar-provider";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { useSeen } from "@/hooks/use-seen";
import { calendarPeriodCoverage, type PartialPeriodAnnotation } from "@/lib/chart-periods";
import { overviewPayments } from "@/lib/overview-model";
import { AnimatedNumber } from "@/motion/animated-number";
import { Widget, WidgetHeader } from "@/motion/widget";
import { OpenLink, Placeholder } from "./_parts";

const dateLabel = (key: string) =>
  new Date(key.length === 10 ? key + "T00:00:00Z" : key).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
const PaymentActivityChart = dynamic(
  () => import("./payment-activity-chart").then(module => module.PaymentActivityChart),
  { loading: () => <Placeholder role="status" aria-label="Loading payment activity" className="size-full rounded-xl" /> },
);

/** Stellar · extra large. Daily payment operations for the last 7 or 30 UTC days as an area or stacked bars; switch range and style, hover a day to read it, select a completed day to open it in analytics. */
export function PaymentActivityWidget({ index }: { index?: number }) {
  const network = useStellar(),
    router = useRouter(),
    params = useSearchParams();
  const period = params.get("activity") === "7d" ? "7d" : "30d";
  const view = params.get("chart") === "bars" ? "bars" : "area";
  // Keep the controls and card in the document while the plot is offscreen.
  const [plot, plotSeen] = useSeen<HTMLDivElement>();
  const today = network.now
    ? new Date(network.now).toISOString().slice(0, 10)
    : "";
  const payments = useMemo(
    () =>
      overviewPayments(
        network.analytics.payments,
        today,
        period === "7d" ? 7 : 30,
      ),
    [network.analytics.payments, today, period],
  );
  const points = payments.points;
  const partialPeriods: PartialPeriodAnnotation[] = points.flatMap((point) => {
    if (point.state !== "partial" || point.total === null) return [];
    const coverage = calendarPeriodCoverage(point.key, point.key, "1d", today, true);
    return coverage ? [{ ...coverage, x: point.key, value: point.total }] : [];
  });
  const partialTail = partialPeriods.at(-1);
  const total = payments.total;
  const failed = network.analytics.errors.includes("payments");
  const loading = !network.analytics.payments.length && !failed;
  const primaryLabel = view === "area" ? "All payments" : "Direct payments";
  const secondaryLabel = "Path payments";
  const update = (key: string, value: string) => {
    const next = new URLSearchParams(params);
    next.set(key, value);
    router.replace(`/?${next}`, { scroll: false });
  };
  const investigate = (key: string) => {
    const point = points.find((p) => p.key === key);
    if (!point || point.total === null || point.state !== "complete") return;
    router.push(
      `/analytics?range=${period}&metric=payments/direct&day=${point.key}`,
    );
  };
  return (
    <Widget size="xlarge" index={index}>
      <div role="region" aria-label="Payment activity" className="flex min-h-0 flex-1 flex-col">
        <WidgetHeader
          icon={<ArrowSwap20Filled />}
          tint="var(--ios-blue)"
          title={<h2>Payment activity</h2>}
          subtitle={
            total === null || !points.length
              ? `${payments.coveredDays} of ${points.length} days available · UTC`
              : `${dateLabel(points[0].key)} – ${dateLabel(points.at(-1)!.key)} · UTC`
          }
          className="@max-[419px]:flex-wrap"
          extra={
            <div className="flex shrink-0 items-center gap-1.5 @max-[419px]:w-full @max-[419px]:justify-between">
              <div className="flex items-center gap-1.5">
              <ToggleGroup type="single" size="sm" value={view} onValueChange={(v) => v && update("chart", v)} aria-label="Activity chart style">
                <ToggleGroupItem value="area" aria-label="Area chart" title="Area chart">
                  <DataArea20Regular />
                </ToggleGroupItem>
                <ToggleGroupItem value="bars" aria-label="Bar chart" title="Bar chart">
                  <ChartMultiple20Regular />
                </ToggleGroupItem>
              </ToggleGroup>
              <ToggleGroup type="single" size="sm" value={period} onValueChange={(v) => v && update("activity", v)} aria-label="Activity period">
                <ToggleGroupItem value="7d">7D</ToggleGroupItem>
                <ToggleGroupItem value="30d">30D</ToggleGroupItem>
              </ToggleGroup>
              </div>
              <OpenLink href={`/analytics?range=${period}&metric=payments/direct`} label="Open analytics" />
            </div>
          }
        />
        <div className="mt-2.5 flex flex-wrap items-end justify-between gap-x-3 gap-y-1">
          <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
            {loading ? (
              <Placeholder className="h-[34px] w-28" />
            ) : total === null ? (
              <span className="text-[34px] leading-none font-semibold tracking-tight text-heading">—</span>
            ) : (
              <AnimatedNumber value={total} format={{ notation: "compact", maximumFractionDigits: 2 }} className="text-[34px] leading-none font-semibold tracking-tight text-heading" />
            )}
            <span className="text-[12px] text-secondary">payment operations</span>
            <PartialPeriodBadge coverage={partialTail} />
          </div>
          <div className="flex gap-3 text-[11px] text-secondary">
            <span className="inline-flex items-center gap-1.5">
              <span className="size-1.5 rounded-full bg-ios-blue" />
              {primaryLabel}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="size-1.5 rounded-full bg-ios-teal" />
              {secondaryLabel}
            </span>
          </div>
        </div>
        <div ref={plot} className="mt-2 min-h-0 flex-1">
          {payments.coveredDays > 0 ? (
            plotSeen ? (
              <PaymentActivityChart
                points={points}
                partialPeriods={partialPeriods}
                view={view}
                dateLabel={dateLabel}
                onDaySelect={investigate}
              />
            ) : (
              <Placeholder className="size-full rounded-xl" />
            )
          ) : loading ? (
            <Placeholder role="status" aria-label="Loading payment activity" className="size-full rounded-xl" />
          ) : failed ? (
            <QueryError
              error="The latest activity could not be loaded."
              retry={network.refresh}
            />
          ) : (
            <RecordEmpty
              title="No payment activity returned"
              description="No activity is available for this period."
              icon={<DataBarVertical16Regular />}
              className="min-h-0 py-6"
            />
          )}
        </div>
        <PartialPeriodNotice coverage={partialTail} />
      </div>
    </Widget>
  );
}
