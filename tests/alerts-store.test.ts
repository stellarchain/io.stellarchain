import { test } from "node:test";
import assert from "node:assert/strict";
import type { AlertDelivery, AlertRule, AlertsStatus } from "../src/lib/alerts-client";
import { alertChannel, alertsLists, createAlertsStore, deliveriesNote, rulesCount, rulesEmptyNote } from "../src/lib/alerts-store";

const live: AlertsStatus = { configured: true, reachable: true, status: "ok", channels: { webhook: true, email: false } };
const offline: AlertsStatus = { configured: true, reachable: false, status: "unreachable", channels: { webhook: false, email: false } };
const unconfigured: AlertsStatus = { configured: false, reachable: true, status: "ok", channels: { webhook: true, email: true } };
const rule = (id: string, enabled = true): AlertRule => ({ id, name: id, entities: ["GA"], kinds: [], channel: "webhook", destination: "https://hooks.example.test/x", enabled });
const delivery = (id: string): AlertDelivery => ({ id, rule_id: "rule_1", status: "delivered" });
const NO_DELIVERIES = "No deliveries recorded yet — create and evaluate a webhook rule.";

/** Reads whose answers the test settles by hand, in whatever order it chooses. */
function manualReads() {
  const calls = { status: [] as PromiseWithResolvers<AlertsStatus>[], rules: [] as PromiseWithResolvers<{ rules: AlertRule[] }>[], deliveries: [] as PromiseWithResolvers<{ deliveries: AlertDelivery[] }>[] };
  const next = <T,>(list: PromiseWithResolvers<T>[]) => {
    const gate = Promise.withResolvers<T>();
    list.push(gate);
    return gate.promise;
  };
  return { calls, reads: { status: () => next(calls.status), rules: () => next(calls.rules), deliveries: () => next(calls.deliveries) } };
}
const settle = () => new Promise(done => setImmediate(done));
const fixedReads = (status: AlertsStatus, rules: AlertRule[], deliveries: AlertDelivery[]) => ({
  status: async () => status, rules: async () => ({ rules }), deliveries: async () => ({ deliveries }),
});

test("a completed read holds the status, the rules and the deliveries", async () => {
  const store = createAlertsStore(fixedReads(live, [rule("a"), rule("b", false)], [delivery("d1")]));
  assert.deepEqual([store.getState().loading, store.getState().listsRead, store.getState().status], [true, false, null]);
  await store.refresh();
  const state = store.getState();
  assert.deepEqual([state.loading, state.listsRead, state.error, state.status], [false, true, null, live]);
  assert.deepEqual(state.rules.map(item => item.id), ["a", "b"]);
  assert.deepEqual(state.deliveries.map(item => item.id), ["d1"]);
  assert.deepEqual(rulesCount(state), { figure: 2, note: "rules · 1 active" });
  assert.equal(deliveriesNote({ ...state, deliveries: state.deliveries.length }), null);
});

test("a read that returns empty lists is the only state that says there is nothing", async () => {
  const store = createAlertsStore(fixedReads(live, [], []));
  await store.refresh();
  const state = store.getState();
  assert.equal(alertsLists(state), "read");
  assert.deepEqual(rulesCount(state), { figure: 0, note: "rules · 0 active" });
  assert.equal(deliveriesNote({ ...state, deliveries: 0 }), NO_DELIVERIES);
  assert.equal(rulesEmptyNote(state).title, "No webhook rules saved in this browser yet.");
  assert.deepEqual(rulesCount({ listsRead: true, rules: [rule("only")] }), { figure: 1, note: "rule · 1 active" });
});

test("an engine that is offline or unconfigured is not asked for its lists, which stay unread", async () => {
  for (const [status, note] of [[offline, "Engine offline · deliveries were not read"], [unconfigured, "Alerts not configured · deliveries were not read"]] as const) {
    let listReads = 0;
    const store = createAlertsStore({
      status: async () => status,
      rules: async () => { listReads++; return { rules: [] }; },
      deliveries: async () => { listReads++; return { deliveries: [] }; },
    });
    await store.refresh();
    const state = store.getState();
    assert.equal(listReads, 0);
    assert.deepEqual([state.loading, state.listsRead, state.error, state.status], [false, false, null, status]);
    assert.equal(alertsLists(state), "offline");
    assert.deepEqual(rulesCount(state), { figure: null, note: "rules not read" });
    assert.equal(deliveriesNote({ ...state, deliveries: 0 }), note);
    assert.equal(rulesEmptyNote(state).title, "Alerts engine is unavailable for rule creation.");
  }
});

test("a failed status read leaves everything unknown: no zero rules, no 'no deliveries', no channel claim", async () => {
  const store = createAlertsStore({
    status: async () => { throw new Error("Alerts request failed (502)."); },
    rules: async () => ({ rules: [] }),
    deliveries: async () => ({ deliveries: [] }),
  });
  await store.refresh();
  const state = store.getState();
  assert.deepEqual([state.loading, state.listsRead, state.status, state.error], [false, false, null, "Alerts request failed (502)."]);
  assert.equal(alertsLists(state), "unknown");
  assert.deepEqual(rulesCount(state), { figure: null, note: "rules not read" });
  assert.equal(deliveriesNote({ ...state, deliveries: 0 }), "Deliveries could not be read.");
  assert.notEqual(deliveriesNote({ ...state, deliveries: 0 }), NO_DELIVERIES);
  assert.equal(rulesEmptyNote(state).title, "Alerts status could not be read.");
  assert.deepEqual([alertChannel(state.status, "webhook"), alertChannel(state.status, "email")], [{ label: "Unknown", live: false }, { label: "Unknown", live: false }]);
});

test("a list that fails after the status was read keeps the status and says the lists were not read", async () => {
  const store = createAlertsStore({
    status: async () => live,
    rules: async () => ({ rules: [rule("a")] }),
    deliveries: async () => { throw "socket closed"; },
  });
  await store.refresh();
  const state = store.getState();
  // The engine answered, so it is not reported as down; a thrown non-Error still gets a message.
  assert.deepEqual([state.loading, state.listsRead, state.status, state.error], [false, false, live, "Could not load alerts state."]);
  assert.deepEqual(state.rules, []);
  assert.equal(alertsLists(state), "failed");
  assert.equal(deliveriesNote({ ...state, deliveries: 0 }), "Deliveries could not be read.");
  assert.equal(rulesEmptyNote(state).title, "Saved rules could not be read.");
  assert.deepEqual(rulesCount(state), { figure: null, note: "rules not read" });
});

test("a later failed read keeps the last lists, flags the error and drops the status it could not confirm", async () => {
  let fail = false;
  const store = createAlertsStore({
    status: async () => { if (fail) throw new Error("Orion Alerts service is unreachable."); return live; },
    rules: async () => ({ rules: [rule("a")] }),
    deliveries: async () => ({ deliveries: [] }),
  });
  await store.refresh();
  fail = true;
  await store.refresh(true);
  const state = store.getState();
  assert.deepEqual([state.listsRead, state.status, state.error], [true, null, "Orion Alerts service is unreachable."]);
  assert.deepEqual(state.rules.map(item => item.id), ["a"]);
  // The empty delivery list is from the earlier read, and is worded as that.
  assert.equal(deliveriesNote({ ...state, deliveries: 0 }), "No deliveries at the last successful read.");
  assert.equal(rulesEmptyNote(state).title, "No rules at the last successful read.");
  fail = false;
  await store.refresh(true);
  assert.deepEqual([store.getState().status, store.getState().error], [live, null]);
});

test("of two overlapping refreshes the one started last wins, even when the older one resolves later", async () => {
  const { calls, reads } = manualReads();
  const store = createAlertsStore(reads);
  const older = store.refresh(true), newer = store.refresh(true);
  assert.equal(calls.status.length, 2);
  // The newer refresh completes first with the current lists.
  calls.status[1].resolve(live);
  await settle();
  calls.rules[0].resolve({ rules: [rule("after-change")] });
  calls.deliveries[0].resolve({ deliveries: [delivery("new")] });
  await newer;
  assert.deepEqual(store.getState().rules.map(item => item.id), ["after-change"]);
  // The older one then returns what it read before the change: it must not be written.
  calls.status[0].resolve(live);
  await settle();
  calls.rules[1].resolve({ rules: [rule("before-change")] });
  calls.deliveries[1].resolve({ deliveries: [] });
  await older;
  const state = store.getState();
  assert.deepEqual(state.rules.map(item => item.id), ["after-change"]);
  assert.deepEqual(state.deliveries.map(item => item.id), ["new"]);
  assert.deepEqual([state.loading, state.listsRead, state.error], [false, true, null]);
});

test("an older refresh that fails late cannot put an error over the newer result", async () => {
  const { calls, reads } = manualReads();
  const store = createAlertsStore(reads);
  const older = store.refresh(true), newer = store.refresh(true);
  calls.status[1].resolve(live);
  await settle();
  calls.rules[0].resolve({ rules: [rule("current")] });
  calls.deliveries[0].resolve({ deliveries: [] });
  await newer;
  calls.status[0].reject(new Error("Alerts request failed (500)."));
  await older;
  assert.deepEqual([store.getState().error, store.getState().status], [null, live]);
  assert.deepEqual(store.getState().rules.map(item => item.id), ["current"]);
});

test("an older refresh that finishes first is discarded, and the newer one's failure is what is reported", async () => {
  const { calls, reads } = manualReads();
  const store = createAlertsStore(reads);
  const older = store.refresh(true), newer = store.refresh(true);
  calls.status[0].resolve(offline);
  await older;
  // Still waiting on the newer read: the superseded "offline" answer is not shown.
  assert.deepEqual([store.getState().loading, store.getState().status], [true, null]);
  calls.status[1].reject(new Error("Alerts request failed (503)."));
  await newer;
  assert.deepEqual([store.getState().loading, store.getState().status, store.getState().error], [false, null, "Alerts request failed (503)."]);
});

test("an unforced refresh joins the one in flight instead of starting another", async () => {
  const { calls, reads } = manualReads();
  const store = createAlertsStore(reads);
  const first = store.refresh(), second = store.refresh();
  assert.equal(first, second);
  assert.equal(calls.status.length, 1);
  calls.status[0].resolve(offline);
  await first;
  // Once it has finished, the next refresh reads again.
  void store.refresh();
  assert.equal(calls.status.length, 2);
});

test("the first subscriber starts the read, later ones share it, and every applied change is heard", async () => {
  const { calls, reads } = manualReads();
  const store = createAlertsStore(reads);
  let heard = 0;
  const leave = store.subscribe(() => { heard++; });
  store.subscribe(() => {});
  assert.equal(calls.status.length, 1);
  calls.status[0].resolve(live);
  await settle();
  // Nothing is shown until the whole read is in: the status and the lists arrive as one change.
  assert.deepEqual([heard, store.getState().loading, store.getState().status], [0, true, null]);
  calls.rules[0].resolve({ rules: [] });
  calls.deliveries[0].resolve({ deliveries: [] });
  await settle();
  assert.deepEqual([heard, store.getState().loading, store.getState().status], [1, false, live]);
  store.setEvaluation({ rule_id: "a", status: "ok", events_evaluated: 1, deliveries_triggered: 0, deliveries_succeeded: 0, deliveries_failed: 0, deliveries_deduped: 0 });
  assert.equal(heard, 2);
  leave();
  store.setEvaluation({ rule_id: "a", status: "ok", events_evaluated: 3, deliveries_triggered: 1, deliveries_succeeded: 1, deliveries_failed: 0, deliveries_deduped: 0 });
  assert.equal(heard, 2);
  assert.equal(store.getState().lastEvaluation?.events_evaluated, 3);
});

test("a widget that mounts after a current read does not read again, and one that mounts after a failed read does", async () => {
  let statusReads = 0, fail = false;
  const store = createAlertsStore({
    status: async () => { statusReads++; if (fail) throw new Error("down"); return offline; },
    rules: async () => ({ rules: [] }),
    deliveries: async () => ({ deliveries: [] }),
  });
  store.subscribe(() => {})();
  await settle();
  assert.equal(statusReads, 1);
  store.subscribe(() => {})();
  await settle();
  assert.equal(statusReads, 1);
  fail = true;
  await store.refresh(true);
  assert.equal(statusReads, 2);
  store.subscribe(() => {})();
  await settle();
  assert.equal(statusReads, 3);
});

test("each channel says what the latest status read gave", () => {
  assert.deepEqual(alertChannel(live, "webhook"), { label: "Live", live: true });
  // A reachable engine without the email channel is the documented "SMTP not configured" state.
  assert.deepEqual(alertChannel(live, "email"), { label: "SMTP not configured", live: false });
  assert.deepEqual(alertChannel({ ...live, channels: { webhook: false, email: true } }, "webhook"), { label: "Unavailable", live: false });
  assert.deepEqual(alertChannel({ ...live, channels: { webhook: false, email: true } }, "email"), { label: "Live", live: true });
  // An unreachable engine reports no channel at all, which is not an SMTP setting.
  assert.deepEqual([alertChannel(offline, "webhook").label, alertChannel(offline, "email").label], ["Offline", "Offline"]);
  // Without credentials no channel is usable here, whatever the engine supports.
  assert.deepEqual([alertChannel(unconfigured, "webhook"), alertChannel(unconfigured, "email")], [{ label: "Unavailable", live: false }, { label: "Unavailable", live: false }]);
  assert.deepEqual(alertChannel(null, "email"), { label: "Unknown", live: false });
});

test("a reachable engine without the webhook channel cannot take rules, even with an empty list read", () => {
  const state = { status: { ...live, channels: { webhook: false, email: false } }, listsRead: true, error: null };
  assert.equal(rulesEmptyNote(state).title, "Alerts engine is unavailable for rule creation.");
});
