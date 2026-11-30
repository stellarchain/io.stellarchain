import assert from "node:assert/strict";
import test from "node:test";
import {
  contractRelationSample,
  contractRelations,
  parseTransactionInvocationTrace,
  transactionInvocationTracePath,
} from "../src/lib/contract-relations";
import type { ContractCall } from "../src/lib/contract-detail";
import { createOrionRelay } from "../src/lib/orion-relay";

const root = "CBGSBKYMYO6OMGHQXXNOBRGVUDFUDVC2XLC3SXON5R2SNXILR7XCKKY3";
const caller = "CDL74RF5BLYR2YBLCCI7F5FB6TPSCLKEJUBSD2RSVWZ4YHF3VMFAIGWA";
const callee = "CB23WRDQWGSP6YPMY4UV5C4OW5CBTXKYN3XEATG7KJEZCXMJBYEHOUOV";
const hash = "0432b5e43232eae8560351ea28ac5d037ed222b40b835c00256e25871b42fce5";
const time = "2026-11-29T22:21:08Z";
const ledger = 65740954;
type Frame = { contract_id: string; function: string; depth: number; success: boolean; children: Frame[] };
const frame = (contract_id: string, depth: number, children: Frame[] = [], success = true): Frame => ({
  contract_id, function: "harvest", depth, children, success,
});
const wire = (tree = frame(root, 0, [frame(caller, 1, [frame(callee, 2)]), frame(caller, 1)])) => ({
  transaction_hash: hash, network: "public", definition_version: "1",
  ledger: String(ledger), created_at: time, successful: true,
  snapshot: { id: String(ledger), through_ledger: String(ledger), closed_at: time },
  coverage: { complete: true, status: "measured", source: "transaction_meta_diagnostic_events" },
  root: tree,
});

const call: ContractCall = {
  id: "282355247438688257", contract_id: caller, function_name: "harvest", source_account: "irrelevant to trace identity",
  successful: true, transaction_hash: hash, ledger_sequence: ledger, closed_at: time,
};

test("only structurally measured public traces for the exact transaction can supply relations", () => {
  assert.equal(transactionInvocationTracePath(hash), `/transactions/${hash}/invocations`);
  assert.throws(() => transactionInvocationTracePath("bad"), /transaction/);
  for (const body of [
    { ...wire(), transaction_hash: "a".repeat(64) },
    { ...wire(), network: "testnet" },
    { ...wire(), coverage: { ...wire().coverage, source: "signed_authorization" } },
    { ...wire(), coverage: { ...wire().coverage, complete: false } },
    { ...wire(), snapshot: { ...wire().snapshot, through_ledger: String(ledger + 1) } },
    wire(frame(root, 0, [frame(callee, 2)])),
    wire(frame(root, 0, [frame("C".repeat(56), 1)])),
  ]) assert.throws(() => parseTransactionInvocationTrace(body, hash), /trace/);
});

test("the trace snapshot can cover a later ledger than the transaction", () => {
  const body = wire();
  const through = String(ledger + 1);
  assert.equal(parseTransactionInvocationTrace({
    ...body, snapshot: { ...body.snapshot, through_ledger: through, id: through },
  }, hash).ledger, ledger);
});

test("direct edges have transaction-local tree paths, exact order and repeated-call counts", () => {
  const trace = parseTransactionInvocationTrace(wire(), hash);
  const relations = contractRelations(caller, [call], [trace]);
  assert.equal(relations.verified, 1);
  assert.deepEqual(relations.edges.map(({ peer, direction, calls, evidence }) =>
    [peer, direction, calls, evidence.map(({ path, order }) => [path, order])]), [
    [root, "in", 2, [["1.1", 2], ["1.2", 4]]],
    [callee, "out", 1, [["1.1.1", 3]]],
  ]);
  assert.equal(contractRelations(root, [{ ...call, contract_id: root }], [trace]).edges.some(edge => edge.peer === callee), false);
});

test("transaction identity, ledger, time, outcome and observed contract/function bind the sample", () => {
  const trace = parseTransactionInvocationTrace(wire(), hash);
  const misses = [
    { ...call, transaction_hash: "d".repeat(64) },
    { ...call, ledger_sequence: ledger - 1 },
    { ...call, closed_at: "2026-11-29T22:21:09Z" },
    { ...call, successful: false },
    { ...call, function_name: "unknown" },
  ];
  for (const candidate of misses) {
    assert.deepEqual(contractRelations(caller, [candidate], [trace]), { verified: 0, edges: [] });
  }
  assert.deepEqual(contractRelations(caller, [call], []), { verified: 0, edges: [] });
  const siblingTree = frame(root, 0, [frame(caller, 1), frame(callee, 1)]);
  const unrelated = contractRelations(caller, [call], [parseTransactionInvocationTrace(wire(siblingTree), hash)]);
  assert.equal(unrelated.edges.length, 1);
  assert.equal(unrelated.edges[0].peer, root);
});

test("the shared relay leaves sampled call admission to the reader and can immediately recover", async () => {
  let requests = 0;
  const relay = createOrionRelay(async () => Response.json(++requests === 1
    ? wire(frame(root, 0, [frame(callee, 1)]))
    : wire()), () => 2000);
  const path = transactionInvocationTracePath(hash);
  const request = new Request(`https://explorer.invalid/api/horizon${path}`);
  const segments = ["transactions", hash, "invocations"];
  const first = await relay(request, segments);
  assert.equal(first.status, 200);
  const rejectedTrace = parseTransactionInvocationTrace(await first.json(), hash);
  assert.equal(contractRelations(caller, [call], [rejectedTrace]).verified, 0);
  const second = await relay(request, segments);
  assert.equal(second.status, 200);
  const admittedTrace = parseTransactionInvocationTrace(await second.json(), hash);
  assert.equal(contractRelations(caller, [call], [admittedTrace]).verified, 1);
  assert.equal(requests, 2);
});

test("candidate requests deduplicate hashes and hold a fixed three-transaction budget", () => {
  const newer = ["a", "b", "c", "d"].map(letter => ({ ...call, transaction_hash: letter.repeat(64) }));
  assert.deepEqual(contractRelationSample(caller, [call, call, { ...call, contract_id: root }, ...newer]), [call, newer[0], newer[1]]);
});
