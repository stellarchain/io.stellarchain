"use client";

import dynamic from "next/dynamic";
import { WidgetSlot } from "@/motion/widget";
import { memo, useMemo } from "react";
import { Info } from "lucide-react";
import { Alert, AlertTitle, AlertDescription } from "@/components/ui/alert";
import { useAnalyticsAggregate } from "@/hooks/use-analytics-aggregate";
import type { AnalyticsRange } from "@/lib/analytics-model";
import { activityOverviewModel, type ActivitySection } from "@/lib/activity-overview";
import { RecordsBusyHoursWidget } from "@/widgets/stellar/records-busy-hours";
import { RecordsCoverageWidget } from "@/widgets/stellar/records-coverage";
import { RecordsFeePressurePreviewWidget } from "@/widgets/stellar/records-fee-pressure-preview";
import { RecordsDailyMeanWidget } from "@/widgets/stellar/records-daily-mean";
import { RecordsMixWidget } from "@/widgets/stellar/records-mix";
import { RecordsOpsPerTxWidget } from "@/widgets/stellar/records-ops-per-tx";
import { RecordsOutcomesWidget } from "@/widgets/stellar/records-outcomes";
import { RecordsPeakWidget } from "@/widgets/stellar/records-peak";
import { RecordsSuccessWidget } from "@/widgets/stellar/records-success";
import { RecordsTotalWidget } from "@/widgets/stellar/records-total";
import { RecordsWeekdaysWidget } from "@/widgets/stellar/records-weekdays";
import { QueryError } from "./discovery-ui";

// Loaded on demand: the chart library is large, and a statically imported chart
// would ride along whenever this page is prefetched from another one.
const RecordsDailyActivityWidget = dynamic(() => import("@/widgets/stellar/records-daily-activity").then((module) => module.RecordsDailyActivityWidget), { loading: () => <WidgetSlot size="xlarge" /> });

type Update = (values: Record<string, string | null>) => void;

/**
 * The Overview tab of /transactions and /operations as a board of widgets:
 * the daily chart leads, the period's figures sit beside it, and the mix,
 * outcomes or hourly pattern follow. Every widget reads the same two
 * analytical aggregates the page already requested.
 */
export const ActivityOverviewCharts = memo(function ActivityOverviewCharts({
  section,
  range,
  update,
}: {
  section: ActivitySection;
  range: AnalyticsRange;
  update: Update;
}) {
  const read = useAnalyticsAggregate("transactions/types", range);
  const data = read.data?.kind === "types" ? read.data : undefined;
  const model = useMemo(() => activityOverviewModel(data, range, section), [data, range, section]);
  // The hourly pattern belongs to the operations board only.
  const hoursRead = useAnalyticsAggregate("network/activity-hours", range, "operations", section === "operations");
  const hours = hoursRead.data?.kind === "hours" ? hoursRead.data : undefined;
  const summary = data?.complete ? data.summary : undefined;
  const long = range.days > 180;
  const shared = { section, model, loading: read.loading };
  return (
    <section aria-label={`${section === "transactions" ? "Transaction" : "Operation"} analytics overview`} className="flex min-w-0 flex-col gap-4" aria-busy={read.loading}>
      <QueryError error={read.error} retry={read.retry} />
      {data && !data.complete && (
        <Alert>
          <Info />
          <AlertTitle>Incomplete history</AlertTitle>
          <AlertDescription>Known days are shown below. Missing days remain gaps, and full-period totals stay unavailable.</AlertDescription>
        </Alert>
      )}
      {read.stale && (
        <p role="status" className="text-xs text-tertiary">
          Showing the last successful analytical snapshot.
        </p>
      )}
      <div className="shelf-grid" role="group" aria-label="Selected period metrics">
        <div className="bento">
          <RecordsDailyActivityWidget index={0} section={section} range={range} model={model} loading={read.loading} unavailable={!!read.error && !data} data={data} update={update} />
          <RecordsTotalWidget index={1} {...shared} />
          <RecordsDailyMeanWidget index={2} {...shared} />
          {section === "transactions" ? (
            <RecordsSuccessWidget index={3} success={model.success} failed={summary?.failed_transaction_count} total={summary?.transaction_count} loading={read.loading} />
          ) : (
            <RecordsPeakWidget index={3} {...shared} size="small" long={long} />
          )}
          <RecordsOpsPerTxWidget index={4} ratio={model.operationsPerTransaction} operations={summary?.operation_count} transactions={summary?.transaction_count} loading={read.loading} />
          {section === "transactions" ? (
            <>
              <RecordsMixWidget index={5} model={model} loading={read.loading} analyticsHref={`/analytics?section=performance&metric=transactions%2Ftypes&range=${range.preset}`} />
              <RecordsOutcomesWidget index={6} model={model} failed={summary?.failed_transaction_count} total={summary?.transaction_count} loading={read.loading} long={long} />
              <RecordsPeakWidget index={7} {...shared} long={long} />
              <RecordsCoverageWidget index={8} range={range} model={model} data={data} loading={read.loading} />
              {/* Designed ahead of the API: fee percentiles by day (R-REC-1). */}
              <RecordsFeePressurePreviewWidget index={9} />
            </>
          ) : (
            <>
              <RecordsBusyHoursWidget index={5} data={hours} loading={hoursRead.loading} error={hoursRead.error} update={update} />
              <RecordsWeekdaysWidget index={6} data={hours} loading={hoursRead.loading} />
              <RecordsCoverageWidget index={7} range={range} model={model} data={data} loading={read.loading} />
            </>
          )}
        </div>
      </div>
    </section>
  );
});
