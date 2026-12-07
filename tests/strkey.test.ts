import { strict as assert } from "node:assert";
import { createHash } from "node:crypto";
import { test } from "node:test";
import { StrKey as Sdk } from "@stellar/stellar-sdk/base";
import { StrKey } from "../src/lib/strkey";

// src/lib/strkey.ts replaces the SDK's StrKey on every page. It is correct when it gives the
// SDK's answer, so each case here asks both.

const bytes = (seed: string, length: number) => {
  const out = new Uint8Array(length);
  for (let filled = 0, round = 0; filled < length; round++) {
    const block = createHash("sha256").update(`${seed}:${round}`).digest();
    out.set(block.subarray(0, Math.min(32, length - filled)), filled);
    filled += 32;
  }
  return out;
};
const signedPayload = (seed: string, length: number) => {
  const framed = new Uint8Array(36 + Math.ceil(length / 4) * 4);
  framed.set(bytes(seed, 32));
  new DataView(framed.buffer).setUint32(32, length);
  framed.set(bytes(`${seed}:payload`, length), 36);
  return framed;
};
const claimable = (seed: string) => Uint8Array.of(0, ...bytes(seed, 32));

type Name = keyof typeof StrKey;
const validators = (Object.keys(StrKey) as Name[]).filter(name => name.startsWith("isValid"));
const decoders = (Object.keys(StrKey) as Name[]).filter(name => name.startsWith("decode"));
const call = (subject: object, name: string, value: unknown): unknown =>
  (subject as Record<string, (value: unknown) => unknown>)[name](value);
const outcome = (subject: object, name: string, value: unknown) => {
  try { return { value: call(subject, name, value) }; } catch { return { threw: true }; }
};

/** Every address kind the SDK can spell, from the same bytes. */
const addresses = (seed: string) => [
  Sdk.encodeEd25519PublicKey(bytes(seed, 32)),
  Sdk.encodeMed25519PublicKey(bytes(seed, 40)),
  Sdk.encodeContract(bytes(seed, 32)),
  Sdk.encodeMuxedContract(bytes(seed, 40)),
  Sdk.encodeLiquidityPool(bytes(seed, 32)),
  Sdk.encodeClaimableBalance(claimable(seed)),
  Sdk.encodePreAuthTx(bytes(seed, 32)),
  Sdk.encodeSha256Hash(bytes(seed, 32)),
  Sdk.encodeSignedPayload(signedPayload(seed, 1 + (seed.length * 7) % 64)),
  Sdk.encodeEd25519SecretSeed(bytes(seed, 32)),
];

function agree(value: unknown, label: string) {
  for (const name of validators) assert.equal(call(StrKey, name, value), call(Sdk, name, value), `${name}(${label})`);
  for (const name of decoders) assert.deepEqual(outcome(StrKey, name, value), outcome(Sdk, name, value), `${name}(${label})`);
}

test("every kind of address is judged and decoded as the SDK does", () => {
  for (let index = 0; index < 60; index++) for (const address of addresses(`seed-${index}`)) agree(address, address);
});

test("an address spells exactly what the SDK spells for the same bytes", () => {
  for (let index = 0; index < 60; index++) {
    const seed = `encode-${index}`;
    assert.equal(StrKey.encodeEd25519PublicKey(bytes(seed, 32)), Sdk.encodeEd25519PublicKey(bytes(seed, 32)));
    assert.equal(StrKey.encodeContract(bytes(seed, 32)), Sdk.encodeContract(bytes(seed, 32)));
    assert.equal(StrKey.encodeLiquidityPool(bytes(seed, 32)), Sdk.encodeLiquidityPool(bytes(seed, 32)));
    assert.equal(StrKey.encodeClaimableBalance(claimable(seed)), Sdk.encodeClaimableBalance(claimable(seed)));
  }
  // Edges of the checksum and of base32's bit packing.
  for (const fill of [0x00, 0xff, 0x80, 0x01]) {
    const data = new Uint8Array(32).fill(fill);
    assert.equal(StrKey.encodeEd25519PublicKey(data), Sdk.encodeEd25519PublicKey(data));
    assert.equal(StrKey.encodeContract(data), Sdk.encodeContract(data));
  }
});

test("a decoded address encodes back to itself", () => {
  const key = Sdk.encodeEd25519PublicKey(bytes("round", 32));
  assert.equal(StrKey.encodeEd25519PublicKey(StrKey.decodeEd25519PublicKey(key)), key);
  const contract = Sdk.encodeContract(bytes("round", 32));
  assert.equal(StrKey.encodeContract(StrKey.decodeContract(contract)), contract);
  const muxed = Sdk.encodeMed25519PublicKey(bytes("round", 40));
  assert.equal(StrKey.encodeEd25519PublicKey(StrKey.decodeMed25519PublicKey(muxed).subarray(0, 32)), key);
});

test("one wrong character anywhere is refused, as the SDK refuses it", () => {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  for (const address of addresses("mutate")) {
    for (let position = 0; position < address.length; position++) {
      const replacement = alphabet[(alphabet.indexOf(address[position]) + 1 + position) % 32];
      const changed = address.slice(0, position) + replacement + address.slice(position + 1);
      agree(changed, `${address} with ${replacement} at ${position}`);
    }
  }
});

test("other spellings of an address are refused: lower case, padding, spaces, wrong lengths and stray trailing bits", () => {
  for (const address of addresses("spelling")) {
    const last = address.at(-1)!;
    const variants = [
      address.toLowerCase(), ` ${address}`, `${address} `, `${address}=`, `${address}A`, `${address}AA`, address.slice(1),
      address.slice(0, -1), address.slice(0, -2), address + address, `${address.slice(0, -1)}0`, `${address.slice(0, -1)}1`,
      `${address.slice(0, -1)}8`, `${address.slice(0, -1)}é`, `${address.slice(0, -1)}\u{1F600}`,
      // The same leading bits with the unused trailing bits set.
      address.slice(0, -1) + "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567"[("ABCDEFGHIJKLMNOPQRSTUVWXYZ234567".indexOf(last) | 1)],
    ];
    for (const variant of variants) agree(variant, JSON.stringify(variant));
  }
});

test("values that are not text are not addresses", () => {
  for (const value of [undefined, null, 0, 56, {}, [], true, Symbol.iterator, new Uint8Array(56), ""]) {
    for (const name of validators) assert.equal(call(StrKey, name, value), false, `${name}(${String(value)})`);
    for (const name of validators) assert.equal(call(Sdk, name, value), false, `SDK ${name}(${String(value)})`);
  }
});

test("a signed payload must frame itself: a length of 1 to 64 and zero padding", () => {
  // Spelled without the SDK's own encoder, which refuses to write a malformed payload.
  const frame = (length: number, declared: number, pad = 0) => {
    const data = signedPayload("frame", length);
    new DataView(data.buffer).setUint32(32, declared);
    if (pad) data[data.length - 1] = pad;
    return spell(15 << 3, data);
  };
  for (const [length, declared, pad] of [[1, 1, 0], [64, 64, 0], [5, 5, 0], [5, 0, 0], [5, 65, 0], [5, 6, 0], [5, 9, 0], [5, 5, 7], [8, 4, 0]] as const) {
    agree(frame(length, declared, pad), `signed payload of ${length} declared ${declared} pad ${pad}`);
  }
});

test("a claimable balance address must name the one kind of balance id", () => {
  for (const discriminant of [0, 1, 255]) {
    agree(spell(1 << 3, Uint8Array.of(discriminant, ...bytes("balance", 32))), `claimable balance discriminant ${discriminant}`);
  }
});

test("a version byte the explorer does not read is not mistaken for one it does", () => {
  for (const version of [0, 3 << 3, 31 << 3, (6 << 3) | 1, (2 << 3) | 7]) {
    for (const length of [32, 33, 40]) agree(spell(version, bytes("version", length)), `version ${version} with ${length} bytes`);
  }
});

/** Base32 of a version byte, data and its checksum, written here so malformed values can be spelled. */
function spell(version: number, data: Uint8Array) {
  const payload = Uint8Array.of(version, ...data);
  let crc = 0;
  for (const byte of payload) {
    crc ^= byte << 8;
    for (let bit = 0; bit < 8; bit++) crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
  }
  const all = Uint8Array.of(...payload, crc & 0xff, crc >> 8);
  let text = "", held = 0, bits = 0;
  for (const byte of all) {
    held = (held << 8) | byte; bits += 8;
    while (bits >= 5) { bits -= 5; text += "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567"[(held >>> bits) & 31]; }
    held &= (1 << bits) - 1;
  }
  return bits ? text + "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567"[(held << (5 - bits)) & 31] : text;
}
