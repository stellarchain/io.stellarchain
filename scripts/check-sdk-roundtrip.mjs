// Reconstruct from bytes only, then compile the exact output with the official CLI.
// No network deployment or invocation; behavioral checks use the local host.
import { execFileSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { resolve, join } from "node:path";
import { fileURLToPath } from "node:url";
import { fixtureDigest as hash } from "./decompiler-fixture-manifest.mjs";
import { buildNativeLifter, liftVerifiedWasm, nativeLifterExited } from "./native-lifter.mjs";
import { publishSdkRoundtrip } from "./sdk-roundtrip-output.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const fixtures = join(root, "tests/fixtures/stellar-examples");
const rebuildSdk = "28.0.0";
const outputIndex = process.argv.indexOf("--output");
if (outputIndex !== -1 && !process.argv[outputIndex + 1]) throw Error("--output requires a directory");
const output = outputIndex === -1 ? resolve(root, "docs/decompilation-roundtrip/sdk") : resolve(process.argv[outputIndex + 1]);
const provenance = JSON.parse(readFileSync(join(fixtures, "provenance.json"), "utf8"));
if (!Array.isArray(provenance?.samples) || !provenance.samples.length) throw Error("No SDK roundtrip inputs");
const names = new Set();
const originals = provenance.samples.map(sample => {
  const name = sample?.name;
  if (typeof name !== "string" || !/^[A-Za-z0-9_][A-Za-z0-9_-]*$/.test(name) || names.has(name.toLowerCase()))
    throw Error(`Invalid or duplicate SDK roundtrip sample name: ${name}`);
  names.add(name.toLowerCase());
  const bytes = readFileSync(join(fixtures, name, "original.wasm"));
  const inputSha256 = hash(bytes);
  if (inputSha256 !== sample.inputSha256) throw Error("Input changed: " + name);
  return { name, bytes, inputSha256 };
});

const lifter = buildNativeLifter();
function rebuild(staging, { name, bytes, inputSha256 }) {
  const folder = join(staging, name);
  mkdirSync(join(folder, "src"), { recursive: true });
  const record = { name, inputSha256, inputBytes: bytes.length };
  try {
    liftVerifiedWasm(lifter, "--sdk", bytes, join(folder, "src/lib.rs"), { encoding: "utf8" });
  } catch (error) {
    if (!nativeLifterExited(error)) throw error;
    record.status = "unsupported";
    record.reason = String(error.stderr || error.message).trim();
    console.log(name + ": explicitly unsupported");
    return record;
  }
  const source = readFileSync(join(folder, "src/lib.rs"));
  record.sourceSha256 = hash(source);
  writeFileSync(join(folder, "Cargo.toml"), `[package]
name = "sdk_roundtrip_${name}"
version = "0.0.0"
edition = "2021"
[workspace]
[lib]
crate-type = ["cdylib"]
[dependencies]
soroban-sdk = "=${rebuildSdk}"
[profile.release]
opt-level = "z"
overflow-checks = true
strip = "symbols"
panic = "abort"
lto = true
codegen-units = 1
`);
  try {
    const log = execFileSync("stellar", ["contract", "build", "--manifest-path", join(folder, "Cargo.toml"), "--out-dir", join(folder, "optimized")], {
      encoding: "utf8", timeout: 300_000,
      env: { ...process.env, CARGO_TARGET_DIR: process.env.STELLAR_SDK_TARGET || "/tmp/stellarchain-sdk-roundtrip-target" },
      stdio: ["ignore", "pipe", "pipe"],
    });
    writeFileSync(join(folder, "build.log"), log);
    const artifact = join(folder, "optimized", `sdk_roundtrip_${name}.wasm`);
    const rebuilt = readFileSync(artifact);
    if (!WebAssembly.validate(rebuilt)) throw Error("Invalid rebuilt WASM");
    if (hash(readFileSync(join(folder, "src/lib.rs"))) !== record.sourceSha256) throw Error("Source changed during build");
    copyFileSync(artifact, join(folder, "rebuilt.wasm"));
    record.status = "compiled";
    record.rebuiltSha256 = hash(rebuilt);
    record.rebuiltBytes = rebuilt.length;
    record.byteIdentical = bytes.equals(rebuilt);
  } catch (error) {
    const diagnostic = String(error.stderr || error.message);
    writeFileSync(join(folder, "build.log"), diagnostic);
    console.error(diagnostic);
    record.status = "compile-failed";
  }
  console.log(name + ": " + record.status);
  return record;
}

mkdirSync(output, { recursive: true });
const staging = mkdtempSync(join(output, ".sdk-roundtrip-"));
let keepRecovery = false;
try {
  const results = originals.map(original => rebuild(staging, original));
  const buildFailed = results.some(record => record.status === "compile-failed");
  writeFileSync(join(staging, "results.json"), JSON.stringify({
    generatedAt: new Date().toISOString(), sdk: rebuildSdk, inputSdk: provenance.sdk,
    sourceCommit: provenance.sourceCommit, inputSource: provenance.sourceRepository,
    note: "Compilation only. Host behavior is checked separately by stellar-lifter-conformance.", results,
  }, null, 2) + "\n");
  if (!publishSdkRoundtrip(staging, output, results, buildFailed))
    console.error("SDK roundtrip preserved the previous report and artifacts after a compiler failure.");
  if (buildFailed) process.exitCode = 1;
} catch (error) {
  keepRecovery = error.recoveryDirectory === staging;
  throw error;
} finally {
  if (!keepRecovery) rmSync(staging, { recursive: true, force: true });
}
