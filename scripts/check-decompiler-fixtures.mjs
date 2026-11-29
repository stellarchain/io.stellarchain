import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fixtureDigest, fixtureManifestPath, fixtureRoot as root, readFixtureManifest, verifyFixtureDigest } from "./decompiler-fixture-manifest.mjs";

const args = process.argv.slice(2);
if (args.length && (args.length !== 2 || args[0] !== "--capture"))
  throw Error("Usage: node scripts/check-decompiler-fixtures.mjs [--capture research-directory]");
const source = args.length ? resolve(args[1]) : null;
const { manifest, entries } = readFixtureManifest();
function freezeRecord(path, bytes) {
  // Retain the exact historical assertions without unrelated compiler logs or
  // machine paths. sourceSha256 pins the complete original research record.
  if (path === "faithful/results.json") {
    const record = JSON.parse(bytes);
    return Buffer.from(JSON.stringify({
      hostConformance: { exitCode: record.hostConformance.exitCode },
      samples: record.samples.map(({ label, inputSha256, sourceSha256, sourceUntouched, validWasm, specPreserved, environmentPreserved }) =>
        ({ label, inputSha256, sourceSha256, sourceUntouched, validWasm, specPreserved, environmentPreserved })),
    }, null, 2) + "\n");
  }
  if (path === "expanded-builds/results.json") {
    const record = JSON.parse(bytes);
    return Buffer.from(JSON.stringify({
      summary: { attempted: record.summary.attempted, compiled: record.summary.compiled },
      samples: record.samples.map(({ id, inputSha256, sourceSha256 }) => ({ id, inputSha256, sourceSha256 })),
    }, null, 2) + "\n");
  }
  return bytes;
}
function fixturePaths(directory, extension) {
  return new Set(readdirSync(directory, { recursive: true, withFileTypes: true })
    .filter(entry => !entry.isDirectory() && extension.test(entry.name))
    .map(entry => relative(directory, join(entry.parentPath, entry.name)).split(sep).join("/")));
}

function verifyStellarExampleFixtures() {
  const directory = resolve(root, "../stellar-examples");
  const provenance = JSON.parse(readFileSync(join(directory, "provenance.json"), "utf8"));
  if (!Array.isArray(provenance?.samples) || !provenance.samples.length)
    throw Error("Invalid Stellar example provenance");
  const pins = new Map();
  for (const sample of provenance.samples) {
    const { name, inputSha256, referenceSha256 } = sample ?? {};
    const original = `${name}/original.wasm`;
    if (typeof name !== "string" || !/^[a-zA-Z0-9_-]+$/.test(name) || pins.has(original) ||
        [inputSha256, referenceSha256].some(pin => typeof pin !== "string" || !/^[a-f0-9]{64}$/.test(pin)))
      throw Error("Invalid or duplicate Stellar example provenance entry");
    pins.set(original, inputSha256);
    pins.set(`${name}/reference.rs`, referenceSha256);
  }
  const observed = fixturePaths(directory, /\.(wasm|rs)$/);
  for (const path of observed) {
    if (!pins.has(path)) throw Error("Unlisted Stellar example fixture: " + path);
  }
  for (const [path, pin] of pins) {
    if (!observed.has(path)) throw Error("Missing Stellar example fixture: " + path);
    if (fixtureDigest(readFileSync(join(directory, path))) !== pin)
      throw Error("Stellar example digest mismatch: " + path);
  }
  return pins.size;
}

const corpusPaths = fixturePaths(root, /\.(wasm|rs|json)$/);
corpusPaths.delete("manifest.json");
for (const path of corpusPaths) {
  if (!entries.has(path)) throw Error("Unlisted decompiler fixture: " + path);
}

const captures = [];
let total = 0;
for (const entry of manifest.files) {
  if (!source && !corpusPaths.has(entry.path)) throw Error("Missing decompiler fixture: " + entry.path);
  const target = resolve(root, entry.path);
  const original = readFileSync(source ? resolve(source, entry.path) : target);
  const bytes = source ? freezeRecord(entry.path, original) : original;
  if (source) {
    captures.push({ entry, target, bytes, sha256: fixtureDigest(bytes), sourceSha256: fixtureDigest(original) });
  } else verifyFixtureDigest(entry, bytes);
  total += bytes.length;
}
if (source) {
  for (const { entry, target, bytes, sha256, sourceSha256 } of captures) {
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, bytes);
    Object.assign(entry, { sha256, sourceSha256, bytes: bytes.length });
  }
  manifest.capturedAt = new Date().toISOString();
  writeFileSync(fixtureManifestPath, JSON.stringify(manifest, null, 2) + "\n");
}
const examplesChecked = source ? 0 : verifyStellarExampleFixtures();
console.log(`Decompiler fixtures: verified ${entries.size} files (${total} bytes)`);
if (examplesChecked) console.log(`Stellar example fixtures: verified ${examplesChecked} files`);
