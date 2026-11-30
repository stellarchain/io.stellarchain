import assert from "node:assert/strict";
import { test } from "node:test";
import { ORION_ORIGIN } from "../src/lib/orion-origin.mjs";
import { appendWatchChanges, parseWatchChangePage, readWatchChangeRequest, watchChangeEvidence, watchChangePath, watchChangeScope } from "../src/lib/watch-changes";
import { createOrionRelay } from "../src/lib/orion-relay";
import { ORION_EPOCH_HEADER } from "../src/lib/network-epoch";
import { watchCursor, watchedContract, watchFirst, watchPage, watchRecord, watchThrough } from "./fixtures/watch-changes";

const scope = watchChangeScope(watchedContract, String(watchFirst), String(watchThrough))!;
const request = (cursor?: string) => readWatchChangeRequest(new URL(watchChangePath(scope, cursor), ORION_ORIGIN))!;

test("admits one exact contract and an inclusive bounded ledger interval only", () => {
  assert.equal(scope.first, 101);
  assert.equal(new URL(watchChangePath(scope), ORION_ORIGIN).searchParams.get("since_ledger"), "100");
  assert.deepEqual(request().scope, scope);
  assert.equal(watchChangeScope(watchedContract.toLowerCase(), "101", "120"), null);
  for (const [first, through] of [["0101", "120"], ["120", "101"], ["1", "4097"]])
    assert.equal(watchChangeScope(watchedContract, first, through), null);
  for (const suffix of ["&limit=20", "&fields=network", "&cursor=malformed", "&since_ledger=100"])
    assert.equal(readWatchChangeRequest(new URL(watchChangePath(scope) + suffix, ORION_ORIGIN)), null);
});

test("keeps legacy coverage claims unverified and distinguishes explicit gaps from no dataset", () => {
  const empty = parseWatchChangePage(watchPage(), request());
  assert.equal(empty.status, "unverified");
  assert.deepEqual(empty.gaps, []);
  assert.equal(watchChangeEvidence(empty).state, "partial");
  const reported = parseWatchChangePage(watchPage({ records: [watchRecord(105)] }), request());
  assert.equal(reported.records.length, 1);
  assert.equal(watchChangeEvidence(reported).state, "partial");
  const partial = watchPage({ status: "unindexed", validThrough: 116, gaps: [{ from_ledger: 117, to_ledger: 120 }] });
  assert.equal(parseWatchChangePage(partial, request()).status, "partial");
  assert.equal(parseWatchChangePage(watchPage({ status: "unindexed", minimum: 0, validThrough: 0,
    gaps: [{ from_ledger: 101, to_ledger: 120 }] }), request()).status, "unindexed");
  assert.throws(() => parseWatchChangePage({ ...partial, coverage: { ...partial.coverage, complete: true } }, request()));
  assert.throws(() => parseWatchChangePage(watchPage({ status: "unindexed", validThrough: 116,
    gaps: [{ from_ledger: 119, to_ledger: 120 }] }), request()));
});

test("keeps A-to-B-to-A in cursor order, only accepts increasing tuples, and separates fetch links from provider claims", () => {
  const events = Array.from({ length: 19 }, (_, offset) => watchRecord(101 + offset)).concat(watchRecord(120));
  const last = events.at(-1)!;
  const cursor = watchCursor(last);
  const first = watchPage({ records: events, count: 21, cursor, nextHref: new URL(watchChangePath(scope, cursor), ORION_ORIGIN).href });
  const next = watchPage({ records: [watchRecord(120, 1)], count: 21 });
  const page = parseWatchChangePage(first, request());
  assert.equal(page.records.at(-1)?.after, "b".repeat(64));
  assert.equal(page.records.at(-1)?.transactionHash, "c".repeat(64));
  const complete = appendWatchChanges(page, parseWatchChangePage(next, request(cursor)));
  assert.equal(complete.records.length, 21);
  assert.equal(complete.records.at(-1)?.after, "a".repeat(64));
  assert.equal(complete.next, null);
  assert.throws(() => parseWatchChangePage(watchPage({ records: [last], count: 21 }), request(cursor)));
  assert.throws(() => appendWatchChanges(page, parseWatchChangePage({ ...next, entity_coverage: [{ ...next.entity_coverage[0], matched_events: 22 }] }, request(cursor))));
  assert.throws(() => parseWatchChangePage({ ...first, _links: { next: { href: "https://untrusted.invalid/watch/changes" } } }, request()));
  assert.throws(() => parseWatchChangePage({ ...next, network: "testnet" }, request(cursor)));
  assert.equal(readWatchChangeRequest(new URL(watchChangePath(scope, watchCursor(last, { tl: 121 })), ORION_ORIGIN)), null);
  assert.equal(readWatchChangeRequest(new URL(watchChangePath(scope, watchCursor(last, { eh: "0".repeat(16) })), ORION_ORIGIN)), null);
  assert.throws(() => parseWatchChangePage(watchPage({ records: [{ ...last, after: "d".repeat(64) }] }), request()));
});

test("the relay admits the narrow read and rejects a forged, unsupported or streaming result before upstream dispatch", async () => {
  let calls = 0;
  const relay = createOrionRelay(async () => Response.json(++calls === 1 ? { ...watchPage(), since_ledger: 99 } : watchPage()));
  const path = (suffix = "", accept?: string) => new Request("http://localhost/api/horizon" + watchChangePath(scope) + suffix,
    { headers: accept ? { accept } : undefined });
  assert.equal((await relay(path("&unrestricted=1"), ["watch", "changes"])).status, 400);
  assert.equal((await relay(path("", "text/event-stream"), ["watch", "changes"])).status, 400);
  assert.equal((await relay(path(), ["watch", "different"])).status, 400);
  assert.equal(calls, 0);
  assert.equal((await relay(path(), ["watch", "changes"])).status, 502);
  assert.equal((await relay(path(), ["watch", "changes"])).status, 200);
  const replay = await relay(path(), ["watch", "changes"]);
  assert.equal(replay.headers.get("cache-control"), "no-store");
  assert.equal(calls, 3);
});

test("sandbox replay requires and emits the retained history identity without forwarding it to Orion", async () => {
  const signal = new AbortController().signal;
  const token = `10.${"a".repeat(64)}`;
  let calls = 0;
  const relay = createOrionRelay(async (_input, init) => {
    calls++;
    assert.equal(new Headers(init?.headers).has(ORION_EPOCH_HEADER), false);
    return Response.json(watchPage());
  }, undefined, undefined, async () => ({ token, signal }));
  const url = "http://localhost/api/horizon" + watchChangePath(scope);
  assert.equal((await relay(new Request(url), ["watch", "changes"])).status, 409);
  assert.equal(calls, 0);
  const response = await relay(new Request(url, { headers: { [ORION_EPOCH_HEADER]: token } }), ["watch", "changes"]);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get(ORION_EPOCH_HEADER), token);
  assert.equal(calls, 1);
});
