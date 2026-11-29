import type { AnalyticsAggregate } from "./analytics-aggregates";
import { coveredHourMean, sumExactCounts as sum } from "./analytics-arithmetic";
import { feeBandPaidReconciles } from "./analytics-fee-band";

export { coveredHourMean };

function verify(ok: unknown) {
  if (!ok)
    throw Error(
      "Observed historical counts do not reconcile. Please try again after the data service is updated.",
    );
}
/** An explicitly labelled presentation of covered dates, never a substitute for full-range source totals. */
export function analyticsObservedView(
  data: AnalyticsAggregate,
): AnalyticsAggregate {
  if (data.complete) return data;
  if (data.kind === "hours") {
    if (
      data.summary.observed_total_count == null ||
      data.cells.some(
        (c) => c.expected_hour_count && c.observed_total_count == null,
      )
    )
      return data;
    const cells = data.cells.map((c) => {
      const total = c.expected_hour_count
          ? (c.observed_total_count ?? null)
          : "0",
        success = c.expected_hour_count
          ? (c.observed_successful_count ?? null)
          : "0",
        failed = c.expected_hour_count
          ? (c.observed_failed_count ?? null)
          : "0";
      verify(
        total !== null &&
          success !== null &&
          failed !== null &&
          BigInt(total) === BigInt(success) + BigInt(failed),
      );
      verify(
        c.complete_hour_count <= c.expected_hour_count &&
          (c.complete_hour_count > 0 || total === "0"),
      );
      return {
        ...c,
        total_count: total,
        successful_count: success,
        failed_count: failed,
        mean_count_per_hour: coveredHourMean(total, c.complete_hour_count),
      };
    });
    const total = sum(cells.map((c) => c.total_count)),
      success = sum(cells.map((c) => c.successful_count)),
      failed = sum(cells.map((c) => c.failed_count));
    verify(
      total === data.summary.observed_total_count &&
        success === data.summary.observed_successful_count &&
        failed === data.summary.observed_failed_count,
    );
    return {
      ...data,
      observedOnly: true,
      cells,
      summary: {
        ...data.summary,
        total_count: total,
        successful_count: success,
        failed_count: failed,
        mean_per_hour: coveredHourMean(
          total,
          cells.reduce((n, c) => n + c.complete_hour_count, 0),
        ),
      },
    };
  }
  if (data.kind === "fees") {
    if (
      data.summary.observed_transaction_count == null ||
      data.summary.observed_fee_paid_stroops == null ||
      data.intervals.some(
        (b) => b.observed_count == null || b.observed_fee_paid_stroops == null,
      )
    )
      return data;
    const intervals = data.intervals.map((b) => {
      const count = b.observed_count!,
        paid = b.observed_fee_paid_stroops!;
      verify(feeBandPaidReconciles(b, count, paid));
      return { ...b, count, fee_paid_stroops: paid };
    });
    verify(
      sum(intervals.map((b) => b.count)) ===
        data.summary.observed_transaction_count &&
        sum(intervals.map((b) => b.fee_paid_stroops)) ===
          data.summary.observed_fee_paid_stroops,
    );
    return {
      ...data,
      observedOnly: true,
      intervals,
      summary: {
        ...data.summary,
        transaction_count: data.summary.observed_transaction_count,
        fee_paid_stroops: data.summary.observed_fee_paid_stroops,
        quantiles: undefined,
      },
    };
  }
  return data;
}
