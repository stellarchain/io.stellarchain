// Differential execution against the original WebAssembly module, in V8.
import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { dirname, resolve, join } from "node:path";
import { fixtureDigest } from "./decompiler-fixture-manifest.mjs";
const root = resolve(
  process.argv[2] ?? "docs/decompilation-roundtrip/faithful/fixtures/core-ops",
);
const receiptPath = join(dirname(root), "build-results.json");
const receipt = JSON.parse(await readFile(receiptPath, "utf8"));
const rows = Array.isArray(receipt?.fixtures) ? receipt.fixtures.filter(row => row?.folder === "core-ops") : [];
if (rows.length !== 1) throw Error(`Expected exactly one core-ops fixture receipt: ${receiptPath}`);
const [record] = rows;
const [originalBytes, rebuiltBytes] = await Promise.all([
  ["original.wasm", record.inputSha256],
  ["core_ops_fixture.wasm", record.rebuiltSha256],
].map(async ([file, expected]) => {
  const path = join(root, file);
  const bytes = await readFile(path);
  if (fixtureDigest(bytes) !== expected) throw Error(`Lifter core fixture digest mismatch: ${path}`);
  return bytes;
}));
const original = (await WebAssembly.instantiate(originalBytes)).instance.exports;
const rebuilt = (await WebAssembly.instantiate(rebuiltBytes)).instance.exports;
let seed = 0x51e11a2,
  comparisons = 0,
  traps = 0;
const random = () => {
  seed ^= seed << 13;
  seed ^= seed >>> 17;
  seed ^= seed << 5;
  return seed | 0;
};
const result = (fn, args) => {
  try {
    return { ok: fn(...args) };
  } catch (error) {
    assert.ok(error instanceof WebAssembly.RuntimeError);
    return { trap: true };
  }
};
function compare(name, args) {
  assert.equal(typeof original[name], "function", name);
  assert.equal(typeof rebuilt[name], "function", name);
  const a = result(original[name], args),
    b = result(rebuilt[name], args);
  assert.deepEqual(b, a, name + " " + args.map(String).join(", "));
  comparisons++;
  if (a.trap) traps++;
}
const operations = [
  "add",
  "sub",
  "mul",
  "div_s",
  "div_u",
  "rem_s",
  "rem_u",
  "and",
  "or",
  "xor",
  "shl",
  "shr_s",
  "shr_u",
  "rotl",
  "rotr",
  "eq",
  "ne",
  "lt_s",
  "lt_u",
  "gt_s",
  "gt_u",
  "le_s",
  "le_u",
  "ge_s",
  "ge_u",
];
for (const width of [32, 64]) {
  const value = () =>
    width === 32
      ? random()
      : BigInt.asIntN(64, (BigInt(random()) << 32n) | BigInt(random() >>> 0));
  const edges =
    width === 32
      ? [0, 1, -1, 0x7fffffff, -0x80000000, 31, 32, 33]
      : [0n, 1n, -1n, 0x7fffffffffffffffn, -0x8000000000000000n, 63n, 64n, 65n];
  for (const operation of operations) {
    const name = `i${width}_${operation}`;
    for (const a of edges) for (const b of edges) compare(name, [a, b]);
    for (let i = 0; i < 400; i++) compare(name, [value(), value()]);
  }
  for (const operation of [
    "clz",
    "ctz",
    "popcnt",
    "eqz",
    "extend8_s",
    "extend16_s",
  ]) {
    for (const a of edges) compare(`i${width}_${operation}`, [a]);
    for (let i = 0; i < 400; i++) compare(`i${width}_${operation}`, [value()]);
  }
}
for (let i = 0; i < 500; i++) {
  const a = random(),
    b = BigInt.asIntN(64, (BigInt(a) << 32n) | BigInt(random() >>> 0));
  compare("extend32_s", [b]);
  compare("wrap64", [b]);
  compare("extend32_u", [a]);
  compare("branch", [a]);
  compare("branch_table", [a]);
  compare("global", [b]);
  compare("loop_sum", [a & 255]);
  compare("signed_byte", [a]);
  compare("indirect", [a, i % 5]);
  compare("storeload", [i % 7 === 0 ? 65530 : a & 1023, b]);
}
for (const delta of [0, 1, 0, 1, 1, -1, 100]) {
  compare("grow", [delta]);
  compare("memory_size", []);
}
for (const value of [0, 65, 127, 255, 256, -1]) compare("bulk", [value]);
compare("drop_data", []);
compare("bulk", [0]);
const report = {
  checkedAt: new Date().toISOString(),
  engine: "Node " + process.version + " / V8",
  seed: "0x51e11a2",
  comparisons,
  matchingTraps: traps,
  scope:
    "integer MVP, sign extension, control flow, globals, indirect calls, checked memory, growth, bulk memory and passive data; no network calls",
};
await writeFile(
  join(root, "conformance.json"),
  JSON.stringify(report, null, 2) + "\n",
);
console.log(report);
