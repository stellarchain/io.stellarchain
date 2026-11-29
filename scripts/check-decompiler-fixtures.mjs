import { createHash } from "node:crypto";
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../tests/fixtures/decompiler/", import.meta.url));
const manifestPath = resolve(root, "manifest.json");
const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
const args = process.argv.slice(2);
if (args.length && (args.length !== 2 || args[0] !== "--capture"))
  throw Error("Usage: node scripts/check-decompiler-fixtures.mjs [--capture research-directory]");
const source = args.length ? resolve(args[1]) : null;
if (manifest.formatVersion !== 1 || !Array.isArray(manifest.files) || !manifest.files.length)
  throw Error("Invalid decompiler fixture manifest");
const hash = bytes => createHash("sha256").update(bytes).digest("hex");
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
const seen = new Set();
for (const entry of manifest.files) {
  if (typeof entry.path !== "string" || !/^[a-zA-Z0-9_./-]+\.(wasm|rs|json)$/.test(entry.path)
    || entry.path.startsWith("/") || entry.path.split("/").some(p => !p || p === "." || p === "..") || seen.has(entry.path))
    throw Error("Invalid or duplicate decompiler fixture path");
  seen.add(entry.path);
}

const corpusPaths = new Set(readdirSync(root, { recursive: true, withFileTypes: true })
  .filter(entry => !entry.isDirectory() && /\.(wasm|rs|json)$/.test(entry.name))
  .map(entry => relative(root, join(entry.parentPath, entry.name)).split(sep).join("/")));
corpusPaths.delete("manifest.json");
for (const path of corpusPaths) {
  if (!seen.has(path)) throw Error("Unlisted decompiler fixture: " + path);
}

const captures = [];
let total = 0;
for (const entry of manifest.files) {
  if (!source && !corpusPaths.has(entry.path)) throw Error("Missing decompiler fixture: " + entry.path);
  const target = resolve(root, entry.path);
  const original = readFileSync(source ? resolve(source, entry.path) : target);
  const bytes = source ? freezeRecord(entry.path, original) : original;
  const sha256 = hash(bytes);
  if (source) {
    captures.push({ entry, target, bytes, sha256, sourceSha256: hash(original) });
  } else if (sha256 !== entry.sha256 || bytes.length !== entry.bytes) {
    throw Error("Decompiler fixture digest mismatch: " + entry.path);
  }
  total += bytes.length;
}
if (source) {
  for (const { entry, target, bytes, sha256, sourceSha256 } of captures) {
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, bytes);
    Object.assign(entry, { sha256, sourceSha256, bytes: bytes.length });
  }
  manifest.capturedAt = new Date().toISOString();
  writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + "\n");
}
console.log(`Decompiler fixtures: verified ${seen.size} files (${total} bytes)`);
