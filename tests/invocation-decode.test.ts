import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "node:test";
import { Address, nativeToScVal, StrKey, xdr } from "@stellar/stellar-sdk/base";
import { decodeInvocation, type EvidenceOperation } from "../src/lib/transaction-evidence";

// A row names the contract and function of a Soroban call without the SDK's XDR runtime.
// What it names must be what the SDK reads from the same two arguments, for any bytes at all.

/** The decoding this replaces, as the SDK does it. */
function sdkDecode(first: string, second: string) {
  try {
    const target = xdr.ScVal.fromXdr(first, "base64");
    if (target.type !== "scvAddress" || target.address.type !== "scAddressTypeContract") return null;
    const method = xdr.ScVal.fromXdr(second, "base64");
    if (method.type !== "scvSymbol") return null;
    const functionName = method.sym.asStringOrBytes();
    if (typeof functionName !== "string") return null;
    return { contract: StrKey.encodeContract(target.address.contractId.toXdrObject()), functionName };
  } catch {
    return null;
  }
}

const base64 = (bytes: Uint8Array) => Buffer.from(bytes).toString("base64");
const seeded = (seed: string, length = 32) => Uint8Array.from(createHash("sha512").update(seed).digest().subarray(0, length));
const contractId = (seed: string) => StrKey.encodeContract(seeded(seed));
const addressArgument = (contract: string) => new Address(contract).toScVal().toXdr("base64");
const symbolArgument = (name: string) => xdr.ScVal.scvSymbol(name).toXdr("base64");
/** A symbol value written byte by byte, so that lengths and padding the SDK would never write can be tried. */
function rawSymbol(content: Uint8Array, declared = content.length, padding?: Uint8Array) {
  const pad = padding ?? new Uint8Array((4 - (content.length % 4)) % 4);
  const bytes = new Uint8Array(8 + content.length + pad.length);
  new DataView(bytes.buffer).setUint32(0, 15);
  new DataView(bytes.buffer).setUint32(4, declared);
  bytes.set(content, 8);
  bytes.set(pad, 8 + content.length);
  return base64(bytes);
}
const call = (first: string, second: string, rest: { value: string; type?: string }[] = []): EvidenceOperation => ({
  type: "invoke_host_function", function: "HostFunctionTypeHostFunctionTypeInvokeContract",
  parameters: [{ value: first, type: "Address" }, { value: second, type: "Sym" }, ...rest],
} as unknown as EvidenceOperation);

let compared = 0;
function agree(first: string, second: string, label: string) {
  const expected = sdkDecode(first, second);
  const actual = decodeInvocation(call(first, second));
  assert.deepEqual(actual && { contract: actual.contract, functionName: actual.functionName }, expected, label);
  compared++;
  return expected;
}

const target = addressArgument(contractId("target"));
const method = symbolArgument("transfer");

test("a call names its contract and function exactly as the SDK reads them", () => {
  const alphabet = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_";
  for (let length = 0; length <= 32; length++) {
    const name = Array.from({ length }, (_, index) => alphabet[(index * 7 + length * 3) % alphabet.length]).join("");
    const contract = contractId(`contract-${length}`);
    const expected = agree(addressArgument(contract), symbolArgument(name), `symbol of ${length}`);
    assert.deepEqual(expected, { contract, functionName: name });
  }
  for (const fill of [0x00, 0xff]) {
    const contract = StrKey.encodeContract(new Uint8Array(32).fill(fill));
    assert.deepEqual(agree(addressArgument(contract), method, `contract of ${fill}`), { contract, functionName: "transfer" });
  }
});

test("the remaining arguments are passed through untouched", () => {
  const rest = [{ value: nativeToScVal(7, { type: "u32" }).toXdr("base64"), type: "U32" }, { value: "not xdr at all", type: "?" }];
  assert.deepEqual(decodeInvocation(call(target, method, rest))?.arguments, rest);
  assert.deepEqual(decodeInvocation(call(target, method))?.arguments, []);
});

test("a first argument that is not a contract address names no call", () => {
  const account = StrKey.encodeEd25519PublicKey(seeded("account"));
  const others = [
    new Address(account).toScVal(),
    xdr.ScVal.scvSymbol("transfer"), xdr.ScVal.scvString("transfer"), xdr.ScVal.scvBytes(seeded("bytes", 32)),
    xdr.ScVal.scvVoid(), xdr.ScVal.scvU32(18), xdr.ScVal.scvBool(true), xdr.ScVal.scvVec([new Address(contractId("inner")).toScVal()]),
    nativeToScVal(BigInt(1), { type: "i128" }), nativeToScVal(BigInt(18), { type: "u64" }),
  ];
  for (const value of others) assert.equal(agree(value.toXdr("base64"), method, value.type), null);
  // Every address kind the ledger defines, with a body of each plausible size.
  for (let kind = 0; kind <= 6; kind++) for (const size of [28, 32, 33, 36, 40, 44]) {
    const bytes = new Uint8Array(8 + size);
    new DataView(bytes.buffer).setUint32(0, 18);
    new DataView(bytes.buffer).setUint32(4, kind);
    bytes.set(seeded(`kind-${kind}`, 64).subarray(0, size), 8);
    agree(base64(bytes), method, `address kind ${kind} of ${size} bytes`);
  }
});

test("a second argument that is not a symbol names no call", () => {
  const others = [
    xdr.ScVal.scvString("transfer"), xdr.ScVal.scvBytes(new TextEncoder().encode("transfer")), xdr.ScVal.scvVoid(),
    xdr.ScVal.scvU32(15), new Address(contractId("method")).toScVal(), xdr.ScVal.scvVec([xdr.ScVal.scvSymbol("transfer")]),
  ];
  for (const value of others) assert.equal(agree(target, value.toXdr("base64"), value.type), null);
});

test("a symbol's declared length, padding and text are held to the SDK's rules", () => {
  const text = (value: string) => new TextEncoder().encode(value);
  const cases: [string, string][] = [
    ["33 bytes", rawSymbol(text("a".repeat(33)))],
    ["64 bytes", rawSymbol(text("a".repeat(64)))],
    ["length above the content", rawSymbol(text("abcd"), 5)],
    ["length below the content", rawSymbol(text("abcdefgh"), 4)],
    ["length of four billion", rawSymbol(text("abcd"), 0xffffffff)],
    ["non-zero padding", rawSymbol(text("abc"), 3, Uint8Array.of(1))],
    ["padding of four bytes", rawSymbol(text("abcd"), 4, new Uint8Array(4))],
    ["no padding", rawSymbol(text("abc"), 3, new Uint8Array(0))],
    ["a zero byte inside", rawSymbol(Uint8Array.of(97, 0, 98, 99))],
    ["only zero bytes", rawSymbol(new Uint8Array(4))],
    ["invalid UTF-8", rawSymbol(Uint8Array.of(0xff, 0xfe, 0x61, 0x62))],
    ["a lone continuation byte", rawSymbol(Uint8Array.of(0x61, 0x80, 0x62, 0x63))],
    ["an overlong encoding", rawSymbol(Uint8Array.of(0xc0, 0xaf, 0x61, 0x62))],
    ["an encoded surrogate", rawSymbol(Uint8Array.of(0xed, 0xa0, 0x80, 0x61))],
    ["a truncated sequence", rawSymbol(Uint8Array.of(0x61, 0x62, 0xe2, 0x82))],
    ["a byte order mark", rawSymbol(Uint8Array.of(0xef, 0xbb, 0xbf, 0x61))],
    ["valid multi-byte text", rawSymbol(text("né€😀"))],
    ["spaces and punctuation", rawSymbol(text("a b-c.d"))],
    ["empty", rawSymbol(new Uint8Array(0))],
  ];
  for (const [label, encoded] of cases) agree(target, encoded, label);
});

test("truncated, extended and altered bytes are refused wherever the SDK refuses them", () => {
  const first = Buffer.from(target, "base64"), second = Buffer.from(symbolArgument("transfer_from"), "base64");
  for (let length = 0; length < first.length; length++) agree(base64(first.subarray(0, length)), method, `address cut to ${length}`);
  for (let length = 0; length < second.length; length++) agree(target, base64(second.subarray(0, length)), `symbol cut to ${length}`);
  for (const extra of [[0], [0, 0, 0, 0], [1], [0, 0, 0, 1], [0, 0, 0, 0, 0, 0, 0, 0]]) {
    agree(base64(Uint8Array.of(...first, ...extra)), method, `address with ${extra.length} more`);
    agree(target, base64(Uint8Array.of(...second, ...extra)), `symbol with ${extra.length} more`);
  }
  for (const [name, bytes] of [["address", first], ["symbol", second]] as const) {
    for (let index = 0; index < bytes.length; index++) for (const change of [0x01, 0x80, 0xff]) {
      const altered = Uint8Array.from(bytes);
      altered[index] ^= change;
      if (name === "address") agree(base64(altered), method, `address byte ${index} ^ ${change}`);
      else agree(target, base64(altered), `symbol byte ${index} ^ ${change}`);
    }
  }
});

test("base64 is read as the SDK reads it: either alphabet, optional padding, nothing else", () => {
  // Contracts whose encodings use both special characters of each alphabet.
  for (let index = 0; index < 40; index++) {
    const standard = addressArgument(contractId(`alphabet-${index}`));
    const urlSafe = standard.replace(/\+/g, "-").replace(/\//g, "_");
    for (const [label, value] of [
      ["standard", standard], ["URL-safe", urlSafe], ["unpadded", standard.replace(/=+$/, "")],
      ["with a space", `${standard.slice(0, 9)} ${standard.slice(9)}`], ["with a newline", `${standard}\n`],
      ["with an invalid character", `${standard.slice(0, 9)}*${standard.slice(10)}`], ["one character short", standard.slice(0, -3)],
      ["doubled", standard + standard], ["lower case", standard.toLowerCase()],
    ] as const) agree(value, method, `${label} #${index}`);
  }
  for (const value of ["", "=", "====", "A", "AA", "AAA", "not base64!", "éééé", "😀"]) {
    agree(value, method, `address ${JSON.stringify(value)}`);
    agree(target, value, `symbol ${JSON.stringify(value)}`);
  }
});

test("random bytes never name a call the SDK would not name", () => {
  for (let round = 0; round < 3000; round++) {
    const length = round % 64;
    const noise = seeded(`noise-${round}`, 64).subarray(0, length);
    // Half the rounds keep a plausible header so the body rules are exercised.
    if (round % 2 && length >= 8) noise.set(round % 4 === 1 ? [0, 0, 0, 18, 0, 0, 0, 1] : [0, 0, 0, 15, 0, 0, 0, length % 36]);
    agree(base64(noise), method, `noise as address #${round}`);
    agree(target, base64(noise), `noise as symbol #${round}`);
  }
});

test("only a contract invocation with at least two readable arguments names a call", () => {
  const parameters = [{ value: target, type: "Address" }, { value: method, type: "Sym" }];
  const base = { type: "invoke_host_function", parameters };
  const names = (extra: object) => decodeInvocation({ ...base, ...extra } as unknown as EvidenceOperation) !== null;
  assert.ok(names({ function: "HostFunctionTypeHostFunctionTypeInvokeContract" }));
  assert.ok(names({ function: "invoke_contract" }));
  assert.ok(names({ function: "" }), "a record that omits the host function");
  assert.ok(names({}));
  assert.ok(!names({ function: "HostFunctionTypeHostFunctionTypeCreateContract" }));
  assert.ok(!names({ function: "upload_wasm" }));
  assert.ok(!names({ function: 7 }));
  assert.ok(!names({ type: "payment" }));
  assert.ok(!names({ parameters: [parameters[0]] }));
  assert.ok(!names({ parameters: [] }));
  assert.ok(!names({ parameters: null }));
  assert.ok(!names({ parameters: [{ value: 7 }, parameters[1]] }));
  assert.ok(!names({ parameters: [parameters[0], { type: "Sym" }] }));
});

test("the comparison covered what it claims", () => {
  assert.ok(compared > 6500, `${compared} comparisons`);
});
