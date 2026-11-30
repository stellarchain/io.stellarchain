import assert from "node:assert/strict";
import { test } from "node:test";
import { accountHistoryAxis } from "../src/lib/account-history-axis";
import { dayOffset } from "../src/lib/utc-day";

const first = "2024-12-26";
const shortMonthYear = new Intl.DateTimeFormat("en-GB", { month: "short", year: "2-digit", timeZone: "UTC" });
const windows = [
  {
    length: 30,
    ticks: [first, "2025-01-02", "2025-01-09", "2025-01-16", "2025-01-23", "2025-01-24"],
    labels: ["26 Dec", "1 Jan", "24 Jan"],
  },
  {
    length: 31,
    ticks: [first, "2025-01-01", "2025-01-25"],
    labels: ["26 Dec", "1 Jan", "25 Jan"],
  },
  {
    length: 90,
    ticks: [first, "2025-01-01", "2025-02-01", "2025-03-01", "2025-03-25"],
    labels: ["26 Dec", "1 Jan", "25 Mar"],
  },
  {
    length: 91,
    ticks: [first, "2025-01-01", "2025-03-01", "2025-03-26"],
    labels: [shortMonthYear.format(Date.UTC(2024, 11, 26)), "Jan", shortMonthYear.format(Date.UTC(2025, 2, 26))],
  },
  {
    length: 730,
    ticks: [
      first, "2025-01-01", "2025-03-01", "2025-05-01", "2025-07-01", "2025-09-01", "2025-11-01",
      "2026-01-01", "2026-03-01", "2026-05-01", "2026-07-01", "2026-09-01", "2026-11-01", "2026-12-25",
    ],
    labels: [shortMonthYear.format(Date.UTC(2024, 11, 26)), "Jan", shortMonthYear.format(Date.UTC(2026, 11, 25))],
  },
  {
    length: 731,
    ticks: [first, "2025-01-01", "2026-01-01", "2026-12-26"],
    labels: ["Dec 2024", "Jan 2025", "Dec 2026"],
  },
];

for (const { length, ticks, labels } of windows) {
  test(`account history preserves UTC ticks and labels for ${length} days`, () => {
    const dates = Array.from({ length }, (_, index) => dayOffset(first, index));
    const axis = accountHistoryAxis(dates, 0);
    assert.deepEqual(axis.ticks, ticks);
    assert.deepEqual([first, "2025-01-01", dates[length - 1]].map(axis.tickFormatter), labels);
  });
}

test("account history keeps a lone day and both ends of a sparse series", () => {
  const last = "2025-12-07";
  assert.deepEqual(accountHistoryAxis([first], 365).ticks, [first]);
  assert.deepEqual(accountHistoryAxis([first, last], 365).ticks, [first, last]);
  assert.equal(accountHistoryAxis([first, last], 365).tickFormatter(last), "7 Dec");
});

test("account history distinguishes a missing series from an empty series", () => {
  const waiting = accountHistoryAxis(undefined, 365);
  assert.equal(waiting.ticks, undefined);
  assert.equal(waiting.tickFormatter(first), "Dec");
  assert.deepEqual(accountHistoryAxis([], 365).ticks, []);
});
