// Prove a final engine emits the exact sources already compiled in an evidence
// tree. Reusing a build is allowed only after full byte-for-byte source equality.
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from "node:fs";
import { createHash } from "node:crypto";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { Worker } from "node:worker_threads";

const index = process.argv.indexOf("--output");
if (index < 0 || !process.argv[index + 1]) throw Error("--output requires an evidence directory");
const output = resolve(process.argv[index + 1]);
const root = fileURLToPath(new URL("../", import.meta.url));
const report = JSON.parse(readFileSync(join(output, "top100/results.json")));
const fixtures = JSON.parse(readFileSync(join(output, "regressions/results.json")));
const isDigest = value => typeof value === "string" && /^[a-f0-9]{64}$/.test(value);
const sha = value => createHash("sha256").update(value).digest("hex");
if (!Array.isArray(report?.programs) || !Array.isArray(fixtures?.results))
  throw Error("Invalid SDK source replay evidence lists");
if (!report.programs.length && !fixtures.results.length) throw Error("No SDK source replay cases");
const declaredPrograms = report.summary?.uniquePrograms;
if (declaredPrograms !== report.programs.length && (declaredPrograms !== undefined || report.programs.length > 0))
  throw Error("Incomplete SDK source replay corpus");
if (!isDigest(report.engine?.sha256) || typeof report.engine.version !== "string" || !report.engine.version.trim())
  throw Error("Invalid SDK source replay compilation engine");

function readPinned(folder, relativePath, digest) {
  const path = join(folder, relativePath);
  if (!isDigest(digest)) throw Error(`Invalid SDK source replay pin: ${path}`);
  const bytes = readFileSync(path);
  if (sha(bytes) !== digest) throw Error(`SDK source replay digest mismatch: ${path}`);
  return bytes;
}

function verifyRebuiltWasm(folder, digest) {
  if (!WebAssembly.validate(readPinned(folder, "rebuilt.wasm", digest)))
    throw Error(`Invalid SDK source replay rebuilt WASM: ${join(folder, "rebuilt.wasm")}`);
}

function readBuild(folder, build, sourceSha256) {
  if (build?.exitCode !== 0 || build.sourceUntouched !== true || build.validWasm !== true ||
      build.sourceSha256 !== sourceSha256)
    throw Error(`Missing or inconsistent SDK source replay build: ${folder}`);
  const source = readPinned(folder, "src/lib.rs", sourceSha256);
  verifyRebuiltWasm(folder, build.rebuiltSha256);
  return source;
}

// Read the full evidence set before any worker or output directory is created.
const cases = [];
const hashes = new Set();
for (const program of report.programs) {
  const { hash, decompilation, instructionBuild, sdkBuild } = program ?? {};
  if (!isDigest(hash)) throw Error("Invalid SDK source replay program hash");
  if (Object.hasOwn(program, "originalError"))
    throw Error("SDK source replay original WASM failed validation: " + hash);
  if (hashes.has(hash)) throw Error(`Duplicate SDK source replay program: ${hash}`);
  hashes.add(hash);
  const sdk = decompilation?.sdk;
  if (!Array.isArray(sdk?.functions) || (sdk.sourceSha256 !== null && !isDigest(sdk.sourceSha256)))
    throw Error(`Invalid SDK source replay coverage: ${hash}`);
  const folder = join(output, "top100/programs", hash);
  readPinned(folder, "original.wasm", hash);
  const instructions = readBuild(join(folder, "instructions"), instructionBuild, decompilation.instructions?.sourceSha256);
  if (sdk.sourceSha256 === null && sdkBuild?.exitCode === 0)
    throw Error(`Unexpected SDK source replay build: ${hash}`);
  const sdkSource = sdk.sourceSha256 === null ? null : readBuild(join(folder, "sdk"), sdkBuild, sdk.sourceSha256);
  cases.push({ kind: "corpus", hash, folder, instructions, sdkSource, functions: sdk.functions });
}
const names = new Set();
for (const fixture of fixtures.results) {
  const { name, inputSha256: hash, sourceSha256, rebuiltSha256, unchangedSource } = fixture ?? {};
  if (typeof name !== "string" || !/^[a-zA-Z0-9_-]+$/.test(name))
    throw Error("Invalid SDK source replay fixture name");
  if (names.has(name)) throw Error(`Duplicate SDK source replay fixture: ${name}`);
  names.add(name);
  if (unchangedSource !== true) throw Error(`Missing SDK source replay fixture build: ${name}`);
  const folder = join(output, "regressions", name);
  readPinned(folder, "original.wasm", hash);
  const sdkSource = readPinned(folder, "src/lib.rs", sourceSha256);
  verifyRebuiltWasm(folder, rebuiltSha256);
  cases.push({ kind: "fixture", hash, folder, name, sdkSource });
}

const manifest = JSON.parse(readFileSync(join(root, "public/decompiler/manifest.json")));
const engine = join(root, "public/decompiler", manifest.file);
if (sha(readFileSync(engine)) !== manifest.sha256) throw Error("Engine hash mismatch");
const temporary = mkdtempSync(join(tmpdir(), "stellarchain-source-replay-"));
const rows = [];
try {
  for (const [ordinal, item] of cases.entries()) {
    const target = join(temporary, String(ordinal));
    const result = await new Promise((accept, reject) => {
      const worker = new Worker(new URL("./check-top-contracts-worker.mjs", import.meta.url), {
        execArgv: [], workerData: { engine, engineHash: manifest.sha256, input: join(item.folder, "original.wasm"), output: target, hash: item.hash, version: manifest.version },
      });
      worker.once("message", accept); worker.once("error", reject);
      worker.once("exit", code => reject(Error(`Worker exited ${code} without a replay result`)));
    });
    if (!result.ok || !result.viewer.ok) throw Error(`Reconstruction/viewer failed: ${item.hash}`);
    if (item.kind === "corpus") {
      if (!readFileSync(join(target, "instructions/src/lib.rs")).equals(item.instructions)) throw Error("Instruction source changed");
      if (JSON.stringify(result.sdk.functions) !== JSON.stringify(item.functions)) throw Error("Coverage changed");
    }
    if (item.sdkSource === null) {
      if (result.sdk.sourceSha256 !== null) throw Error(`Unexpected recovered source: ${item.hash}`);
    } else {
      if (result.sdk.sourceSha256 === null) throw Error("Recovered source disappeared");
      if (!readFileSync(join(target, "sdk/src/lib.rs")).equals(item.sdkSource)) throw Error(`SDK source changed: ${item.hash}`);
    }
    rows.push({ kind: item.kind, hash: item.hash, name: item.name, sdkSourceSha256: result.sdk.sourceSha256, instructionSourceSha256: result.instructions.sourceSha256, sourceIdentical: true, computeMs: result.computeMs });
    console.log(`${ordinal + 1}/${cases.length}: ${item.kind} ${item.name ?? item.hash.slice(0, 12)} identical`);
  }
} finally {
  rmSync(temporary, { recursive: true, force: true });
}
writeFileSync(join(output, "final-engine-source-replay.json"), JSON.stringify({
  recordedAt: new Date().toISOString(), compilationEngine: report.engine,
  finalEngine: manifest, cases: rows.length, corpus: report.programs.length,
  fixtures: fixtures.results.length, unchangedSourceBuildsReused: true,
  scope: "Full generated-source byte identity. Prior exact-source compilations and host checks remain valid; no new compilation or universal behavioral equivalence is implied.",
  rows,
}, null, 2) + "\n");
