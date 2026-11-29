// Reconstruct from bytes only, then compile the exact output with the official CLI.
// No network deployment or invocation; behavioral checks use the local host.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync, copyFileSync } from "node:fs";
import { resolve, join } from "node:path";
import { fileURLToPath } from "node:url";
import { buildNativeLifter, liftVerifiedWasm, nativeLifterExited } from "./native-lifter.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const fixtures = join(root, "tests/fixtures/stellar-examples");
const rebuildSdk = "28.0.0";
const outputIndex = process.argv.indexOf("--output");
if (outputIndex !== -1 && !process.argv[outputIndex + 1]) throw Error("--output requires a directory");
const output = outputIndex === -1 ? resolve(root, "docs/decompilation-roundtrip/sdk") : resolve(process.argv[outputIndex + 1]);
const hash = (bytes) => createHash("sha256").update(bytes).digest("hex");
const lifter = buildNativeLifter();
const provenance = JSON.parse(readFileSync(join(fixtures, "provenance.json"), "utf8"));
const results = [];
for (const sample of provenance.samples) {
  const folder = join(output, sample.name);
  mkdirSync(join(folder, "src"), { recursive: true });
  const input = join(fixtures, sample.name, "original.wasm");
  const bytes = readFileSync(input);
  const inputSha256 = hash(bytes);
  if (inputSha256 !== sample.inputSha256) throw Error("Input changed: " + sample.name);
  const record = { name: sample.name, inputSha256, inputBytes: bytes.length };
  try {
    liftVerifiedWasm(lifter, "--sdk", bytes, join(folder, "src/lib.rs"), { encoding: "utf8" });
  } catch (error) {
    if (!nativeLifterExited(error)) throw error;
    record.status = "unsupported";
    record.reason = String(error.stderr || error.message).trim();
    results.push(record);
    console.log(sample.name + ": explicitly unsupported");
    continue;
  }
  const source = readFileSync(join(folder, "src/lib.rs"));
  record.sourceSha256 = hash(source);
  writeFileSync(join(folder, "Cargo.toml"), `[package]
name = "sdk_roundtrip_${sample.name}"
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
    const artifact = join(folder, "optimized", `sdk_roundtrip_${sample.name}.wasm`);
    const rebuilt = readFileSync(artifact);
    if (!WebAssembly.validate(rebuilt)) throw Error("Invalid rebuilt WASM");
    if (hash(readFileSync(join(folder, "src/lib.rs"))) !== record.sourceSha256) throw Error("Source changed during build");
    copyFileSync(artifact, join(folder, "rebuilt.wasm"));
    record.status = "compiled";
    record.rebuiltSha256 = hash(rebuilt);
    record.rebuiltBytes = rebuilt.length;
    record.byteIdentical = bytes.equals(rebuilt);
  } catch (error) {
    writeFileSync(join(folder, "build.log"), String(error.stderr || error.message));
    record.status = "compile-failed";
    process.exitCode = 1;
  }
  results.push(record);
  console.log(sample.name + ": " + record.status);
}
writeFileSync(join(output, "results.json"), JSON.stringify({
  generatedAt: new Date().toISOString(), sdk: rebuildSdk, inputSdk: provenance.sdk,
  sourceCommit: provenance.sourceCommit, inputSource: provenance.sourceRepository,
  note: "Compilation only. Host behavior is checked separately by stellar-lifter-conformance.", results,
}, null, 2) + "\n");
