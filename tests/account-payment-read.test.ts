import assert from "node:assert/strict";
import test from "node:test";
import { StrKey } from "@stellar/stellar-sdk/base";
import { accountPaymentOrderingValue, accountPaymentRecordKey, accountPaymentsPath, accountPaymentsRequest, parseAccountPaymentsPage, validateAccountPaymentContinuation } from "../src/lib/account-payment-read";
import { bridgeLiveHead } from "../src/lib/infinite-records";

const owner = "GBFJ5TMQINXXKN2CO3NFT2ESI4RZONHHBQ65CFWSWYUWUDSIPU6HWET2";
const sender = "GDUY7J7A33TQWOSOQGDO776GGLM3UQERL4J3SPT56F6YS4ID7MLDERI4";
const recipient = "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN";
const muxedOwner = StrKey.encodeMed25519PublicKey(Buffer.concat([StrKey.decodeEd25519PublicKey(owner), Buffer.alloc(8, 1)]));
const base = { id: "1", type: "payment", source_account: sender, from: sender, to: recipient };
const path = accountPaymentsPath(owner);
const page = (record: unknown) => ({ _embedded: { records: [record] }, has_more: false });

test("canonical account payment matching recognizes only the three mounted read modes", () => {
  const match = (path: string) => accountPaymentsRequest(new URL(path, "https://pubnet.stellarchain.io"));
  assert.deepEqual(match(path), { owner, cursor: null, mode: "list", limit: 50 });
  assert.deepEqual(match(`/accounts/${owner}/payments?limit=200&order=desc`), { owner, cursor: null, mode: "flow", limit: 200 });
  assert.deepEqual(match(accountPaymentsPath(owner, "opaque / + next", "flow")), { owner, cursor: "opaque / + next", mode: "flow", limit: 200 });
  assert.deepEqual(match(accountPaymentsPath(owner, "", "statement")), { owner, cursor: null, mode: "statement", limit: 200 });
  assert.equal(match(`https://elsewhere.invalid${path}`), null);
  assert.equal(match(path + "&join=transactions"), null);
  assert.equal(match(path + "&order=desc"), null);
  assert.equal(match(path.replace("limit=50", "limit=100")), null);
  assert.equal(match(accountPaymentsPath(owner, "", "statement").replace("join=transactions", "join=operations")), null);
});

test("classic membership uses named operation roles and consistent muxed aliases", () => {
  assert.throws(() => parseAccountPaymentsPage(page(base), path), /outside this account/);
  const read = (row: unknown) => parseAccountPaymentsPage(page(row), path)._embedded.records[0].paymentParties;
  assert.deepEqual(read({ ...base, to: owner, to_muxed: muxedOwner }), { sender, recipient: owner, sponsor: undefined });
  assert.deepEqual(read({ ...base, to: muxedOwner }), { sender, recipient: owner, sponsor: undefined });
  assert.deepEqual(read({ ...base, type: "create_account", funder: sender, account: recipient, sponsor: owner }),
    { sender, recipient, sponsor: owner });
  assert.deepEqual(read({ ...base, type: "account_merge", account: sender, into: owner }), { sender, recipient: owner, sponsor: undefined });
  assert.deepEqual(read({ ...base, type: "path_payment_strict_receive", to: owner }), { sender, recipient: owner, sponsor: undefined });
  for (const row of [
    { ...base, to_muxed: muxedOwner },
    { ...base, from: owner },
    { ...base, type: "create_account", funder: recipient, account: owner },
  ]) assert.throws(() => read(row), /outside this account/);
});

test("a nonclassic row can carry the exact cursor without asserting classic roles", () => {
  const row = { id: "2", paging_token: "opaque / + tail", type: "invoke_host_function", source_account: sender };
  const coverage = { complete: false, truncated: true };
  const result = parseAccountPaymentsPage({ ...page(row), has_more: true, coverage }, path);
  assert.equal(result.has_more, true);
  assert.deepEqual(result._embedded.records, [{ ...row, paymentParties: null }]);
  assert.equal(Object.getOwnPropertyDescriptor(result, "coverage")?.value, coverage);
});

test("Flow admits a larger valid archive page and rejects a single foreign classic record", () => {
  const flow = `/accounts/${owner}/payments?limit=200&order=desc`;
  const valid = Array.from({ length: 51 }, (_, index) => ({ ...base, id: String(100 - index), to: owner }));
  const records = (rows: unknown[]) => ({ _embedded: { records: rows }, has_more: false });
  assert.equal(parseAccountPaymentsPage(records(valid), flow)._embedded.records.length, 51);
  assert.throws(() => parseAccountPaymentsPage(records(valid), path), /invalid account payments/);
  assert.throws(() => parseAccountPaymentsPage(records([...valid, { ...base, id: "49" }]), flow), /outside this account/);
});

test("payment link cursors must match the same scope and admitted tail", () => {
  const flow = accountPaymentsPath(owner, "", "flow");
  const token = "older + exact";
  const next = accountPaymentsPath(owner, token, "flow");
  const head = {
    _embedded: { records: [{ ...base, to: owner, paging_token: token }] },
    _links: { self: { href: flow + "&cursor=" }, next: { href: next } },
  };
  assert.equal(parseAccountPaymentsPage(head, flow)._links?.next?.href, next);
  for (const href of [next.replace(owner, recipient), `https://elsewhere.invalid${next}`,
    accountPaymentsPath(owner, "another", "flow"), accountPaymentsPath(owner, token)]) {
    const reply = { ...head, _links: { ...head._links, next: { href } } };
    assert.throws(() => parseAccountPaymentsPage(reply, flow), /payment continuation could not be verified/);
    assert.equal(parseAccountPaymentsPage({ ...reply, has_more: false }, flow).has_more, false);
  }
  const wrongSelf = { ...head, _links: { ...head._links, self: { href: next } } };
  assert.throws(() => parseAccountPaymentsPage(wrongSelf, flow), /payment page could not be verified/);
});

function witnessedPayment(order: number) {
  const id = ((BigInt(65361580) << BigInt(32)) + (BigInt(order) << BigInt(12)) + BigInt(1)).toString();
  return { ...base, id, paging_token: id, to: owner };
}

const latest = witnessedPayment(4), start = witnessedPayment(3);
const older = witnessedPayment(2), oldest = witnessedPayment(1);
const opaque = "older / + exact";

for (const mode of ["list", "flow"] as const) {
  function continuation(cursor: string, rows: Array<ReturnType<typeof witnessedPayment>>) {
    const request = accountPaymentsPath(owner, cursor, mode);
    const next = accountPaymentsPath(owner, rows.at(-1)!.paging_token, mode);
    return { request, wire: {
      _embedded: { records: rows }, has_more: true,
      _links: { self: { href: request }, next: { href: next } },
    } };
  }

  test(`${mode} continuation requires descending witnessed TOIDs strictly older than the request cursor`, () => {
    for (const [cursor, records] of [
      [start.id, [oldest, older]],
      [start.id, [latest, oldest]],
      [start.id, [start, oldest]],
      ["0" + start.id, [start, oldest]],
      [opaque, [{ ...older, paging_token: opaque }, oldest]],
      [opaque, [{ ...older, paging_token: start.id }, oldest]],
    ] as const) {
      const { request, wire } = continuation(cursor, [...records]);
      assert.throws(() => parseAccountPaymentsPage(wire, request), /invalid account payments/);
    }
  });

  test(`${mode} continuation keeps opaque records and links without resetting the TOID boundary`, () => {
    const unpositioned = { ...base, id: "9", paging_token: opaque, to: owner };
    const tokenOnly = { ...older, id: "11" };
    const opaqueTail = { ...oldest, paging_token: opaque + " tail" };
    const rows = [tokenOnly, unpositioned, opaqueTail];
    const { request, wire } = continuation(start.id, rows);
    const admitted = parseAccountPaymentsPage(wire, request);
    assert.equal(admitted._links?.next?.href, wire._links.next.href);
    assert.deepEqual(admitted._embedded.records.map(row => [row.id, row.paging_token]),
      rows.map(row => [row.id, row.paging_token]));

    const reversed = continuation(opaque, [opaqueTail, { ...unpositioned, paging_token: "legacy" }, tokenOnly]);
    assert.throws(() => parseAccountPaymentsPage(reversed.wire, reversed.request), /invalid account payments/);
  });
}

test("an opaque continuation still follows the oldest witnessed operation in the held window", () => {
  const legacy = { ...base, id: "13", paging_token: opaque, to: owner };
  const held = parseAccountPaymentsPage({ _embedded: { records: [latest, older, legacy] } }, path);
  const continuation = accountPaymentsPath(owner, opaque);
  const incoming = (row: ReturnType<typeof witnessedPayment>) => parseAccountPaymentsPage(page(row), continuation);
  for (const row of [latest, older]) {
    const alone = incoming({ ...row, paging_token: "different opaque token" });
    assert.throws(() => validateAccountPaymentContinuation(held, alone), /payment continuation is out of order/);
  }
  assert.doesNotThrow(() => validateAccountPaymentContinuation(held, incoming(oldest)));
  assert.doesNotThrow(() => validateAccountPaymentContinuation(held, incoming({ ...legacy, id: "14", paging_token: "legacy" })));
  const opaqueHead = parseAccountPaymentsPage(page(legacy), path);
  assert.doesNotThrow(() => validateAccountPaymentContinuation(opaqueHead, incoming(latest)));
});

test("opaque pages keep distinct operation identities and exact cursors across the held window", () => {
  const first = { ...base, id: "13", paging_token: "old + head", to: owner };
  const tail = { ...first, id: "12", paging_token: opaque };
  const held = parseAccountPaymentsPage({ _embedded: { records: [first, tail] } }, path);
  const continuation = accountPaymentsPath(owner, opaque);
  const incoming = (row: typeof first) => parseAccountPaymentsPage(page(row), continuation);
  for (const row of [
    { ...first, paging_token: "different" },
    { ...first, id: "00013", paging_token: "different" },
    { ...first, id: "14" },
  ]) assert.throws(() => validateAccountPaymentContinuation(held, incoming(row)), /repeated an earlier operation or cursor/);
  assert.doesNotThrow(() => validateAccountPaymentContinuation(held, incoming({ ...first, id: "14", paging_token: "different" })));
});

test("live Payment heads use witnessed order and normalized row identity separately from transport tokens", () => {
  const livePage = (rows: [number, string][]) => parseAccountPaymentsPage({
    _embedded: { records: rows.map(([order, paging_token]) => ({ ...witnessedPayment(order), paging_token })) },
  }, path);
  const before = livePage([[300, "60"], [250, "50"]]);
  const unrelated = livePage([[260, "70"], [220, "60"], [150, "50"]]);
  const pages = [livePage([[240, "40"]])];
  const proof = { pages, orderingValue: accountPaymentOrderingValue, recordKey: accountPaymentRecordKey };
  assert.equal(bridgeLiveHead(before, unrelated, [], proof), "stale");
  assert.equal(accountPaymentOrderingValue({ id: "13", paging_token: "70" }), undefined);
  assert.equal(accountPaymentRecordKey({ id: "00013", paging_token: "70" }), "13");
});
