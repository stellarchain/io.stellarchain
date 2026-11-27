// Read-only comparison of two exact frozen-corpus rebuilds. Binary equality
// refers to the previous reconstruction, never to the original deployed source.
import { readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { join, resolve } from "node:path";

function directory(option) {
  const index = process.argv.indexOf(option);
  if (index < 0 || !process.argv[index + 1]) throw Error(`${option} requires a directory`);
  return resolve(process.argv[index + 1]);
}
const output = directory("--output");
const previous = directory("--previous");
const report = JSON.parse(readFileSync(join(output, "top100/results.json")));
const prior = JSON.parse(readFileSync(join(previous, "top100/results.json")));
const sha = (value) => createHash("sha256").update(value).digest("hex");
const comparisons = (source) => [...source.matchAll(/\blet comparison(?:_\d+)?\s*:\s*i64\s*=\s*match/g)].length;
const stored = (source) => [...source.matchAll(/\blet (stored_\w+)\s*:\s*Address\b/g)].map(m => m[1]);
function methods(source) {
  return new Map(source.split(/(?=^    pub fn )/m).flatMap(part => {
    const name = part.match(/^    pub fn (\w+)/m)?.[1];
    return name ? [[name, part]] : [];
  }));
}
const rows = [];
let instructions = 0;
for (const program of report.programs) {
  const before = prior.programs.find(p => p.hash === program.hash);
  if (!before || JSON.stringify(before.addresses) !== JSON.stringify(program.addresses)) throw Error("Corpus identity changed");
  if (JSON.stringify(program.decompilation.sdk.functions) !== JSON.stringify(before.decompilation.sdk.functions)) throw Error("Recovery coverage changed");
  const folder = join(output, "top100/programs", program.hash);
  const oldFolder = join(previous, "top100/programs", program.hash);
  if (!readFileSync(join(folder, "instructions/src/lib.rs")).equals(readFileSync(join(oldFolder, "instructions/src/lib.rs")))) throw Error("Instruction source changed");
  instructions++;
  if (program.sdkBuild?.exitCode !== 0) continue;
  const source = readFileSync(join(folder, "sdk/src/lib.rs"), "utf8");
  const oldSource = readFileSync(join(oldFolder, "sdk/src/lib.rs"), "utf8");
  const rebuilt = readFileSync(join(folder, "sdk/rebuilt.wasm"));
  const oldRebuilt = readFileSync(join(oldFolder, "sdk/rebuilt.wasm"));
  const currentMethods = methods(source);
  const priorMethods = methods(oldSource);
  const changedMethods = [...currentMethods].filter(([name, body]) => priorMethods.get(name) !== body).map(([name]) => name);
  rows.push({
    hash: program.hash, addresses: program.addresses, changedMethods,
    sourceChanged: source !== oldSource,
    sourceSha256: sha(source), previousSourceSha256: sha(oldSource),
    binaryIdentical: rebuilt.equals(oldRebuilt), rebuiltSha256: sha(rebuilt),
    comparisonsBefore: comparisons(oldSource), comparisonsAfter: comparisons(source),
    storedAddressesBefore: stored(oldSource), storedAddressesAfter: stored(source),
    linesBefore: oldSource.split("\n").length, linesAfter: source.split("\n").length,
  });
}
const summary = {
  sdkProjects: rows.length, instructionSourcesIdentical: instructions,
  binariesIdentical: rows.filter(r => r.binaryIdentical).length,
  changedPrograms: rows.filter(r => r.sourceChanged).length,
  changedMethods: rows.reduce((n, r) => n + r.changedMethods.length, 0),
  affectedAddresses: rows.filter(r => r.sourceChanged).reduce((n, r) => n + r.addresses.length, 0),
  comparisonsRemoved: rows.reduce((n, r) => n + r.comparisonsBefore - r.comparisonsAfter, 0),
  comparisonsRemaining: rows.reduce((n, r) => n + r.comparisonsAfter, 0),
  storedAddressDeclarationsAdded: rows.reduce((n, r) => n + r.storedAddressesAfter.length - r.storedAddressesBefore.length, 0),
};
writeFileSync(join(output, "authorization-comparison.json"), JSON.stringify({
  recordedAt: new Date().toISOString(), engine: report.engine,
  previousEngine: prior.engine, scope: report.scope, summary, programs: rows,
}, null, 2) + "\n");
console.log(JSON.stringify(summary, null, 2));
if (summary.binariesIdentical !== rows.length) throw Error("Some rebuilt binaries differ; see the complete comparison. Compilation is not an equivalence proof.");
