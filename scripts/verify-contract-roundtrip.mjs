// Read-only chain data + isolated local builds. Never edits generated source,
// deploys a contract, signs a transaction or calls a contract on the network.
import { readFile, writeFile, mkdir, realpath, lstat, mkdtemp, rm } from "node:fs/promises";
import { createHash } from "node:crypto";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { Worker } from "node:worker_threads";
import { resolve, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { cargoWasmPath, readCargoMessages } from "./cargo-artifact.mjs";
import { publishContractRoundtrip, withContractRoundtripLock } from "./sdk-roundtrip-output.mjs";
import { ORION_ORIGIN } from "../src/lib/orion-origin.mjs";
const execute = promisify(execFile);
const repository = fileURLToPath(new URL("../", import.meta.url));
const option = process.argv.indexOf("--output");
const output = resolve(
  option >= 0
    ? process.argv[option + 1]
    : join(
        repository,
        "docs/decompilation-roundtrip",
        new Date().toISOString().replace(/[:.]/g, "-"),
      ),
);
const offline = process.argv.includes("--offline");
const replay = offline || process.argv.includes("--replay");
const target = join(output, "build-target");
const samples = [
  ["harvest", "CBGSBKYMYO6OMGHQXXNOBRGVUDFUDVC2XLC3SXON5R2SNXILR7XCKKY3"],
  ["swap-if", "CBAF4BHE4IBUZCR2HUOI7D6NCQT34R3EJUC3SLDSRICUQYHAWKTVJT33"],
  ["yeet", "CCBVCCNPIFMCXW7S3GBM6IOQBD5TEUCSQ6WWJGB5VIXZCRVJJQHQQE23"],
  ["swap", "CDPXVYXI3IEFKOK5KSJHEIBNW7LC2EV7KZV5CSWG2CIAY33METHJV2SO"],
  ["write-prices", "CA526Y2NQWGWVVQ7RFFPGAZMU66PSYJ3UC2MTVAV4ZU7OM5BOPHDXUSG"],
  ["amm-swap", "CBBMQBNHB2FYVZYV7VNHOJHUMTFJLR4PUMRVQYNW6RHIKZO2NQMIBUCV"],
];
const sha = (bytes) => createHash("sha256").update(bytes).digest("hex");
const evidence = new Map();
const savedRecords = new Set();
async function saveEvidence(path, bytes) {
  evidence.set(path, sha(bytes));
  await writeFile(path, bytes);
}

await mkdir(output, { recursive: true });
const manifest = JSON.parse(
  await readFile(join(repository, "public/decompiler/manifest.json"), "utf8"),
);
const engine = join(repository, "public/decompiler", manifest.file);
if (sha(await readFile(engine)) !== manifest.sha256)
  throw Error("Shipped engine hash mismatch.");
const report = {
  startedAt: new Date().toISOString(),
  engine: manifest,
  runnerSha256: sha(await readFile(fileURLToPath(import.meta.url))),
  dataMode: replay
    ? "replay of saved Orion responses; no synthetic input"
    : "live Orion",
  samples: [],
  controls: [],
  environment: {},
};
for (const [key, command, args] of [
  ["rustc", "rustc", ["--version"]],
  ["cargo", "cargo", ["--version"]],
  ["stellar", "stellar", ["--version"]],
]) {
  const result = await execute(command, args, { timeout: 10000 });
  report.environment[key] = result.stdout.trim();
}
async function command(command, args, options = {}) {
  try {
    const r = await execute(command, args, {
      timeout: 180000,
      maxBuffer: 64 * 1024 * 1024,
      ...options,
    });
    return { exitCode: 0, stdout: r.stdout, stderr: r.stderr };
  } catch (error) {
    return {
      exitCode: typeof error.code === "number" ? error.code : null,
      signal: error.signal ?? null,
      error: error.message,
      stdout: error.stdout ?? "",
      stderr: error.stderr ?? "",
    };
  }
}
async function loadRecord(id, label, dir) {
  const url = ORION_ORIGIN + "/contracts/" + id + "/code";
  if (replay) {
    const path = join(output, label, "orion-code.json");
    const bytes = await readFile(path);
    evidence.set(path, sha(bytes));
    savedRecords.add(path);
    return JSON.parse(bytes);
  }
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(20000) });
      if (!response.ok) throw Error("Orion HTTP " + response.status);
      const record = await response.json();
      await saveEvidence(
        join(dir, "orion-code.json"),
        JSON.stringify(record, null, 2) + "\n",
      );
      return record;
    } catch (error) {
      if (attempt === 1) throw error;
    }
  }
}
function decompile(input, hash) {
  return new Promise((resolve) => {
    const worker = new Worker(
      new URL("./decompiler-roundtrip-worker.mjs", import.meta.url),
      {
        workerData: {
          engine,
          engineHash: manifest.sha256,
          input,
          hash,
          version: manifest.version + "+" + manifest.sha256.slice(0, 16),
        },
        resourceLimits: { maxOldGenerationSizeMb: 512 },
      },
    );
    const timeout = setTimeout(() => {
      worker.terminate();
      resolve({
        ok: false,
        error: "Browser-equivalent 45-second processing limit reached",
      });
    }, 45000);
    worker.once("message", (result) => {
      clearTimeout(timeout);
      worker.terminate();
      resolve(result);
    });
    worker.once("error", (error) => {
      clearTimeout(timeout);
      worker.terminate();
      resolve({ ok: false, error: error.message });
    });
    worker.once("exit", (code) => {
      if (code !== 0) {
        clearTimeout(timeout);
        resolve({
          ok: false,
          error: "Decompiler worker exited with code " + code,
        });
      }
    });
  });
}
const versionOf = (value) =>
  typeof value === "string"
    ? value.match(/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?/)?.[0]
    : null;
const isDigest = value => typeof value === "string" && /^[a-f0-9]{64}$/.test(value);
const controlName = sdk => "control_" + sdk.replace(/[^a-zA-Z0-9]/g, "_");
const sdkDirectory = (label, sdk) => join(label, `sdk-${sdk}`);

function claimedArtifactPaths(previous) {
  const paths = [];
  if (!Array.isArray(previous?.samples)) return paths;
  for (const [label, id] of samples) {
    const sample = previous.samples.find(row => row?.label === label && row?.id === id && row?.directory === label);
    if (isDigest(sample?.hash)) paths.push(join(label, "original.wasm"));
    if (sample?.decompilation?.ok === true && isDigest(sample.decompilation.codeSha256))
      paths.push(join(label, "decompiled.rs"), join(label, "analysis.json"));
    for (const build of Array.isArray(sample?.builds) ? sample.builds : []) {
      const sdk = build?.sdk;
      if (isDigest(build?.sha256) && sdk && versionOf(sdk) === sdk)
        paths.push(join(sdkDirectory(label, sdk), "rebuilt.wasm"));
    }
  }
  for (const build of Array.isArray(previous.controls) ? previous.controls : []) {
    const sdk = build?.sdk;
    if (!isDigest(build?.sha256) || !sdk || versionOf(sdk) !== sdk) continue;
    const control = controlName(sdk);
    if (build.name === control) paths.push(join("controls", control, "rebuilt.wasm"));
  }
  return paths;
}

async function omittedPublishedArtifact(staging) {
  const receipt = await readFile(join(output, "results.json")).catch(error => {
    if (error.code !== "ENOENT") throw error;
  });
  if (!receipt) return;
  for (const path of claimedArtifactPaths(JSON.parse(receipt))) {
    if (evidence.has(join(staging, path))) continue;
    const existing = await lstat(join(output, path)).catch(error => {
      if (error.code !== "ENOENT") throw error;
    });
    if (existing) return path;
  }
}
// SDK companion crates use caret ranges. Pin their declared minimum versions
// before evaluating generated source, and share that exact lock with its control.
async function alignSdk(folder, sdk) {
  const steps = [];
  const manifestPath = join(folder, "Cargo.toml");
  const run = async (args) => {
    if (offline) args.push("--offline");
    const result = await command("cargo", args, {
      cwd: folder,
      env: { ...process.env, CARGO_TARGET_DIR: target },
    });
    steps.push({
      command: ["cargo", ...args],
      exitCode: result.exitCode,
      stderr: result.stderr,
    });
    if (result.exitCode !== 0) throw Error(result.stderr || result.error);
    return result.stdout;
  };
  const metadata = async () =>
    JSON.parse(
      await run([
        "metadata",
        "--manifest-path",
        manifestPath,
        "--format-version",
        "1",
      ]),
    );
  const minimum = (pkg, dep) => {
    const requirement = pkg?.dependencies.find((d) => d.name === dep)?.req;
    const version = versionOf(requirement?.replace(/^[^0-9]+/, ""));
    if (!version)
      throw Error("Cannot resolve compatible " + dep + " from " + requirement);
    return version;
  };
  const pin = (pkg, version) =>
    run([
      "update",
      "--manifest-path",
      manifestPath,
      "-p",
      pkg,
      "--precise",
      version,
    ]);
  let ok = true,
    error = null;
  try {
    let data = await metadata();
    const sdkPackage = data.packages.find(
      (p) => p.name === "soroban-sdk" && p.version === sdk,
    );
    const macrosVersion = minimum(sdkPackage, "soroban-sdk-macros");
    await pin("soroban-sdk-macros", macrosVersion);
    data = await metadata();
    const macros = data.packages.find(
      (p) => p.name === "soroban-sdk-macros" && p.version === macrosVersion,
    );
    await pin("soroban-spec-rust", minimum(macros, "soroban-spec-rust"));
    await pin("soroban-spec", minimum(macros, "soroban-spec"));
  } catch (cause) {
    ok = false;
    error = cause.message;
  }
  await saveEvidence(
    join(folder, "dependency-alignment.json"),
    JSON.stringify({ ok, error, steps }, null, 2) + "\n",
  );
  return { ok, error };
}
async function build(staging, folder, name, sdk, source, lockTemplate) {
  await mkdir(join(folder, "src"), { recursive: true });
  const sourcePath = join(folder, "src/lib.rs");
  await writeFile(sourcePath, source);
  await saveEvidence(
    join(folder, "Cargo.toml"),
    `[package]\nname = "${name}"\nversion = "0.1.0"\nedition = "2021"\n\n[workspace]\n\n[lib]\ncrate-type = ["cdylib"]\n\n[dependencies]\nsoroban-sdk = "=${sdk}"\n\n[profile.release]\nopt-level = "z"\noverflow-checks = true\ndebug = 0\nstrip = "symbols"\ndebug-assertions = false\npanic = "abort"\ncodegen-units = 1\nlto = true\n`,
  );
  const lockfile = join(folder, "Cargo.lock");
  let alignment;
  if (lockTemplate) {
    const contents = await readFile(lockTemplate.path, "utf8");
    const root = `name = "${lockTemplate.name}"`;
    if (!contents.includes(root))
      throw Error("Missing control package in Cargo.lock");
    await writeFile(
      lockfile,
      contents.replace(root, `name = "${name}"`),
    );
    alignment = {
      ok: true,
      inheritedFrom: relative(staging, lockTemplate.path),
    };
  } else {
    const previousLock = await readFile(join(output, relative(staging, lockfile))).catch(error => {
      if (error.code !== "ENOENT") throw error;
    });
    if (previousLock) await writeFile(lockfile, previousLock);
    alignment = await alignSdk(folder, sdk);
  }
  const locked = await readFile(lockfile).catch(error => {
    if (error.code !== "ENOENT") throw error;
  });
  if (locked) evidence.set(lockfile, sha(locked));
  const manifestPath = await realpath(join(folder, "Cargo.toml"));
  const args = [
    "build",
    "--release",
    "--target",
    "wasm32v1-none",
    "--message-format=json",
    "--locked",
    "--manifest-path",
    manifestPath,
  ];
  if (offline) args.push("--offline");
  const start = Date.now();
  const result = await command("cargo", args, {
    cwd: folder,
    env: { ...process.env, CARGO_TARGET_DIR: target },
  });
  const messages = readCargoMessages(result.stdout);
  const diagnostics = messages.flatMap(row =>
    row?.reason === "compiler-message" && row.message?.level === "error"
      ? [{ packageId: row.package_id, ...row.message }]
      : []);
  const rendered = diagnostics.map((d) => d.rendered ?? d.message).join("\n");
  await saveEvidence(
    join(folder, "compiler-errors.json"),
    JSON.stringify(diagnostics, null, 2) + "\n",
  );
  await saveEvidence(join(folder, "compile.log"), result.stderr + "\n" + rendered);
  const savedSource = sha(await readFile(sourcePath));
  evidence.set(sourcePath, savedSource);
  const built = {
    name,
    sdk,
    lockfile: relative(staging, lockfile),
    dependencyAlignment: alignment,
    command: ["cargo", ...args],
    exitCode: result.exitCode,
    signal: result.signal ?? null,
    seconds: Math.round((Date.now() - start) / 10) / 100,
    sourceUntouched: savedSource === sha(source),
    errorCount: diagnostics.length,
    errorCodes: [...new Set(diagnostics.map((d) => d.code?.code ?? "macro"))],
    firstErrors: diagnostics
      .slice(0, 6)
      .map((d) => ({ code: d.code?.code ?? null, message: d.message })),
    sourceErrors: diagnostics.filter((d) => d.packageId?.includes(name)).length,
  };
  if (result.exitCode === 0) {
    const bytes = await readFile(cargoWasmPath(messages, { manifestPath, name }));
    await saveEvidence(join(folder, "rebuilt.wasm"), bytes);
    built.sha256 = sha(bytes);
    built.bytes = bytes.length;
    built.validWasm = WebAssembly.validate(bytes);
  } else if (!built.sourceErrors)
    built.environmentError = result.error ?? result.stderr.slice(-1500);
  return built;
}
function unchangedWasmBuild(build) {
  return build.exitCode === 0 && build.sourceUntouched && build.validWasm;
}
async function reconstructSample(staging, label, id) {
  console.log("Fetch/decompile:", label, id);
  const dir = join(staging, label);
  await mkdir(dir, { recursive: true });
  const sample = {
    label,
    id,
    source: ORION_ORIGIN + "/contracts/" + id + "/code",
    directory: label,
  };
  report.samples.push(sample);
  try {
    const record = await loadRecord(id, label, dir);
    if (
      record.contract_id !== id ||
      record.executable_type !== "wasm" ||
      typeof record.wasm_base64 !== "string"
    )
      throw Error("Invalid Orion code identity or executable kind");
    const bytes = Buffer.from(record.wasm_base64, "base64");
    if (
      sha(bytes) !== record.wasm_hash ||
      bytes.length !== record.wasm_size_bytes
    )
      throw Error("Orion hash/size mismatch");
    sample.hash = sha(bytes);
    sample.bytes = bytes.length;
    sample.loadedAt = new Date().toISOString();
    if (!replay) sample.fetchedAt = sample.loadedAt;
    const input = join(dir, "original.wasm");
    await saveEvidence(input, bytes);
    for (const kind of ["meta", "env-meta"]) {
      const r = await command(
        "stellar",
        ["contract", "info", kind, "--wasm", input, "--output", "json"],
        { timeout: 10000 },
      );
      await saveEvidence(join(dir, kind + ".json"), r.stdout);
      if (r.exitCode === 0) {
        const entries = JSON.parse(r.stdout);
        if (kind === "meta")
          sample.metadata = Object.fromEntries(
            entries.map((e) => [e.sc_meta_v0.key, e.sc_meta_v0.val]),
          );
        else sample.environmentMetadata = entries;
      }
    }
    const result = await decompile(input, sample.hash);
    sample.decompilation = {
      ok: result.ok,
      error: result.error ?? null,
      computeMs: result.computeMs ?? null,
    };
    if (result.ok) {
      sample.decompilation.lines = result.result.lines;
      sample.decompilation.warnings = result.result.diagnostics.length;
      sample.decompilation.codeSha256 = sha(result.result.code);
      await saveEvidence(join(dir, "decompiled.rs"), result.result.code);
      await saveEvidence(
        join(dir, "analysis.json"),
        JSON.stringify(result.result, null, 2) + "\n",
      );
      console.log(
        "  Decompiled:",
        sample.decompilation.lines,
        "lines,",
        sample.decompilation.warnings,
        "warnings",
      );
    } else console.log("  Decompilation unavailable:", result.error);
  } catch (error) {
    sample.fetchError = error.message;
    console.log("  Sample unavailable:", error.message);
  }
  await writeFile(
    join(staging, "results.json"),
    JSON.stringify(report, null, 2) + "\n",
  );
}
const controls = new Map();
async function control(staging, sdk) {
  if (controls.has(sdk)) return controls.get(sdk);
  console.log("Build positive control with SDK", sdk);
  const name = controlName(sdk);
  const folder = join(staging, "controls", name);
  const source =
    "#![no_std]\nuse soroban_sdk::{contract, contractimpl, Env};\n#[contract]\npub struct Contract;\n#[contractimpl]\nimpl Contract { pub fn echo(_env: Env, value: u32) -> u32 { value } }\n";
  const result = await build(staging, folder, name, sdk, source);
  controls.set(sdk, result);
  report.controls.push(result);
  console.log("  Control exit:", result.exitCode);
  return result;
}
async function recompileSample(staging, sample) {
  if (!sample.decompilation?.ok) return;
  sample.builds = [];
  const originalSdk = versionOf(sample.metadata?.rssdkver);
  for (const sdk of [...new Set(["25.1.0", originalSdk].filter(Boolean))]) {
    const positive = await control(staging, sdk);
    const dir = join(staging, sdkDirectory(sample.directory, sdk)),
      name =
        "generated_" +
        sample.label.replaceAll("-", "_") +
        "_" +
        sdk.replace(/[^a-zA-Z0-9]/g, "_");
    console.log("Recompile unchanged output:", sample.label, "SDK", sdk);
    const source = await readFile(
      join(staging, sample.directory, "decompiled.rs"),
      "utf8",
    );
    const result = await build(staging, dir, name, sdk, source, {
      path: join(staging, positive.lockfile),
      name: positive.name,
    });
    result.controlPassed = unchangedWasmBuild(positive);
    result.sourceUntouched &&= sha(source) === sample.decompilation.codeSha256;
    result.exactHashMatch =
      unchangedWasmBuild(result) ? result.sha256 === sample.hash : null;
    sample.builds.push(result);
    console.log(
      "  Build exit:",
      result.exitCode,
      "source errors:",
      result.sourceErrors,
      "exact match:",
      result.exactHashMatch,
    );
    await writeFile(
      join(staging, "results.json"),
      JSON.stringify(report, null, 2) + "\n",
    );
  }
}
await withContractRoundtripLock(output, async () => {
  const staging = await mkdtemp(join(output, ".contract-roundtrip-"));
  let published = false;
  try {
    for (const [label, id] of samples) await reconstructSample(staging, label, id);
    for (const sample of report.samples) await recompileSample(staging, sample);

    for (const [path, expected] of evidence) {
      const bytes = await readFile(path).catch(cause => {
        throw Error(`Cannot read contract roundtrip evidence: ${path}`, { cause });
      });
      if (sha(bytes) !== expected) throw Error(`Contract roundtrip evidence changed: ${path}`);
    }

    report.finishedAt = new Date().toISOString();
    report.summary = {
      requested: report.samples.length,
      fetched: report.samples.filter((s) => s.hash).length,
      decompiled: report.samples.filter((s) => s.decompilation?.ok).length,
      contractsRecompiled: report.samples.filter((s) =>
        s.builds?.some((b) => b.controlPassed && unchangedWasmBuild(b)),
      ).length,
      exactMatches: report.samples.filter((s) =>
        s.builds?.some((b) => b.controlPassed && b.exactHashMatch),
      ).length,
      behavioralEquivalence:
        "not established; compilation is a prerequisite, and no network writes were performed",
    };
    await writeFile(join(staging, "results.json"), JSON.stringify(report, null, 2) + "\n");
    const omitted = await omittedPublishedArtifact(staging);
    if (!publishContractRoundtrip(staging, output, savedRecords, Boolean(omitted))) {
      console.error(`Contract roundtrip kept the previous report and files because ${omitted} has no replacement.`);
      process.exitCode = 1;
      return;
    }
    published = true;
    console.log("Roundtrip summary:", JSON.stringify(report.summary));
    console.log("Evidence:", output);
    process.exitCode =
      report.summary.contractsRecompiled === samples.length &&
      report.summary.exactMatches === samples.length
        ? 0
        : 1;
  } finally {
    if (published) await rm(staging, { recursive: true, force: true });
    else console.error("Contract roundtrip diagnostics: " + staging);
  }
});
