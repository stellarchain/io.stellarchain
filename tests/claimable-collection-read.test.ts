import { strict as assert } from "node:assert";
import { test } from "node:test";
import {
  claimableCollectionPath, claimableCollectionRequest, parseClaimableCollectionPage, validateClaimableCollectionContinuation,
} from "../src/lib/claimable-collection-read";
import { claimableSampleRequest, parseClaimableSamplePage, readClaimableSample } from "../src/lib/claimable-sample";
import { ORION_ORIGIN } from "../src/lib/orion-origin.mjs";

const claimant = "GDUY7J7A33TQWOSOQGDO776GGLM3UQERL4J3SPT56F6YS4ID7MLDERI4";
const sponsor = "GBFJ5TMQINXXKN2CO3NFT2ESI4RZONHHBQ65CFWSWYUWUDSIPU6HWET2";
const issued = "USD:" + sponsor;
const browse = claimableCollectionPath({ limit: 100 });
const request = (path: string) => new URL(path, ORION_ORIGIN);
const at = (serial: number, ledger: number) => {
  const id = "00000000" + serial.toString(16).padStart(64, "0");
  return {
    id, paging_token: `${ledger}-${id}`, asset: "native", amount: "922337203685.4775807",
    sponsor, last_modified_ledger: ledger, last_modified_time: "2026-11-07T23:25:42Z",
    claimants: [{ destination: claimant, predicate: { unconditional: true } }],
  };
};
const page = (records: unknown[], has_more?: boolean, next?: string, self?: string) => ({
  _embedded: { records, archive_partition: "public" },
  ...(has_more !== undefined ? { has_more } : {}),
  _links: { ...(next ? { next: { href: next } } : {}), ...(self ? { self: { href: self } } : {}) },
  coverage: { status: "partial" },
});
const parse = (raw: unknown, path = browse) => parseClaimableCollectionPage(raw, request(path));

test("claimable collection requests bind the claimant, issuer, page size and exact opaque bookmark", () => {
  const cursor = "archive + page / split?";
  const path = claimableCollectionPath({ limit: 50, claimant, cursor });
  const assetPath = claimableCollectionPath({ limit: 100, asset: issued, cursor });
  assert.deepEqual(claimableCollectionRequest(request(path)), { limit: 50, claimant, asset: null, cursor });
  assert.deepEqual(claimableCollectionRequest(request(assetPath)), { limit: 100, claimant: null, asset: issued, cursor });
  assert.equal(claimableCollectionRequest(request(path + "&asset=native")), null);
  assert.equal(claimableCollectionRequest(request(path + "&claimant=" + claimant)), null);
  assert.equal(claimableCollectionRequest(request(path.replace("limit=50", "limit=51"))), null);
  assert.equal(claimableCollectionRequest(request(path.replace("order=desc", "order=asc"))), null);
  assert.equal(claimableCollectionRequest(request(path.replace(claimant, "GBAD"))), null);
  assert.equal(claimableCollectionRequest(request(assetPath.replace("USD%3A", "USD-"))), null);
  assert.equal(claimableCollectionRequest(request("https://other.invalid" + path)), null);
  for (const incompatible of [
    claimableCollectionPath({ limit: 50 }), claimableCollectionPath({ limit: 100, claimant, asset: issued }),
    claimableCollectionPath({ limit: 200, claimant }),
  ]) assert.equal(claimableCollectionRequest(request(incompatible)), null);
});

test("claimable collection preserves raw predicates, exact decimals, and partial observations", () => {
  const raw = { ...at(15, 30), asset: issued, sponsor: null, last_modified_time: undefined,
    claimants: [{ destination: claimant, predicate: { not: { future_condition: "unknown" } } }] };
  const path = claimableCollectionPath({ limit: 50, claimant });
  const decoded = parse(page([raw], false), path);
  assert.deepEqual(decoded._embedded, { records: [raw], archive_partition: "public" });
  assert.deepEqual(decoded.coverage, { status: "partial" });
  assert.deepEqual(parse(page([raw], false), claimableCollectionPath({ limit: 100, asset: issued }))._embedded.records, [raw]);
  assert.throws(() => parse(page([raw], false), claimableCollectionPath({ limit: 50, claimant: sponsor })), /could not be verified/);
  assert.throws(() => parse(page([raw], false), claimableCollectionPath({ limit: 100, asset: "USD:" + claimant })), /could not be verified/);
  assert.throws(() => parse(page([null], false)), /could not be verified/);
});

test("claimable collection binds active links to the exact request and tail", () => {
  const a = at(10, 30), b = at(9, 30);
  const path = claimableCollectionPath({ limit: 50, claimant });
  const next = claimableCollectionPath({ limit: 50, claimant, cursor: b.paging_token });
  const decoded = parse(page([a, b], true, next, path + "&cursor="), path);
  assert.deepEqual(decoded._embedded.records, [a, b]);
  assert.equal(decoded._links?.next?.href, next);
  for (const foreign of [
    next.replace(claimant, sponsor), next.replace("limit=50", "limit=100"),
    next.replace(b.paging_token, a.paging_token), next.replace("/claimable_balances", "/accounts"),
  ]) {
    assert.throws(() => parse(page([a, b], true, foreign), path), /could not be verified/);
  }
  assert.throws(() => parse(page([a], false, undefined, path.replace(claimant, sponsor)), path), /could not be verified/);
  assert.throws(() => parse(page([], true), path), /could not be verified/);
});

test("open claimable windows and samples reject terminal rows and contradictory row snapshots", () => {
  const row = at(15, 30);
  for (const evidence of [{ state: "claimed" }, { state: "clawed_back" }, { state: "open", snapshot: { through_ledger: "29" } }]) {
    const wire = page([{ ...row, ...evidence }], false);
    assert.throws(() => parse(wire), /could not be verified/);
    assert.throws(() => parseClaimableSamplePage(wire, null), /could not be verified/);
  }
  const observed = { ...row, state: "open", snapshot: { through_ledger: "31", source: "archive" } };
  assert.deepEqual(parse(page([observed, at(14, 29)], false))._embedded.records, [observed, at(14, 29)]);
  assert.deepEqual(parseClaimableSamplePage(page([observed], false), null), { records: [observed], next: null });
});

test("claimable collection checks witnessed order and accepts evidenced legacy cursors", () => {
  const modern = at(10, 30), older = at(9, 30);
  const legacy = { ...at(11, 42), paging_token: at(11, 42).id.toUpperCase() };
  const legacyPath = claimableCollectionPath({ limit: 100, cursor: legacy.paging_token });
  assert.deepEqual(parse(page([legacy], true, legacyPath))._embedded.records, [legacy]);
  assert.deepEqual(parse(page([{ ...legacy, paging_token: undefined }], false))._embedded.records,
    [{ ...legacy, paging_token: undefined }]);
  assert.throws(() => parse(page([{ ...modern, paging_token: "unbound row bookmark" }])), /could not be verified/);
  assert.throws(() => parse(page([modern, { ...older, paging_token: modern.id }])), /could not be verified/);
  assert.throws(() => parse(page([{ ...modern, last_modified_ledger: 29 }])), /could not be verified/);
  assert.throws(() => parse(page([older, modern])), /could not be verified/);
  const continuation = claimableCollectionPath({ limit: 100, cursor: modern.paging_token });
  assert.throws(() => parse(page([modern]), continuation), /could not be verified/);
  assert.deepEqual(parse(page([older]), continuation)._embedded.records, [older]);
});

test("claimable continuations reject repeated identities and newer witnessed records across opaque bookmarks", () => {
  const newest = at(14, 30), tail = at(13, 30);
  const previous = parse(page([newest, tail]));
  const continuation = claimableCollectionPath({ limit: 100, cursor: "archive + page" });
  const repeated = { ...at(14, 29), id: newest.id.toUpperCase() };
  assert.throws(() => validateClaimableCollectionContinuation(previous, parse(page([repeated]), continuation)), /could not be verified/);
  assert.throws(() => validateClaimableCollectionContinuation(previous, parse(page([at(15, 30)]), continuation)), /could not be verified/);
  assert.doesNotThrow(() => validateClaimableCollectionContinuation(previous, parse(page([at(12, 30)]), continuation)));
});

test("the claimable sample keeps stricter evidence and bounds its positive sample", async () => {
  const paths: string[] = [];
  const samplePath = claimableCollectionPath({ limit: 200 });
  assert.equal(claimableSampleRequest(request(samplePath + "&cursor=")), null);
  const older = at(1, 30);
  assert.throws(() => parseClaimableSamplePage(page([older], true), null), /sample could not be verified/);
  assert.throws(() => parseClaimableSamplePage(page([older], false,
    claimableCollectionPath({ limit: 100, cursor: older.paging_token })), null), /sample could not be verified/);
  assert.throws(() => parseClaimableSamplePage(page([{ ...older, paging_token: older.id }], false), null), /sample could not be verified/);
  assert.throws(() => parseClaimableSamplePage(page([{ ...older, claimants: [{ destination: claimant, predicate: { not: {} } }] }]), null),
    /claim conditions could not be verified/i);
  const rows = await readClaimableSample(async (path, decode) => {
    const start = 800 - 200 * paths.length;
    paths.push(path);
    const records = Array.from({ length: 200 }, (_, index) => at(start - index, 30));
    const next = claimableCollectionPath({ limit: 200, cursor: records.at(-1)!.paging_token });
    return decode(page(records, true, next));
  }, {});
  assert.equal(rows.length, 600);
  assert.equal(paths.length, 3);
  assert.deepEqual(parseClaimableSamplePage(page([older], undefined,
    claimableCollectionPath({ limit: 200, cursor: older.paging_token })), null), { records: [older], next: null });
});
