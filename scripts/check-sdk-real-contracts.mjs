// Assess retained, hash-pinned Orion WASM. Partial output is explicitly partial;
// rebuilding it never proves that the omitted entry points were reconstructed.
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync, mkdirSync, copyFileSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { fixtureDigest as hash, fixtureRoot, readFixtureManifest, verifyFixtureDigest } from "./decompiler-fixture-manifest.mjs";
import { buildNativeLifter, nativeLifterExited } from "./native-lifter.mjs";
const root=fileURLToPath(new URL("../",import.meta.url));
const outputIndex=process.argv.indexOf("--output");
if(outputIndex!==-1&&!process.argv[outputIndex+1])throw Error("--output requires a directory");
const output=outputIndex===-1?join(root,"docs/decompilation-roundtrip/sdk"):resolve(process.argv[outputIndex+1]);
const results=[];
const { entries } = readFixtureManifest();
const originals = ["harvest", "swap-if", "yeet", "swap", "write-prices", "amm-swap"].map(name => {
  const path = `2026-11-07/${name}/original.wasm`;
  const entry = entries.get(path);
  if (!entry) throw Error("Missing decompiler fixture pin: " + path);
  const bytes = readFileSync(join(fixtureRoot, path));
  return { name, bytes, inputSha256: verifyFixtureDigest(entry, bytes) };
});
function liftOriginal(lifter, bytes, report) {
  // Give the native lifter the bytes that passed preflight even if a fixture is recaptured during Cargo's build.
  const temporary = mkdtempSync(join(tmpdir(), "stellarchain-sdk-original-"));
  try {
    const input = join(temporary, "original.wasm");
    writeFileSync(input, bytes);
    execFileSync(lifter, ["--sdk-report", input, report]);
  } finally {
    rmSync(temporary, { recursive: true, force: true });
  }
}
const lifter=buildNativeLifter();
for(const { name, bytes: original, inputSha256 } of originals){
  const folder=join(output,name);mkdirSync(join(folder,"src"),{recursive:true});
  const record={name,inputSha256};
  let lifted = false;
  try {
    liftOriginal(lifter,original,join(folder,"sdk-report.json"));
    lifted = true;
    const report=JSON.parse(readFileSync(join(folder,"sdk-report.json"),"utf8"));
    record.complete=report.complete;record.functions=report.functions;
    if(report.code===null){record.status="unsupported";results.push(record);continue;}
    writeFileSync(join(folder,"src/lib.rs"),report.code);record.sourceSha256=hash(Buffer.from(report.code));
    writeFileSync(join(folder,"Cargo.toml"),`[package]
name="sdk_real_${name.replaceAll("-","_")}"
version="0.0.0"
edition="2021"
[workspace]
[lib]
crate-type=["cdylib"]
[dependencies]
soroban-sdk="=28.0.0"
[profile.release]
opt-level="z"
overflow-checks=true
strip="symbols"
panic="abort"
lto=true
codegen-units=1
`);
    const log=execFileSync("stellar",["contract","build","--manifest-path",join(folder,"Cargo.toml"),"--out-dir",join(folder,"optimized")],{encoding:"utf8",timeout:300000,env:{...process.env,CARGO_TARGET_DIR:process.env.STELLAR_SDK_TARGET||"/tmp/stellarchain-sdk-roundtrip-target"}});
    writeFileSync(join(folder,"build.log"),log);
    const artifact=join(folder,"optimized",`sdk_real_${name.replaceAll("-","_")}.wasm`);
    const bytes=readFileSync(artifact);if(!WebAssembly.validate(bytes))throw Error("Invalid rebuilt WASM");
    copyFileSync(artifact,join(folder,"rebuilt.wasm"));record.rebuiltSha256=hash(bytes);record.rebuiltBytes=bytes.length;
    record.status=report.complete?"compiled":"partial-compiled";
  } catch (error) {
    if (!lifted && !nativeLifterExited(error)) throw error;
    record.status="failed";record.error=String(error.stderr||error.message);process.exitCode=1;
  }
  results.push(record);console.log(`${name}: ${record.status} (${record.functions?.filter(f=>f.recovered).length??0}/${record.functions?.length??0})`);
}
writeFileSync(join(output,"real-contract-assessment.json"),JSON.stringify({generatedAt:new Date().toISOString(),sdk:"28.0.0",note:"Partial compilation covers only named recovered methods; omitted methods remain in the full instruction reconstruction.",results},null,2)+"\n");
