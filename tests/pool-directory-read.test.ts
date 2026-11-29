import { test } from "node:test";
import assert from "node:assert/strict";
import { USDC } from "../src/lib/explorer-discovery";
import { nextRecordPath } from "../src/lib/infinite-records";
import { ORION_ORIGIN } from "../src/lib/orion-origin.mjs";
import { parsePoolDirectoryPage, poolDirectoryPath, poolDirectoryRequest } from "../src/lib/pool-directory-read";
import { poolDirectoryRows } from "../src/lib/pool-directory";

const id = (character: string) => character.repeat(64);
const pool = (character: string) => ({
  id: id(character),
  paging_token: id(character),
  total_trustlines: "18",
  reserves: [{ asset: USDC, amount: "0.0000000" }, { asset: "native", amount: "5.0000000" }],
});
const page = (records: unknown[]) => ({ _embedded: { records } });
const url = (path: string) => new URL(path, ORION_ORIGIN);
const head = poolDirectoryPath(100);

test("the directory admission matches both exact explorer request sizes", () => {
  assert.deepEqual(poolDirectoryRequest(url(head)), { limit: 100, asset: null, cursor: null });
  assert.deepEqual(poolDirectoryRequest(url(poolDirectoryPath(50, "XLM", id("f")))), { limit: 50, asset: "native", cursor: id("f") });
  for (const path of [
    head + "&limit=100", head + "&reserves=", head + "&cursor=legacy", head + "&account=example",
    head.replace("desc", "asc"), head.replace("100", "101"), "https://example.invalid" + head,
  ]) assert.equal(poolDirectoryRequest(url(path)), null, path);
});

test("pool records have unique descending IDs and respect the requested exclusive cursor and size", () => {
  const more = poolDirectoryPath(100, null, id("d"));
  for (const invalid of [
    page([pool("c"), null]), page([pool("c"), { ...pool("c"), paging_token: id("b") }]),
    page([pool("c"), pool("c")]), page([pool("b"), pool("c")]), page([pool("x")]),
    page([pool("e")]), page([pool("d")]),
  ]) assert.throws(() => parsePoolDirectoryPage(invalid, more), /invalid pool directory/);
  assert.throws(() => parsePoolDirectoryPage(page(Array.from({ length: 51 }, () => pool("a"))), poolDirectoryPath(50)), /invalid pool directory/);
  assert.deepEqual(parsePoolDirectoryPage(page([pool("c"), pool("b")]), more)._embedded.records, [pool("c"), pool("b")]);
});

test("pool links bind the exact reserve, page size, order and tail without requiring a next link", () => {
  const filtered = poolDirectoryPath(100, USDC), tail = poolDirectoryPath(100, USDC, id("c"));
  const legacyHead = { href: url(filtered + "&cursor=").href };
  const source = { ...page([pool("d"), pool("c")]), _links: { self: legacyHead, next: { href: url(tail).href } } };
  assert.equal(nextRecordPath(filtered, parsePoolDirectoryPage(source, filtered)), tail);
  const relative = { ...source, _links: { self: { href: url(filtered).search }, next: { href: url(tail).search } } };
  assert.equal(nextRecordPath(filtered, parsePoolDirectoryPage(relative, filtered)), tail);
  for (const href of [
    poolDirectoryPath(50, USDC, id("c")), poolDirectoryPath(100, "native", id("c")), poolDirectoryPath(100, USDC, id("d")),
    "https://example.invalid" + tail, tail + "&order=desc", tail.replace("order=desc", "order=asc"),
  ]) assert.throws(() => parsePoolDirectoryPage({ ...source, _links: { next: { href } } }, filtered), /invalid pool directory/, href);
  assert.throws(() => parsePoolDirectoryPage({ ...source, _links: { self: { href: head } } }, filtered), /invalid pool directory/);
  assert.equal(nextRecordPath(filtered, parsePoolDirectoryPage({ ...page([pool("c")]), has_more: true }, filtered)), tail);
  assert.equal(nextRecordPath(tail, parsePoolDirectoryPage({ ...page([]), _links: { next: { href: tail } } }, tail)), null);
  assert.throws(() => parsePoolDirectoryPage({ ...page([]), has_more: true }, tail), /invalid pool directory/);
});

test("pool filters preserve an exact reserve alongside incomplete pair evidence", () => {
  const partial = { id: id("c"), reserves: [{ asset: "XLM", amount: "5.0000000" }, null] };
  const native = parsePoolDirectoryPage(page([partial]), poolDirectoryPath(100, "native"));
  const [unknown] = poolDirectoryRows(native._embedded.records, null);
  assert.equal(unknown.pair, "Unknown pair");
  assert.equal(unknown.liquidity, null);
  assert.equal(unknown.id, partial.id);
  assert.throws(() => parsePoolDirectoryPage(page([partial]), poolDirectoryPath(100, USDC)), /invalid pool directory/);
  assert.deepEqual(parsePoolDirectoryPage(page([{ id: id("b"), paging_token: null }]), head)._embedded.records, [{ id: id("b"), paging_token: null }]);
});
