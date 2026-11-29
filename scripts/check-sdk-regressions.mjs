// Recompile the exact SDK source for the small executable regressions. These
// purpose-built WAT fixtures are not part of the top-100 production denominator.
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { fixtureDigest as hash } from "./decompiler-fixture-manifest.mjs";
import { buildNativeLifter, liftVerifiedWasm } from "./native-lifter.mjs";
import { publishSdkRoundtrip } from "./sdk-roundtrip-output.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const outputIndex = process.argv.indexOf("--output");
if (outputIndex !== -1 && !process.argv[outputIndex + 1]) throw Error("--output requires a directory");
const output = outputIndex === -1
  ? join(root, "docs/decompilation-roundtrip/sdk-improvements-2026-11-07/regressions")
  : resolve(process.argv[outputIndex + 1]);
const names = ["choose", "roundtrip", "byte", "sequence", "reject", "owner", "flag"];
if (process.argv.includes("--extended")) names.push("masked", "bounded", "signed", "negated", "reversed", "packed_stores", "erase", "touch", "same_address");
if (process.argv.includes("--wide")) names.push("decode_error");
if (process.argv.includes("--maps")) names.push("map_field", "map_build", "map_lookup", "struct_result");
if (process.argv.includes("--numeric")) names.push("repeated", "signed_roundtrip", "void_guard", "fresh_predicate");
if (process.argv.includes("--errors")) names.push("error_codes");
if (process.argv.includes("--authorization")) names.push("address_guards");

function rebuild(staging, lifter, env, { name, original, inputSha256 }) {
  const folder = join(staging, name);
  mkdirSync(join(folder, "src"), { recursive: true });
  const input = join(folder, "original.wasm");
  writeFileSync(input, original);
  const reportPath = join(folder, "sdk-report.json");
  liftVerifiedWasm(lifter, "--sdk-report", original, reportPath);
  const reportBytes = readFileSync(reportPath);
  const report = JSON.parse(reportBytes.toString("utf8"));
  if (report.complete !== true || typeof report.code !== "string" || !report.code) throw Error("Incomplete regression source: " + name);
  const source = join(folder, "src/lib.rs");
  writeFileSync(source, report.code);
  const sourceSha256 = hash(report.code);
  const crate = "sdk_regression_" + name, manifest = join(folder, "Cargo.toml");
  writeFileSync(manifest, `[package]\nname="${crate}"\nversion="0.0.0"\nedition="2021"\n[workspace]\n[lib]\ncrate-type=["cdylib"]\n[dependencies]\nsoroban-sdk="=28.0.0"\n[profile.release]\nopt-level="z"\noverflow-checks=true\nstrip="symbols"\npanic="abort"\nlto=true\ncodegen-units=1\n`);
  const built = execFileSync("stellar", ["contract", "build", "--manifest-path", manifest, "--out-dir", join(folder, "optimized")], { encoding: "utf8", timeout: 180000, env, stdio: ["ignore", "pipe", "pipe"] });
  writeFileSync(join(folder, "build.log"), built);
  const optimized = join(folder, "optimized", crate + ".wasm");
  const bytes = readFileSync(optimized);
  if (!WebAssembly.validate(bytes)) throw Error("Invalid rebuilt WASM: " + name);
  const rebuilt = join(folder, "rebuilt.wasm");
  writeFileSync(rebuilt, bytes);
  const rebuiltSha256 = hash(bytes);
  return {
    record: { name, inputSha256, sourceSha256, rebuiltSha256, unchangedSource: true },
    evidence: [
      ["Original", input, inputSha256],
      ["Source", source, sourceSha256],
      ["SDK report", reportPath, hash(reportBytes)],
      ["Rebuilt WASM", rebuilt, rebuiltSha256],
      ["Optimized WASM", optimized, rebuiltSha256],
    ],
  };
}

mkdirSync(output, { recursive: true });
const work = mkdtempSync(join(output, ".sdk-regressions-"));
const generated = join(work, "generated"), staging = join(work, "publication");
let keepRecovery = false;
try {
  mkdirSync(generated);
  mkdirSync(staging);
  const fixtureEnv = { ...process.env, STELLAR_SDK_REGRESSION_FIXTURES: generated };
  execFileSync("cargo", ["test", "--locked", "--manifest-path", join(root, "tools/stellar-wasm-lifter/Cargo.toml"), "--test", "sdk"], { stdio: "inherit", env: fixtureEnv });
  const originals = names.map(name => {
    const original = readFileSync(join(generated, name, "original.wasm"));
    return { name, original, inputSha256: hash(original) };
  });
  const lifter = buildNativeLifter();
  const env = { ...fixtureEnv, CARGO_TARGET_DIR: process.env.STELLAR_SDK_TARGET || "/tmp/stellarchain-example-builds/build-target" };
  const builds = originals.map(sample => rebuild(staging, lifter, env, sample));
  for (const { record, evidence } of builds) {
    for (const [label, path, digest] of evidence) {
      if (hash(readFileSync(path)) !== digest) throw Error(`${label} changed: ${record.name}`);
    }
  }
  const results = builds.map(({ record }) => record);
  writeFileSync(join(staging, "results.json"), JSON.stringify({ recordedAt: new Date().toISOString(), note: "Compilation only. Local host comparisons are separate.", results }, null, 2) + "\n");
  publishSdkRoundtrip(staging, output, names.map(name => ({ name, status: "compiled" })), false);
  for (const { name } of results) console.log(name + ": compiled unchanged");
} catch (error) {
  keepRecovery = error.recoveryDirectory === staging;
  throw error;
} finally {
  if (!keepRecovery) rmSync(work, { recursive: true, force: true });
}
