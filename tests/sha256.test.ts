import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "node:test";
import { hash as sdkHash } from "@stellar/stellar-sdk/base";
import { sha256 } from "../src/lib/sha256";

const hex = (bytes: Uint8Array) => Buffer.from(bytes).toString("hex");
const expected = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");
/** Bytes that depend on the length and the position, so a misplaced block shows. */
const sample = (length: number, salt = 0) => Uint8Array.from({ length }, (_, index) => (index * 131 + length * 17 + salt) & 0xff);

test("the published SHA-256 examples", () => {
  const text = (value: string) => new TextEncoder().encode(value);
  assert.equal(hex(sha256(text(""))), "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855");
  assert.equal(hex(sha256(text("abc"))), "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
  assert.equal(hex(sha256(text("abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq"))),
    "248d6a61d20638b8e5c026930c3e6039a33ce45964ff2167f6ecedd419db06c1");
});

test("every length across four blocks hashes as node:crypto does", () => {
  // 55, 56, 63, 64 and 65 bytes are where the padding changes shape.
  for (let length = 0; length <= 260; length++) assert.equal(hex(sha256(sample(length))), expected(sample(length)), `length ${length}`);
});

test("long messages and every byte value hash as node:crypto does", () => {
  for (const length of [1_000, 4_095, 4_096, 4_097, 65_536, 1_000_003]) {
    assert.equal(hex(sha256(sample(length, 7))), expected(sample(length, 7)), `length ${length}`);
  }
  for (const fill of [0x00, 0xff, 0x80, 0x7f]) {
    const bytes = new Uint8Array(119).fill(fill);
    assert.equal(hex(sha256(bytes)), expected(bytes), `fill ${fill}`);
  }
});

test("a view into a larger buffer hashes only its own bytes, and the input is left untouched", () => {
  const whole = sample(300);
  const view = whole.subarray(37, 37 + 150);
  const before = hex(whole);
  assert.equal(hex(sha256(view)), expected(view));
  assert.equal(hex(whole), before);
});

test("it is the hash the Stellar SDK uses", () => {
  for (const length of [0, 1, 32, 76, 124, 500]) assert.equal(hex(sha256(sample(length, 3))), hex(sdkHash(sample(length, 3))));
});
