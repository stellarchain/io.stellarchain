// Recompile the exact SDK source for the small executable regressions. These
// purpose-built WAT fixtures are not part of the top-100 production denominator.
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { createHash } from "node:crypto";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
const root = fileURLToPath(new URL("../", import.meta.url));
const outputIndex = process.argv.indexOf("--output");
if (outputIndex !== -1 && !process.argv[outputIndex + 1]) throw Error("--output requires a directory");
const output = outputIndex === -1
  ? join(root, "docs/decompilation-roundtrip/sdk-improvements-2026-11-07/regressions")
  : resolve(process.argv[outputIndex + 1]);
const names = ["choose", "roundtrip", "byte", "sequence", "reject", "owner", "flag"];
if (process.argv.includes("--extended")) names.push("masked", "bounded", "signed", "negated", "reversed", "packed_stores", "erase", "touch", "same_address");
mkdirSync(output, { recursive: true });
const hash = (bytes) => createHash("sha256").update(bytes).digest("hex");
const env = { ...process.env, STELLAR_SDK_REGRESSION_FIXTURES: output, CARGO_TARGET_DIR: process.env.STELLAR_SDK_TARGET || "/tmp/stellarchain-example-builds/build-target" };
execFileSync("cargo", ["test", "--locked", "--manifest-path", join(root, "tools/stellar-wasm-lifter/Cargo.toml"), "--test", "sdk"], { stdio: "inherit", env: { ...process.env, STELLAR_SDK_REGRESSION_FIXTURES: output } });
execFileSync("cargo", ["build", "--locked", "--manifest-path", join(root, "tools/stellar-wasm-lifter/Cargo.toml")], { stdio: "inherit" });
if (process.argv.includes("--wide")) names.push("decode_error");
if (process.argv.includes("--maps")) names.push("map_field","map_build","map_lookup","struct_result");
if (process.argv.includes("--numeric")) names.push("repeated", "signed_roundtrip", "void_guard", "fresh_predicate");
if (process.argv.includes("--errors")) names.push("error_codes");
if (process.argv.includes("--authorization")) names.push("address_guards");
const results = [];
for (const name of names) {
  const folder = join(output, name), input = join(folder, "original.wasm");
  const reportPath = join(folder, "sdk-report.json");
  execFileSync(join(root, "tools/stellar-wasm-lifter/target/debug/stellar-wasm-lifter"), ["--sdk-report", input, reportPath]);
  const report = JSON.parse(readFileSync(reportPath));
  if (!report.complete || !report.code) throw Error("Incomplete regression source: " + name);
  mkdirSync(join(folder, "src"), { recursive: true });
  const source = join(folder, "src/lib.rs"); writeFileSync(source, report.code);
  const before = hash(readFileSync(source));
  const crate = "sdk_regression_" + name, manifest = join(folder, "Cargo.toml");
  writeFileSync(manifest, `[package]\nname="${crate}"\nversion="0.0.0"\nedition="2021"\n[workspace]\n[lib]\ncrate-type=["cdylib"]\n[dependencies]\nsoroban-sdk="=28.0.0"\n[profile.release]\nopt-level="z"\noverflow-checks=true\nstrip="symbols"\npanic="abort"\nlto=true\ncodegen-units=1\n`);
  const built = execFileSync("stellar", ["contract", "build", "--manifest-path", manifest, "--out-dir", join(folder, "optimized")], { encoding: "utf8", timeout: 180000, env, stdio: ["ignore", "pipe", "pipe"] });
  writeFileSync(join(folder, "build.log"), built);
  const bytes = readFileSync(join(folder, "optimized", crate + ".wasm"));
  if (!WebAssembly.validate(bytes) || hash(readFileSync(source)) !== before) throw Error("Invalid output or changed source: " + name);
  writeFileSync(join(folder, "rebuilt.wasm"), bytes);
  results.push({ name, inputSha256: hash(readFileSync(input)), sourceSha256: before, rebuiltSha256: hash(bytes), unchangedSource: true });
  console.log(name + ": compiled unchanged");
}
writeFileSync(join(output, "results.json"), JSON.stringify({ recordedAt: new Date().toISOString(), note: "Compilation only. Local host comparisons are separate.", results }, null, 2) + "\n");
