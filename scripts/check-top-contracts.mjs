// Read-only Orion snapshot + local, unchanged-source recompilation. No signing,
// deployments, network invocation, or simulated SDK bodies. See report scope.
import { readFile, writeFile, mkdir, mkdtemp, rm } from "node:fs/promises";
import { createHash } from "node:crypto";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { Worker } from "node:worker_threads";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { StrKey } from "@stellar/stellar-sdk";
import { buildEnvironment } from "./lifter-build-options.mjs";
import { ORION_ORIGIN } from "../src/lib/orion-origin.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const option = process.argv.indexOf("--output");
const output = resolve(option < 0 ? join(root, "docs/decompilation-roundtrip/top100-2026-11-07") : process.argv[option + 1]);
const replay = process.argv.includes("--replay");
const rankings = {
  overall: ORION_ORIGIN + "/contracts?limit=100&order=desc&sort=invocations_24h",
  wasm: ORION_ORIGIN + "/contracts?limit=100&order=desc&sort=invocations_24h&executable_type=wasm",
};
const sha = (bytes) => createHash("sha256").update(bytes).digest("hex");
const execute = promisify(execFile);
await mkdir(output, { recursive: true });
async function run(command, args, options = {}) {
  try {
    const result = await execute(command, args, { timeout: 180000, maxBuffer: 32 * 1024 * 1024, ...options });
    return { exitCode: 0, ...result };
  } catch (error) {
    return { exitCode: typeof error.code === "number" ? error.code : null, signal: error.signal ?? null, stdout: error.stdout ?? "", stderr: error.stderr ?? error.message };
  }
}
async function json(url, path, allowNative404 = false) {
  if (replay) return JSON.parse(await readFile(path, "utf8"));
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(25000) });
      if (!response.ok && !(allowNative404 && response.status === 404)) throw Error("Orion HTTP " + response.status);
      const value = await response.json();
      await writeFile(path, JSON.stringify(value, null, 2) + "\n");
      return value;
    } catch (error) { if (attempt === 2) throw error; }
  }
}
const manifest = JSON.parse(await readFile(join(root, "public/decompiler/manifest.json"), "utf8"));
const engine = join(root, "public/decompiler", manifest.file);
if (sha(await readFile(engine)) !== manifest.sha256) throw Error("Shipped engine hash mismatch");
const report = {
  startedAt: new Date().toISOString(), engine: manifest, replay, ranking: rankings,
  scope: "Orion rolling-24h returned ranking, not an all-time leaderboard. Top 100 overall plus top 100 WASM addresses; shared bytecode compiled once per SHA-256. Compilation is not behavioral equivalence.",
  environment: { node: process.version, architecture: process.arch }, contracts: [], programs: [],
};
for (const [key, command, args] of [["rust", "rustc", ["--version"]], ["stellar", "stellar", ["--version"]], ["head", "git", ["rev-parse", "HEAD"]]]) {
  const result = await run(command, args);
  if (result.exitCode !== 0) throw Error(result.stderr);
  report.environment[key] = result.stdout.trim();
}
report.runnerSha256 = sha(await readFile(fileURLToPath(import.meta.url)));
report.workerSha256 = sha(await readFile(new URL("./check-top-contracts-worker.mjs", import.meta.url)));
report.runtimeSha256 = sha(await readFile(join(root, "public/decompiler/runtime.mjs")));
async function save() { await writeFile(join(output, "results.json"), JSON.stringify(report, null, 2) + "\n"); }
const lists = {};
for (const key of ["overall", "wasm"]) {
  const data = await json(rankings[key], join(output, "ranking-" + key + ".json"));
  const rows = data._embedded?.records;
  if (!Array.isArray(rows) || rows.length !== 100) throw Error("Expected exactly 100 ranking rows: " + key);
  const ids = rows.map((row) => row.contract_id ?? row.id);
  if (new Set(ids).size !== 100 || ids.some((id) => !StrKey.isValidContract(id))) throw Error("Invalid or duplicate ranking identity");
  if (rows.some((row, i) => !Number.isSafeInteger(row.invocations_24h) || row.invocations_24h < 0 || (i && row.invocations_24h > rows[i - 1].invocations_24h))) throw Error("Ranking is not descending by invocation count");
  if (key === "wasm" && rows.some((r) => r.executable_type !== "wasm")) throw Error("WASM filter not respected");
  lists[key] = rows;
  report[key + "Coverage"] = data.activity_coverage;
}
const all = new Map();
for (const key of ["overall", "wasm"]) lists[key].forEach((row, i) => {
  const id = row.contract_id ?? row.id;
  if (!all.has(id)) all.set(id, { id, executableType: row.executable_type, listingHash: row.wasm_hash ?? null, invocations24h: row.invocations_24h });
  all.get(id)[key + "Rank"] = i + 1;
});
report.contracts = [...all.values()];
// Requests are bounded; duplicate code still gets its own identity-checked response.
let next = 0;
async function fetchContracts() {
  while (next < report.contracts.length) {
    const row = report.contracts[next++];
    const dir = join(output, "contracts", row.id); await mkdir(dir, { recursive: true });
    try {
      const record = await json(ORION_ORIGIN + "/contracts/" + row.id + "/code?include_wasm=true", join(dir, "orion-code.json"), row.executableType === "stellar_asset");
      if (row.executableType === "stellar_asset") {
        if (record.status === 404 && typeof record.detail === "string" && record.detail.includes(row.id) && record.detail.includes("does not have custom WASM")) {
          row.status = "native-no-wasm"; row.codeHttpStatus = 404; continue;
        }
        if (record.executable_type !== "stellar_asset" || (record.contract_id ?? record.id) !== row.id) throw Error("Unexpected native code response");
        if (record.wasm_base64 || record.wasm_hash) throw Error("Native contract unexpectedly contains WASM");
        row.status = "native-no-wasm"; continue;
      }
      if ((record.contract_id ?? record.id) !== row.id || record.executable_type !== row.executableType) throw Error("Code record identity/type mismatch");
      if (typeof record.wasm_base64 !== "string" || !/^[A-Za-z0-9+/]+={0,2}$/.test(record.wasm_base64)) throw Error("Missing/invalid WASM encoding");
      const bytes = Buffer.from(record.wasm_base64, "base64"), hash = sha(bytes);
      if (bytes.toString("base64") !== record.wasm_base64 || hash !== record.wasm_hash || bytes.length !== record.wasm_size_bytes || bytes.length > 3 * 1024 * 1024 || !WebAssembly.validate(bytes)) throw Error("WASM size/hash/format is inconsistent");
      if (hash !== row.listingHash) {
        const detail = await json(ORION_ORIGIN + "/contracts/" + row.id, join(dir, "orion-detail.json"));
        if ((detail.contract_id ?? detail.id) !== row.id || detail.wasm_hash !== hash) throw Error("Code and current contract detail have different hashes");
        row.rankingHashMismatch = true;
        row.hashResolution = "Current contract detail and code response agree; ranking hash differs. Ranked address tested using its current detail/code hash.";
      }
      row.codeHash = hash; row.inputBytes = bytes.length; row.status = "fetched";
      const folder = join(output, "programs", hash); await mkdir(folder, { recursive: true });
      await writeFile(originalPath(hash), bytes);
    } catch (error) { row.status = "fetch-failed"; row.error = error.message; }
  }
}
await Promise.all([fetchContracts(), fetchContracts(), fetchContracts()]);
const hashes = [...new Set(report.contracts.map((r) => r.codeHash).filter(Boolean))];
report.programs = hashes.map((hash) => ({ hash, addresses: report.contracts.filter((r) => r.codeHash === hash).map((r) => r.id) }));
await save();
console.log(`Fetched ${report.contracts.filter(r => r.status === "fetched").length} WASM addresses; ${hashes.length} unique programs; ${report.contracts.filter(r => r.status === "fetch-failed").length} fetch failures`);
async function decompile(program) {
  const folder = join(output, "programs", program.hash);
  return await new Promise((resolve) => {
    const worker = new Worker(new URL("./check-top-contracts-worker.mjs", import.meta.url), {
      workerData: { engine, engineHash: manifest.sha256, input: originalPath(program.hash), output: folder, hash: program.hash, version: manifest.version },
      resourceLimits: { maxOldGenerationSizeMb: 512 },
    });
    let done = false;
    const finish = (value) => { if (!done) { done = true; clearTimeout(timer); void worker.terminate(); resolve(value); } };
    const timer = setTimeout(() => finish({ ok: false, error: "Browser-equivalent 45-second processing limit reached" }), 45000);
    worker.on("message", finish); worker.on("error", (error) => finish({ ok: false, error: error.message }));
    worker.on("exit", (code) => { if (!done) finish({ ok: false, error: "Worker exited without result: " + code }); });
  });
}
// Shared Cargo targets keep dependency caches small; compile sequentially.
const instructionTarget = process.env.STELLAR_TOP_INSTRUCTION_TARGET || "/tmp/stellarchain-top100-instructions-target";
const sdkTarget = process.env.STELLAR_SDK_TARGET || "/tmp/stellarchain-example-builds/build-target";
async function readGeneratedFile(path) {
  try {
    return await readFile(path);
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
    return null;
  }
}

function originalPath(hash) {
  return join(output, "programs", hash, "original.wasm");
}

async function readOriginal(hash) {
  const bytes = await readGeneratedFile(originalPath(hash));
  if (!bytes) return { error: "Archived original WASM is missing" };
  if (sha(bytes) !== hash) return { error: "Archived original WASM digest changed" };
  return { bytes };
}

function buildPaths(hash, mode) {
  const folder = join(output, "programs", hash, mode);
  const name = `top_${mode}_${hash.slice(0, 16)}`;
  return {
    folder, name, source: join(folder, "src/lib.rs"),
    rebuilt: join(folder, "rebuilt.wasm"), optimized: join(folder, "optimized", name + ".wasm"),
  };
}

async function compile(program, mode, original) {
  const { folder, name, source, rebuilt, optimized } = buildPaths(program.hash, mode);
  const expected = program.decompilation[mode]?.sourceSha256;
  const code = await readGeneratedFile(source);
  const observed = code ? sha(code) : null;
  if (!code || observed !== expected) {
    return {
      exitCode: null, sourceSha256: observed, sourceUntouched: false,
      error: code ? `Worker-generated ${mode} source digest changed` : `Worker-generated ${mode} source is missing`,
    };
  }
  const dependency = mode === "sdk" ? 'soroban-sdk = "=28.0.0"' : 'dlmalloc = { version = "=0.2.13", features = ["global"] }';
  const toml = join(folder, "Cargo.toml");
  await writeFile(toml, `[package]\nname = "${name}"\nversion = "0.0.0"\nedition = "2021"\n[workspace]\n[lib]\ncrate-type = ["cdylib"]\n[dependencies]\n${dependency}\n[profile.release]\nopt-level = "z"\noverflow-checks = true\nstrip = "symbols"\npanic = "abort"\nlto = true\ncodegen-units = 1\n`);
  const env = buildEnvironment(code.toString("utf8"), mode === "sdk" ? sdkTarget : instructionTarget);
  const lock = await run("cargo", ["generate-lockfile", "--offline", "--manifest-path", toml], { env });
  await writeFile(join(folder, "lock.log"), lock.stdout + lock.stderr);
  if (lock.exitCode !== 0) return { exitCode: lock.exitCode, error: "Offline dependency lock failed", sourceSha256: expected };
  // A successful command must leave its own artifact, even when replaying an existing report.
  const buildOutput = await mkdtemp(join(folder, ".optimized-"));
  const args = ["contract", "build", "--locked", "--manifest-path", toml, "--out-dir", buildOutput];
  const filename = name + ".wasm";
  const start = Date.now();
  let built, bytes;
  try {
    built = await run("stellar", args, { env });
    await writeFile(join(folder, "build.log"), built.stdout + built.stderr);
    if (built.exitCode === 0) bytes = await readGeneratedFile(join(buildOutput, filename));
  } finally {
    await rm(buildOutput, { recursive: true, force: true });
  }
  const saved = await readGeneratedFile(source);
  const result = { command: ["stellar", ...args], exitCode: built.exitCode, signal: built.signal ?? null, seconds: (Date.now() - start) / 1000, sourceSha256: expected, sourceUntouched: saved !== null && sha(saved) === expected };
  if (built.exitCode !== 0) return { ...result, error: built.stderr.slice(-4000) };
  if (!bytes) return { ...result, validWasm: false, error: "Build did not produce optimized WASM" };
  result.rebuiltSha256 = sha(bytes); result.rebuiltBytes = bytes.length; result.validWasm = WebAssembly.validate(bytes);
  if (!result.validWasm || !result.sourceUntouched) return result;
  await mkdir(dirname(optimized), { recursive: true });
  await writeFile(optimized, bytes);
  await writeFile(rebuilt, bytes);
  const compiled = new WebAssembly.Module(bytes);
  const section = (m, name) => Buffer.concat(WebAssembly.Module.customSections(m, name).map((b) => Buffer.from(b))).toString("hex");
  result.specPreserved = section(original, "contractspecv0") === section(compiled, "contractspecv0");
  result.environmentPreserved = section(original, "contractenvmetav0") === section(compiled, "contractenvmetav0");
  const exports = WebAssembly.Module.exports(compiled);
  result.missingFunctionExports = WebAssembly.Module.exports(original).filter((e) => e.kind === "function" && !exports.some((r) => e.kind === r.kind && e.name === r.name)).map((e) => e.name);
  const imports = WebAssembly.Module.imports(original);
  result.unexpectedImports = WebAssembly.Module.imports(compiled).filter((e) => !imports.some((r) => e.module === r.module && e.name === r.name && e.kind === r.kind));
  return result;
}
for (const [index, program] of report.programs.entries()) {
  program.decompilation = await decompile(program);
  if (program.decompilation.ok) {
    const { bytes, error } = await readOriginal(program.hash);
    if (error) program.originalError = error;
    else {
      const original = new WebAssembly.Module(bytes);
      program.instructionBuild = await compile(program, "instructions", original);
      if (program.decompilation.sdk.sourceSha256 !== null) program.sdkBuild = await compile(program, "sdk", original);
    }
  }
  await save();
  const d = program.decompilation;
  console.log(`${index + 1}/${hashes.length} ${program.hash.slice(0, 12)} addresses=${program.addresses.length} viewer=${d.viewer?.ok ?? false} instructions=${program.instructionBuild?.exitCode ?? "unavailable"} SDK=${d.sdk?.recovered ?? 0}/${d.sdk?.total ?? 0} sdkBuild=${program.sdkBuild?.exitCode ?? "unavailable"}`);
}

async function digestError(path, expected, label) {
  let bytes;
  try {
    bytes = await readGeneratedFile(path);
  } catch (error) {
    return `${label} could not be read (${error.code ?? error.message})`;
  }
  if (!bytes) return `${label} is missing`;
  if (sha(bytes) !== expected) return `${label} digest changed`;
}

async function recheckBuild(hash, mode, build) {
  if (build?.exitCode !== 0 || !build.sourceUntouched || !build.validWasm) return;
  const { source, rebuilt, optimized } = buildPaths(hash, mode);
  const lane = mode === "sdk" ? "SDK" : "instruction";
  const [sourceError, rebuiltError, optimizedError] = await Promise.all([
    digestError(source, build.sourceSha256, `Archived ${lane} source`),
    digestError(rebuilt, build.rebuiltSha256, `Archived ${lane} rebuilt WASM`),
    digestError(optimized, build.rebuiltSha256, `Archived ${lane} optimized WASM`),
  ]);
  if (sourceError) build.sourceUntouched = false;
  if (rebuiltError || optimizedError) build.validWasm = false;
  const errors = [sourceError, rebuiltError, optimizedError].filter(Boolean);
  if (errors.length) {
    build.evidenceError = errors.join(". ");
    console.error(`${hash}: ${build.evidenceError}`);
  }
}

// Recheck the original and each successful lane after the last subprocess and
// before computing the final receipt.
for (const program of report.programs) {
  const error = await digestError(originalPath(program.hash), program.hash, "Archived original WASM");
  if (error) program.originalError = error;
  if (program.originalError) {
    console.error(`${program.hash}: ${program.originalError}`);
    continue;
  }
  await recheckBuild(program.hash, "instructions", program.instructionBuild);
  await recheckBuild(program.hash, "sdk", program.sdkBuild);
}

const instructionWorks = (p) => !p.originalError && p.decompilation?.ok && p.decompilation.viewer.ok && p.instructionBuild?.exitCode === 0 && p.instructionBuild.sourceUntouched && p.instructionBuild.validWasm && p.instructionBuild.specPreserved && p.instructionBuild.environmentPreserved && !p.instructionBuild.missingFunctionExports.length && !p.instructionBuild.unexpectedImports.length;
function summary(rows) {
  const programs = rows.map((r) => report.programs.find((p) => p.hash === r.codeHash));
  const admitted = programs.filter((p) => p && !p.originalError);
  return {
    addresses: rows.length,
    nativeNoWasm: rows.filter((r) => r.status === "native-no-wasm").length,
    fetchFailed: rows.filter((r) => r.status === "fetch-failed").length,
    rankingHashMismatches: rows.filter((r) => r.rankingHashMismatch).length,
    originalFailures: programs.filter((p) => p?.originalError).length,
    instructionRoundTrips: admitted.filter(instructionWorks).length,
    viewerFailures: admitted.filter((p) => !p.decompilation.ok || !p.decompilation.viewer.ok).length,
    sdkComplete: admitted.filter((p) => p.decompilation.sdk?.complete).length,
    sdkPartial: admitted.filter((p) => p.decompilation.sdk?.recovered > 0 && !p.decompilation.sdk.complete).length,
    sdkUnavailable: admitted.filter((p) => p.decompilation.ok && !p.decompilation.sdk.recovered).length,
    sdkBuildPass: admitted.filter((p) => p.sdkBuild?.exitCode === 0 && p.sdkBuild.sourceUntouched && p.sdkBuild.validWasm).length,
  };
}
report.summary = { overallTop100: summary(report.contracts.filter((r) => r.overallRank)), wasmTop100: summary(report.contracts.filter((r) => r.wasmRank)), uniquePrograms: report.programs.length, uniqueInstructionRoundTrips: report.programs.filter(instructionWorks).length, behavioralEquivalence: "Not tested in this top-100 run. No successful build is labeled behaviorally equivalent." };
report.finishedAt = new Date().toISOString(); await save();
console.log(JSON.stringify(report.summary, null, 2));
process.exitCode = report.summary.wasmTop100.instructionRoundTrips === 100 &&
  !report.summary.overallTop100.fetchFailed && report.programs.every((program) => !program.originalError) ? 0 : 1;
