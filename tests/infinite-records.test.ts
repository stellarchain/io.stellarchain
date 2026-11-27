import { test } from "node:test";
import assert from "node:assert/strict";
import { mergeRecordPages, nextRecordPath, streamPath } from "../src/lib/infinite-records";

test("infinite pages append without duplicate or imprecise record IDs", () => {
  const first = [{ id: "9007199254740993", value: "new" }];
  const older = [{ id: "9007199254740993", value: "old" }, { id: "9007199254740992", value: "older" }];
  assert.deepEqual(mergeRecordPages([first, older]), [first[0], older[1]]);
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
