import assert from "node:assert/strict";
import test from "node:test";
import { contractCodeLiveUntil, expiryTicks, expiryTimeline, ledgersAsTime, parseContractExpirySnapshot, storageClassReading, storageEntryTotal, storageKeyLabel } from "../src/lib/contract-expiry";

const entry = (id: string, durability: string | undefined, live_until_ledger?: number, key: unknown = id) => ({ id, key, val: 1, durability, live_until_ledger });
const HEAD = 1000;

const CONTRACT = "CBGSBKYMYO6OMGHQXXNOBRGVUDFUDVC2XLC3SXON5R2SNXILR7XCKKY3";
const observedAt = "2026-11-29T22:24:48Z";
const expiryRecord = {
  network: "public", definition_version: "1", contract_id: CONTRACT, executable_type: "wasm",
  as_of: observedAt, as_of_ledger: "65740998",
  snapshot: { id: "65740998", through_ledger: "65740998", closed_at: "2026-11-29T22:24:48.000Z" },
  coverage: { complete: false, through_ledger: "65740998", tracked_entries_count: "9007199254740993" },
  instance: { live_until_ledger: "68827912" },
  code: { wasm_hash: "ab".repeat(32), live_until_ledger: "68816517" },
};

test("expiry evidence preserves a bound snapshot, partial coverage and exact tracked count", () => {
  assert.deepEqual(parseContractExpirySnapshot(expiryRecord, CONTRACT), {
    asOfLedger: 65740998, asOf: observedAt, complete: false, trackedEntries: "9007199254740993",
    instanceLiveUntil: 68827912, code: { wasmHash: expiryRecord.code.wasm_hash, liveUntil: 68816517 },
  });
  const sparse = parseContractExpirySnapshot({ ...expiryRecord, executable_type: "stellar_asset", instance: null, code: null }, CONTRACT);
  assert.equal(sparse?.instanceLiveUntil, null);
  assert.equal(sparse?.code, null);
});

test("foreign, inconsistent or out-of-range expiry evidence is rejected before use", () => {
  for (const fields of [
    { contract_id: "another-contract" }, { network: "testnet" }, { definition_version: "2" },
    { snapshot: { ...expiryRecord.snapshot, id: "65740997" } },
    { snapshot: { ...expiryRecord.snapshot, through_ledger: "65740997" } },
    { snapshot: { ...expiryRecord.snapshot, closed_at: "2026-11-29T22:24:48.00000001Z" } },
    { coverage: { ...expiryRecord.coverage, through_ledger: "65740997" } },
    { coverage: { ...expiryRecord.coverage, tracked_entries_count: "18446744073709551616" } },
    { instance: { live_until_ledger: "4294967296" } },
    { executable_type: "stellar_asset" },
    { code: { ...expiryRecord.code, wasm_hash: "unknown" } },
  ]) assert.equal(parseContractExpirySnapshot({ ...expiryRecord, ...fields }, CONTRACT), null);
});

test("code lifetime requires the requested contract and its active WASM hash", () => {
  const contract = { contract_id: "C-fixture", wasm_hash: "ab".repeat(32) };
  const code = { ...contract, executable_type: "wasm", live_until_ledger: "2500" };
  assert.equal(contractCodeLiveUntil(contract, code), 2500);
  assert.equal(contractCodeLiveUntil(contract, { ...code, live_until_ledger: 0xffffffff }), 0xffffffff);
  for (const record of [
    undefined,
    null,
    "wasm",
    [],
    { ...code, contract_id: "C-other" },
    { ...code, wasm_hash: "cd".repeat(32) },
    { ...code, wasm_hash: undefined },
    { ...code, executable_type: "stellar_asset" },
    { ...code, live_until_ledger: undefined },
    { ...code, live_until_ledger: 0 },
    { ...code, live_until_ledger: "100.5" },
    { ...code, live_until_ledger: "4294967296" },
  ]) assert.equal(contractCodeLiveUntil(contract, record), null);
  assert.equal(contractCodeLiveUntil({ ...contract, wasm_hash: undefined }, code), null);
  assert.equal(contractCodeLiveUntil({ ...contract, wasm_hash: "invalid" }, { ...code, wasm_hash: "invalid" }), null);
});

test("no latest ledger, no timeline", () => {
  for (const head of [undefined, null, 0, -5]) assert.equal(expiryTimeline({ head, instanceLiveUntil: 2000 }), null);
});

test("instance, code and entries are ordered by when they expire", () => {
  const timeline = expiryTimeline({
    head: HEAD,
    instanceLiveUntil: 3000,
    codeLiveUntil: "2500",
    entries: [entry("p1", "persistent", 4000, ["Balance", "GABC"]), entry("t1", "temporary", 1200, "Nonce")],
  })!;
  assert.deepEqual(timeline.items.map((item) => [item.id, item.kind, item.remaining]), [["t1", "temporary", 200], ["code", "code", 1500], ["instance", "instance", 2000], ["p1", "persistent", 3000]]);
  assert.equal(timeline.horizon, 4000);
  assert.equal(timeline.live.length, 4);
  assert.deepEqual(timeline.expired, []);
  assert.equal(timeline.items[3].label, "Balance · GABC");
});

test("instance storage shares the instance's lifetime: counted there, not listed", () => {
  const timeline = expiryTimeline({ head: HEAD, instanceLiveUntil: 3000, entries: [entry("i1", "instance", 3000), entry("i2", "instance", 3000), entry("p1", "persistent", 5000)] })!;
  assert.deepEqual(timeline.items.map((item) => item.id), ["instance", "p1"]);
  assert.equal(timeline.items[0].entries, 2);
  assert.deepEqual(timeline.classes, { instance: 2, persistent: 1, temporary: 0, other: 0 });
});

test("an entry lives through its last ledger and has expired after it", () => {
  const timeline = expiryTimeline({ head: HEAD, entries: [entry("last", "persistent", 1000), entry("gone", "temporary", 999), entry("old", "persistent", 10)] })!;
  assert.deepEqual(timeline.live.map((item) => [item.id, item.remaining]), [["last", 0]]);
  assert.deepEqual(timeline.expired.map((item) => [item.id, item.remaining]), [["old", -990], ["gone", -1]]);
  assert.equal(timeline.horizon, 1000);
});

test("nothing live leaves the horizon at the latest ledger", () => {
  const timeline = expiryTimeline({ head: HEAD, instanceLiveUntil: 900 })!;
  assert.equal(timeline.horizon, HEAD);
  assert.equal(timeline.live.length, 0);
  assert.equal(timeline.expired.length, 1);
});

test("entries without a lifetime or with an unknown class are counted as unknown, never placed", () => {
  const timeline = expiryTimeline({ head: HEAD, entries: [entry("a", "persistent"), entry("b", undefined, 2000), entry("c", "weird", 2000), entry("d", "temporary", 0)] })!;
  assert.deepEqual(timeline.items, []);
  assert.equal(timeline.unknown, 4);
  assert.deepEqual(timeline.classes, { instance: 0, persistent: 1, temporary: 1, other: 2 });
});

test("a repeated entry is counted once and an entry without an id still counts", () => {
  const timeline = expiryTimeline({ head: HEAD, entries: [entry("p", "persistent", 2000), entry("p", "persistent", 2000), { key: "x", val: 1, durability: "temporary", live_until_ledger: 1500 }] })!;
  assert.deepEqual(timeline.items.map((item) => item.kind), ["temporary", "persistent"]);
  assert.equal(timeline.classes.persistent, 1);
});

test("an empty contract has an empty timeline", () => {
  const timeline = expiryTimeline({ head: HEAD, entries: [] })!;
  assert.deepEqual([timeline.items.length, timeline.horizon, timeline.unknown], [0, HEAD, 0]);
});

test("ledgers read as approximate time at the target close interval", () => {
  assert.equal(ledgersAsTime(3_110_400), "≈ 180 days");
  assert.equal(ledgersAsTime(17_280 * 2), "≈ 2 days");
  assert.equal(ledgersAsTime(3600), "≈ 5 hours");
  assert.equal(ledgersAsTime(120), "≈ 10 minutes");
  assert.equal(ledgersAsTime(1), "≈ 1 minute");
  assert.equal(ledgersAsTime(-4), "≈ 1 minute");
});

test("a storage key reads as one short line", () => {
  assert.equal(storageKeyLabel("Admin"), "Admin");
  assert.equal(storageKeyLabel(["Balance", "GABC", 7]), "Balance · GABC · 7");
  assert.equal(storageKeyLabel({ vec: [{ symbol: "Pool" }] }), '{"vec":[{"symbol":"Pool"}]}');
  assert.equal(storageKeyLabel("x".repeat(80), 10), "xxxxxxxxx…");
  assert.equal(storageKeyLabel("a\u0000‮b"), "a  b");
  assert.equal(storageKeyLabel(""), "Entry");
  assert.equal(storageKeyLabel(undefined), "Entry");
});

test("the instance's own ledger entry is the instance on the timeline, not a second row", () => {
  const listed = expiryTimeline({ head: HEAD, instanceLiveUntil: 3000, entries: [entry("self", "persistent", 3000, "LedgerKeyContractInstance"), entry("p", "persistent", 4000)] })!;
  assert.deepEqual(listed.items.map((item) => item.id), ["instance", "p"]);
  // The class split still reports what the source reported.
  assert.equal(listed.classes.persistent, 2);
  // Without a lifetime on the contract record, the entry's own lifetime is the instance's.
  const fallback = expiryTimeline({ head: HEAD, entries: [entry("self", "persistent", 2500, "LedgerKeyContractInstance")] })!;
  assert.deepEqual(fallback.items.map((item) => [item.id, item.liveUntil]), [["instance", 2500]]);
});

test("axis marks are round steps of time that leave room for the end label", () => {
  // 180 days: a mark every 60 days would put one at the very end; 30-day marks would be too many.
  assert.deepEqual(expiryTicks(3_110_400), [{ ledgers: 1_036_800, label: "60 d" }, { ledgers: 2_073_600, label: "120 d" }]);
  // 100 days at 30-day steps.
  assert.deepEqual(expiryTicks(1_728_000).map((tick) => tick.label), ["30 d", "60 d", "90 d"]);
  // Five hours.
  assert.deepEqual(expiryTicks(3600).map((tick) => tick.label), ["1 h", "2 h", "3 h", "4 h"]);
  // Twenty-five minutes.
  assert.deepEqual(expiryTicks(300).map((tick) => tick.label), ["10 min", "20 min"]);
  assert.deepEqual(expiryTicks(0), []);
  assert.deepEqual(expiryTicks(-10), []);
  assert.deepEqual(expiryTicks(60), []);
  assert.ok(expiryTicks(50_000_000).length <= 4 || expiryTicks(50_000_000).length === 0);
});

// Storage classes: an entry page that was not read counts nothing.
const noClasses = { instance: 0, persistent: 0, temporary: 0, other: 0 };

test("a read entry page gives its count and its class split", () => {
  const classes = { instance: 2, persistent: 13, temporary: 1, other: 0 };
  assert.deepEqual(storageClassReading({ read: true, loading: false, loaded: 16, total: 16, classes }), { figure: 16, split: "classes" });
  // Without a reported total the entries actually read are the count.
  assert.deepEqual(storageClassReading({ read: true, loading: false, loaded: 16, total: null, classes }), { figure: 16, split: "classes" });
  // A first page of a larger contract keeps the source's total as the figure.
  assert.deepEqual(storageClassReading({ read: true, loading: false, loaded: 200, total: 4321, classes: { ...classes, persistent: 197 } }), { figure: 4321, split: "classes" });
  // A background refresh, or a refresh that failed, keeps the last read on screen.
  assert.deepEqual(storageClassReading({ read: true, loading: true, loaded: 16, total: 16, classes }), { figure: 16, split: "classes" });
});

test("zero storage entries is a reading only when the page was read", () => {
  assert.deepEqual(storageClassReading({ read: true, loading: false, loaded: 0, total: 0, classes: noClasses }), { figure: 0, split: "empty" });
  assert.deepEqual(storageClassReading({ read: true, loading: false, loaded: 0, total: null, classes: noClasses }), { figure: 0, split: "empty" });
});

test("a failed first read is unavailable, not zero entries", () => {
  // The timeline still exists from the latest ledger, with every class at zero.
  assert.deepEqual(storageClassReading({ read: false, loading: false, loaded: 0, total: null, classes: noClasses }), { figure: null, split: "unavailable" });
  assert.deepEqual(storageClassReading({ read: false, loading: false, loaded: 0, total: null, classes: null }), { figure: null, split: "unavailable" });
  // The contract's own record can still report how many entries it has; their classes stay unknown.
  assert.deepEqual(storageClassReading({ read: false, loading: false, loaded: 0, total: 16, classes: noClasses }), { figure: 16, split: "unavailable" });
});

test("a page still on its way is loading, not zero entries", () => {
  assert.deepEqual(storageClassReading({ read: false, loading: true, loaded: 0, total: null, classes: noClasses }), { figure: null, split: "loading" });
  assert.deepEqual(storageClassReading({ read: false, loading: true, loaded: 0, total: 16, classes: undefined }), { figure: 16, split: "loading" });
  // Read, but the latest ledger that classifies the entries has not arrived.
  assert.deepEqual(storageClassReading({ read: true, loading: false, loaded: 16, total: 16, classes: null }), { figure: 16, split: "loading" });
});

test("the reported entry total is the page's own, else the record's, and never smaller than what was read", () => {
  assert.equal(storageEntryTotal({ page: 4321, summary: { storage_entries_count: 16, state_observed: true }, loaded: 200 }), 4321);
  assert.equal(storageEntryTotal({ page: 0, summary: { storage_entries_count: 16 }, loaded: 0 }), 0);
  assert.equal(storageEntryTotal({ summary: { storage_entries_count: 16, state_observed: true }, loaded: 0 }), 16);
  assert.equal(storageEntryTotal({ summary: { storage_entries_count: 16 }, loaded: 16 }), 16);
  // A stale total below the rows on screen is not a total.
  assert.equal(storageEntryTotal({ page: 10, summary: null, loaded: 12 }), null);
  for (const page of ["16", 1.5, -1, Number.NaN]) assert.equal(storageEntryTotal({ page, loaded: 0 }), null);
  assert.equal(storageEntryTotal({ loaded: 0 }), null);
});

test("a record of an instance Orion has not observed does not count its entries", () => {
  assert.equal(storageEntryTotal({ summary: { storage_entries_count: 0, state_observed: false }, loaded: 0 }), null);
  assert.equal(storageEntryTotal({ summary: { storage_entries_count: 5, state_observed: false }, loaded: 0 }), null);
  // Legacy records carry no observation flag and keep their count.
  assert.equal(storageEntryTotal({ summary: { storage_entries_count: 0 }, loaded: 0 }), 0);
  // The entry page's own total still stands.
  assert.equal(storageEntryTotal({ page: 3, summary: { storage_entries_count: 0, state_observed: false }, loaded: 3 }), 3);
});
