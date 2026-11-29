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
const corpusPaths = new Set(readdirSync(root, { recursive: true, withFileTypes: true })
  .filter(entry => !entry.isDirectory() && /\.(wasm|rs|json)$/.test(entry.name))
  .map(entry => relative(root, join(entry.parentPath, entry.name)).split(sep).join("/")));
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
console.log(`Decompiler fixtures: verified ${entries.size} files (${total} bytes)`);
