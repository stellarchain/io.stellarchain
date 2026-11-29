import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fixtureDigest } from "./decompiler-fixture-manifest.mjs";

const isDigest = value => typeof value === "string" && /^[a-f0-9]{64}$/.test(value);

function readFrozenArtifact(folder, file, digest) {
  const path = join(folder, file);
  if (!isDigest(digest)) throw Error(`Invalid frozen corpus digest: ${path}`);
  const bytes = readFileSync(path);
  if (fixtureDigest(bytes) !== digest) throw Error(`Frozen corpus digest mismatch: ${path}`);
  return bytes;
}

export function verifyFrozenInputs(folder, oldFolder, program, before) {
  const original = readFrozenArtifact(folder, "original.wasm", program.hash);
  readFrozenArtifact(oldFolder, "original.wasm", before.hash);
  if (!WebAssembly.validate(original))
    throw Error(`Invalid frozen corpus original WASM: ${folder}`);

  const current = readFrozenArtifact(folder, "instructions/src/lib.rs", program.decompilation.instructions?.sourceSha256);
  const previous = readFrozenArtifact(oldFolder, "instructions/src/lib.rs", before.decompilation.instructions?.sourceSha256);
  if (!current.equals(previous)) throw Error("Instruction source changed");
  return original;
}

export function readFrozenSdkBuild(folder, program) {
  const { sdkBuild, decompilation } = program;
  if (sdkBuild?.exitCode !== 0 || sdkBuild.sourceUntouched !== true || sdkBuild.validWasm !== true ||
      sdkBuild.sourceSha256 !== decompilation.sdk.sourceSha256)
    throw Error(`Missing or inconsistent frozen corpus SDK build: ${folder}`);
  const source = readFrozenArtifact(folder, "sdk/src/lib.rs", sdkBuild.sourceSha256).toString("utf8");
  const rebuilt = readFrozenArtifact(folder, "sdk/rebuilt.wasm", sdkBuild.rebuiltSha256);
  if (!WebAssembly.validate(rebuilt)) throw Error(`Invalid frozen corpus SDK rebuild WASM: ${folder}`);
  return { source, rebuilt };
}

function indexPrograms(programs) {
  if (!Array.isArray(programs) || !programs.length)
    throw Error("Frozen corpus must contain programs.");
  const byHash = new Map();
  for (const program of programs) {
    const hash = program?.hash;
    if (!isDigest(hash)) throw Error("Invalid frozen corpus program hash.");
    if (Object.hasOwn(program, "originalError"))
      throw Error("Frozen corpus original WASM failed validation: " + hash);
    if (byHash.has(hash)) throw Error("Frozen corpus has a duplicate program hash: " + hash);
    byHash.set(hash, program);
  }
  return byHash;
}

/** Match the same frozen programs and SDK rebuild coverage before comparing artifacts. */
export function pairFrozenRebuilds(current, previous) {
  const currentPrograms = indexPrograms(current);
  const previousPrograms = indexPrograms(previous);
  if (currentPrograms.size !== previousPrograms.size) throw Error("Corpus identity changed.");

  const pairs = [];
  let sdkBuilds = 0;
  for (const [hash, program] of currentPrograms) {
    const before = previousPrograms.get(hash);
    if (!before || !Array.isArray(program.addresses) ||
        JSON.stringify(program.addresses) !== JSON.stringify(before.addresses))
      throw Error("Corpus identity changed: " + hash);
    const functions = program.decompilation?.sdk?.functions;
    if (!Array.isArray(functions) || JSON.stringify(functions) !== JSON.stringify(before.decompilation?.sdk?.functions))
      throw Error("Recovery coverage changed: " + hash);
    const compiled = program.sdkBuild?.exitCode === 0;
    if (compiled !== (before.sdkBuild?.exitCode === 0))
      throw Error("SDK build coverage changed: " + hash);
    if (compiled) sdkBuilds++;
    pairs.push({ program, before, compiled });
  }
  if (!sdkBuilds) throw Error("No comparable SDK rebuilds.");
  return pairs;
}
