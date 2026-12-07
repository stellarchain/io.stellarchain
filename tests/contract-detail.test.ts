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
  contractInvocationRequest,
  contractReferences,
  contractInstanceStatus,
  contractInterfaceLabel,
  parseContractInvocationPage,
} from "../src/lib/contract-detail";
import { parseContractSummary } from "../src/lib/contract-summary-read";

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
    () => parseContractSummary({ contract_id: farm }, id),
    /identity/i,
  );
});

test("a contract summary rejects a contradictory row id or recognized contract cursor", () => {
  for (const field of ["id", "paging_token"]) {
    assert.throws(() => parseContractSummary({ contract_id: id, [field]: farm }, id), /identity/i);
  }
});

test("a contract summary rejects interface or storage structures its views cannot use", () => {
  for (const fields of [
    { instance_storage: { entries: [] } },
    { instance_storage: [null] },
    { functions: [null] },
    { functions: [{ name: "swap", args: { input: "u32" } }] },
    { functions: [{ name: "swap", args: [null] }] },
    { function_mix_24h: [{ function_name: {} }] },
    { last_modified_ledger: { sequence: 123 } },
    { created_ledger: 0x100000000 },
    { live_until_ledger: -2 },
    { wasm_size_bytes: {} },
    { wasm_hash: "not-a-hash" },
    { storage_entries_count: 0.5 },
    { state_observed: "false" },
  ]) {
    assert.throws(() => parseContractSummary({ contract_id: id, ...fields }, id), /valid summary/);
  }
});

test("exact summaries preserve sparse evidence and only alias-aware readers accept ID-only records", () => {
  const partial = { contract_id: id, paging_token: "legacy-cursor", archived: null, functions: null, instance_storage: null, last_modified_ledger: 0 };
  assert.equal(parseContractSummary(partial, id), partial);
  const alias = { id, executable_type: "wasm" };
  assert.throws(() => parseContractSummary(alias, id), /identity/i);
  assert.deepEqual(parseContractSummary(alias, id, { allowIdAlias: true }), { ...alias, contract_id: id });
  assert.throws(() => parseContractSummary({ ...alias, contract_id: farm }, id, { allowIdAlias: true }), /identity/i);
});
test("invocation scope follows the published head, filters and opaque cursor", () => {
  const path = contractCallsPath(id, { fn: "harvest", result: "failed", query: "caller" });
  const url = new URL(path, "https://pubnet.stellarchain.io");
  assert.deepEqual(contractInvocationRequest(url), { id, cursor: null, fn: "harvest", successful: false });
  url.searchParams.set("cursor", "opaque / + 123");
  assert.deepEqual(contractInvocationRequest(url), { id, cursor: "opaque / + 123", fn: "harvest", successful: false });
  url.searchParams.append("order", "desc");
  assert.equal(contractInvocationRequest(url), null);
});

test("invocation pages reject contradictory modern positions and preserve sparse legacy evidence", () => {
  const ledger = 65736336;
  const path = contractCallsPath(id, {});
  const modern = { ...call("282335413279956993", true, "G".repeat(56)), ledger_sequence: ledger, ledger,
    transaction_index: 266, operation_index: 1 };
  const legacy = { ...call("1", undefined, "G".repeat(56)), paging_token: "legacy / token",
    successful: null, parameters: null };
  const coverage = { complete: false, truncated: true, retained_record_limit: 64 };
  const page = (records: unknown[]) => ({ _embedded: { records }, coverage, has_more: false });
  const admitted = parseContractInvocationPage(page([modern, legacy]), path);
  assert.deepEqual(admitted.coverage, coverage);
  assert.deepEqual(admitted._embedded.records, [modern, { ...legacy, successful: undefined, parameters: undefined }]);
  for (const wrong of [
    { ...modern, ledger_sequence: ledger + 1, ledger: ledger + 1 },
    { ...modern, ledger: ledger + 1 },
    { ...modern, transaction_index: 265 },
    { ...modern, operation_index: 2 },
    { ...modern, contract_id: farm },
    { ...modern, parameters: "unavailable" },
    null,
  ]) {
    assert.throws(() => parseContractInvocationPage(page([wrong]), path), /inconsistent contract calls/);
  }
  assert.throws(() => parseContractInvocationPage(page([modern, { ...modern, id: "0" + modern.id }]), path), /inconsistent contract calls/);
  assert.throws(() => parseContractInvocationPage(page([legacy, modern]), path), /inconsistent contract calls/);
  assert.throws(() => parseContractInvocationPage({ ...page([]), has_more: true }, path), /inconsistent contract calls/);

  const filtered = contractCallsPath(id, { fn: "harvest", result: "success" });
  assert.deepEqual(parseContractInvocationPage(page([modern]), filtered)._embedded.records, [modern]);
  for (const excluded of [{ ...modern, function_name: "different" }, { ...modern, successful: false }, { ...modern, successful: undefined }])
    assert.throws(() => parseContractInvocationPage(page([excluded]), filtered), /inconsistent contract calls/);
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

test("an interface the source did not provide is never counted as zero functions", () => {
  const fn = (name: string) => ({ name, args: [], return_type: "void" });
  assert.equal(contractInterfaceLabel([fn("plant")], false), "1 exposed function");
  assert.equal(contractInterfaceLabel([fn("plant"), fn("work"), fn("harvest")], false), "3 exposed functions");
  // Orion returns `functions: []` for WASM contracts whose interface it does not hold.
  for (const missing of [[], undefined, null, "plant", { length: 3 }]) {
    assert.equal(contractInterfaceLabel(missing, false), "Not provided by the source");
    assert.equal(contractInterfaceLabel(missing, true), "Built-in token interface");
  }
  // An asset contract with a reported interface is counted like any other.
  assert.equal(contractInterfaceLabel(Array.from({ length: 16 }, (_, at) => fn("f" + at)), true), "16 exposed functions");
  for (const label of [contractInterfaceLabel([], false), contractInterfaceLabel(undefined, true)]) assert.doesNotMatch(label, /\b0\b/);
});
