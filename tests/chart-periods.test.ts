import { test } from "node:test";
import assert from "node:assert/strict";
import * as periods from "../src/lib/chart-periods";

test("the final week reports its included days without treating it as a full week", () => {
  assert.equal(typeof periods.calendarPeriodCoverage, "function");
  const point = periods.calendarPeriodCoverage(
    "2026-11-02",
    "2026-11-05",
    "1w",
    "2026-11-06",
  );
  assert.equal(point?.label, "Week in progress");
  assert.equal(point?.includedDays, 4);
  assert.equal(point?.calendarDays, 7);
  assert.equal(point?.inProgress, true);
  assert.match(point!.description, /4 of 7/);
  assert.equal(
    periods.calendarPeriodCoverage(
      "2026-10-26",
      "2026-11-01",
      "1w",
      "2026-11-06",
    ),
    null,
  );
});
test("partial months use their actual calendar length, including leap years", () => {
  assert.equal(typeof periods.calendarPeriodCoverage, "function");
  const point = periods.calendarPeriodCoverage(
    "2026-11-01",
    "2026-11-05",
    "1mo",
    "2026-11-06",
  );
  assert.equal(point?.includedDays, 5);
  assert.equal(point?.calendarDays, 30);
  assert.equal(point?.label, "Month in progress");
  assert.equal(
    periods.calendarPeriodCoverage(
      "2024-02-01",
      "2024-02-15",
      "1mo",
      "2024-02-16",
    )?.calendarDays,
    29,
  );
  assert.equal(
    periods.calendarPeriodCoverage(
      "2026-10-01",
      "2026-10-31",
      "1mo",
      "2026-11-06",
    ),
    null,
  );
});
test("a historical date-window cut is distinct from a period still in progress", () => {
  assert.equal(typeof periods.calendarPeriodCoverage, "function");
  const point = periods.calendarPeriodCoverage(
    "2024-02-13",
    "2024-02-29",
    "1mo",
    "2026-11-06",
  );
  assert.equal(point?.label, "Range-edge month");
  assert.equal(point?.inProgress, false);
  assert.equal(point?.includedDays, 17);
  assert.match(point!.description, /selected range/i);
  assert.doesNotMatch(point!.description, /still in progress/i);
  const week = periods.calendarPeriodCoverage(
    "2024-02-21",
    "2024-02-25",
    "1w",
    "2026-11-06",
  );
  assert.equal(week?.label, "Range-edge week");
  assert.equal(week?.inProgress, false);
});
test("today is labelled unfinished only when the source explicitly marks it open", () => {
  assert.equal(typeof periods.calendarPeriodCoverage, "function");
  assert.equal(
    periods.calendarPeriodCoverage(
      "2026-11-06",
      "2026-11-06",
      "1d",
      "2026-11-06",
    ),
    null,
  );
  const day = periods.calendarPeriodCoverage(
    "2026-11-06",
    "2026-11-06",
    "1d",
    "2026-11-06",
    true,
  );
  assert.equal(day?.label, "Day in progress");
  assert.match(day!.description, /running total/i);
  assert.equal(
    periods.calendarPeriodCoverage(
      "2026-11-05",
      "2026-11-05",
      "1d",
      "2026-11-06",
      true,
    )?.inProgress,
    false,
  );
});
test("plot annotations retain zero and never invent a value for unavailable history", () => {
  assert.equal(typeof periods.chartPeriodAnnotations, "function");
  const rows = [
    { date: "2026-10-01", from: "2026-10-01", to: "2026-10-31", value: 10 },
    { date: "2026-11-01", from: "2026-11-01", to: "2026-11-05", value: 0 },
  ];
  const before = JSON.stringify(rows);
  const annotations = periods.chartPeriodAnnotations(rows, "1mo", "2026-11-06");
  assert.equal(annotations.length, 1);
  assert.equal(annotations[0].x, "2026-11-01");
  assert.equal(annotations[0].value, 0);
  assert.equal(JSON.stringify(rows), before);
  assert.equal(
    periods.chartPeriodAnnotations(
      [{ ...rows[1], value: null }],
      "1mo",
      "2026-11-06",
    ).length,
    0,
  );
});
test("invalid dates and intervals crossing calendar boundaries do not receive misleading labels", () => {
  assert.equal(typeof periods.calendarPeriodCoverage, "function");
  assert.equal(
    periods.calendarPeriodCoverage(
      "invalid",
      "2026-11-05",
      "1mo",
      "2026-11-06",
    ),
    null,
  );
  assert.equal(
    periods.calendarPeriodCoverage(
      "2026-11-06",
      "2026-11-05",
      "1w",
      "2026-11-06",
    ),
    null,
  );
  assert.equal(
    periods.calendarPeriodCoverage(
      "2026-10-30",
      "2026-11-03",
      "1mo",
      "2026-11-06",
    ),
    null,
  );
});
