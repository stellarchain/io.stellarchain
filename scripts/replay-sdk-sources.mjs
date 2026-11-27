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
const manifest = JSON.parse(readFileSync(join(root, "public/decompiler/manifest.json")));
const engine = join(root, "public/decompiler", manifest.file);
const sha = value => createHash("sha256").update(value).digest("hex");
if (sha(readFileSync(engine)) !== manifest.sha256) throw Error("Engine hash mismatch");
const temporary = mkdtempSync(join(tmpdir(), "stellarchain-source-replay-"));
const cases = [
  ...report.programs.map(p => ({ kind: "corpus", hash: p.hash, folder: join(output, "top100/programs", p.hash), sdk: p.decompilation.sdk })),
  ...fixtures.results.map(p => ({ kind: "fixture", hash: p.inputSha256, folder: join(output, "regressions", p.name), name: p.name })),
];
const rows = [];
for (const [ordinal, item] of cases.entries()) {
  const target = join(temporary, String(ordinal));
  const result = await new Promise((accept, reject) => {
    const worker = new Worker(new URL("./check-top-contracts-worker.mjs", import.meta.url), {
      execArgv: [], workerData: { engine, input: join(item.folder, "original.wasm"), output: target, hash: item.hash, version: manifest.version },
    });
    worker.once("message", accept); worker.once("error", reject);
    worker.once("exit", code => { if (code) reject(Error(`Worker exited ${code}`)); });
  });
  if (!result.ok || !result.viewer.ok) throw Error(`Reconstruction/viewer failed: ${item.hash}`);
  const sdkSource = item.kind === "fixture" ? join(item.folder, "src/lib.rs") : join(item.folder, "sdk/src/lib.rs");
  if (item.kind === "corpus") {
    if (!readFileSync(join(target, "instructions/src/lib.rs")).equals(readFileSync(join(item.folder, "instructions/src/lib.rs")))) throw Error("Instruction source changed");
    if (JSON.stringify(result.sdk.functions) !== JSON.stringify(item.sdk.functions)) throw Error("Coverage changed");
  }
  if (result.sdk.sourceSha256 !== null) {
    if (!readFileSync(join(target, "sdk/src/lib.rs")).equals(readFileSync(sdkSource))) throw Error(`SDK source changed: ${item.hash}`);
  } else if (item.kind === "fixture" || item.sdk.sourceSha256 !== null) throw Error("Recovered source disappeared");
  rows.push({ kind: item.kind, hash: item.hash, name: item.name, sdkSourceSha256: result.sdk.sourceSha256, instructionSourceSha256: result.instructions.sourceSha256, sourceIdentical: true, computeMs: result.computeMs });
  console.log(`${ordinal + 1}/${cases.length}: ${item.kind} ${item.name ?? item.hash.slice(0, 12)} identical`);
}
writeFileSync(join(output, "final-engine-source-replay.json"), JSON.stringify({
  recordedAt: new Date().toISOString(), compilationEngine: report.engine,
  finalEngine: manifest, cases: rows.length, corpus: report.programs.length,
  fixtures: fixtures.results.length, unchangedSourceBuildsReused: true,
  scope: "Full generated-source byte identity. Prior exact-source compilations and host checks remain valid; no new compilation or universal behavioral equivalence is implied.",
  rows,
}, null, 2) + "\n");
// Remove only the temporary directory created by this process, after success.
rmSync(temporary, { recursive: true, force: true });
