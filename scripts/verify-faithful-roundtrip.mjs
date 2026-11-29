// Local-only contract recompilation. Reads the retained real Orion corpus.
import { lstatSync, readFileSync, readdirSync } from "node:fs";
import { readFile, writeFile, mkdir, copyFile, realpath, lstat, stat, mkdtemp, rm } from "node:fs/promises";
import { createHash } from "node:crypto";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { resolve, join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { cargoWasmPath, readCargoMessages } from "./cargo-artifact.mjs";
import { buildEnvironment } from "./lifter-build-options.mjs";
import { buildNativeLifter } from "./native-lifter.mjs";
import { publishFaithfulRoundtrip, withFaithfulRoundtripLock } from "./sdk-roundtrip-output.mjs";
const execute = promisify(execFile);
const repository = fileURLToPath(new URL("../", import.meta.url));
const option = process.argv.indexOf("--output");
const output = resolve(
  option >= 0
    ? process.argv[option + 1]
    : join(repository, "docs/decompilation-roundtrip/faithful"),
);
const corpusOption = process.argv.indexOf("--corpus");
const corpus = resolve(
  corpusOption >= 0
    ? process.argv[corpusOption + 1]
    : join(repository, "docs/decompilation-roundtrip/2026-11-07/results.json"),
);
const corpusRoot = dirname(corpus);
const compileOnly = process.argv.includes("--compile-only");
const existingOutput = await stat(output, { bigint: true }).catch(error => {
  if (error.code !== "ENOENT") throw error;
});

async function retainedPath(path) {
  if (!existingOutput) return path;
  const canonical = await realpath(path);
  // Volume aliases can describe the same directory even after realpath.
  let ancestor = canonical;
  for (;;) {
    const identity = await stat(ancestor, { bigint: true });
    if (identity.dev === existingOutput.dev && identity.ino === existingOutput.ino)
      throw Error(`Output directory overlaps retained corpus: ${canonical}`);
    const parent = dirname(ancestor);
    if (parent === ancestor) return canonical;
    ancestor = parent;
  }
}

await retainedPath(corpusRoot);
const samples = JSON.parse(await readFile(await retainedPath(corpus), "utf8"))?.samples;
if (!Array.isArray(samples) || samples.length === 0)
  throw Error("The corpus must contain at least one sample.");
const reservedOutputNames = new Set([
  "BUILD-TARGET", "CORE-TESTS.LOG", "FIXTURES", "HOST-EVIDENCE", "HOST-TESTS.LOG", "RESULTS.JSON",
  ".PREVIOUS", ".FAITHFUL-ROUNDTRIP-PUBLISH.LOCK",
]);
const labels = new Set();
const outputNames = new Set();
for (const sample of samples) {
  const label = sample?.label;
  if (typeof label !== "string" || !label || /[<>:"/\\|?*\p{Cc}\p{Cs}]/u.test(label) || /[. ]$/.test(label))
    throw Error("Each corpus sample label must be a portable directory name: " + JSON.stringify(label));
  // Treat canonically equivalent spellings and case aliases as one output slot.
  const outputName = label.normalize("NFC").toUpperCase().normalize("NFC");
  if (reservedOutputNames.has(outputName) || /^(?:CON|PRN|AUX|NUL|COM[1-9¹²³]|LPT[1-9¹²³])(?:\.|$)/u.test(outputName))
    throw Error("Corpus sample label uses a reserved output name: " + label);
  if (outputNames.has(outputName))
    throw Error("Corpus sample labels must be unique across case and Unicode spellings: " + label);
  outputNames.add(outputName);
  labels.add(label);
}
if (!compileOnly) {
  // The local host defines one scenario per named contract in its tests module.
  const expected = ["harvest", "swap-if", "yeet", "swap", "write-prices", "amm-swap"];
  if (expected.some(label => !labels.has(label)))
    throw Error("Host comparisons require the six named samples: " + expected.join(", ") + ". Use --compile-only for other corpora.");
}
const target = join(output, "build-target");
const sha = (bytes) => createHash("sha256").update(bytes).digest("hex");
const originals = [];
for (const sample of samples) {
  const path = await retainedPath(join(corpusRoot, sample.directory, "original.wasm"));
  const bytes = await readFile(path);
  if (sha(bytes) !== sample.hash) throw Error("Input changed: " + sample.id);
  originals.push({ sample, bytes });
}
await mkdir(output, { recursive: true });
for (const label of labels) {
  for (const file of ["", "original.wasm", "rebuilt.wasm"]) {
    const path = join(output, label, file);
    const entry = await lstat(path).catch(error => {
      if (error.code !== "ENOENT") throw error;
    });
    if (entry && (entry.isSymbolicLink() || (entry.isFile() && entry.nlink > 1)))
      throw Error("Output path aliases existing evidence: " + path);
  }
}
const fixtureCache = join(output, "fixtures");
if (!compileOnly) {
  const entry = await lstat(fixtureCache).catch(error => {
    if (error.code !== "ENOENT") throw error;
  });
  if (entry && !entry.isDirectory()) throw Error("Invalid fixture directory: " + fixtureCache);
}
async function run(command, args, options = {}) {
  try {
    const result = await execute(command, args, {
      timeout: 180000,
      maxBuffer: 32 * 1024 * 1024,
      ...options,
    });
    return { exitCode: 0, ...result };
  } catch (e) {
    return {
      exitCode: typeof e.code === "number" ? e.code : null,
      signal: e.signal,
      stdout: e.stdout ?? "",
      stderr: e.stderr ?? e.message,
      failure: e,
    };
  }
}
async function rebuildSample(staging, lifter, { sample, bytes }) {
  console.log("Faithful round trip:", sample.label);
  const dir = join(staging, sample.label);
  await mkdir(join(dir, "src"), { recursive: true });
  const input = join(dir, "original.wasm");
  await writeFile(input, bytes);
  const result = {
    label: sample.label,
    id: sample.id,
    inputSha256: sample.hash,
    inputBytes: bytes.length,
  };
  const source = join(dir, "src/lib.rs");
  const lift = await run(lifter, [input, source]);
  await writeFile(join(dir, "lift.log"), lift.stdout + lift.stderr);
  if (lift.exitCode === null) throw lift.failure;
  result.liftExit = lift.exitCode;
  if (lift.exitCode === 0) {
    result.sourceSha256 = sha(await readFile(source));
    const name = "faithful_" + sample.label.replaceAll("-", "_").toLowerCase();
    await writeFile(
      join(dir, "Cargo.toml"),
      `[package]\nname = "${name}"\nversion = "0.1.0"\nedition = "2021"\n\n[workspace]\n\n[lib]\ncrate-type = ["cdylib"]\n\n[dependencies]\ndlmalloc = { version = "=0.2.13", features = ["global"] }\n\n[profile.release]\nopt-level = "z"\noverflow-checks = true\npanic = "abort"\nlto = true\ncodegen-units = 1\nstrip = "symbols"\n`,
    );
    await copyFile(join(output, sample.label, "Cargo.lock"), join(dir, "Cargo.lock")).catch(error => {
      if (error.code !== "ENOENT") throw error;
    });
    const manifestPath = await realpath(join(dir, "Cargo.toml"));
    const args = [
      "build",
      "--release",
      "--target",
      "wasm32v1-none",
      "--message-format=json",
      "--manifest-path",
      manifestPath,
    ];
    result.buildCommand = ["cargo", ...args];
    const started = Date.now();
    const buildEnv = buildEnvironment(await readFile(source, "utf8"), target);
    const compiled = await run("cargo", args, {
      env: buildEnv,
    });
    result.compileExit = compiled.exitCode;
    result.compileSeconds = (Date.now() - started) / 1000;
    const messages = readCargoMessages(compiled.stdout);
    const diagnostics = messages.flatMap(row =>
      row?.reason === "compiler-message" ? [row.message] : []);
    await writeFile(
      join(dir, "compile.log"),
      compiled.stderr +
        diagnostics.map((d) => d.rendered ?? d.message).join("\n"),
    );
    await writeFile(
      join(dir, "diagnostics.json"),
      JSON.stringify(diagnostics, null, 2) + "\n",
    );
    result.sourceUntouched =
      sha(await readFile(source)) === result.sourceSha256;
    if (compiled.exitCode === 0) {
      const wasm = cargoWasmPath(messages, { manifestPath, name });
      await copyFile(wasm, join(dir, "unoptimized.wasm"));
      const optimizeArgs = [
        "contract",
        "build",
        "--manifest-path",
        join(dir, "Cargo.toml"),
        "--locked",
        "--out-dir",
        join(dir, "optimized"),
      ];
      const optimized = await run("stellar", optimizeArgs, {
        env: buildEnv,
      });
      result.optimizeExit = optimized.exitCode;
      result.optimizeCommand = ["stellar", ...optimizeArgs];
      await writeFile(
        join(dir, "optimize.log"),
        optimized.stdout + optimized.stderr,
      );
      if (optimized.exitCode !== 0)
        throw Error(
          "Optimization failed for " + sample.label + ": " + optimized.stderr,
        );
      result.sourceUntouched &&= sha(await readFile(source)) === result.sourceSha256;
      const rebuilt = await readFile(join(dir, "optimized", name + ".wasm"));
      await writeFile(join(dir, "rebuilt.wasm"), rebuilt);
      result.rebuiltSha256 = sha(rebuilt);
      result.rebuiltBytes = rebuilt.length;
      result.validWasm = WebAssembly.validate(rebuilt);
      const originalModule = new WebAssembly.Module(bytes),
        rebuiltModule = new WebAssembly.Module(rebuilt);
      const sections = (module, name) =>
        Buffer.concat(
          WebAssembly.Module.customSections(module, name).map((s) =>
            Buffer.from(s),
          ),
        ).toString("hex");
      result.specPreserved =
        sections(originalModule, "contractspecv0") ===
        sections(rebuiltModule, "contractspecv0");
      result.environmentPreserved =
        sections(originalModule, "contractenvmetav0") ===
        sections(rebuiltModule, "contractenvmetav0");
      result.originalExports = WebAssembly.Module.exports(originalModule);
      result.rebuiltExports = WebAssembly.Module.exports(rebuiltModule);
      result.missingFunctionExports = result.originalExports.filter(
        (e) =>
          e.kind === "function" &&
          !result.rebuiltExports.some(
            (r) => r.name === e.name && r.kind === e.kind,
          ),
      );
      result.originalImports = WebAssembly.Module.imports(originalModule);
      result.rebuiltImports = WebAssembly.Module.imports(rebuiltModule);
      result.unexpectedImports = result.rebuiltImports.filter(
        (e) =>
          !result.originalImports.some(
            (o) =>
              o.module === e.module && o.name === e.name && o.kind === e.kind,
          ),
      );
    }
  }
  console.log(
    JSON.stringify({
      sample: result.label,
      compileExit: result.compileExit,
      bytes: result.rebuiltBytes,
      valid: result.validWasm,
      specPreserved: result.specPreserved,
    }),
  );
  return result;
}
function fixtureDigests(root) {
  const files = readdirSync(root, { recursive: true, withFileTypes: true })
    .filter(entry => entry.isFile())
    .map(entry => join(entry.parentPath, entry.name))
    .sort();
  return new Map(files.map(path => [path, sha(readFileSync(path))]));
}
async function verifyConformance(staging, report) {
  const fixtureRoot = join(staging, "fixtures");
  const fixtures = await run(process.execPath, [
    join(repository, "scripts/build-lifter-fixtures.mjs"),
    fixtureRoot,
    "--cache-from",
    fixtureCache,
  ]);
  report.coreConformance = { exitCode: fixtures.exitCode };
  await writeFile(
    join(staging, "core-tests.log"),
    fixtures.stdout + fixtures.stderr,
  );
  if (fixtures.exitCode !== 0) return null;
  const fixtureEvidence = fixtureDigests(fixtureRoot);
  const receiptPath = join(staging, "results.json");
  const buildReceipt = Buffer.from(JSON.stringify(report, null, 2) + "\n");
  await writeFile(receiptPath, buildReceipt, { flag: "wx" });
  const args = [
    "test",
    "--locked",
    "--manifest-path",
    join(repository, "tools/stellar-lifter-conformance/Cargo.toml"),
    "--",
    "--test-threads=1",
  ];
  const host = await run("cargo", args, {
    env: {
      ...process.env,
      STELLAR_LIFT_AMM_WASM: "",
      STELLAR_LIFT_ARTIFACT_DIR: staging,
      STELLAR_LIFT_INPUT_DIR: staging,
      STELLAR_LIFT_EVIDENCE_DIR: join(staging, "host-evidence"),
    },
  });
  report.hostConformance = {
    command: ["cargo", ...args],
    exitCode: host.exitCode,
  };
  await writeFile(join(staging, "host-tests.log"), host.stdout + host.stderr);
  const entry = lstatSync(receiptPath, { throwIfNoEntry: false });
  if (!entry?.isFile() || entry.nlink !== 1 || !readFileSync(receiptPath).equals(buildReceipt))
    throw Error("Faithful build receipt changed during host conformance: " + receiptPath);
  report.summary.behavioralEquivalence =
    host.exitCode === 0
      ? "all six retained contract scenarios pass: results, storage, events and auth; not universal proof"
      : "differential contract scenarios failed; see host-tests.log";
  return host.exitCode === 0 ? fixtureEvidence : null;
}

await withFaithfulRoundtripLock(output, async () => {
  const lifter = buildNativeLifter({ timeout: 180000, inheritDiagnostics: false });
  const staging = await mkdtemp(join(output, ".faithful-roundtrip-"));
  let published = false;
  try {
    const report = {
      startedAt: new Date().toISOString(),
      mode: "retained real Orion inputs; no synthetic fallback",
      corpus,
      compileOnly,
      samples: [],
    };
    for (const original of originals) report.samples.push(await rebuildSample(staging, lifter, original));
    report.summary = {
      attempted: report.samples.length,
      compiled: report.samples.filter(
        (s) =>
          s.compileExit === 0 &&
          s.sourceUntouched &&
          s.validWasm &&
          s.specPreserved &&
          s.environmentPreserved &&
          s.missingFunctionExports.length === 0 &&
          s.unexpectedImports.length === 0,
      ).length,
      behavioralEquivalence: "not yet tested",
    };
    const built = report.summary.compiled === report.summary.attempted;
    const fixtureEvidence = built && !compileOnly ? await verifyConformance(staging, report) : null;
    const complete = built && (compileOnly || fixtureEvidence !== null);
    report.finishedAt = new Date().toISOString();
    await writeFile(join(staging, "results.json"), JSON.stringify(report, null, 2) + "\n", {
      flag: report.hostConformance ? "w" : "wx",
    });
    console.log(report.summary);
    if (complete) {
      for (const sample of report.samples) {
        for (const [file, expected] of [
          ["original.wasm", sample.inputSha256],
          ["src/lib.rs", sample.sourceSha256],
          ["rebuilt.wasm", sample.rebuiltSha256],
        ]) {
          const path = join(staging, sample.label, file);
          if (sha(await readFile(path)) !== expected) throw Error("Faithful replay evidence changed: " + path);
        }
      }
      if (fixtureEvidence) {
        // Keep the builder's receipt and files together across the host process.
        const current = fixtureDigests(join(staging, "fixtures"));
        for (const path of new Set([...fixtureEvidence.keys(), ...current.keys()])) {
          if (fixtureEvidence.get(path) !== current.get(path))
            throw Error("Faithful fixture evidence changed: " + path);
        }
      }
      publishFaithfulRoundtrip(staging, output, !compileOnly);
      published = true;
    } else process.exitCode = 1;
  } finally {
    if (published) await rm(staging, { recursive: true, force: true });
    else console.error("Faithful replay diagnostics: " + staging);
  }
});
