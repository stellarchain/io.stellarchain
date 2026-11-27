import {
  analyticsAggregatePath,
  parseAnalyticsAggregate,
  transactionTypesTaxonomy,
  type AnalyticsAggregate,
} from "./analytics-aggregates";
import {
  calendarYearsAgo,
  dayOffset,
  type AnalyticsRange,
} from "./analytics-model";
const sum = (values: (string | null | undefined)[]) =>
  values.some((v) => v == null)
    ? null
    : values.reduce<bigint>((n, v) => n + BigInt(v!), BigInt(0)).toString();
const mean = (value: string | null, hours: number) =>
  value === null || !hours
    ? null
    : ((BigInt(value) * BigInt(1000000)) / BigInt(hours))
        .toString()
        .replace(/^(\d{1,6})$/, (v) => v.padStart(7, "0"))
        .replace(/(\d{6})$/, ".$1");

/** Revalidate the combined contract: no approximate counts, quantile averaging or invented coverage. */
export function mergeAnalyticsAggregates(
  id: string,
  pages: AnalyticsAggregate[],
  expected: Pick<AnalyticsRange, "from" | "to">,
): AnalyticsAggregate {
  const first = pages[0],
    last = pages.at(-1);
  if (
    !first ||
    !last ||
    pages.some(
      (p, i) =>
        p.kind !== first.kind ||
        (i > 0 &&
          Date.parse(p.range.from) !== Date.parse(pages[i - 1].range.to)),
    )
  )
    throw Error("The analytical history has inconsistent intervals.");
  const count = (
    key:
      | "complete_day_count"
      | "expected_day_count"
      | "complete_hour_count"
      | "expected_hour_count",
  ) =>
    pages.every((p) => p.range[key] !== undefined)
      ? pages.reduce((n, p) => n + p.range[key]!, 0)
      : undefined;
  const base = {
    ...first,
    range: {
      ...first.range,
      from: first.range.from,
      to: last.range.to,
      complete_day_count: count("complete_day_count"),
      expected_day_count: count("expected_day_count"),
      complete_hour_count: count("complete_hour_count"),
      expected_hour_count: count("expected_hour_count"),
    },
    watermark: {
      ...last.watermark,
      complete: pages.every((p) => p.watermark.complete),
      missing_ranges: pages.flatMap((p) => p.watermark.missing_ranges),
      provisional_included: pages.some((p) => p.watermark.provisional_included),
    },
  };
  if (first.kind === "size") {
    const rows = pages.filter((p): p is typeof first => p.kind === "size"),
      end = rows.at(-1)!;
    return parseAnalyticsAggregate(
      id,
      {
        ...base,
        baseline: first.baseline,
        points: rows.flatMap((p) => p.points),
        summary: {
          end_cumulative_bytes: end.summary.end_cumulative_bytes,
          added_bytes: sum(rows.map((p) => p.summary.added_bytes)),
          ledger_count: sum(rows.map((p) => p.summary.ledger_count)),
        },
      },
      expected,
    );
  }
  if (first.kind === "fees") {
    const rows = pages.filter((p): p is typeof first => p.kind === "fees");
    const intervals = first.intervals.map((band, i) => ({
      ...band,
      observed_count: sum(
        rows.map((p) => p.intervals[i].observed_count ?? p.intervals[i].count),
      ),
      observed_fee_paid_stroops: sum(
        rows.map(
          (p) =>
            p.intervals[i].observed_fee_paid_stroops ??
            p.intervals[i].fee_paid_stroops,
        ),
      ),
      ...Object.fromEntries(
        ["count", "successful_count", "failed_count", "fee_paid_stroops"].map(
          (key) => [key, sum(rows.map((p) => p.intervals[i][key as "count"]))],
        ),
      ),
    }));
    const summary = Object.fromEntries(
      [
        "transaction_count",
        "successful_transaction_count",
        "failed_transaction_count",
        "fee_paid_stroops",
      ].map((key) => [
        key,
        sum(rows.map((p) => p.summary[key as "transaction_count"])),
      ]),
    );
    return parseAnalyticsAggregate(
      id,
      {
        ...base,
        intervals,
        summary: {
          ...summary,
          observed_transaction_count: sum(
            rows.map(
              (p) =>
                p.summary.observed_transaction_count ??
                p.summary.transaction_count,
            ),
          ),
          observed_fee_paid_stroops: sum(
            rows.map(
              (p) =>
                p.summary.observed_fee_paid_stroops ??
                p.summary.fee_paid_stroops,
            ),
          ),
        },
      },
      expected,
    );
  }
  if (first.kind === "hours") {
    const rows = pages.filter((p): p is typeof first => p.kind === "hours");
    if (rows.some((p) => p.measure !== first.measure))
      throw Error("Hourly measures do not match.");
    const cells = first.cells.map((cell, i) => {
      const parts = rows.map((p) => p.cells[i]),
        expected = parts.reduce((n, p) => n + p.expected_hour_count, 0),
        complete = parts.reduce((n, p) => n + p.complete_hour_count, 0);
      const total = sum(
          parts.map((p) => (p.expected_hour_count ? p.total_count : "0")),
        ),
        successful = sum(
          parts.map((p) => (p.expected_hour_count ? p.successful_count : "0")),
        ),
        failed = sum(
          parts.map((p) => (p.expected_hour_count ? p.failed_count : "0")),
        );
      return {
        ...cell,
        observed_total_count: sum(
          parts.map((p) =>
            p.expected_hour_count
              ? (p.observed_total_count ?? p.total_count)
              : "0",
          ),
        ),
        observed_successful_count: sum(
          parts.map((p) =>
            p.expected_hour_count
              ? (p.observed_successful_count ?? p.successful_count)
              : "0",
          ),
        ),
        observed_failed_count: sum(
          parts.map((p) =>
            p.expected_hour_count
              ? (p.observed_failed_count ?? p.failed_count)
              : "0",
          ),
        ),
        expected_hour_count: expected,
        complete_hour_count: complete,
        total_count: total,
        successful_count: successful,
        failed_count: failed,
        mean_count_per_hour: mean(total, complete),
        state: complete === expected && total !== null ? "complete" : "missing",
      };
    });
    const total = sum(rows.map((p) => p.summary.total_count));
    return parseAnalyticsAggregate(
      id,
      {
        ...base,
        cells,
        summary: {
          observed_total_count: sum(
            rows.map(
              (p) => p.summary.observed_total_count ?? p.summary.total_count,
            ),
          ),
          observed_successful_count: sum(
            rows.map(
              (p) =>
                p.summary.observed_successful_count ??
                p.summary.successful_count,
            ),
          ),
          observed_failed_count: sum(
            rows.map(
              (p) => p.summary.observed_failed_count ?? p.summary.failed_count,
            ),
          ),
          total_count: total,
          successful_count: sum(rows.map((p) => p.summary.successful_count)),
          failed_count: sum(rows.map((p) => p.summary.failed_count)),
          mean_per_hour: mean(
            total,
            cells.reduce((n, c) => n + c.complete_hour_count, 0),
          ),
        },
      },
      expected,
    );
  }
  const rows = pages.filter((p): p is typeof first => p.kind === "types");
  if (
    rows.some(
      (p) =>
        p.taxonomy !== first.taxonomy ||
        JSON.stringify(
          p.types.map((t) => [t.id, [...t.operation_codes].sort()]).sort(),
        ) !==
          JSON.stringify(
            first.types.map((t) => [t.id, [...t.operation_codes].sort()]).sort(),
          ),
    )
  )
    throw Error(
      "Transaction classifications changed across the selected history.",
    );
  const totals = Object.fromEntries(
    [
      "transaction_count",
      "successful_transaction_count",
      "failed_transaction_count",
      "operation_count",
    ].map((key) => [
      key,
      sum(rows.map((p) => p.summary[key as "transaction_count"])),
    ]),
  );
  return parseAnalyticsAggregate(
    id,
    {
      ...base,
      points: rows.flatMap((p) => p.points),
      summary: {
        ...totals,
        by_type: first.types.map((type) => ({
          id: type.id,
          ...Object.fromEntries(
            ["count", "successful_count", "failed_count"].map((key) => [
              key,
              sum(
                rows.map(
                  (p) =>
                    p.summary.by_type.find((t) => t.id === type.id)?.[
                      key as "count"
                    ],
                ),
              ),
            ]),
          ),
        })),
      },
    },
    expected,
  );
}
export async function loadAnalyticsAggregateHistory(
  id: string,
  range: Pick<AnalyticsRange, "from" | "to" | "granularity">,
  measure: string,
  read: (path: string) => Promise<unknown>,
) {
  const to = dayOffset(range.to, 1);
  const parse = (raw: unknown, window: Pick<AnalyticsRange, "from" | "to">) => {
    const data = parseAnalyticsAggregate(id, raw, window);
    if (data.kind === "types" && data.taxonomy !== transactionTypesTaxonomy(measure))
      throw Error("The transaction classification does not match the selected analytical section.");
    return data;
  };
  if (range.from >= calendarYearsAgo(to, 10))
    return parse(
      await read(analyticsAggregatePath(id, range, measure)),
      range,
    );
  const pages: AnalyticsAggregate[] = [];
  for (let from = range.from; from < to;) {
    let end = new Date(Date.UTC(Number(from.slice(0, 4)) + 10, 0, 1))
      .toISOString()
      .slice(0, 10);
    if (range.granularity === "1w")
      end = dayOffset(end, -((new Date(end).getUTCDay() + 6) % 7));
    if (end > to) end = to;
    const part = { ...range, from, to: dayOffset(end, -1) };
    pages.push(
      parse(
        await read(analyticsAggregatePath(id, part, measure)),
        part,
      ),
    );
    from = end;
  }
  return mergeAnalyticsAggregates(id, pages, range);
}
