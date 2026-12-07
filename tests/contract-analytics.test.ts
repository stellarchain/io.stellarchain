import { test } from "node:test";
import assert from "node:assert/strict";
import {
  analyticsDays,
  analyticsRange,
  contractBucketStatusLabel,
  contractCohortsPath,
  contractDailyRequest,
  dayChunks,
  trimLeadingIdle,
  contractFeesPath,
  contractStatisticsPath,
  parseCohorts,
  parseContractDailyRecords,
  parseContractDays,
  parseFeeDays,
  sumFeeAmounts,
  cohortReachedWeeks,
  contractCallerDayChange,
  contractWeekOnWeek,
  type ContractDay,
} from "../src/lib/contract-analytics";
import {
  contractRankingPath,
  rankingMetrics,
  rankingPeriod,
} from "../src/lib/contract-rankings";
import { parseContractSummary } from "../src/lib/contract-summary-read";
import { contractRowMetrics } from "../src/lib/contract-directory";

const C = "CBGSBKYMYO6OMGHQXXNOBRGVUDFUDVC2XLC3SXON5R2SNXILR7XCKKY3";

// §3.1 rankings
test("ranking period accepts 24h/7d/30d/all and defaults unknown values to 24h", () => {
  for (const p of ["24h", "7d", "30d", "all"]) assert.equal(rankingPeriod(p), p);
  assert.equal(rankingPeriod(null), "24h");
  assert.equal(rankingPeriod("90d"), "24h");
});
test("ranking path carries period, sort, type, search and order", () => {
  const url = new URL(
    contractRankingPath({ period: "30d", kind: "wasm", search: " CDL7 ", order: "asc" }),
    "https://x.invalid",
  );
  assert.equal(url.pathname, "/contracts/rankings");
  assert.equal(url.searchParams.get("period"), "30d");
  assert.equal(url.searchParams.get("sort"), "invocations");
  assert.equal(url.searchParams.get("executable_type"), "wasm");
  assert.equal(url.searchParams.get("search"), "CDL7");
  assert.equal(url.searchParams.get("order"), "asc");
  const all = new URL(contractRankingPath({ period: "all", kind: "all", search: "", order: "desc" }), "https://x.invalid");
  assert.equal(all.searchParams.has("executable_type"), false);
  assert.equal(all.searchParams.has("search"), false);
});
test("ranking metrics compute success and flag partial coverage", () => {
  const m = rankingMetrics({ contract_id: C, invocations: 1000, failed_invocations: 10, unique_callers: 50, complete: false });
  assert.equal(m.calls, 1000);
  assert.equal(m.failed, 10);
  assert.equal(m.callers, 50);
  assert.equal(m.success, 99);
  assert.equal(m.partial, true);
  assert.equal(rankingMetrics({ contract_id: C, invocations: 5, complete: true }).partial, false);
});
test("ranking metrics drop values that cannot reconcile and handle zero calls", () => {
  const m = rankingMetrics({ contract_id: C, invocations: 10, failed_invocations: 11, unique_callers: 12 });
  assert.equal(m.failed, null);
  assert.equal(m.callers, null);
  assert.equal(m.success, null);
  assert.equal(rankingMetrics({ contract_id: C, invocations: 0, failed_invocations: 0 }).success, null);
  assert.equal(rankingMetrics({ contract_id: C, invocations: -1 }).calls, null);
});

test("ranking metrics require explicit outcomes to partition the invocation total", () => {
  const row = { contract_id: C, invocations: 100, failed_invocations: 1, unique_callers: 20, complete: true };
  for (const successful_invocations of [10, 100, 101, null, " ", "1e2", "9007199254740992"]) {
    const received = { ...row, successful_invocations } as Parameters<typeof rankingMetrics>[0];
    assert.deepEqual(rankingMetrics(received), {
      calls: 100, failed: null, callers: 20, success: null, partial: false,
    }, String(successful_invocations));
  }
  assert.deepEqual(rankingMetrics({ ...row, successful_invocations: 99 }), {
    calls: 100, failed: 1, callers: 20, success: 99, partial: false,
  });
  assert.equal(rankingMetrics({ ...row, failed_invocations: 100, successful_invocations: 0 }).success, 0);
  assert.equal(rankingMetrics({ ...row, failed_invocations: 0, successful_invocations: 100 }).success, 100);
  assert.equal(rankingMetrics({ ...row, invocations: 0, failed_invocations: 0, successful_invocations: 0 }).failed, 0);
});

test("ranking metrics preserve explicit partial coverage despite a complete flag", () => {
  const row = { contract_id: C, invocations: 100, failed_invocations: 1, complete: true };
  for (const coverage of [
    { complete: false },
    { complete: true, truncated: true },
    { complete: true, missing_ranges: [{ from_ledger: 50, to_ledger: 51 }] },
  ]) {
    const metrics = rankingMetrics({ ...row, coverage });
    assert.equal(metrics.partial, true);
    assert.equal(metrics.success, 99);
  }
  assert.equal(rankingMetrics({ ...row, complete: false, coverage: { complete: true } }).partial, true);
  assert.equal(rankingMetrics({ ...row, complete: undefined, coverage: { complete: true } }).partial, false);
  assert.equal(rankingMetrics({ ...row, coverage: { complete: true, truncated: false, missing_ranges: [] } }).partial, false);
});

function contract24HourMetrics(invocations: unknown, failed: unknown, callers: unknown, successful?: unknown) {
  const raw = {
    contract_id: C,
    stats: { "24h": { invocations, failed_invocations: failed, successful_invocations: successful, unique_callers: callers, complete: true } },
    invocations_24h: invocations,
    failed_invocations_24h: failed,
    unique_callers_24h: callers,
    activity_coverage: { complete: true },
  };
  const detail = parseContractSummary(raw, C);
  return {
    period: rankingMetrics({ contract_id: C, ...detail.stats?.["24h"] }),
    fallback: contractRowMetrics(detail),
  };
}

test("contract detail period and fallback withhold malformed counts", () => {
  const unavailable = { calls: 12, failed: null, callers: null, success: null, partial: false };
  for (const failed of ["", " ", "1e1", "2.0000000000000001", "+2", " 2", "9007199254740992"]) {
    const { period, fallback } = contract24HourMetrics("12", failed, "0x3");
    assert.deepEqual(fallback, unavailable, failed);
    assert.deepEqual(period, unavailable, failed);
  }
  const { period, fallback } = contract24HourMetrics("0xC", "0", "0");
  assert.deepEqual(period, fallback);
  assert.equal(period.calls, null);
});

test("contract detail period and fallback retain valid exact counts", () => {
  const { period, fallback } = contract24HourMetrics("00010", "002", 3);
  const expected = { calls: 10, failed: 2, callers: 3, success: 80, partial: false };
  assert.deepEqual(period, expected);
  assert.deepEqual(fallback, expected);
  const max = Number.MAX_SAFE_INTEGER;
  const boundary = contract24HourMetrics(String(max), 0, "0");
  assert.equal(boundary.period.calls, max);
  assert.deepEqual(boundary.period, boundary.fallback);
});

test("contract detail period contradictions leave the legacy 24-hour evidence independent", () => {
  const { period, fallback } = contract24HourMetrics("00010", "002", 3, "09");
  assert.deepEqual(period, { calls: 10, failed: null, callers: 3, success: null, partial: false });
  assert.deepEqual(fallback, { calls: 10, failed: 2, callers: 3, success: 80, partial: false });
  assert.deepEqual(contract24HourMetrics("00010", "002", 3, "008").period, fallback);
});

// §3.2 statistics
test("analytics range covers N UTC days ending today, and days default to 30", () => {
  assert.deepEqual(analyticsRange(Date.parse("2026-11-08T19:00:00Z"), "7"), { from: "2026-11-02", to: "2026-11-08" });
  assert.equal(analyticsRange(0, "7"), null);
  assert.equal(analyticsDays("90"), "90");
  assert.equal(analyticsDays("365"), "365");
  assert.equal(analyticsDays("all"), "all");
  assert.equal(analyticsDays("45"), "30");
  assert.equal(analyticsDays(null), "30");
});
test("all history starts at Soroban's mainnet launch", () => {
  assert.deepEqual(analyticsRange(Date.parse("2026-11-08T19:00:00Z"), "all"), { from: "2024-02-20", to: "2026-11-08" });
});
test("long ranges split into contiguous chunks of at most 366 days", () => {
  const chunks = dayChunks({ from: "2024-02-20", to: "2026-11-08" });
  assert.equal(chunks[0].from, "2024-02-20");
  assert.equal(chunks.at(-1)!.to, "2026-11-08");
  for (const [i, c] of chunks.entries()) {
    const days = (Date.parse(c.to) - Date.parse(c.from)) / 86400000 + 1;
    assert.ok(days >= 1 && days <= 366);
    if (i) assert.equal(Date.parse(c.from) - Date.parse(chunks[i - 1].to), 86400000);
  }
  assert.deepEqual(dayChunks({ from: "2026-11-01", to: "2026-11-07" }), [{ from: "2026-11-01", to: "2026-11-07" }]);
  assert.deepEqual(dayChunks({ from: "2026-11-08", to: "2026-11-07" }), []);
});
test("leading idle days are trimmed so all-time charts start at first activity", () => {
  const rows = [{ calls: 0 }, { calls: null }, { calls: 5 }, { calls: 0 }];
  assert.deepEqual(trimLeadingIdle(rows), [{ calls: 5 }, { calls: 0 }]);
  assert.deepEqual(trimLeadingIdle([{ calls: 0 }]), [{ calls: 0 }]);
  assert.deepEqual(trimLeadingIdle([]), []);
});
test("analytics paths target the per-contract endpoints", () => {
  const range = { from: "2026-11-01", to: "2026-11-07" };
  assert.equal(contractStatisticsPath(C, range), `/contracts/${C}/statistics?resolution=day&from=2026-11-01&to=2026-11-07`);
  assert.equal(contractFeesPath(C, range), `/contracts/${C}/fees?resolution=day&from=2026-11-01&to=2026-11-07`);
  assert.equal(contractCohortsPath(C), `/contracts/${C}/cohorts?interval=week&periods=12`);
});

test("relay admission recognizes only canonical in-budget contract daily requests", () => {
  const range = { from: "2024-02-20", to: "2025-02-19" };
  const canonical = new URL(contractStatisticsPath(C, range), "https://explorer.invalid");
  const read = (path: string) => contractDailyRequest(new URL(path, canonical));
  assert.deepEqual(read(canonical.href), { id: C, range });
  assert.deepEqual(read(contractFeesPath(C, range)), { id: C, range });
  for (const path of [
    canonical.pathname + "?from=2024-02-20&to=2025-02-19&to=2025-02-19",
    canonical.href + "&cursor=2024-02-20",
    canonical.href.replace("day", "week"),
    contractStatisticsPath("invalid", range),
    contractStatisticsPath(C, { ...range, from: "2024-02-30" }),
    contractStatisticsPath(C, { ...range, to: "2024-02-19" }),
    contractFeesPath(C, { ...range, to: "2025-02-20" }),
  ]) assert.equal(read(path), null, path);
});

test("contract daily admission keeps sparse observations and rejects conflicting evidence", () => {
  const range = { from: "2026-11-01", to: "2026-11-07" };
  const records = [{ date: "2026-11-07", net_charged: "0.0000001" }, { date: "2026-11-01", invocations: 0 }];
  const legacy = { _embedded: { records } };
  const reported = { from: "2026-11-01T00:00:00Z", to: "2026-11-08T00:00:00Z" };
  assert.equal(parseContractDailyRecords(legacy, C, range), records);
  assert.equal(parseContractDailyRecords({ contract_id: C, range: reported, resolution: "day", ...legacy }, C, range), records);
  assert.deepEqual(parseContractDailyRecords({ _embedded: { records: [] } }, C, range), []);

  for (const invalid of [
    null,
    { _embedded: { records: {} } },
    { ...legacy, contract_id: "another contract" },
    { ...legacy, resolution: "week" },
    { ...legacy, range: { ...reported, to: "2026-11-07T00:00:00Z" } },
    { ...legacy, range: { ...reported, from: "2026-11-01T00:00:00.0000001Z" } },
    { _embedded: { records: [records[0], records[0]] } },
    { _embedded: { records: [null] } },
    { _embedded: { records: [{ date: "2026-11-08" }] } },
    { _embedded: { records: [{ date: "2026-11-07", contract_id: "another contract" }] } },
  ]) assert.throws(() => parseContractDailyRecords(invalid, C, range), /could not be verified/);
});

test("cohort history uses the selected dates and the verified 156-period provider maximum", () => {
  const range = { from: "2024-02-20", to: "2026-11-15" };
  const url = new URL(contractCohortsPath(C, range), "https://explorer.invalid");
  assert.equal(url.searchParams.get("from"), range.from);
  assert.equal(url.searchParams.get("to"), range.to);
  assert.equal(url.searchParams.get("periods"), "156");
});
test("daily statistics keep measured values and sort by date", () => {
  const [a, b] = parseContractDays([
    { date: "2026-11-08", invocations: 100, failed_invocations: 4, unique_callers: 20, instructions: { p50: 5 }, read_bytes: { p50: 6 }, write_bytes: { p50: 7 }, complete: false },
    { date: "2026-11-07", invocations: "50", failed_invocations: "0", unique_callers: "3", instructions: { p50: "9" }, complete: true },
  ]);
  assert.equal(a.date, "2026-11-07");
  assert.deepEqual([a.calls, a.failed, a.callers, a.instructions, a.complete], [50, 0, 3, 9, true]);
  assert.deepEqual([b.calls, b.failed, b.callers, b.instructions, b.read_bytes, b.write_bytes, b.complete], [100, 4, 20, 5, 6, 7, false]);
});
test("zeros on a day with calls mean not indexed, not zero", () => {
  const [d] = parseContractDays([{ date: "2026-11-01", invocations: 847647, failed_invocations: 0, unique_callers: 0, instructions: { p50: 0 }, read_bytes: { p50: 0 }, write_bytes: { p50: 0 } }]);
  assert.equal(d.calls, 847647);
  assert.equal(d.failed, 0, "zero failures is a real outcome");
  assert.equal(d.callers, null);
  assert.equal(d.instructions, null);
  assert.equal(d.read_bytes, null);
});
test("a day without calls has zero callers and no resource medians", () => {
  const [d] = parseContractDays([{ date: "2026-11-01", invocations: 0, failed_invocations: 0, unique_callers: 0, instructions: { p50: 0 } }]);
  assert.equal(d.callers, 0);
  assert.equal(d.instructions, null);
});
test("blank daily counts remain unknown even on an indexed day", () => {
  const [active, unmeasured] = parseContractDays([
    { date: "2026-11-01", invocations: "12", failed_invocations: " ", complete: true },
    { date: "2026-11-02", invocations: "", failed_invocations: "0", unique_callers: "\t", complete: true },
  ]);
  assert.equal(active.calls, 12);
  assert.equal(active.failed, null);
  assert.equal(unmeasured.calls, null);
  assert.equal(unmeasured.callers, null);
});
test("daily counts require exact safe integers and resource medians have their own decimal grammar", () => {
  const [measured, malformed, oversized] = parseContractDays([
    { date: "2026-11-01", invocations: "12", failed_invocations: "0.5", unique_callers: "0x1", instructions: { p50: "0x20" }, read_bytes: { p50: "8.5" }, write_bytes: { p50: 13.5 } },
    { date: "2026-11-02", invocations: "1.5", failed_invocations: "0", unique_callers: "1" },
    { date: "2026-11-03", invocations: "9007199254740993", failed_invocations: "1e0", unique_callers: Number.MAX_SAFE_INTEGER + 1 },
  ]);
  assert.deepEqual(
    [measured.calls, measured.failed, measured.callers, measured.instructions, measured.read_bytes, measured.write_bytes],
    [12, null, null, null, 8.5, 13.5],
  );
  assert.deepEqual([malformed.calls, malformed.failed, malformed.callers], [null, null, 1]);
  assert.deepEqual([oversized.calls, oversized.failed, oversized.callers], [null, null, null]);
});
test("daily statistics reject impossible counts and malformed dates", () => {
  const rows = parseContractDays([
    { date: "2026-11-01", invocations: 5, failed_invocations: 6, unique_callers: 9 },
    { date: "not-a-date", invocations: 1 },
  ]);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].failed, null);
  assert.equal(rows[0].callers, null);
  assert.deepEqual(parseContractDays([]), []);
});

// §3.3 fees
test("exact fee normalization preserves integer zeroes and removes only fractional padding", () => {
  assert.equal(sumFeeAmounts(["0010.000", "10.000"]), "20");
  assert.equal(sumFeeAmounts(["0.00000010", "0.10000000"]), "0.1000001");
  assert.equal(sumFeeAmounts(["0.000", "00"]), "0");
  assert.equal(sumFeeAmounts(["2.50", "2e0"]), null);
});
test("fee days group components and keep refunds and net charge", () => {
  const [d] = parseFeeDays([{ date: "2026-11-08", compute_fee: "1.2", ledger_read_write_fee: "0.5", rent_fee: "1.3", inclusion_fee: "0.1", events_return_fee: "0.05", bandwidth_fee: "0.05", refunded: "3.5", net_charged: "0.25", complete: false }]);
  assert.equal(d.compute, 1.2);
  assert.equal(d.ledger, 0.5);
  assert.equal(d.rent, 1.3);
  assert.ok(Math.abs(d.other! - 0.2) < 1e-9);
  assert.equal(d.refunded, 3.5);
  assert.equal(d.net, 0.25);
  assert.equal(d.complete, false);
});
test("an all-zero fee day is unindexed and becomes a gap", () => {
  const [d] = parseFeeDays([{ date: "2026-11-01", compute_fee: "0.0000000", ledger_read_write_fee: "0.0000000", rent_fee: "0.0000000", refunded: "0.0000000", net_charged: "0.0000000" }]);
  assert.deepEqual([d.compute, d.ledger, d.rent, d.other, d.net], [null, null, null, null, null]);
});

test("a missing fee component cannot become a zero in an otherwise observed day", () => {
  const [d] = parseFeeDays([{ date: "2026-11-14", compute_fee: "1.2", net_charged: "1.2", complete: false }]);
  assert.equal(d.other, null);
  assert.equal(d.refunded, null);
  assert.equal(d.net, 1.2);
  const [partial] = parseFeeDays([{ date: "2026-11-14", compute_fee: "1.2", inclusion_fee: "0.1", events_return_fee: "0", net_charged: "1.3" }]);
  assert.equal(partial.other, null, "Every grouped fee component must be known");
  const [zero] = parseFeeDays([{ date: "2026-11-14", compute_fee: "1.2", inclusion_fee: "0", events_return_fee: "0", bandwidth_fee: "0", refunded: "0", net_charged: "1.2" }]);
  assert.equal(zero.other, 0); assert.equal(zero.refunded, 0);
});

test("fee chart coordinates keep exact inspection values beyond floating point precision", () => {
  const [d] = parseFeeDays([{ date: "2026-11-14", compute_fee: "9007199254740993.0000001", inclusion_fee: "0.1", events_return_fee: "0.05", bandwidth_fee: "0.0500001", refunded: "0.0000001", net_charged: "9007199254740993.0000001" }]);
  const exact = (d as unknown as { exact?: Record<string, string | null> }).exact;
  assert.equal(exact?.compute, "9007199254740993.0000001");
  assert.equal(exact?.other, "0.2000001");
  assert.equal(exact?.refunded, "0.0000001");
});

test("statistics, fees and cohorts exclude impossible calendar dates", () => {
  assert.deepEqual(parseContractDays([{ date: "2026-02-29", invocations: 10 }]), []);
  assert.deepEqual(parseFeeDays([{ date: "2026-11-31", net_charged: "1" }]), []);
  assert.deepEqual(parseCohorts([{ cohort_start: "2026-13-01", new_callers: 1 }], true), []);
});

// §3.4 cohorts
test("cohorts skip week 0 and report later weeks, keeping unreached weeks null", () => {
  const [c] = parseCohorts(
    [{ cohort_start: "2026-11-02", new_callers: 100, returns: [
      { week: 0, accounts: 100, complete: true },
      { week: 1, accounts: 40, complete: true },
      { week: 2, accounts: null, complete: false },
    ] }],
    false,
  );
  assert.equal(c.accounts, 100);
  assert.deepEqual(c.weeks, [
    { week: 1, returned: 40, complete: true },
    { week: 2, returned: null, complete: false },
  ]);
});
test("cohorts fall back to the returned[] array", () => {
  const [c] = parseCohorts([{ cohort_start: "2026-10-26", new_callers: "10", returned: [10, 4, null], complete: [true, true, false] }], true);
  assert.deepEqual(c.weeks.map((w) => w.returned), [4, null]);
});
test("cohorts distinguish blank returns from measured zero", () => {
  const [cohort] = parseCohorts([{
    cohort_start: "2026-11-02",
    new_callers: "10",
    returns: [
      { week: 1, accounts: "", complete: true },
      { week: 2, accounts: "0", complete: true },
    ],
  }], true);
  assert.deepEqual(cohort.weeks.map((week) => week.returned), [null, 0]);
});
test("cohort sizes and returns use exact safe counts in both response shapes", () => {
  const [current, legacy, invalid] = parseCohorts([
    { cohort_start: "2026-10-05", new_callers: "12", returns: [
      { week: 1, accounts: "0x1", complete: true },
      { week: 2, accounts: "2", complete: false },
      { week: 2.5, accounts: 1 },
      { week: 3, accounts: "0", complete: true },
    ] },
    { cohort_start: "2026-10-12", new_callers: 12, returned: [12, 1.5, 1] },
    { cohort_start: "2026-10-19", new_callers: "1e1", returned: [10, 1] },
  ], true);
  assert.deepEqual(current.weeks, [
    { week: 1, returned: null, complete: true },
    { week: 2, returned: 2, complete: false },
    { week: 3, returned: 0, complete: true },
  ]);
  assert.deepEqual(legacy.weeks.map((week) => week.returned), [null, 1]);
  assert.equal(invalid.accounts, null);
  assert.equal(invalid.weeks[0].returned, null);
});
test("cohort rows and return weeks reconcile independently of observation order", () => {
  const start = "2026-11-02";
  const records = [
    { cohort_start: start, new_callers: "12", returns: [
      { week: 1, accounts: "0", complete: true },
      { week: 1, accounts: "2", complete: true },
      { week: 2, accounts: "3", complete: true },
    ] },
    { cohort_start: start, new_callers: "0012", returns: [
      { week: 1, accounts: "0", complete: true },
      { week: 2, accounts: 3, complete: false },
      { week: 3, accounts: "4", complete: true },
    ] },
    { cohort_start: start, new_callers: 12, returns: [
      { week: 3, accounts: null, complete: true },
    ] },
  ];
  const expected = [{ start, accounts: 12, weeks: [
    { week: 1, returned: null, complete: true },
    { week: 2, returned: 3, complete: false },
    { week: 3, returned: 4, complete: true },
  ] }];
  assert.deepEqual(parseCohorts(records, true), expected);
  assert.deepEqual(parseCohorts(records.slice().reverse().map(row => ({
    ...row, returns: row.returns.slice().reverse(),
  })), true), expected);
});
test("sparse cohort observations share the verified size without downgrading measured weeks", () => {
  const start = "2026-11-02";
  const records = [
    { cohort_start: start, new_callers: "10", returns: [
      { week: 1, accounts: "3", complete: true },
    ] },
    { cohort_start: start, returns: [
      { week: 1, accounts: null, complete: false },
      { week: 1, accounts: "11", complete: false },
      { week: 2, accounts: "4", complete: true },
    ] },
  ];
  const expected = [{ start, accounts: 10, weeks: [
    { week: 1, returned: 3, complete: true },
    { week: 2, returned: 4, complete: true },
  ] }];
  assert.deepEqual(parseCohorts(records, true), expected);
  assert.deepEqual(parseCohorts(records.slice().reverse(), true), expected);
});
test("conflicting cohort sizes hide rates without erasing independent cohorts", () => {
  const start = "2026-11-02", other = "2026-11-09";
  const records = [
    { cohort_start: start, new_callers: "0", returned: [0, 0] },
    { cohort_start: start, new_callers: "10", returned: [10, 1], complete: [true, true] },
    { cohort_start: other, new_callers: "4", returned: [4, 1], complete: [true, false] },
  ];
  const independent = { start: other, accounts: 4, weeks: [{ week: 1, returned: 1, complete: false }] };
  assert.deepEqual(parseCohorts(records, true), [
    { start, accounts: null, weeks: [{ week: 1, returned: null, complete: false }] },
    independent,
  ]);
  assert.deepEqual(parseCohorts(records.slice().reverse(), false), [
    { start, accounts: 10, weeks: [{ week: 1, returned: 1, complete: true }] },
    independent,
  ]);
});
test("an empty cohort under incomplete coverage is unindexed; under complete coverage it is zero", () => {
  const rec = { cohort_start: "2026-10-12", new_callers: 0, returned: [0, 0, 0, 0] };
  assert.equal(parseCohorts([rec], false)[0].accounts, null);
  assert.equal(parseCohorts([rec], false)[0].weeks.every((w) => w.returned === null), true);
  assert.equal(parseCohorts([rec], true)[0].accounts, 0);
});
test("returning counts above the cohort size are rejected", () => {
  const [c] = parseCohorts([{ cohort_start: "2026-10-12", new_callers: 5, returned: [5, 9] }], true);
  assert.equal(c.weeks[0].returned, null);
});

test("cohort return columns stop at the selected through-date, preserving reached but unindexed weeks", () => {
  assert.equal(cohortReachedWeeks("2026-11-09", "2026-11-15"), 0);
  assert.equal(cohortReachedWeeks("2026-11-09", "2026-11-16"), 1);
  assert.equal(cohortReachedWeeks("2026-11-02", "2026-11-15"), 1);
  assert.equal(cohortReachedWeeks("2024-02-19", "2026-11-15"), 142);
});
test("contractBucketStatusLabel distinguishes open provisional buckets from partial historical backfill", () => {
  assert.equal(contractBucketStatusLabel(true, null), null);
  assert.equal(contractBucketStatusLabel(false, null), "provisional");
  assert.equal(contractBucketStatusLabel(false, "provisional_open_bucket"), "provisional");
  assert.equal(contractBucketStatusLabel(false, "historical_invocation_backfill_incomplete"), "partial (unindexed history)");
  assert.equal(contractBucketStatusLabel(false, "historical_soroban_fee_backfill_incomplete"), "partial (unindexed history)");
  assert.equal(contractBucketStatusLabel(false, "recent_invocation_retention_cap"), "partial (retention window)");
  const [hist, open] = parseContractDays([
    { date: "2025-11-01", invocations: 10, complete: false, coverage_reason: "historical_invocation_backfill_incomplete" },
    { date: "2025-11-02", invocations: 5, complete: false, coverage_reason: "provisional_open_bucket" },
  ]);
  assert.equal(contractBucketStatusLabel(hist.complete, hist.coverageReason), "partial (unindexed history)");
  assert.equal(contractBucketStatusLabel(open.complete, open.coverageReason), "provisional");
});

// Period comparisons: equal completed UTC periods, matched by date.
const utcDay = (offset: number) => new Date(Date.UTC(2026, 10, 1 + offset)).toISOString().slice(0, 10);
const day = (offset: number, calls: number | null, extra: Partial<ContractDay> = {}): ContractDay => ({
  date: utcDay(offset), calls, failed: 0, callers: calls, instructions: null, read_bytes: null, write_bytes: null, complete: true, coverageReason: null, ...extra,
});
/** Fourteen completed days (10 calls a day, then 20) followed by today's open bucket. */
const fortnight = () => [
  ...Array.from({ length: 7 }, (_, at) => day(at, 10)),
  ...Array.from({ length: 7 }, (_, at) => day(7 + at, 20)),
  day(14, 3, { complete: false, coverageReason: "provisional_open_bucket" }),
];

test("week on week compares the latest seven completed days with the seven dates before them", () => {
  assert.equal(contractWeekOnWeek(fortnight()), 100);
  // The open day is never part of either week, whatever it holds.
  assert.equal(contractWeekOnWeek(fortnight().map((d) => (d.complete ? d : { ...d, calls: 1_000_000 }))), 100);
  // Order of arrival does not matter: days are matched by date.
  assert.equal(contractWeekOnWeek([...fortnight()].reverse()), 100);
  // A fall is negative.
  assert.equal(contractWeekOnWeek(fortnight().map((d, at) => (at < 7 ? { ...d, calls: 40 } : d))), -50);
});

test("week on week is withheld when a day of either week is missing, open or uncounted", () => {
  const days = fortnight();
  // Sixteen completed days with one omitted: by position the last fourteen would still pair up as two "weeks".
  const earlier = [day(-2, 10), day(-1, 10), ...days];
  assert.equal(contractWeekOnWeek(earlier), 100);
  for (const missing of [3, 9]) assert.equal(contractWeekOnWeek(earlier.filter((d) => d.date !== utcDay(missing))), null);
  for (const at of [3, 9]) {
    assert.equal(contractWeekOnWeek(days.map((d) => (d.date === utcDay(at) ? { ...d, complete: false, coverageReason: "historical_invocation_backfill_incomplete" } : d))), null);
    assert.equal(contractWeekOnWeek(days.map((d) => (d.date === utcDay(at) ? { ...d, calls: null } : d))), null);
  }
});

test("week on week needs fourteen completed days and a week with calls to compare against", () => {
  assert.equal(contractWeekOnWeek([]), null);
  assert.equal(contractWeekOnWeek(fortnight().slice(1)), null);
  assert.equal(contractWeekOnWeek(fortnight().filter((d) => !d.complete)), null);
  assert.equal(contractWeekOnWeek(fortnight().map((d, at) => (at < 7 ? { ...d, calls: 0 } : d))), null);
  // Fourteen days of no calls at all: nothing to compare.
  assert.equal(contractWeekOnWeek(fortnight().map((d) => ({ ...d, calls: 0 }))), null);
});

test("week on week follows the latest completed day when the newest days are not indexed yet", () => {
  const lagging = [...fortnight().slice(0, 14), day(14, null, { complete: false }), day(15, 1, { complete: false })];
  assert.equal(contractWeekOnWeek(lagging), 100);
});

test("callers day on day compares the latest completed day with the calendar day before it", () => {
  const days = [day(0, 100), day(1, 150), day(2, 9, { complete: false })];
  const { latest, change } = contractCallerDayChange(days);
  assert.equal(latest?.date, utcDay(1));
  assert.equal(change, 50);
  assert.equal(contractCallerDayChange([...days].reverse()).change, 50);
  assert.equal(contractCallerDayChange([day(0, 200), day(1, 150)]).change, -25);
});

test("callers day on day is withheld when the day before is missing, open, uncounted or empty", () => {
  // By position 2 Nov would be compared with 31 Oct.
  const gap = contractCallerDayChange([day(-1, 100), day(1, 150)]);
  assert.equal(gap.latest?.date, utcDay(1));
  assert.equal(gap.change, null);
  assert.equal(contractCallerDayChange([day(0, 100, { complete: false }), day(1, 150)]).change, null);
  assert.equal(contractCallerDayChange([day(0, 100, { callers: null }), day(1, 150)]).change, null);
  assert.equal(contractCallerDayChange([day(0, 0), day(1, 150)]).change, null);
  assert.equal(contractCallerDayChange([day(1, 150)]).change, null);
  assert.deepEqual(contractCallerDayChange([]), { latest: null, change: null });
  assert.deepEqual(contractCallerDayChange([day(0, 5, { complete: false }), day(1, 7, { callers: null })]), { latest: null, change: null });
});
