import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { StrKey, xdr } from "@stellar/stellar-sdk/base";
import { contractArtifactMatchesPath, parseContractArtifactMatches, readContractExecutableEvidence } from "../src/lib/contract-artifact-evidence";
import { EXPLORER_NETWORK, ORION_ORIGIN } from "../src/lib/orion-origin.mjs";

const sibling = StrKey.encodeContract(new Uint8Array(32).fill(2));
const original = StrKey.encodeContract(new Uint8Array(32).fill(1));
const hashA = "11".repeat(32);
const hashB = "22".repeat(32);
const artifactPath = `/contracts?wasm_hash=${hashA}&limit=12&order=asc&fields=contract_id%2Cid%2Cpaging_token%2Cwasm_hash%2Cexecutable_type%2Carchived`;
const network = EXPLORER_NETWORK.id === "mainnet" ? "pubnet" : EXPLORER_NETWORK.id;
function page() {
  return {
    network, definition_version: "contract-analytics-v1", has_more: true,
    snapshot: { id: "pubnet-7341-2026-11-30T18:30:00Z", through_ledger: "7341", closed_at: "2026-11-30T18:30:00Z" },
    _links: { self: { href: ORION_ORIGIN + artifactPath + "&cursor=" } },
    _embedded: { records: [
      { contract_id: original, id: original, paging_token: original, executable_type: "wasm", wasm_hash: hashA, archived: false },
      { contract_id: sibling, id: sibling, paging_token: sibling, executable_type: "wasm", wasm_hash: hashA, archived: true },
    ] },
  };
}

test("the bounded first page admits exact on-network artifact identities and preserves archival state", () => {
  assert.equal(contractArtifactMatchesPath(hashA), artifactPath);
  assert.throws(() => contractArtifactMatchesPath("sha256:" + hashA));
  const result = parseContractArtifactMatches(page(), hashA);
  assert.deepEqual(result, {
    ledger: 7341, closedAt: "2026-11-30T18:30:00Z", hasMore: true,
    matches: [{ id: original, archived: false }, { id: sibling, archived: true }],
  });
});

test("artifact identity, aliases, links, network, cursors and snapshot must all agree", () => {
  const otherHash = page();
  otherHash._embedded.records[0].wasm_hash = hashB;
  const otherAddress = page();
  otherAddress._embedded.records[0].id = sibling;
  const duplicate = page();
  duplicate._embedded.records.push(duplicate._embedded.records[0]);
  const cursor = page();
  cursor._embedded.records[0].paging_token = sibling;
  const scope = page();
  scope._links.self.href += "&wasm_hash=" + hashB;
  const snapshot = page();
  snapshot.snapshot.through_ledger = "07341";
  for (const invalid of [otherHash, otherAddress, duplicate, cursor, scope, snapshot, { ...page(), network: "different" }]) {
    assert.throws(() => parseContractArtifactMatches(invalid, hashA), /matching WASM deployments/);
  }
});

const live = JSON.parse(readFileSync(new URL("./fixtures/transaction-work-fee-bump.json", import.meta.url), "utf8"));
const ext = { v: 0 } as const;
const key = (id: string) => ({ contract: { type: 1, contractId: StrKey.decodeContract(id) }, durability: 1, key: { type: 20 } }) as const;
const entry = (id: string, byte: number, modified = live.ledger) => ({
  lastModifiedLedgerSeq: modified, ext,
  data: { type: 6, contractData: { ext, ...key(id), val: { type: 19, instance: {
    executable: { type: 0, wasmHash: new Uint8Array(32).fill(byte) }, storage: null,
  } } } },
}) as const;
const state = (id: string, byte: number) => ({ type: 3, state: entry(id, byte, live.ledger - 1) }) as const;
const update = (id: string, byte: number) => ({ type: 1, updated: entry(id, byte) }) as const;
function transaction(changes: xdr.LedgerEntryChangeWire[]) {
  return { ...live, result_meta_xdr: xdr.TransactionMeta.fromXdrObject({ v: 4, v4: {
    ext, txChangesBefore: [], operations: [{ ext, changes, events: [] }], txChangesAfter: [], events: [], diagnosticEvents: [], sorobanMeta: null,
  } }).toXdr("base64") };
}

test("contract instance history binds changes to the selected transaction and exact contract", () => {
  const record = transaction([state(original, 17), update(original, 34), state(sibling, 17), update(sibling, 34)]);
  const result = readContractExecutableEvidence(record, live.hash, original);
  assert.equal(result.status, "observed");
  assert.equal(result.hash, live.hash);
  assert.equal(result.ledger, live.ledger);
  assert.equal(result.changes.length, 1);
  assert.deepEqual(result.changes[0], { action: "replaced", operation: 1, phase: "operation", before: hashA, after: hashB });
  assert.throws(() => readContractExecutableEvidence(record, "99".repeat(32), original), /valid record/);
});

test("creation, restoration and missing previous state remain distinct from a proved replacement", () => {
  assert.equal(readContractExecutableEvidence(transaction([{ type: 0, created: entry(original, 17) }]), live.hash, original).changes[0]?.action, "created");
  const restored = readContractExecutableEvidence(transaction([{ type: 4, restored: entry(original, 17) }]), live.hash, original);
  assert.equal(restored.changes[0]?.action, "restored");
  assert.equal(restored.changes[0]?.before, undefined);
  assert.equal(readContractExecutableEvidence(transaction([update(original, 34)]), live.hash, original).changes[0]?.action, "unpaired");
  assert.deepEqual(readContractExecutableEvidence(transaction([state(original, 17), update(original, 17)]), live.hash, original).changes, []);
  assert.equal(readContractExecutableEvidence({ ...live, result_meta_xdr: "bad" }, live.hash, original).status, "unavailable");
});
