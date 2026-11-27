import { test } from "node:test";
import assert from "node:assert/strict";
import { createPersonalSnapshotReader, EMPTY_PERSONAL, parsePersonal, safeLocalUrl } from "../src/lib/investigations";
import { groupObservations } from "../src/lib/analytics-model";
import { toTransaction } from "../src/lib/stellar";
import type { Transaction } from "../src/lib/stellar-model";
test("personal snapshot readers reuse unchanged data and replace it when the stored value changes", () => {
  const read = createPersonalSnapshotReader();
  const first = JSON.stringify({ labels: { "ledger:1": "First" } });
  const second = JSON.stringify({ labels: { "ledger:1": "Second" } });
  const state = read(first);
  assert.equal(read(first), state);
  const updated = read(second);
  assert.notEqual(updated, state);
  assert.equal(updated.labels["ledger:1"], "Second");
  assert.equal(read(second), updated);
});
test("personal snapshot readers isolate caches and recover from corrupt or empty storage", () => {
  const first = createPersonalSnapshotReader(), second = createPersonalSnapshotReader();
  const json = JSON.stringify({ labels: { "ledger:1": "Private" } });
  assert.equal(first(""), EMPTY_PERSONAL);
  assert.notEqual(first(json), second(json));
  assert.equal(first("bad JSON"), EMPTY_PERSONAL);
  assert.equal(first(""), EMPTY_PERSONAL);
  assert.equal(first(json).labels["ledger:1"], "Private");
});
test("saved views accept only local routes and discard corrupted records", () => {
  for (const url of [
    "https://attacker.invalid",
    "//attacker.invalid",
    "/\\attacker.invalid",
    "/ok\nredirect",
  ])
    assert.equal(safeLocalUrl(url), false);
  const state = parsePersonal(
    JSON.stringify({
      views: [
        { id: "a", name: "View", url: "/analytics?range=7d" },
        { id: "b", name: "Bad", url: "//bad" },
        null,
      ],
      entities: [null],
      recent: [null],
      labels: { ok: "My label", bad: 7 },
    }),
  );
  assert.equal(state.views.length, 1);
  assert.deepEqual(state.entities, []);
  assert.deepEqual(state.labels, { ok: "My label" });
});
test("saved views reject control characters that can normalize into external URLs", () => {
  const url = "/\t/outside.invalid";
  assert.equal(new URL(url, "https://explorer.invalid").origin, "https://outside.invalid");
  for (const value of [url, "/analytics?query=\u0000", "/analytics\u007f"])
    assert.equal(safeLocalUrl(value), false);
  assert.deepEqual(parsePersonal(JSON.stringify({ views: [{ id: "unsafe", name: "Unsafe view", url }] })).views, []);
});
test("grouped charts retain missing data instead of manufacturing a complete subtotal", () => {
  const [bucket] = groupObservations(
    [
      { date: "2026-10-26", value: 10, previous: 8 },
      { date: "2026-10-27", value: null, previous: 8 },
    ],
    "1w",
    "sum",
  );
  assert.equal(bucket.value, null);
  assert.equal(bucket.previous, 16);
});
test("REST transaction adapters retain ledger identity instead of requiring SDK method metadata", () => {
  const raw = {
    id: "hash",
    hash: "hash",
    ledger: 65286180,
    fee_charged: "200",
    operation_count: 1,
    source_account: "GSource",
    created_at: "2026-11-03T00:00:00Z",
    paging_token: "1",
    successful: true,
  } satisfies Transaction;
  assert.equal(toTransaction(raw).ledger, 65286180);
});
