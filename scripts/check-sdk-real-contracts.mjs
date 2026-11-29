// Assess retained, hash-pinned Orion WASM. Partial output is explicitly partial;
// rebuilding it never proves that the omitted entry points were reconstructed.
import { execFileSync } from "node:child_process";
import { lstatSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { fixtureDigest as hash, fixtureRoot, readFixtureManifest, verifyFixtureDigest } from "./decompiler-fixture-manifest.mjs";
import { buildNativeLifter, liftVerifiedWasm, nativeLifterExited } from "./native-lifter.mjs";
import { publishSdkAssessment, sdkAssessmentCrateName } from "./sdk-roundtrip-output.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const rebuildSdk = "28.0.0";
const outputIndex = process.argv.indexOf("--output");
if (outputIndex !== -1 && !process.argv[outputIndex + 1]) throw Error("--output requires a directory");
const output = outputIndex === -1 ? join(root, "docs/decompilation-roundtrip/sdk") : resolve(process.argv[outputIndex + 1]);
const { entries } = readFixtureManifest();
const originals = ["harvest", "swap-if", "yeet", "swap", "write-prices", "amm-swap"].map(name => {
  const path = `2026-11-07/${name}/original.wasm`;
  const entry = entries.get(path);
  if (!entry) throw Error("Missing decompiler fixture pin: " + path);
  const bytes = readFileSync(join(fixtureRoot, path));
  return { name, bytes, inputSha256: verifyFixtureDigest(entry, bytes) };
});
const lifter = buildNativeLifter();

function reportFailure(record, error) {
  record.error = String(error.stderr || error.message);
  record.status = "failed";
  console.error(`${record.name}: ${record.error.trim()}`);
}

function hasDigest(path, expected) {
  return lstatSync(path, { throwIfNoEntry: false })?.isFile() && hash(readFileSync(path)) === expected;
}

function assess(staging, { name, bytes, inputSha256 }) {
  const folder = join(staging, name), source = join(folder, "src/lib.rs");
  mkdirSync(folder);
  mkdirSync(join(folder, "src"));
  const record = { name, inputSha256 }, evidence = [];
  const reportPath = join(folder, "sdk-report.json");
  try {
    liftVerifiedWasm(lifter, "--sdk-report", bytes, reportPath);
  } catch (error) {
    if (!nativeLifterExited(error)) throw error;
    rmSync(reportPath, { recursive: true, force: true });
    reportFailure(record, error);
    return { record, evidence };
  }

  let report, reportBytes;
  try {
    if (!lstatSync(reportPath).isFile()) throw Error("Expected a regular SDK report");
    reportBytes = readFileSync(reportPath);
    report = JSON.parse(reportBytes.toString("utf8"));
    const validFunction = fn => fn && typeof fn === "object" && !Array.isArray(fn) &&
      typeof fn.name === "string" && fn.name.length > 0 && typeof fn.recovered === "boolean";
    if (typeof report?.complete !== "boolean" || !Array.isArray(report.functions) ||
        !report.functions.every(validFunction) || (report.code !== null && (typeof report.code !== "string" || report.code.length === 0)))
      throw Error("Invalid SDK report shape");
    const hasRecovered = report.functions.some(fn => fn.recovered);
    const allRecovered = hasRecovered && report.functions.every(fn => fn.recovered);
    if ((report.code !== null) !== hasRecovered || report.complete !== allRecovered)
      throw Error("Inconsistent SDK report recovery");
  } catch (cause) {
    rmSync(reportPath, { recursive: true, force: true });
    reportFailure(record, Error("Invalid SDK lifter report: " + name, { cause }));
    return { record, evidence };
  }
  const { complete, functions, code } = report;
  Object.assign(record, { complete, functions });
  evidence.push(["SDK report", reportPath, hash(reportBytes)]);
  if (code === null) {
    record.status = "unsupported";
    return { record, evidence };
  }

  const sourceBytes = Buffer.from(code);
  writeFileSync(source, sourceBytes, { flag: "wx" });
  record.sourceSha256 = hash(sourceBytes);
  evidence.push(["Source", source, record.sourceSha256]);
  const crate = sdkAssessmentCrateName(name);
  const manifest = join(folder, "Cargo.toml");
  const manifestText = `[package]
name="${crate}"
version="0.0.0"
edition="2021"
[workspace]
[lib]
crate-type=["cdylib"]
[dependencies]
soroban-sdk="=${rebuildSdk}"
[profile.release]
opt-level="z"
overflow-checks=true
strip="symbols"
panic="abort"
lto=true
codegen-units=1
`;
  writeFileSync(manifest, manifestText, { flag: "wx" });
  evidence.push(["Cargo manifest", manifest, hash(manifestText)]);
  const optimizedDirectory = join(folder, "optimized");
  if (lstatSync(optimizedDirectory, { throwIfNoEntry: false }))
    throw Error("Optimizer directory existed before build: " + name);
  const artifact = join(optimizedDirectory, crate + ".wasm");
  const buildLog = join(folder, "build.log");
  let rebuilt, buildOutput;
  try {
    const log = execFileSync("stellar", [
      "contract", "build", "--manifest-path", manifest, "--out-dir", optimizedDirectory,
    ], {
      encoding: "utf8", timeout: 300_000,
      env: { ...process.env, CARGO_TARGET_DIR: process.env.STELLAR_SDK_TARGET || "/tmp/stellarchain-sdk-roundtrip-target" },
      stdio: ["ignore", "pipe", "pipe"],
    });
    if (!lstatSync(artifact, { throwIfNoEntry: false })?.isFile())
      throw Error("Stellar did not produce the expected optimized WASM for " + name);
    const compiled = readFileSync(artifact);
    if (!WebAssembly.validate(compiled)) throw Error("Invalid rebuilt WASM");
    rebuilt = compiled;
    buildOutput = log;
  } catch (error) {
    reportFailure(record, error);
    buildOutput = record.error;
    rmSync(optimizedDirectory, { recursive: true, force: true });
  }
  if (!hasDigest(source, record.sourceSha256)) throw Error("Source changed during build: " + name);
  writeFileSync(buildLog, buildOutput, { flag: "wx" });
  evidence.push(["Build log", buildLog, hash(buildOutput)]);
  // Stellar CLI may leave the generated package's Cargo lockfile next to its manifest.
  const lockFile = join(folder, "Cargo.lock");
  const lockEntry = lstatSync(lockFile, { throwIfNoEntry: false });
  if (lockEntry) {
    if (!lockEntry.isFile()) throw Error("Invalid generated Cargo lockfile: " + name);
    evidence.push(["Cargo lockfile", lockFile, hash(readFileSync(lockFile))]);
  }
  if (rebuilt) {
    const rebuiltPath = join(folder, "rebuilt.wasm");
    writeFileSync(rebuiltPath, rebuilt, { flag: "wx" });
    record.rebuiltSha256 = hash(rebuilt);
    record.rebuiltBytes = rebuilt.length;
    record.status = complete ? "compiled" : "partial-compiled";
    evidence.push(["Rebuilt WASM", rebuiltPath, record.rebuiltSha256], ["Optimized WASM", artifact, record.rebuiltSha256]);
  }
  return { record, evidence };
}

mkdirSync(output, { recursive: true });
const staging = mkdtempSync(join(output, ".sdk-assessment-"));
let keepRecovery = false;
try {
  const builds = originals.map(original => assess(staging, original));
  const files = [];
  for (const { record, evidence } of builds) {
    for (const [label, path, digest] of evidence) {
      if (!hasDigest(path, digest)) throw Error(`${label} changed before publication: ${record.name}`);
      files.push(relative(staging, path));
    }
  }
  const results = builds.map(({ record }) => record);
  const buildFailed = results.some(record => record.status === "failed");
  writeFileSync(join(staging, "real-contract-assessment.json"), JSON.stringify({
    generatedAt: new Date().toISOString(), sdk: rebuildSdk,
    note: "Partial compilation covers only named recovered methods; omitted methods remain in the full instruction reconstruction.",
    results,
  }, null, 2) + "\n", { flag: "wx" });
  if (!publishSdkAssessment(staging, output, { results, files, buildFailed }))
    console.error("SDK assessment preserved the previous report and artifacts after a failed build.");
  if (buildFailed) process.exitCode = 1;
  for (const record of results) {
    const recovered = record.functions?.filter(fn => fn.recovered).length ?? 0;
    console.log(`${record.name}: ${record.status} (${recovered}/${record.functions?.length ?? 0})`);
  }
} catch (error) {
  keepRecovery = error.recoveryDirectory === staging;
  throw error;
} finally {
  if (!keepRecovery) rmSync(staging, { recursive: true, force: true });
}
