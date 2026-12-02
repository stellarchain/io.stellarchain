import assert from "node:assert/strict";
import { test } from "node:test";
import { formatUtcDay } from "../src/lib/date-format";
import { capacityDays, feeDays, networkName, readNetworkRoot, softwareVersion } from "../src/lib/network-facts";

const root = {
  core_latest_ledger: 65704118,
  core_supported_protocol_version: 30,
  core_version: "stellar-core 30.0.0 (0e49751aa9ddf892302cca02cea7f3f5d97df9f1)",
  current_protocol_version: 30,
  history_elder_ledger: 3,
  history_latest_ledger: 65704118,
  horizon_version: "30.0.1-6f7cff3903be1df4fb980a12910a1313c5d7d8dd",
  network_passphrase: "Public Global Stellar Network ; September 2015",
  orion_history: { complete: true, minimum_ledger: 3 },
};

test("the root document reads as protocol, software, passphrase and history served", () => {
  assert.deepEqual(readNetworkRoot(root), {
    protocol: 30,
    supportedProtocol: 30,
    core: { version: "30.0.0", build: "0e49751aa9ddf892302cca02cea7f3f5d97df9f1" },
    api: { version: "30.0.1", build: "6f7cff3903be1df4fb980a12910a1313c5d7d8dd" },
    passphrase: "Public Global Stellar Network ; September 2015",
    history: { from: 3, through: 65704118, complete: true },
  });
});

test("a fact the document does not carry is unavailable, not defaulted", () => {
  assert.deepEqual(readNetworkRoot({}), { protocol: null, supportedProtocol: null, core: null, api: null, passphrase: null, history: null });
  for (const value of [null, undefined, "root", 3, [root]]) assert.equal(readNetworkRoot(value).protocol, null);
});

test("malformed facts are dropped one by one", () => {
  const read = readNetworkRoot({ ...root, current_protocol_version: "30", core_supported_protocol_version: 0, core_version: 30, network_passphrase: "   ", history_elder_ledger: 9, history_latest_ledger: 3 });
  assert.equal(read.protocol, null);
  assert.equal(read.supportedProtocol, null);
  assert.equal(read.core, null);
  assert.equal(read.passphrase, null);
  assert.equal(read.history, null);
  assert.deepEqual(read.api, { version: "30.0.1", build: "6f7cff3903be1df4fb980a12910a1313c5d7d8dd" });
});

test("a reported passphrase keeps its exact characters and only exact known values name a network", () => {
  for (const passphrase of [`${root.network_passphrase} `, ` ${root.network_passphrase}`, "Custom  network\t", `${"x".repeat(199)} `]) {
    const reported = readNetworkRoot({ ...root, network_passphrase: passphrase }).passphrase;
    assert.equal(reported, passphrase);
    assert.equal(networkName(reported), null);
  }
  assert.equal(readNetworkRoot({ ...root, network_passphrase: `${"x".repeat(200)} ` }).passphrase, null);
});

test("history completeness is reported only when Orion declares it", () => {
  assert.equal(readNetworkRoot({ ...root, orion_history: { complete: false } }).history?.complete, false);
  assert.equal(readNetworkRoot({ ...root, orion_history: undefined }).history?.complete, null);
  assert.equal(readNetworkRoot({ ...root, orion_history: { complete: "yes" } }).history?.complete, null);
});

test("version strings split into a version and a build; unfamiliar ones are kept whole", () => {
  assert.deepEqual(softwareVersion("stellar-core 22.1.0 (abcdef1)"), { version: "22.1.0", build: "abcdef1" });
  assert.deepEqual(softwareVersion("v23.0.0rc1"), { version: "23.0.0rc1", build: null });
  assert.deepEqual(softwareVersion(" 30.0.1 "), { version: "30.0.1", build: null });
  assert.deepEqual(softwareVersion("nightly build of Tuesday"), { version: "nightly build of Tuesday", build: null });
  assert.equal(softwareVersion(""), null);
  assert.equal(softwareVersion("x".repeat(201)), null);
  assert.equal(softwareVersion(undefined), null);
});

test("only the well-known passphrases name a network", () => {
  assert.equal(networkName("Public Global Stellar Network ; September 2015"), "Mainnet");
  assert.equal(networkName("Test SDF Network ; September 2015"), "Testnet");
  assert.equal(networkName("Test SDF Future Network ; October 2022"), "Futurenet");
  assert.equal(networkName("Standalone Network ; February 2017"), null);
  assert.equal(networkName("toString"), null);
  assert.equal(networkName(null), null);
});

test("network passphrases keep exact source bytes and padded values are not recognized", () => {
  const reported = ` ${root.network_passphrase}\n`;
  const passphrase = readNetworkRoot({ ...root, network_passphrase: reported }).passphrase;
  assert.equal(passphrase, reported);
  assert.equal(networkName(passphrase), null);
  assert.equal(readNetworkRoot({ network_passphrase: "x".repeat(201) }).passphrase, null);
});

const day = (date: string, complete: boolean, fields: Record<string, unknown>) => ({ timestamp: `${date}T00:00:00Z`, complete, ...fields });
const observedAt = Date.UTC(2026, 10, 27, 12);

test("capacity days end at the newest completed day, oldest first, without the day in progress", () => {
  const records = [
    day("2026-11-27", false, { capacity_utilization: "0.3036", peak_capacity: "0.5240" }),
    day("2026-11-26", true, { capacity_utilization: "0.2730", peak_capacity: "0.4640" }),
    day("2026-11-25", true, { capacity_utilization: "0.3372", peak_capacity: "0.5600" }),
  ];
  assert.deepEqual(capacityDays(records, 2, observedAt), [
    { day: "2026-11-25", mean: 0.3372, peak: 0.56 },
    { day: "2026-11-26", mean: 0.273, peak: 0.464 },
  ]);
});

test("a day the source did not report, or reported malformed, stays in the window as a gap", () => {
  const records = [day("2026-11-26", true, { capacity_utilization: "0.27", peak_capacity: "high" }), day("2026-11-24", true, { capacity_utilization: "0.31", peak_capacity: "0.5" })];
  assert.deepEqual(capacityDays(records, 4, observedAt), [
    { day: "2026-11-23", mean: null, peak: null },
    { day: "2026-11-24", mean: 0.31, peak: 0.5 },
    { day: "2026-11-25", mean: null, peak: null },
    { day: "2026-11-26", mean: 0.27, peak: null },
  ]);
});

test("no completed day means no window at all", () => {
  assert.deepEqual(capacityDays([day("2026-11-27", false, { capacity_utilization: "0.3" })], 30, observedAt), []);
  assert.deepEqual(capacityDays([], 30, observedAt), []);
  assert.deepEqual(capacityDays(null, 30, observedAt), []);
  assert.deepEqual(capacityDays([null, "row", { timestamp: "2026-11-26", complete: true }, { timestamp: "2026-11-26T12:00:00Z", complete: true }], 30, observedAt), []);
});

test("impossible dates cannot anchor a completed network window", () => {
  const records = [
    day("2026-13-01", true, { capacity_utilization: "0.9", p50: "999" }),
    day("2026-11-31", true, { capacity_utilization: "0.9", p50: "999" }),
    day("2026-11-26", true, { capacity_utilization: "0.3", p50: "125" }),
  ];
  assert.deepEqual(capacityDays(records, 1, observedAt), [{ day: "2026-11-26", mean: 0.3, peak: null }]);
  assert.deepEqual(feeDays(records, 1, observedAt), [{ day: "2026-11-26", p50: "125", p90: null, p99: null }]);
  assert.deepEqual(feeDays(records.slice(0, 2), 1, observedAt), []);
});

test("daily statistics never claim the UTC day of observation or a later day is complete", () => {
  const records = [
    day("2030-01-02", true, { capacity_utilization: "0.98", p50: "998" }),
    day("2026-11-27", true, { capacity_utilization: "0.99", p50: "999" }),
    day("2026-11-26", true, { capacity_utilization: "0.3", p50: "125" }),
    day("2026-11-25", false, { capacity_utilization: "0.4", p50: "250" }),
    { timestamp: "2026-11-24T00:00:00Z", capacity_utilization: "0.5", p50: "300" },
  ];
  assert.deepEqual(capacityDays(records, 3, observedAt), [
    { day: "2026-11-24", mean: null, peak: null },
    { day: "2026-11-25", mean: null, peak: null },
    { day: "2026-11-26", mean: 0.3, peak: null },
  ]);
  assert.deepEqual(feeDays(records, 1, observedAt), [
    { day: "2026-11-26", p50: "125", p90: null, p99: null },
  ]);
  assert.deepEqual(feeDays(records.slice(0, 2), 1, observedAt), []);
  assert.deepEqual(feeDays(records, 1, Date.UTC(2026, 10, 28)), [
    { day: "2026-11-27", p50: "999", p90: null, p99: null },
  ]);
});

test("a window crosses month and year boundaries on UTC days", () => {
  const window = capacityDays([day("2027-01-01", true, { capacity_utilization: "0.4", peak_capacity: "0.6" })], 3, Date.UTC(2027, 0, 2));
  assert.deepEqual(window.map((item) => item.day), ["2026-12-30", "2026-12-31", "2027-01-01"]);
});

test("fee days keep percentiles as exact stroop strings", () => {
  const records = [
    day("2026-11-27", false, { p50: "200", p90: "14899", p99: "345834" }),
    day("2026-11-26", true, { p50: "300", p90: "14899", p99: "9007199254740993" }),
    day("2026-11-25", true, { p50: "0300", p90: "1.5", p99: 77557 }),
  ];
  assert.deepEqual(feeDays(records, 2, observedAt), [
    { day: "2026-11-25", p50: "300", p90: null, p99: null },
    { day: "2026-11-26", p50: "300", p90: "14899", p99: "9007199254740993" },
  ]);
});

test("complete duplicate observations collapse when their displayed values agree", () => {
  const records = [
    day("2026-11-26", true, { capacity_utilization: "0.30", peak_capacity: "unavailable", p50: "0300", p90: "1000" }),
    day("2026-11-26", true, { capacity_utilization: "0.3000", p50: "300", p90: "01000" }),
    day("2026-11-26", false, { capacity_utilization: "0.9", p50: "999" }),
  ];
  assert.deepEqual(capacityDays(records, 1, observedAt), [{ day: "2026-11-26", mean: 0.3, peak: null }]);
  assert.deepEqual(feeDays(records, 1, observedAt), [{ day: "2026-11-26", p50: "300", p90: "1000", p99: null }]);
});

test("conflicting capacity observations leave the newest day and neighbors in place", () => {
  const first = day("2026-11-26", true, { capacity_utilization: "0.30", peak_capacity: "0.50" });
  const records = [
    first,
    day("2026-11-26", true, { capacity_utilization: "0.30", peak_capacity: "0.60" }),
    first,
    day("2026-11-24", true, { capacity_utilization: "0.27", peak_capacity: "0.45" }),
  ];
  const expected = [
    { day: "2026-11-24", mean: 0.27, peak: 0.45 },
    { day: "2026-11-25", mean: null, peak: null },
    { day: "2026-11-26", mean: null, peak: null },
  ];
  assert.deepEqual(capacityDays(records, 3, observedAt), expected);
  assert.deepEqual(capacityDays([...records].reverse(), 3, observedAt), expected);
});

test("conflicting exact fee observations leave a gap between verified days", () => {
  const records = [
    day("2026-11-26", true, { p50: "400" }),
    day("2026-11-25", true, { p50: "300", p99: "9007199254740992" }),
    day("2026-11-25", true, { p50: "300", p99: "9007199254740993" }),
    day("2026-11-24", true, { p50: "200", p90: "600" }),
  ];
  const expected = [
    { day: "2026-11-24", p50: "200", p90: "600", p99: null },
    { day: "2026-11-25", p50: null, p90: null, p99: null },
    { day: "2026-11-26", p50: "400", p90: null, p99: null },
  ];
  assert.deepEqual(feeDays(records, 3, observedAt), expected);
  assert.deepEqual(feeDays([...records].reverse(), 3, observedAt), expected);
});

test("a UTC day is labelled by its day and month", () => {
  assert.equal(formatUtcDay("2026-11-26"), "26 Nov");
  assert.equal(formatUtcDay("2027-01-01"), "1 Jan");
});

test("a provisional Network observation cannot certify a completed UTC day", () => {
  const verified = day("2026-11-25", true, { p50: "300" });
  const ambiguous = { ...day("2026-11-26", true, { p50: "9999" }), provisional: true };
  assert.deepEqual(feeDays([ambiguous, verified], 1, observedAt), [
    { day: "2026-11-25", p50: "300", p90: null, p99: null },
  ]);
});

test("capacity rejects both contradictory measures before rounding and keeps independent observations", () => {
  const records = [
    day("2026-11-26", true, { capacity_utilization: "0.30000000000000000001", peak_capacity: "0.3" }),
    day("2026-11-25", true, { peak_capacity: "1.17" }),
    day("2026-11-24", true, { capacity_utilization: "1.1", peak_capacity: "1.17" }),
    day("2026-11-23", true, { capacity_utilization: "0.0001", peak_capacity: "0.0000" }),
    day("2026-11-22", true, { capacity_utilization: "0.0", peak_capacity: "0" }),
  ];
  assert.deepEqual(capacityDays(records, 5, observedAt), [
    { day: "2026-11-22", mean: 0, peak: 0 },
    { day: "2026-11-23", mean: null, peak: null },
    { day: "2026-11-24", mean: 1.1, peak: 1.17 },
    { day: "2026-11-25", mean: null, peak: 1.17 },
    { day: "2026-11-26", mean: null, peak: null },
  ]);
});

test("daily fees withhold only values in an exact percentile inversion", () => {
  const records = [
    day("2026-11-26", true, { p50: "9007199254740993", p90: "9007199254740992", p99: "9007199254740994" }),
    day("2026-11-25", true, { p50: "10", p95: "30", p99: "20" }),
    day("2026-11-24", true, { p50: "900", p99: "300" }),
    day("2026-11-23", true, { p50: "0", p90: "0", p99: "0" }),
  ];
  assert.deepEqual(feeDays(records, 4, observedAt), [
    { day: "2026-11-23", p50: "0", p90: "0", p99: "0" },
    { day: "2026-11-24", p50: null, p90: null, p99: null },
    { day: "2026-11-25", p50: "10", p90: null, p99: null },
    { day: "2026-11-26", p50: null, p90: null, p99: "9007199254740994" },
  ]);
});
