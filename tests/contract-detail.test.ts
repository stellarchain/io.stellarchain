import { test } from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
  ContractSignatureParameters,
  formatContractSignature,
} from "../src/components/explorer/contract-signature";
import {
  contractCallsPath,
  contractCallSummary,
  contractCallTimeline,
  contractReferences,
  contractInstanceStatus,
  validateContractDetail,
} from "../src/lib/contract-detail";

const id = "CBGSBKYMYO6OMGHQXXNOBRGVUDFUDVC2XLC3SXON5R2SNXILR7XCKKY3";
const farm = "CDL74RF5BLYR2YBLCCI7F5FB6TPSCLKEJUBSD2RSVWZ4YHF3VMFAIGWA";
const call = (
  n: string,
  successful: boolean | undefined,
  source: string,
  date = "2026-11-07T12:00:01Z",
) => ({
  id: n,
  paging_token: n,
  contract_id: id,
  function_name: "harvest",
  source_account: source,
  successful,
  closed_at: date,
  transaction_hash: "a".repeat(64),
  ledger_sequence: 123,
  parameters: [],
});

test("contract signatures retain argument order, types and missing argument fallbacks", () => {
  const fn = {
    name: "transfer",
    args: [
      { name: "from", type: "Address" },
      { name: "amounts", type: "Vec<i128>" },
    ],
    return_type: "Result<(), Error>",
  };
  assert.equal(
    formatContractSignature(fn),
    "transfer(from: Address, amounts: Vec<i128>) → Result<(), Error>",
  );
  assert.equal(formatContractSignature({ name: "read", return_type: "u32" }), "read() → u32");
  assert.equal(formatContractSignature({ ...fn, args: null }), "transfer() → Result<(), Error>");
  assert.equal(formatContractSignature({ ...fn, args: [], return_type: "" }), "transfer() → ");
  assert.equal(
    renderToStaticMarkup(createElement(ContractSignatureParameters, { args: fn.args })),
    '<span class="text-tertiary">(</span>' +
      '<span><span class="text-heading">from</span><span class="text-tertiary">: </span><span class="text-ios-teal">Address</span></span>' +
      '<span><span class="text-tertiary">, </span><span class="text-heading">amounts</span><span class="text-tertiary">: </span><span class="text-ios-teal">Vec&lt;i128&gt;</span></span>' +
      '<span class="text-tertiary">)</span>',
  );
  assert.equal(
    renderToStaticMarkup(createElement(ContractSignatureParameters, {})),
    '<span class="text-tertiary">(</span><span class="text-tertiary">)</span>',
  );
});

test("contract identity and server call filters are validated before reads", () => {
  assert.throws(() => contractCallsPath("fake", {}), /contract/i);
  const url = new URL(
    contractCallsPath(id, { fn: "harvest", result: "failed" }),
    "https://orion.invalid",
  );
  assert.equal(url.searchParams.get("function"), "harvest");
  assert.equal(url.searchParams.get("successful"), "false");
  assert.equal(url.searchParams.get("function_name"), null);
  assert.equal(url.searchParams.get("limit"), "200");
  assert.throws(
    () => validateContractDetail({ contract_id: farm }, id),
    /identity/i,
  );
});
test("loaded call summaries deduplicate identities, count actual accounts, and keep unknown outcomes unknown", () => {
  const a = call("9007199254740993", true, "A"),
    b = call("9007199254740994", false, "A"),
    c = call("9007199254740995", undefined, "B");
  const summary = contractCallSummary([a, b, c, a], id);
  assert.equal(summary.calls.length, 3);
  assert.equal(summary.callers, 2);
  assert.equal(summary.failed, 1);
  assert.equal(summary.unknown, 1);
  assert.equal(summary.successRate, null);
  assert.equal(summary.calls[0].id, "9007199254740995");
  assert.equal(contractCallSummary([a, b], id).successRate, 50);
  assert.equal(
    contractCallSummary([a, { ...b, contract_id: farm }], id).calls.length,
    1,
  );
});
test("activity chart bounds use only observed intervals, without claiming earlier zero activity", () => {
  const timeline = contractCallTimeline(
    [
      call("1", true, "A"),
      call("2", false, "B", "2026-11-07T12:02:00Z"),
      call("3", undefined, "C", "bad"),
    ],
    id,
  );
  assert.equal(timeline.length, 25);
  assert.equal(timeline[0].successful, 1);
  assert.equal(timeline[1].total, 0);
  assert.equal(timeline[1].observed, false);
  assert.equal(timeline.at(-1)!.failed, 1);
  assert.deepEqual(contractCallTimeline([], id), []);
});

test("fast contract activity keeps separate five-second observations rather than one minute-wide bar", () => {
  const rows = [
    call("1", true, "A", "2026-11-07T12:00:01Z"),
    call("2", false, "B", "2026-11-07T12:00:06Z"),
  ];
  const timeline = contractCallTimeline(rows, id);
  assert.equal(timeline.length, 2);
  assert.equal(timeline[1].time - timeline[0].time, 5000);
  assert.equal(timeline[1].failed, 1);
});
test("stored contract references are identity checked, never inferred ownership or call edges", () => {
  assert.deepEqual(
    contractReferences(
      [
        { key: "FARM", val: farm },
        { key: "self", val: id },
        { key: "bad", val: "C".repeat(56) },
      ],
      id,
    ),
    [{ key: "FARM", id: farm }],
  );
  assert.equal(
    contractInstanceStatus({ archived: true, live_until_ledger: 500 }, 100)
      .label,
    "Archived",
  );
  assert.equal(
    contractInstanceStatus({ archived: false, live_until_ledger: 500 }, 100)
      .remaining,
    400,
  );
  assert.equal(contractInstanceStatus({}, 100).label, "Unknown");
  assert.equal(
    contractInstanceStatus({ archived: false, live_until_ledger: 50 }, 100)
      .label,
    "Status changed",
  );
});

test("conflicting duplicate execution outcomes cannot become a perfect success rate", () => {
  const a = call("11", true, "A");
  const summary = contractCallSummary([a, { ...a, successful: false }], id);
  assert.equal(summary.calls.length, 1);
  assert.equal(summary.unknown, 1);
  assert.equal(summary.successRate, null);
});
test("an explicitly unobserved instance cannot be labelled available", () => {
  assert.equal(
    contractInstanceStatus(
      { archived: false, state_observed: false, live_until_ledger: 500 },
      100,
    ).label,
    "Unknown",
  );
  assert.equal(contractInstanceStatus({ archived: true, state_observed: false }, 100).label, "Unknown");
  assert.equal(contractInstanceStatus({ archived: false, live_until_ledger: 500 }, 100).label, "Available");
});
