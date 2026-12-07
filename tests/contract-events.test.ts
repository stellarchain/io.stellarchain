import { test } from "node:test";
import assert from "node:assert/strict";
import { contractEventSummary, eventsCoverWholeHistory } from "../src/lib/contract-events";

// Orion keeps contract events for a recent ledger window. Recorded 2026-12-07 from
// /contracts/CDL74…/events: the contract's summary counted 9,997 events while this
// list's total_count was 64, with this coverage.
const retained = { complete: false, reason: "recent_event_retention_cap", retained_from_ledger: 65872453, retained_through_ledger: 65872480, source: "soroban_event_window" };

test("a count from Orion's retained window is named as retained, with the ledgers it spans", () => {
  assert.equal(contractEventSummary({ loaded: 50, total: 64, filtered: false, coverage: retained }),
    "50 of 64 retained events · ledgers 65,872,453–65,872,480 · newest first");
  assert.equal(contractEventSummary({ loaded: 2, total: 64, filtered: false, coverage: { ...retained, retained_through_ledger: 65872453 } }),
    "2 of 64 retained events · ledger 65,872,453 · newest first");
  assert.equal(contractEventSummary({ loaded: 12, total: 20, filtered: true, coverage: retained }),
    "12 of 20 matching retained events · ledgers 65,872,453–65,872,480 · newest first");
});

test("only a page that reports complete coverage may count the contract's events as a total", () => {
  assert.equal(eventsCoverWholeHistory({ complete: true }), true);
  assert.equal(contractEventSummary({ loaded: 50, total: 9997, filtered: false, coverage: { complete: true } }), "50 of 9,997 events · newest first");
  assert.equal(contractEventSummary({ loaded: 3, total: 3, filtered: true, coverage: { complete: true } }), "3 of 3 matching events · newest first");
  for (const coverage of [undefined, null, {}, { complete: false }, retained]) assert.equal(eventsCoverWholeHistory(coverage), false);
});

test("a page without a coverage statement is not presumed complete", () => {
  for (const coverage of [undefined, null, {}])
    assert.equal(contractEventSummary({ loaded: 50, total: 64, filtered: false, coverage }), "50 of 64 retained events · newest first");
});

test("an unusable ledger window is left out rather than printed", () => {
  for (const window of [
    { retained_from_ledger: 0, retained_through_ledger: 65872480 },
    { retained_from_ledger: 65872481, retained_through_ledger: 65872480 },
    { retained_from_ledger: 65872453 },
    { retained_from_ledger: 1.5, retained_through_ledger: 3 },
  ]) assert.equal(contractEventSummary({ loaded: 1, total: 4, filtered: false, coverage: { complete: false, ...window } }), "1 of 4 retained events · newest first");
});

test("rows without a usable reported count are only called loaded", () => {
  assert.equal(contractEventSummary({ loaded: 50, filtered: false, coverage: retained }), "50 loaded events · newest first");
  assert.equal(contractEventSummary({ loaded: 50, total: null, filtered: true }), "50 loaded matching events · newest first");
  // The live head can report fewer events than the pages already loaded once older rows leave the window.
  assert.equal(contractEventSummary({ loaded: 250, total: 64, filtered: false, coverage: retained }), "250 loaded events · newest first");
  for (const total of [Number.NaN, 1.5, -1]) assert.equal(contractEventSummary({ loaded: 0, total, filtered: false, coverage: { complete: true } }), "0 loaded events · newest first");
});
