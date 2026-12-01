import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { StrKey, xdr } from "@stellar/stellar-sdk/base";
import { encodeAccountKey, readCloseValue as readForLedger } from "../src/lib/ledger-close-value";
import { ledgerCloseMilliseconds } from "../src/lib/ledger-detail-read";

// 200 consecutive Mainnet ledgers as Orion served them.
const fixture = JSON.parse(readFileSync(new URL("./fixtures/ledger-headers.json", import.meta.url), "utf8")) as { records: { sequence: number; closed_at: string; header_xdr: string }[] };
const newest = fixture.records[0];
const readCloseValue = (headerXdr: string) => readForLedger(headerXdr, newest.sequence);

/** What the SDK reads from the same header: the oracle for the byte reader. */
function viaSdk(headerXdr: string) {
  const json = xdr.LedgerHeader.fromXDR(headerXdr, "base64").toJSON() as { scp_value: { close_time: string; upgrades: unknown[]; ext: unknown } };
  const ext = json.scp_value.ext;
  const kind = typeof ext === "string" ? ext : Object.keys(ext as object)[0];
  const body = typeof ext === "string" ? null : ((ext as Record<string, unknown>)[kind] as Record<string, unknown>);
  const signature = (body?.lc_value_signature ?? body) as { node_id?: string } | null;
  return {
    kind,
    leader: signature?.node_id ?? null,
    closeMs: body?.close_time_ms ? Number(body.close_time_ms) : Number(json.scp_value.close_time) * 1000,
    upgrades: json.scp_value.upgrades.length,
  };
}

// A header is rebuilt around a chosen closed value: the real bytes before the upgrade list, a new
// upgrade list and signature variant, then the real bytes after the original value.
const real = Uint8Array.from(Buffer.from(newest.header_xdr, "base64"));
const BEFORE = 4 + 32 + 32 + 8;
const REAL_VALUE_END = BEFORE + 4 + 4 + 8 + 36 + 68;
const u32 = (value: number) => {
  const out = new Uint8Array(4);
  new DataView(out.buffer).setUint32(0, value);
  return out;
};
const u64 = (value: bigint) => {
  const out = new Uint8Array(8);
  new DataView(out.buffer).setBigUint64(0, value);
  return out;
};
const NODE = new Uint8Array(32).map((_, index) => index * 7 + 1);
const NODE_KEY = StrKey.encodeEd25519PublicKey(Buffer.from(NODE));
const nodeId = [u32(0), NODE];
const signature = [u32(64), new Uint8Array(64).fill(9)];
const proposedEmptySet = [new Uint8Array(32).fill(1), new Uint8Array(32).fill(2), u32(30)];
const CLOSE_MS = BigInt(1795815943497);
function header(ext: Uint8Array[], upgrades: Uint8Array[] = []): string {
  const list = [u32(upgrades.length), ...upgrades.flatMap((upgrade) => [u32(upgrade.length), upgrade, new Uint8Array((4 - (upgrade.length % 4)) % 4)])];
  return Buffer.concat([real.subarray(0, BEFORE), ...list, ...ext, real.subarray(REAL_VALUE_END)]).toString("base64");
}
const VARIANTS = {
  basic: header([u32(0)]),
  signed: header([u32(1), ...nodeId, ...signature]),
  emptySet: header([u32(2), ...proposedEmptySet, ...nodeId, ...signature]),
  signedMs: header([u32(3), u64(CLOSE_MS), ...nodeId, ...signature]),
  emptySetMs: header([u32(4), u64(CLOSE_MS), ...proposedEmptySet, ...nodeId, ...signature]),
};

test("a live header names the validator that introduced the closed value, and its close time to the millisecond", () => {
  assert.equal(newest.sequence, 65705973);
  assert.deepEqual(readCloseValue(newest.header_xdr), {
    leader: "GARYGQ5F2IJEBCZJCBNPWNWVDOFK7IBOHLJKKSG2TMHDQKEEC6P4PE4V",
    closeMs: 1795815943497,
    precise: true,
    empty: false,
    upgrades: 0,
  });
  // The header's own close time and the record's closed_at are the same second.
  assert.equal(new Date(1795815943497).toISOString().slice(0, 19) + "Z", newest.closed_at);
});

test("a ledger record uses exact header milliseconds only for a matching sequence and reported time", () => {
  assert.equal(ledgerCloseMilliseconds(newest), Number(CLOSE_MS));
  assert.equal(ledgerCloseMilliseconds({ ...newest, sequence: newest.sequence - 1 }), Date.parse(newest.closed_at));
  const later = new Date(Date.parse(newest.closed_at) + 1000).toISOString();
  assert.equal(ledgerCloseMilliseconds({ ...newest, closed_at: later }), Date.parse(later));
});

test("every header in a live window reads as the SDK reads it", () => {
  assert.equal(fixture.records.length, 200);
  for (const record of fixture.records) {
    const expected = viaSdk(record.header_xdr), value = readForLedger(record.header_xdr, record.sequence);
    assert.ok(value, `ledger ${record.sequence}`);
    assert.equal(value.leader, expected.leader, `leader of ledger ${record.sequence}`);
    assert.equal(value.closeMs, expected.closeMs, `close time of ledger ${record.sequence}`);
    assert.ok(StrKey.isValidEd25519PublicKey(value.leader!));
  }
});

test("each signature variant is read, and the rebuilt headers are valid to the SDK", () => {
  const seconds = Number(new DataView(real.buffer).getBigUint64(4 + 32 + 32)) * 1000;
  const expected = {
    basic: { kind: "basic", leader: null, closeMs: seconds, precise: false, empty: false },
    signed: { kind: "signed", leader: NODE_KEY, closeMs: seconds, precise: false, empty: false },
    emptySet: { kind: "empty_tx_set", leader: NODE_KEY, closeMs: seconds, precise: false, empty: true },
    signedMs: { kind: "signed_ms", leader: NODE_KEY, closeMs: Number(CLOSE_MS), precise: true, empty: false },
    emptySetMs: { kind: "empty_tx_set_ms", leader: NODE_KEY, closeMs: Number(CLOSE_MS), precise: true, empty: true },
  };
  for (const [name, headerXdr] of Object.entries(VARIANTS)) {
    const { kind, ...want } = expected[name as keyof typeof expected];
    const sdk = viaSdk(headerXdr);
    assert.equal(sdk.kind, kind, name);
    assert.equal(sdk.leader, want.leader, `${name}: SDK leader`);
    assert.deepEqual(readCloseValue(headerXdr), { ...want, upgrades: 0 }, name);
  }
});

test("upgrades before the signature are counted and skipped, whatever their padding", () => {
  // Lengths 5 and 8: one padded to a four-byte boundary, one already on it.
  const upgrades = [new Uint8Array(5).fill(3), new Uint8Array(8).fill(4)];
  const headerXdr = header([u32(3), u64(CLOSE_MS), ...nodeId, ...signature], upgrades);
  assert.equal(viaSdk(headerXdr).upgrades, 2);
  assert.deepEqual(readCloseValue(headerXdr), { leader: NODE_KEY, closeMs: Number(CLOSE_MS), precise: true, empty: false, upgrades: 2 });
  const full = header([u32(1), ...nodeId, ...signature], Array.from({ length: 6 }, () => new Uint8Array(128).fill(5)));
  assert.equal(readCloseValue(full)?.upgrades, 6);
  assert.equal(readCloseValue(full)?.leader, NODE_KEY);
});

test("a header that cannot be read gives null, never a guessed validator", () => {
  assert.equal(readCloseValue(""), null);
  assert.equal(readCloseValue("not base64 !!"), null);
  // Cut inside the fixed fields, inside the upgrade list and inside the signature.
  for (const length of [10, BEFORE + 2, BEFORE + 4 + 2, BEFORE + 4 + 4 + 8 + 20]) assert.equal(readCloseValue(Buffer.from(real.subarray(0, length)).toString("base64")), null, `cut at ${length}`);
  // A variant this reader does not know, more upgrades than the protocol allows, an oversized upgrade, a key type that is not ed25519.
  assert.equal(readCloseValue(header([u32(9), ...nodeId, ...signature])), null);
  assert.equal(readCloseValue(Buffer.concat([real.subarray(0, BEFORE), u32(7), real.subarray(BEFORE + 4)]).toString("base64")), null);
  assert.equal(readCloseValue(Buffer.concat([real.subarray(0, BEFORE), u32(1), u32(129), new Uint8Array(132), u32(1), ...nodeId, ...signature]).toString("base64")), null);
  assert.equal(readCloseValue(header([u32(1), u32(1), NODE, ...signature])), null);
});

test("the sequence is read only after the bounded signature and both header hashes", () => {
  const signed = Buffer.from(VARIANTS.signed, "base64");
  const signatureOffset = BEFORE + 4 + 4 + 36;
  for (const length of [signatureOffset + 4, signatureOffset + 4 + 64]) {
    assert.equal(readCloseValue(signed.subarray(0, length).toString("base64")), null);
  }
  signed.writeUInt32BE(65, signatureOffset);
  assert.equal(readCloseValue(signed.toString("base64")), null);
  for (const candidate of Object.values(VARIANTS)) {
    assert.equal(readForLedger(candidate, newest.sequence - 1), null);
    assert.equal(readForLedger(candidate, 0), null);
  }
});

test("the reader requires a string and respects opaque XDR padding", () => {
  assert.equal(readForLedger([newest.header_xdr], newest.sequence), null);
  const signed = Buffer.from(VARIANTS.signed, "base64");
  const signatureOffset = BEFORE + 4 + 4 + 36;
  signed.writeUInt32BE(63, signatureOffset);
  const paddingOffset = signatureOffset + 4 + 63;
  signed[paddingOffset] = 0;
  const valid = signed.toString("base64");
  assert.equal(readCloseValue(valid)?.leader, viaSdk(valid).leader);

  signed[paddingOffset] = 255;
  const paddedSignature = signed.toString("base64");
  assert.throws(() => viaSdk(paddedSignature), /non-zero XDR padding/);
  assert.equal(readCloseValue(paddedSignature), null);

  const withUpgrade = Buffer.from(header([u32(1), ...nodeId, ...signature], [Uint8Array.of(1)]), "base64");
  withUpgrade[BEFORE + 4 + 4 + 1] = 255;
  const paddedUpgrade = withUpgrade.toString("base64");
  assert.throws(() => viaSdk(paddedUpgrade), /non-zero XDR padding/);
  assert.equal(readCloseValue(paddedUpgrade), null);
});

test("a key encodes to the same address the SDK gives", () => {
  for (const seed of [0, 1, 127, 255]) {
    const key = new Uint8Array(32).map((_, index) => (index * 31 + seed) & 255);
    assert.equal(encodeAccountKey(key), StrKey.encodeEd25519PublicKey(Buffer.from(key)));
  }
});
