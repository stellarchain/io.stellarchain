import { test } from "node:test";
import assert from "node:assert/strict";
import { bridgeLiveHead, mergeRecordPages, nextRecordPath, streamPath } from "../src/lib/infinite-records";
import type { Collection } from "../src/lib/explorer-discovery";

test("infinite pages append without duplicate or imprecise record IDs", () => {
  const first = [{ id: "9007199254740993", value: "new" }];
  const older = [{ id: "9007199254740993", value: "old" }, { id: "9007199254740992", value: "older" }];
  assert.deepEqual(mergeRecordPages([first, older]), [first[0], older[1]]);
});

const records = (...tokens: string[]) => ({ _embedded: { records: tokens.map(paging_token => ({ paging_token })) } });

test("a finalized head and its previous pages bridge in cursor order with their original evidence", () => {
  const initial = { ...records("9007199254740995", "9007199254740994", "9007199254740993"), coverage: { complete: false } };
  const next = { ...records("9007199254740996", "9007199254740995", "9007199254740994"), coverage: { complete: true } };
  const first = bridgeLiveHead(initial, next, []);
  assert.deepEqual(first, [{ ...records("9007199254740993"), coverage: { complete: false } }]);
  const latest = { ...records("9007199254740997", "9007199254740996", "9007199254740995"), coverage: { complete: true } };
  if (!Array.isArray(first)) assert.fail("Expected an overlapping bridge");
  assert.deepEqual(bridgeLiveHead(next, latest, first), [
    { ...records("9007199254740994"), coverage: { complete: true } },
    { ...records("9007199254740993"), coverage: { complete: false } },
  ]);
});

test("a stale head is retained separately from an unproven or unbounded forward shift", () => {
  const initial = records("25", "24", "23");
  assert.equal(bridgeLiveHead(initial, records("24", "23", "22"), []), "stale");
  assert.equal(bridgeLiveHead(initial, records(), []), "stale");
  assert.equal(bridgeLiveHead(initial, records("28", "27", "26"), []), null);
  for (const next of [records("26", "25", "23"), records("26", "25", "25"), records("26", "25-1", "24")]) {
    assert.equal(bridgeLiveHead(initial, next, []), "stale");
  }
  const keys = Array.from({ length: 200 }, (_, index) => String(200 - index));
  const bridge = [records(...keys)];
  assert.equal(bridgeLiveHead(records("203", "202", "201"), records("204", "203", "202"), bridge), null);
});

test("a fuller head may consume matching evidence beyond the previous short head", () => {
  const before = records("105", "104");
  const bridge = [records("103", "102")];
  const pages = [records("101", "100")];
  assert.deepEqual(bridgeLiveHead(before, records("105", "104", "103"), []), []);
  assert.equal(bridgeLiveHead(before, records("105", "104", "103"), [], { pages: [] }), null);
  assert.deepEqual(bridgeLiveHead(before, records("105", "104", "103"), bridge, { pages }), [records("102")]);
  assert.deepEqual(bridgeLiveHead(before, records("105", "104", "103", "102", "101"), bridge, { pages }), []);
  assert.equal(bridgeLiveHead(before, records("105", "104", "103", "102", "101", "100", "99"), bridge, { pages }), null);
  assert.equal(bridgeLiveHead(before, records("105", "104", "102"), bridge, { pages }), "stale");
  assert.equal(bridgeLiveHead(before, records("105", "104", "103", "102", "100"), bridge, { pages }), "stale");
});

test("without a continuation, a short refresh keeps the last full head", () => {
  const before = records("105", "104", "103");
  const keepWidth = { keepWidth: true };
  assert.equal(bridgeLiveHead(before, records("105", "104"), [], keepWidth), "stale");
  assert.equal(bridgeLiveHead(before, records("106", "105"), [], keepWidth), "stale");
  assert.equal(bridgeLiveHead(before, records("106", "106"), [], keepWidth), "stale");
  assert.deepEqual(bridgeLiveHead(before, records("106", "105"), []), [records("104", "103")]);
});

test("only an entirely newer valid disjoint head replaces proved history", () => {
  const before = records("105", "104", "103");
  assert.equal(bridgeLiveHead(before, records("110", "bad", "108"), []), "stale");
  assert.equal(bridgeLiveHead(before, records("105", "104", "102"), []), "stale");
  assert.equal(bridgeLiveHead(before, records("108", "106", "102"), []), "stale");
  assert.equal(bridgeLiveHead(before, records("108", "107", "106"), []), null);
});

test("a decimal transport-token overlap cannot bridge distinct certified operation IDs", () => {
  const row = (id: string, paging_token: string) => ({ id, paging_token });
  const page = (...records: ReturnType<typeof row>[]) => ({ _embedded: { records } });
  const before = page(row("300", "60"), row("250", "50"));
  const incoming = page(row("260", "70"), row("220", "60"), row("150", "50"));
  const pages = [page(row("240", "40"))];
  const order = (value: unknown) => (value as { id: string }).id;
  const options = { pages, orderingValue: order, recordKey: order };
  assert.deepEqual(bridgeLiveHead(before, incoming, [], { pages }), []);
  assert.equal(bridgeLiveHead(before, incoming, [], options), "stale");
});

test("an uncertified head retains its bridge only for matching normalized identities and effective tail", () => {
  const row = (id: string, paging_token: string) => ({ id, paging_token });
  const page = (records: ReturnType<typeof row>[], cursor = "older + exact") => ({
    _embedded: { records }, _links: { next: { href: "/operations?cursor=" + encodeURIComponent(cursor) } },
  });
  const head = [row("13", "61"), row("12", "60"), row("11", "50")];
  const before = page(head);
  const matched = page([row("00013", "opaque alias"), ...head.slice(1)]);
  const bridge = [page([row("10", "older + exact")])];
  const orderingValue = () => undefined;
  const recordKey = (value: unknown) => (value as { id: string }).id.replace(/^0+/, "");
  const path = "/operations?limit=50&order=desc";
  const options = { orderingValue, recordKey, path };
  assert.equal(bridgeLiveHead(before, matched, bridge, options), bridge);
  assert.equal(bridgeLiveHead(before, page(head, "another cursor"), bridge, options), null);
  assert.equal(bridgeLiveHead(before, page([head[1], head[0], head[2]]), bridge, options), null);
  assert.equal(bridgeLiveHead(before, page([row("14", "61"), ...head.slice(1)]), bridge, options), null);
  assert.equal(bridgeLiveHead(before, matched, bridge, { orderingValue, path }), null);
  assert.equal(bridgeLiveHead(page([]), page([]), bridge, options), null);
});

test("an opaque refresh cannot retain a continuation after its effective next cursor disappears", () => {
  const records = [{ id: "13", paging_token: "older + exact" }];
  const before: Collection<(typeof records)[number]> & { has_more?: boolean } = {
    _embedded: { records }, has_more: true,
    _links: { next: { href: "/operations?cursor=older%20%2B%20exact" } },
  };
  const orderingValue = () => undefined;
  const recordKey = (value: unknown) => (value as { id: string }).id;
  const options = { orderingValue, recordKey, path: "/operations?limit=50&order=desc" };
  assert.equal(bridgeLiveHead(before, { ...before, has_more: false }, [], options), null);
  assert.equal(bridgeLiveHead(before, { _embedded: { records } }, [], options), null);
});

test("a changed next path invalidates the first pending continuation of an otherwise identical certified head", () => {
  const records = [
    { id: "300", paging_token: "head" },
    { id: "250", paging_token: "older + exact" },
  ];
  const before = { _embedded: { records }, has_more: true };
  const same = { ...before, _embedded: { records: [...records] } };
  const terminal = { ...same, has_more: false };
  const moved = { ...same, _embedded: { records: [records[0], { ...records[1], paging_token: "new opaque tail" }] } };
  const order = (value: unknown) => (value as { id: string }).id;
  const existing = { orderingValue: order, recordKey: order, pages: [] };
  const options = { ...existing, path: "/operations?limit=2&order=desc" };
  const bridge: (typeof before)[] = [];
  assert.equal(bridgeLiveHead(before, same, bridge, options), bridge);
  assert.equal(bridgeLiveHead(before, terminal, bridge, options), null);
  assert.equal(bridgeLiveHead(before, moved, bridge, options), null);
  const pages = [{ _embedded: { records: [{ id: "240", paging_token: "older tail" }] }, has_more: false }];
  assert.equal(bridgeLiveHead(before, terminal, bridge, { ...options, pages }), bridge);
  assert.equal(bridgeLiveHead(before, moved, pages, options), pages);
  assert.equal(bridgeLiveHead(before, terminal, bridge, existing), bridge);
  assert.equal(bridgeLiveHead(before, moved, bridge, existing), bridge);
});

test("finalized record IDs can bridge live pages without changing opaque or omitted request tokens", () => {
  const orderingValue = (row: unknown) => (row as { id?: unknown } | null)?.id;
  const c = { id: "9007199254740995", paging_token: "opaque C / +" };
  const b = { id: "9007199254740994", paging_token: "opaque B / +" };
  const a = { id: "9007199254740993", paging_token: undefined };
  const d = { id: "9007199254740996", paging_token: undefined };
  const page = (...records: (typeof c | typeof a)[]) => ({ _embedded: { records }, has_more: true });
  const before = page(c, b), incoming = page(d, c), pages = [page(a)];
  const bridge = bridgeLiveHead(before, incoming, [], { pages, orderingValue });
  assert.deepEqual(bridge, [page(b)]);
  if (!Array.isArray(bridge)) assert.fail("Expected a bridge");
  assert.deepEqual(bridgeLiveHead(incoming, page(d, c, b, a), bridge, { pages, orderingValue }), []);
  const older = { id: "9007199254740992", paging_token: "opaque older" };
  const mixed = [...pages, page({ ...a, paging_token: "different token for A" }, older)];
  assert.deepEqual(bridgeLiveHead(incoming, page(d, c, b, a, older), bridge, { pages: mixed, orderingValue }), []);
  assert.equal(bridgeLiveHead(before, page(d, b, c), [], { pages, orderingValue }), "stale");
  const path = "/contracts/test/invocations?limit=2&order=desc";
  assert.equal(new URL(nextRecordPath(path, before)!, "https://example.invalid").searchParams.get("cursor"), b.paging_token);
  assert.equal(new URL(nextRecordPath(path, page(a))!, "https://example.invalid").searchParams.get("cursor"), a.id);
});

test("continuations keep filters and never follow an upstream hostname", () => {
  const page = { _embedded: { records: [{ paging_token: "22" }, { paging_token: "21" }] }, _links: { next: { href: "https://foreign.invalid/anything?cursor=21" } } };
  assert.equal(nextRecordPath("/operations?limit=2&order=desc&type=payment", page), "/operations?limit=2&order=desc&type=payment&cursor=21");
});
test("partial, explicit-ended and repeated-cursor pages stop automatically", () => {
  const page = { _embedded: { records: [{ paging_token: "21" }] } };
  assert.equal(nextRecordPath("/operations?limit=2", page), null);
  assert.equal(nextRecordPath("/operations?limit=1&cursor=21", page), null);
  assert.equal(nextRecordPath("/operations?limit=1", { ...page, has_more: false }), null);
});
test("a short page with a next link keeps paging; without one it ends", () => {
  const short = {
    _embedded: { records: [{ paging_token: "30" }, { paging_token: "29" }] },
    _links: { next: { href: "https://x.invalid/contracts/C/transactions?cursor=29&limit=50" } },
  };
  assert.equal(
    nextRecordPath("/contracts/C/transactions?limit=50&order=desc", short),
    "/contracts/C/transactions?limit=50&order=desc&cursor=29",
  );
  const { _links: _ignored, ...unlinked } = short;
  void _ignored;
  assert.equal(nextRecordPath("/contracts/C/transactions?limit=50&order=desc", unlinked), null);
  assert.equal(
    nextRecordPath("/contracts/C/transactions?limit=50", { _embedded: { records: [] }, _links: short._links }),
    null,
  );
});

test("stream path keeps filters, drops paging params and starts at now", () => {
  assert.equal(
    streamPath("/contracts/C1/invocations?limit=200&order=desc&function=work&successful=true"),
    "/contracts/C1/invocations?function=work&successful=true&cursor=now",
  );
  assert.equal(streamPath("/contracts/C1/transactions?limit=50&order=desc&cursor=123&join=operations"), "/contracts/C1/transactions?cursor=now");
  assert.equal(streamPath("/contracts/C1/events"), "/contracts/C1/events?cursor=now");
});
test("has_more and the next link drive paging; a full last page with has_more=false ends", () => {
  const rows = Array.from({ length: 2 }, (_, i) => ({ paging_token: String(10 - i) }));
  assert.equal(nextRecordPath("/x?limit=2&order=desc", { _embedded: { records: rows }, _links: { next: { href: "/x?cursor=9" } }, has_more: false } as never), null);
  assert.equal(nextRecordPath("/x?limit=2&order=desc", { _embedded: { records: rows }, has_more: true } as never), "/x?limit=2&order=desc&cursor=9");
});
