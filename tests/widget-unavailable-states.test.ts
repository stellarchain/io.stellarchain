// What a widget prints when its reading is unavailable, bounded or no longer
// current. The decisions are tested with their lib functions; these check the
// wording a reader sees, so that a zero or a "current" figure is never implied.
import assert from "node:assert/strict";
import { test } from "node:test";
import { createElement, type ComponentProps, type FunctionComponent } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { ContractExpiry } from "../src/hooks/use-contract-expiry";
import { activityOverviewModel } from "../src/lib/activity-overview";
import { parseRange } from "../src/lib/analytics-model";
import type { ContractFunction } from "../src/lib/contract-detail";
import { expiryTimeline } from "../src/lib/contract-expiry";
import { feeStatsAsOf } from "../src/lib/fee-market";
import { ContractInterfaceWidget } from "../src/widgets/stellar/contract-interface";
import { ContractStorageClassesWidget } from "../src/widgets/stellar/contract-storage-classes";
import { LedgerFeesWidget, type LedgerFeeStats } from "../src/widgets/stellar/ledger-fees";
import { RecordsOutcomesWidget } from "../src/widgets/stellar/records-outcomes";

const render = <P extends object>(widget: FunctionComponent<P>, props: P) => renderToStaticMarkup(createElement(widget, props));
const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");

test("the ledger fees widget shows a kept reading with the time it was read", () => {
  const charged = { min: "100", mode: "100", p10: "100", p20: "100", p30: "100", p40: "100", p50: "100", p60: "100", p70: "100", p80: "100", p90: "5056", p95: "8610", p99: "20011", max: "747340" };
  const fees: LedgerFeeStats = { last_ledger: "65704117", fee_charged: charged };
  const read = Date.UTC(2026, 11, 7, 14, 30, 47);
  const current = render(LedgerFeesWidget, { fees, capacity: 45, asOf: feeStatsAsOf({ readAt: read, failed: false, now: read + 30_000 }) });
  assert.match(current, />through #65,704,117</);
  assert.match(current, /aria-valuetext="45\.0% averaged over the last 5 ledgers"/);
  assert.doesNotMatch(current, /As of/);
  // The refresh failed: the same figures stay, dated, and no longer claim the latest ledgers.
  const kept = render(LedgerFeesWidget, { fees, capacity: 45, asOf: feeStatsAsOf({ readAt: read, failed: true, now: read + 30_000 }) });
  assert.match(kept, />As of 14:30:47 UTC</);
  assert.match(kept, /aria-valuetext="45\.0% averaged over 5 ledgers, as of 14:30:47 UTC"/);
  assert.match(kept, /title="The latest refresh of the fee statistics failed\. Last read 2026-12-07 14:30:47 UTC\."/);
  assert.doesNotMatch(kept, /through #|the last 5 ledgers"/);
});

test("the interface widget never counts functions the source did not provide", () => {
  const fn = (name: string): ContractFunction => ({ name, args: [{ name: "to", type: "address" }], return_type: "u32" });
  const id = "CDL74RF5BLYR2YBLCCI7F5FB6TPSCLKEJUBSD2RSVWZ4YHF3VMFAIGWA";
  const wasm = text(render(ContractInterfaceWidget, { id, functions: [], asset: false }));
  assert.match(wasm, /Interface Not provided by the source /);
  const asset = text(render(ContractInterfaceWidget, { id, functions: [], asset: true }));
  assert.match(asset, /Interface Built-in token interface /);
  for (const shown of [wasm, asset]) assert.doesNotMatch(shown, /\b0 exposed|\b0 functions/);
  assert.match(text(render(ContractInterfaceWidget, { id, functions: [fn("plant"), fn("work")], asset: false })), /Interface 2 exposed functions /);
});

test("the storage classes widget says unavailable after a failed first read, and zero only for a page it read", () => {
  // Only the fields the widget reads; the rest of the hook's result is about the code and instance lifetimes.
  const expiry = (fields: Partial<ContractExpiry>) => ({ timeline: null, loading: false, error: undefined, read: false, loaded: 0, total: null, partial: false, ...fields }) as ContractExpiry;
  const widget = (fields: Partial<ContractExpiry>) => text(render(ContractStorageClassesWidget, { expiry: expiry(fields) }));
  const failed = widget({ error: "Service unavailable" });
  assert.match(failed, /— storage entries Storage entries are unavailable Class split unavailable/);
  const loading = widget({ loading: true });
  assert.match(loading, /Loading storage entries…/);
  for (const shown of [failed, loading]) assert.doesNotMatch(shown, /No storage entries reported/);
  // A page that was read and holds nothing is a reading of none.
  const empty = widget({ read: true, total: 0, timeline: expiryTimeline({ head: 65872480, entries: [] }) });
  assert.match(empty, /No storage entries reported/);
  assert.doesNotMatch(empty, /unavailable/);
  // A failed refresh keeps the page that was read, and says so.
  const stale = widget({ read: true, total: 0, error: "Service unavailable", timeline: expiryTimeline({ head: 65872480, entries: [] }) });
  assert.match(stale, /Refresh failed · last read shown/);
  assert.doesNotMatch(stale, /Storage entries are unavailable/);
});

test("the failed share widget prints the peak a day measured, not the axis floor", () => {
  const range = parseRange(new URLSearchParams("range=custom&from=2026-11-01&to=2026-11-03&granularity=1d"), "2026-11-20");
  const unread = activityOverviewModel(undefined, range, "transactions");
  const counted = (days: [total: number, failed: number][]): ComponentProps<typeof RecordsOutcomesWidget>["model"] => ({
    ...unread,
    points: unread.points.map((point, at) => (days[at] ? { ...point, exact: String(days[at][0]), value: days[at][0], failedExact: String(days[at][1]), failed: days[at][1] } : point)),
  });
  // 1.2% and 3.4% failed, then a day without a complete observation: the axis ends at 10%, the peak is 3.4%.
  const quiet = text(render(RecordsOutcomesWidget, { model: counted([[1000, 12], [1000, 34]]), failed: "46", total: "2000", loading: false, long: false }));
  assert.match(quiet, /peak 3\.4% · dashed line is the period/);
  assert.doesNotMatch(quiet, /peak 10\.0%/);
  assert.match(text(render(RecordsOutcomesWidget, { model: counted([[1000, 525], [1000, 120]]), failed: "645", total: "2000", loading: false, long: false })), /peak 52\.5% · dashed line is the period/);
  const none = text(render(RecordsOutcomesWidget, { model: unread, failed: null, total: null, loading: false, long: false }));
  assert.match(none, /no complete day/);
  assert.doesNotMatch(none, /peak/);
});
