// Read-only comparison of frozen original/rebuilt artifacts. This reports
// retained labels separately from executable identity and recovery coverage.
import { readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { resolve, join } from "node:path";
import { contract } from "@stellar/stellar-sdk";

function option(name) {
  const index = process.argv.indexOf(name);
  if (index < 0 || !process.argv[index + 1]) throw Error(`${name} requires a directory`);
  return resolve(process.argv[index + 1]);
}
const output = option("--output"), previous = option("--previous");
const sha = (bytes) => createHash("sha256").update(bytes).digest("hex");
const report = JSON.parse(readFileSync(join(output, "top100/results.json")));
const prior = JSON.parse(readFileSync(join(previous, "top100/results.json")));
const result = { recordedAt: new Date().toISOString(), previousEngine: prior.engine, engine: report.engine, programs: [], sites: 0, namedSites: 0, fallbackSites: 0, affectedMethods: 0, affectedAddresses: 0 };

// Preserve every non-custom section, including framing and section order.
// Equality here means the same executable module bytes; custom spec/debug/
// provenance sections are not executable and are compared separately below.
function executable(bytes) {
  let offset = 8;
  const parts = [bytes.subarray(0, 8)];
  while (offset < bytes.length) {
    const start = offset, id = bytes[offset++];
    let length = 0, shift = 0, byte;
    do {
      if (offset >= bytes.length || shift > 28) throw Error("Invalid section framing");
      byte = bytes[offset++]; length += (byte & 127) * 2 ** shift; shift += 7;
    } while (byte & 128);
    const end = offset + length;
    if (end > bytes.length) throw Error("Truncated section");
    if (id !== 0) parts.push(bytes.subarray(start, end));
    offset = end;
  }
  return Buffer.concat(parts);
}
function spec(bytes) {
  return new contract.Spec(new Uint8Array(Buffer.concat(WebAssembly.Module.customSections(new WebAssembly.Module(bytes), "contractspecv0").map(s => Buffer.from(s))))).entries;
}
for (const program of report.programs) {
  const before = prior.programs.find(p => p.hash === program.hash);
  if (!before) throw Error("The corpus changed");
  if (JSON.stringify(program.decompilation.sdk.functions) !== JSON.stringify(before.decompilation.sdk.functions)) throw Error("Recovery changed");
  const folder = join(output, "top100/programs", program.hash), oldFolder = join(previous, "top100/programs", program.hash);
  if (!readFileSync(join(folder, "instructions/src/lib.rs")).equals(readFileSync(join(oldFolder, "instructions/src/lib.rs")))) throw Error("Instruction source changed");
  if (program.sdkBuild?.exitCode !== 0) continue;
  const oldSource = readFileSync(join(oldFolder, "sdk/src/lib.rs"), "utf8"), source = readFileSync(join(folder, "sdk/src/lib.rs"), "utf8");
  const original = readFileSync(join(folder, "original.wasm")), rebuilt = readFileSync(join(folder, "sdk/rebuilt.wasm")), oldBuilt = readFileSync(join(oldFolder, "sdk/rebuilt.wasm"));
  const entries = spec(original), rebuiltEntries = spec(rebuilt);
  const errors = entries.filter(e => e.type === "scSpecEntryUdtErrorEnumV0").map(e => e.value);
  const names = entries.filter(e => /Udt|Event/.test(e.type)).map(e => e.value.name.toString());
  const sites = [], methods = new Set();
  for (const match of oldSource.matchAll(/env\.panic_with_error\((?:soroban_sdk::)?Error::from_contract_error\(([\d_]+)u32\)\)/g)) {
    const code = Number(match[1].replaceAll("_", ""));
    const candidates = errors.flatMap(e => e.cases.filter(c => c.value === code).map(c => ({ type: e.name.toString(), name: c.name.toString() })));
    const candidate = candidates.length === 1 && names.filter(n => n === candidates[0].type).length === 1 ? candidates[0] : null;
    const method = [...oldSource.slice(0, match.index).matchAll(/^    pub fn (\w+)/gm)].at(-1)?.[1];
    if (!method) throw Error("Cannot attach failure to a public method");
    if (candidate) {
      if (!source.includes(`env.panic_with_error(${candidate.type}::${candidate.name})`)) throw Error("Retained name missing");
      const retained = rebuiltEntries.filter(e => e.type === "scSpecEntryUdtErrorEnumV0" && e.value.name.toString() === candidate.type);
      if (retained.length !== 1 || !retained[0].value.cases.some(c => c.name.toString() === candidate.name && c.value === code)) throw Error("Rebuilt error discriminant changed");
      methods.add(method);
    } else if (!source.includes(match[0])) throw Error("Numeric fallback changed");
    sites.push({ method, code, candidates, emitted: candidate ? `${candidate.type}::${candidate.name}` : "numeric" });
  }
  const row = { hash: program.hash, addresses: program.addresses, sites, affectedMethods: [...methods], sourceChanged: oldSource !== source, binaryIdentical: rebuilt.equals(oldBuilt), executableIdentical: executable(rebuilt).equals(executable(oldBuilt)), executableSha256: sha(executable(rebuilt)) };
  if (methods.size === 0 && source.replaceAll("#[repr(u32)]\n", "") !== oldSource) throw Error("Unexpected source change");
  result.programs.push(row); result.sites += sites.length; result.namedSites += sites.filter(s => s.emitted !== "numeric").length; result.fallbackSites += sites.filter(s => s.emitted === "numeric").length; result.affectedMethods += methods.size; if (methods.size) result.affectedAddresses += program.addresses.length;
}
result.summary = { programs: report.programs.length, sdkBuilds: result.programs.length, changedPrograms: result.programs.filter(p => p.sourceChanged).length, binaryIdentical: result.programs.filter(p => p.binaryIdentical).length, executableIdentical: result.programs.filter(p => p.executableIdentical).length, coverage: report.summary };
writeFileSync(join(output, "error-name-comparison.json"), JSON.stringify(result, null, 2) + "\n");
console.log(JSON.stringify({ sites: result.sites, named: result.namedSites, numeric: result.fallbackSites, methods: result.affectedMethods, addresses: result.affectedAddresses, ...result.summary }, null, 2));
// Keep this strict diagnostic failing when bytes differ. Emit every comparison
// first, so a failed identity hypothesis cannot be mistaken for missing data.
const changedExecutables = result.programs.filter(p => !p.executableIdentical);
if (changedExecutables.length) throw Error(`Executable-byte identity failed for ${changedExecutables.length} programs: ${changedExecutables.map(p => p.hash).join(", ")}. Read error-name-comparison.json; this is not an execution-equivalence proof.`);
