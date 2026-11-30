import { test } from "node:test";
import assert from "node:assert/strict";
import { USDC } from "../src/lib/explorer-discovery";
import { nextRecordPath } from "../src/lib/infinite-records";
import { ORION_ORIGIN } from "../src/lib/orion-origin.mjs";
import { parsePoolDirectoryPage, poolDirectoryPath, poolDirectoryRequest } from "../src/lib/pool-directory-read";
import { poolDirectoryRows } from "../src/lib/pool-directory";
import { classicPoolId, NATIVE_USD_POOL } from "./fixtures/classic-pool";

const id = (character: string) => character.repeat(64);
const cursorRecord = (character: string) => ({ id: id(character), paging_token: id(character) });
const issuedPool = (counter: string) => {
  const id = classicPoolId(USDC, counter);
  return {
    id, paging_token: id, total_trustlines: "18",
    reserves: [{ asset: USDC, amount: "0.0000000" }, { asset: counter, amount: "5.0000000" }],
  };
};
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
    page([cursorRecord("c"), null]), page([cursorRecord("c"), { ...cursorRecord("c"), paging_token: id("b") }]),
    page([cursorRecord("c"), cursorRecord("c")]), page([cursorRecord("b"), cursorRecord("c")]), page([cursorRecord("x")]),
    page([cursorRecord("e")]), page([cursorRecord("d")]),
  ]) assert.throws(() => parsePoolDirectoryPage(invalid, more), /invalid pool directory/);
  assert.throws(() => parsePoolDirectoryPage(page(Array.from({ length: 51 }, () => cursorRecord("a"))), poolDirectoryPath(50)), /invalid pool directory/);
  assert.deepEqual(parsePoolDirectoryPage(page([cursorRecord("c"), cursorRecord("b")]), more)._embedded.records, [cursorRecord("c"), cursorRecord("b")]);
});

test("pool links bind the exact reserve, page size, order and tail without requiring a next link", () => {
  const counterpart = "USD:" + USDC.split(":")[1];
  const records = [issuedPool("native"), issuedPool(counterpart)].sort((left, right) => right.id.localeCompare(left.id));
  const [first, last] = records;
  const filtered = poolDirectoryPath(100, USDC), tail = poolDirectoryPath(100, USDC, last.id);
  const legacyHead = { href: url(filtered + "&cursor=").href };
  const source = { ...page(records), _links: { self: legacyHead, next: { href: url(tail).href } } };
  assert.equal(nextRecordPath(filtered, parsePoolDirectoryPage(source, filtered)), tail);
  const relative = { ...source, _links: { self: { href: url(filtered).search }, next: { href: url(tail).search } } };
  assert.equal(nextRecordPath(filtered, parsePoolDirectoryPage(relative, filtered)), tail);
  for (const href of [
    poolDirectoryPath(50, USDC, last.id), poolDirectoryPath(100, "native", last.id), poolDirectoryPath(100, USDC, first.id),
    "https://example.invalid" + tail, tail + "&order=desc", tail.replace("order=desc", "order=asc"),
  ]) assert.throws(() => parsePoolDirectoryPage({ ...source, _links: { next: { href } } }, filtered), /invalid pool directory/, href);
  assert.throws(() => parsePoolDirectoryPage({ ...source, _links: { self: { href: head } } }, filtered), /invalid pool directory/);
  assert.equal(nextRecordPath(filtered, parsePoolDirectoryPage({ ...page([last]), has_more: true }, filtered)), tail);
  assert.equal(nextRecordPath(tail, parsePoolDirectoryPage({ ...page([]), _links: { next: { href: tail } } }, tail)), null);
  assert.throws(() => parsePoolDirectoryPage({ ...page([]), has_more: true }, tail), /invalid pool directory/);
});

test("complete directory reserve pairs must derive the pool ID in both filtered and unfiltered reads", () => {
  const matching = issuedPool("native");
  const unrelated = { ...matching, id: NATIVE_USD_POOL, paging_token: NATIVE_USD_POOL };
  for (const path of [head, poolDirectoryPath(50, USDC)]) {
    assert.deepEqual(parsePoolDirectoryPage(page([matching]), path)._embedded.records, [matching]);
    assert.throws(() => parsePoolDirectoryPage(page([unrelated]), path), /invalid pool directory/);
  }
});

test("directory admission checks any reported fee and type for complete reserve pairs", () => {
  const matching = issuedPool("native");
  const path = poolDirectoryPath(50, USDC);
  const withoutFee = { ...matching, fee_bp: null, type: "constant_product" };
  assert.deepEqual(parsePoolDirectoryPage(page([withoutFee]), path)._embedded.records, [withoutFee]);
  for (const parameters of [{ fee_bp: 100 }, { type: "different_type" }]) {
    assert.throws(() => parsePoolDirectoryPage(page([{ ...matching, ...parameters }]), path), /invalid pool directory/);
  }
});

test("directory rejects an out-of-range Classic reserve or LP share supply before keeping a page", () => {
  const matching = issuedPool("native");
  const maximum = "922337203685.4775807", overflow = "922337203685.4775808";
  const observed = { ...matching, total_shares: maximum, reserves: [{ ...matching.reserves[0], amount: maximum }, matching.reserves[1]] };
  for (const path of [head, poolDirectoryPath(50, USDC)]) {
    assert.deepEqual(parsePoolDirectoryPage(page([observed]), path)._embedded.records, [observed]);
    for (const supplied of [1.25, "1.00000000", overflow]) {
      assert.throws(() => parsePoolDirectoryPage(page([{ ...observed, total_shares: supplied }]), path), /invalid pool directory/);
    }
    for (const unreported of [null, undefined]) {
      const sparse = { ...observed, total_shares: unreported };
      assert.deepEqual(parsePoolDirectoryPage(page([sparse]), path)._embedded.records, [sparse]);
    }
    assert.throws(() => parsePoolDirectoryPage(page([{ ...observed, reserves: [{ ...observed.reserves[0], amount: overflow }] }]), path),
      /invalid pool directory/);
  }
});

test("directory keeps compatible sparse records and rejects contradictory immutable metadata", () => {
  const partial = { id: id("c"), reserves: [{ asset: "XLM", amount: "5.0000000" }] };
  const path = poolDirectoryPath(100, "native");
  for (const metadata of [{}, { fee_bp: null, type: null }, { fee_bp: 30, type: "constant_product" }]) {
    const record = { ...partial, ...metadata };
    assert.deepEqual(parsePoolDirectoryPage(page([record]), path)._embedded.records, [record]);
  }
  for (const metadata of [{ fee_bp: 100 }, { type: "different_type" }]) {
    assert.throws(() => parsePoolDirectoryPage(page([{ ...partial, ...metadata }]), path), /invalid pool directory/);
  }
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
