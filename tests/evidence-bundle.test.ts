import assert from "node:assert/strict";
import { test } from "node:test";
import { createEvidenceBundle, verifyEvidenceBundle } from "../src/lib/evidence-bundle.mjs";

const id = "f".repeat(64);
const path = `/transactions/${id}`;
const mainnet = { network: "mainnet", history: null } as const;
const testnet = { network: "testnet", history: `128.${"c".repeat(64)}` } as const;

function input(data: unknown = { amount: "9007199254740993.0000000", ledger: 4294967295 }) {
  return { ...mainnet, kind: "transaction", subject: id, sections: [
    { name: "Transaction", state: "recorded", representation: "json", path, data },
    { name: "Historical quote", state: "unavailable", detail: "No quote was recorded." },
  ] } as const;
}

test("stable bundle digests preserve exact decimal amounts and ignore object key order", async () => {
  const bundle = await createEvidenceBundle(input());
  const ordered = await createEvidenceBundle(input({ ledger: 4294967295, amount: "9007199254740993.0000000" }));
  assert.equal(bundle.sha256, ordered.sha256);
  assert.match(bundle.sha256, /^[a-f0-9]{64}$/);
  const checked = await verifyEvidenceBundle(JSON.stringify(bundle));
  assert.deepEqual(checked, bundle);
  assert.deepEqual(checked.payload.sections[0].data, { amount: "9007199254740993.0000000", ledger: 4294967295 });
});

test("the same facts bound to different retained history generate different receipts", async () => {
  const main = await createEvidenceBundle(input());
  const sandbox = await createEvidenceBundle({ ...input(), ...testnet });
  assert.notEqual(main.sha256, sandbox.sha256);
  await assert.rejects(createEvidenceBundle({ ...input(), network: "testnet", history: null }), /history/i);
  await assert.rejects(createEvidenceBundle({ ...input(), network: "mainnet", history: testnet.history }), /history/i);
});

test("verifier rejects changed content, unexpected wire fields and oversized input", async () => {
  const bundle = await createEvidenceBundle(input());
  const changed = JSON.stringify(bundle).replace(".0000000", ".0000001");
  await assert.rejects(verifyEvidenceBundle(changed), /digest/i);
  await assert.rejects(verifyEvidenceBundle(JSON.stringify({ ...bundle, verified: true })), /format/i);
  await assert.rejects(verifyEvidenceBundle(" ".repeat(2 * 1024 * 1024 + 1)), /size/i);
});

test("the same digest cannot admit duplicate facts or numbers rounded by JSON parsing", async () => {
  const bundle = await createEvidenceBundle(input({ ledger: 1, amount: "1.0000000" }));
  const source = JSON.stringify(bundle);
  await assert.rejects(verifyEvidenceBundle(source.replace('"amount":"1.0000000"', '"amount":"9000.0000000","amoun\\u0074":"1.0000000"')), /duplicate/i);
  await assert.rejects(verifyEvidenceBundle(source.replace('"ledger":1', '"ledger":1.000000000000000000001')), /exact/i);
  await assert.rejects(verifyEvidenceBundle(source.replace('"ledger":1', '"ledger":1e0')), /exact/i);
  assert.deepEqual(await verifyEvidenceBundle(JSON.stringify(bundle, null, 2)), bundle);
});

test("exports reject imprecise numbers, ambiguous paths and false availability", async () => {
  await assert.rejects(createEvidenceBundle(input({ amount: 9007199254740992 })), /exact/i);
  await assert.rejects(createEvidenceBundle({ ...input(), sections: [{ ...input().sections[0], path: "//example.net/lookup" }] }), /path/i);
  await assert.rejects(createEvidenceBundle({ ...input(), sections: [{ ...input().sections[0], path: "/transactions/%2e%2e" }] }), /path/i);
  await assert.rejects(createEvidenceBundle({ ...input(), sections: [{ name: "missing", state: "unavailable", data: 0, representation: "json" }] }), /unavailable/i);
});

test("receipt identity is stable across attachments and scoped to the network and subject", async () => {
  const bare = await createEvidenceBundle(input());
  const extra = {
    name: "Historical quote", state: "recorded", path: "/prices/cex/candles", representation: "json",
    data: { currency: "USD", value: "1.50" },
  } as const;
  const enriched = await createEvidenceBundle({ ...input(), sections: [input().sections[0], extra] });
  assert.equal(bare.format, "stellar-explorer-evidence/v2");
  assert.ok(bare.receiptId && /^[a-f0-9]{64}$/.test(bare.receiptId));
  assert.equal(bare.receiptSubject, id);
  assert.equal(enriched.receiptId, bare.receiptId);
  assert.notEqual(enriched.sha256, bare.sha256);
  assert.equal(bare.attachments?.length, 1);
  assert.deepEqual(enriched.attachments?.[0], bare.attachments?.[0]);
  assert.equal(enriched.attachments?.[1].name, extra.name);
  assert.match(enriched.attachments?.[1].sha256 ?? "", /^[a-f0-9]{64}$/);

  const changed = await createEvidenceBundle({ ...input(), sections: [input().sections[0], { ...extra, data: { currency: "EUR", value: "1.50" } }] });
  assert.equal(changed.receiptId, bare.receiptId);
  assert.notEqual(changed.attachments?.[1].sha256, enriched.attachments?.[1].sha256);
  assert.notEqual((await createEvidenceBundle({ ...input(), ...testnet })).receiptId, bare.receiptId);
  assert.notEqual((await createEvidenceBundle({ ...input(), subject: "c".repeat(64) })).receiptId, bare.receiptId);
  assert.notEqual((await createEvidenceBundle({ ...input(), kind: "payment", subject: "4294967297" })).receiptId, bare.receiptId);
});

test("a v2 verifier checks each manifest identity and still accepts old evidence", async () => {
  const bundle = await createEvidenceBundle({
    ...input(), sections: [input().sections[0], { name: "Result", state: "recorded", path, representation: "xdr", data: "AAAA" }],
  });
  assert.ok(bundle.receiptId && bundle.attachments);
  const [record, result] = bundle.attachments;
  await assert.rejects(verifyEvidenceBundle(JSON.stringify({ ...bundle, receiptId: "c".repeat(64) })), /receipt.*(digest|identity)/i);
  await assert.rejects(verifyEvidenceBundle(JSON.stringify({ ...bundle, attachments: [record, { ...result, sha256: "c".repeat(64) }] })), /attachment.*digest/i);
  await assert.rejects(verifyEvidenceBundle(JSON.stringify({ ...bundle, attachments: [record, record] })), /attachment/i);
  await assert.rejects(verifyEvidenceBundle(JSON.stringify({ ...bundle, attachments: [result, record] })), /attachment/i);
  await assert.rejects(verifyEvidenceBundle(JSON.stringify({ ...bundle, attachments: [record, { ...result, trusted: true }] })), /format/i);
  await assert.rejects(verifyEvidenceBundle(JSON.stringify({ ...bundle, receiptSubject: "c".repeat(64) })), /receipt.*subject/i);

  const legacy = {
    format: "stellar-explorer-evidence/v1",
    payload: { ...mainnet, kind: "transaction", subject: id, sections: [{ name: "Transaction", state: "recorded", representation: "json", path, data: { ledger: 42 } }] },
    sha256: "e25937e67f69822462aa361c8ecf01bffe4f8810a05d130c0ed91742d258d61e",
  };
  assert.deepEqual(await verifyEvidenceBundle(JSON.stringify(legacy)), legacy);
});

test("Watch exports keep their window data in the legacy bundle format", async () => {
  const bundle = await createEvidenceBundle({
    ...input(), kind: "watch", subject: "C" + "A".repeat(55),
  });
  assert.equal(bundle.format, "stellar-explorer-evidence/v1");
  assert.equal(bundle.receiptId, undefined);
  assert.deepEqual(await verifyEvidenceBundle(JSON.stringify(bundle)), bundle);
});

test("sandbox history must be a string even if an array coerces to a valid witness", async () => {
  const malformed = {
    ...input({ ledger: 42 }), ...testnet, history: [testnet.history] as unknown as string,
    sections: [{ name: "Transaction", state: "recorded", representation: "json", path, data: { ledger: 42 } }],
  } as const;
  const checksummedLegacy = {
    format: "stellar-explorer-evidence/v1", payload: malformed,
    sha256: "3c7372608473d8fab071ded5e8fcb3fc96a4c76bf6766cee7dbaa06475427fdd",
  };
  await assert.rejects(createEvidenceBundle(malformed), /history/i);
  await assert.rejects(verifyEvidenceBundle(JSON.stringify(checksummedLegacy)), /history/i);
});
