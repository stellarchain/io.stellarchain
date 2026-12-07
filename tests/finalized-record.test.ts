import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { createFinalizedRecordReader } from "../src/lib/finalized-record";
import { createOrionRelay } from "../src/lib/orion-relay";

const hash = "c659a0976266d2a5a38b1ed792c3e58871a831753ee8e37680e9c1edc7e02676";
const origin = "https://explorer.test";
const leased = (body: unknown, init: ResponseInit = {}) =>
  Response.json(body, { ...init, headers: { "cache-control": "public, max-age=300", ...init.headers } });

test("a record the relay leases to every reader is what the page is given", async () => {
  const asked: [string, string[]][] = [];
  const read = createFinalizedRecordReader(async (request, path) => {
    asked.push([request.url, path]);
    return leased({ hash, ledger: 65874302, fee_charged: "100" });
  });
  assert.deepEqual(await read(origin, ["transactions", hash]), { hash, ledger: 65874302, fee_charged: "100" });
  assert.deepEqual(asked, [[`${origin}/api/orion/transactions/${hash}`, ["transactions", hash]]]);
});

test("an answer the relay does not lease is left to the browser", async () => {
  const answers: Response[] = [
    Response.json({ hash }, { headers: { "cache-control": "no-store" } }),
    Response.json({ hash }),
    leased({ hash }, { headers: { "cache-control": "public, max-age=0" } }),
    leased({ detail: "Not found" }, { status: 404 }),
    leased({ detail: "Orion is temporarily unavailable. Please try again." }, { status: 502 }),
    Response.json({ detail: "Rate limit" }, { status: 429, headers: { "retry-after": "5" } }),
  ];
  for (const answer of answers) {
    const read = createFinalizedRecordReader(async () => answer);
    assert.equal(await read(origin, ["transactions", hash]), undefined, `${answer.status} ${answer.headers.get("cache-control")}`);
  }
});

test("a relay that fails, or answers with something that is not JSON, gives the page nothing", async () => {
  const failing = createFinalizedRecordReader(async () => { throw new Error("unreachable"); });
  assert.equal(await failing(origin, ["transactions", hash]), undefined);
  const throwing = createFinalizedRecordReader(() => { throw new Error("thrown before any promise"); });
  assert.equal(await throwing(origin, ["transactions", hash]), undefined);
  const garbled = createFinalizedRecordReader(async () => new Response("<html>", { headers: { "cache-control": "public, max-age=300" } }));
  assert.equal(await garbled(origin, ["transactions", hash]), undefined);
});

test("the page does not wait past its deadline, and the read it started still finishes for the next reader", async () => {
  const answer = Promise.withResolvers<Response>();
  let finished = false;
  const read = createFinalizedRecordReader(async () => {
    const response = await answer.promise;
    finished = true;
    return response;
  }, 20);
  const started = Date.now();
  assert.equal(await read(origin, ["ledgers", "65874302"]), undefined);
  assert.ok(Date.now() - started < 1000, "the deadline, not the read, ended the wait");
  assert.equal(finished, false);
  answer.resolve(leased({ sequence: 65874302 }));
  await new Promise(resolve => setTimeout(resolve, 5));
  assert.equal(finished, true);
});

test("an answer in time leaves no timer behind", async () => {
  const read = createFinalizedRecordReader(async () => leased({ sequence: 1 }), 60_000);
  // The test process would stay alive for a minute if the deadline's timer were left running.
  assert.deepEqual(await read(origin, ["ledgers", "1"]), { sequence: 1 });
});

test("a record heavier than the page around it is left to the browser", async () => {
  const sized = (characters: number) => `{"envelope_xdr":"${"A".repeat(characters - '{"envelope_xdr":""}'.length)}"}`;
  const answer = (body: string) => createFinalizedRecordReader(async () =>
    new Response(body, { headers: { "cache-control": "public, max-age=300", "content-type": "application/json" } }));
  assert.equal(sized(250_000).length, 250_000);
  assert.deepEqual(await answer(sized(250_000))(origin, ["transactions", hash]), JSON.parse(sized(250_000)));
  assert.equal(await answer(sized(250_001))(origin, ["transactions", hash]), undefined);
});

test("an identifier is sent as one path segment", async () => {
  const urls: string[] = [];
  const read = createFinalizedRecordReader(async request => { urls.push(request.url); return leased({}); });
  await read(origin, ["transactions", "a b?c=d#e/f"]);
  assert.deepEqual(urls, [`${origin}/api/orion/transactions/a%20b%3Fc%3Dd%23e%2Ff`]);
});

test("through the relay: a recorded transaction and ledger reach the page whole, another record's answer does not", async () => {
  const recording = (file: string) => readFileSync(new URL(`./fixtures/wire/${file}`, import.meta.url), "utf8");
  const transaction = recording("transaction-payment.json"), ledger = recording("ledger.json");
  const asked: string[] = [];
  const relay = createOrionRelay(async input => {
    asked.push(new URL(String(input)).pathname);
    return new Response(String(input).includes("/ledgers/") ? ledger : transaction, { headers: { "content-type": "application/hal+json" } });
  }, () => 1_000, undefined, null, null);
  const read = createFinalizedRecordReader(relay);
  assert.deepEqual(await read(origin, ["transactions", hash]), JSON.parse(transaction));
  assert.deepEqual(await read(origin, ["ledgers", "65874302"]), JSON.parse(ledger));
  // The relay answers a second reader from its lease: the page's read costs Orion nothing more.
  assert.deepEqual(await read(origin, ["transactions", hash]), JSON.parse(transaction));
  assert.deepEqual(asked, [`/transactions/${hash}`, "/ledgers/65874302"]);
  assert.equal(await read(origin, ["transactions", "d".repeat(64)]), undefined, "a record that is not the one asked for is withheld");
  assert.equal(await read(origin, ["ledgers", "65874303"]), undefined);
  assert.equal(await read(origin, ["friendbot"]), undefined, "a path the relay does not serve");
});
