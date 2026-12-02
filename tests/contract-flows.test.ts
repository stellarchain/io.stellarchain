import assert from "node:assert/strict";
import { test } from "node:test";
import { contractFlowPath, contractFlowRequest, parseContractFlows } from "../src/lib/contract-flows";
import { createOrionRelay } from "../src/lib/orion-relay";
import { ORION_ORIGIN } from "../src/lib/orion-origin.mjs";
import { contract, flowResponse, last, movement, nativeContract, observed, other, query } from "./fixtures/contract-flows";

const path = ["contracts", contract, "flows"];
const request = (params = query, segments = path) => new Request(`http://localhost/api/orion/${segments.join("/")}?${params}`);
const now = () => Date.parse(observed);

test("the flow relay limits the route to the exact widget query before reading Orion", async () => {
  let calls = 0;
  const relay = createOrionRelay(async () => { calls++; return Response.json(flowResponse()); }, now, undefined, null);
  for (const [params, segments] of [
    [query + "&scope=both", path],
    [query.replace(last, "2026-12-31"), path],
    [query.replace("limit=8", "limit=200"), path],
    [query, ["contracts", "C-invalid", "flows"]],
  ] as const) {
    assert.equal((await relay(request(params, [...segments]), [...segments])).status, 400);
  }
  assert.equal((await relay(new Request(request(), { headers: { accept: "text/event-stream" } }), path)).status, 400);
  assert.equal(calls, 0);
});

test("the flow relay rejects wrong context and failed or unrelated movements before keeping verified bytes", async () => {
  const good = flowResponse();
  const invalid = [
    { ...good, network: "wrong-network" },
    { ...good, contract_id: nativeContract },
    { ...good, range: { ...good.range, from: last + "T00:00:00Z" } },
    flowResponse([movement(1, { execution_status: "failed" })]),
    flowResponse([movement(1, { to: other, is_participant: false })]),
    flowResponse([movement(1, { to: other, is_participant: true })]),
    flowResponse([movement(1, { amount: "0.0000002" })]),
    flowResponse([movement(1, { token_contract_id: contract })]),
  ];
  const replies = [...invalid, good];
  let calls = 0;
  const relay = createOrionRelay(async input => {
    const url = new URL(String(input));
    assert.equal(url.origin, ORION_ORIGIN);
    assert.equal(url.pathname, "/" + path.join("/"));
    return new Response(JSON.stringify(replies[calls++], null, 2), { headers: { "content-type": "application/hal+json" } });
  }, now, undefined, null);
  for (let i = 0; i < invalid.length; i++) {
    const result = await relay(request(), path);
    assert.equal(result.status, 502);
    assert.equal(result.headers.get("cache-control"), "no-store");
  }
  for (const result of [await relay(request(), path), await relay(request(), path)]) {
    assert.equal(result.status, 200);
    assert.equal(await result.text(), JSON.stringify(good, null, 2));
  }
  assert.equal(calls, replies.length);
});

test("an empty wire scope with an empty cursor retains its gap coverage", () => {
  const input = flowResponse();
  const empty = {
    ...input,
    next_cursor: "",
    coverage: { ...input.coverage, usd_complete: true },
    usd_coverage: { complete: true, priced_movements: 0, unpriced_movements: 0, reason: null },
    buckets: input.buckets.map(day => ({ ...day, movement_count: 0, usd_complete: true })),
    _embedded: { records: null },
  };
  const result = parseContractFlows(empty, contractFlowRequest(new URL("/" + path.join("/") + "?" + query, ORION_ORIGIN))!);
  assert.deepEqual(result.records, []);
  assert.equal(result.coverage.complete, false);
  assert.equal(result.days.length, 14);
});

test("transaction-level mirrors preserve source records without repeating a verified operation observation", () => {
  const op = movement(2);
  const eventId = op.event_id.replace("-00001-00002", "-00000-00001");
  const mirror = { ...op, movement_id: eventId, event_id: eventId, operation_id: (BigInt(op.operation_id) - BigInt(1)).toString() };
  const source = flowResponse([op, mirror]);
  const result = parseContractFlows(source, contractFlowRequest(new URL("/" + path.join("/") + "?" + query, ORION_ORIGIN))!);
  assert.deepEqual(result.records.map(row => row.event_id), [op.event_id]);
  assert.equal(result.transactionEventCount, 1);
  assert.deepEqual(source._embedded.records, [op, mirror]);
});

test("a terminal page must account for every movement and quote reported for its window", () => {
  const source = flowResponse([]);
  const req = contractFlowRequest(new URL("/" + path.join("/") + "?" + query, ORION_ORIGIN))!;
  const declaredMovement = { ...source, buckets: source.buckets.map(day => ({
    ...day, movement_count: day.date === last ? 1 : 0,
  })) };
  const declaredQuote = { ...source, usd_coverage: { ...source.usd_coverage, priced_movements: 1 } };
  for (const body of [declaredMovement, declaredQuote]) {
    assert.throws(() => parseContractFlows(body, req), /could not be verified/);
  }
});

test("contractFlowPath waits for a valid positive ledger timestamp before building a query", () => {
  assert.equal(contractFlowPath(contract, "both", 0), null);
  assert.equal(contractFlowPath(contract, "both", -1), null);
  assert.equal(contractFlowPath(contract, "both", Number.NaN), null);
  const validPath = contractFlowPath(contract, "both", Date.parse("2026-12-01T12:00:00Z"));
  assert.ok(validPath && validPath.includes("to=2026-12-01") && validPath.includes("from=2026-11-18"));
});

test("parseContractFlows admits Orion's public network alias on Mainnet", () => {
  const req = contractFlowRequest(new URL("/" + path.join("/") + "?" + query, ORION_ORIGIN))!;
  const res = parseContractFlows({ ...flowResponse(), network: "public" }, req);
  assert.equal(res.days.length, 14);
});
