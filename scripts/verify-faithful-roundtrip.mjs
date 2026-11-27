// Local-only contract recompilation. Reads the retained real Orion corpus.
import { readFile, writeFile, mkdir, copyFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { resolve, join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { buildEnvironment } from "./lifter-build-options.mjs";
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
const original = dirname(corpus);
const compileOnly = process.argv.includes("--compile-only");
const baseline = JSON.parse(await readFile(corpus, "utf8"));
const target = join(output, "build-target");
const sha = (bytes) => createHash("sha256").update(bytes).digest("hex");
await mkdir(output, { recursive: true });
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
    };
  }
}
const build = await run("cargo", [
  "build",
  "--locked",
  "--manifest-path",
  join(repository, "tools/stellar-wasm-lifter/Cargo.toml"),
]);
if (build.exitCode !== 0) throw Error(build.stderr);
const lifter = join(
  repository,
  "tools/stellar-wasm-lifter/target/debug/stellar-wasm-lifter",
);
const report = {
  startedAt: new Date().toISOString(),
  mode: "retained real Orion inputs; no synthetic fallback",
  corpus,
  compileOnly,
  samples: [],
};
for (const sample of baseline.samples) {
  console.log("Faithful round trip:", sample.label);
  const dir = join(output, sample.label);
  await mkdir(join(dir, "src"), { recursive: true });
  const input = join(original, sample.directory, "original.wasm");
  const bytes = await readFile(input);
  if (sha(bytes) !== sample.hash) throw Error("Input changed: " + sample.id);
  const result = {
    label: sample.label,
    id: sample.id,
    inputSha256: sample.hash,
    inputBytes: bytes.length,
  };
  report.samples.push(result);
  const source = join(dir, "src/lib.rs");
  const lift = await run(lifter, [input, source]);
  result.liftExit = lift.exitCode;
  await writeFile(join(dir, "lift.log"), lift.stdout + lift.stderr);
  if (lift.exitCode === 0) {
    result.sourceSha256 = sha(await readFile(source));
    const name = "faithful_" + sample.label.replaceAll("-", "_").toLowerCase();
    await writeFile(
      join(dir, "Cargo.toml"),
      `[package]\nname = "${name}"\nversion = "0.1.0"\nedition = "2021"\n\n[workspace]\n\n[lib]\ncrate-type = ["cdylib"]\n\n[dependencies]\ndlmalloc = { version = "=0.2.13", features = ["global"] }\n\n[profile.release]\nopt-level = "z"\noverflow-checks = true\npanic = "abort"\nlto = true\ncodegen-units = 1\nstrip = "symbols"\n`,
    );
    const args = [
      "build",
      "--release",
      "--target",
      "wasm32v1-none",
      "--message-format=json",
      "--manifest-path",
      join(dir, "Cargo.toml"),
    ];
    result.buildCommand = ["cargo", ...args];
    const started = Date.now();
    const buildEnv = buildEnvironment(await readFile(source, "utf8"), target);
    const compiled = await run("cargo", args, {
      env: buildEnv,
    });
    result.compileExit = compiled.exitCode;
    result.compileSeconds = (Date.now() - started) / 1000;
    const diagnostics = compiled.stdout.split("\n").flatMap((line) => {
      try {
        const row = JSON.parse(line);
        return row.reason === "compiler-message" ? [row.message] : [];
      } catch {
        return [];
      }
    });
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
      const wasm = join(target, "wasm32v1-none/release", name + ".wasm");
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
      await copyFile(
        join(dir, "optimized", name + ".wasm"),
        join(dir, "rebuilt.wasm"),
      );
      const rebuilt = await readFile(join(dir, "rebuilt.wasm"));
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
  await writeFile(
    join(output, "results.json"),
    JSON.stringify(report, null, 2) + "\n",
  );
  console.log(
    JSON.stringify({
      sample: result.label,
      compileExit: result.compileExit,
      bytes: result.rebuiltBytes,
      valid: result.validWasm,
      specPreserved: result.specPreserved,
    }),
  );
}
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
if (!compileOnly && report.summary.compiled === report.summary.attempted) {
  const fixtures = await run(process.execPath, [
    join(repository, "scripts/build-lifter-fixtures.mjs"),
    join(output, "fixtures"),
  ]);
  report.coreConformance = { exitCode: fixtures.exitCode };
  await writeFile(
    join(output, "core-tests.log"),
    fixtures.stdout + fixtures.stderr,
  );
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
      STELLAR_LIFT_ARTIFACT_DIR: output,
      STELLAR_LIFT_EVIDENCE_DIR: join(output, "host-evidence"),
    },
  });
  report.hostConformance = {
    command: ["cargo", ...args],
    exitCode: host.exitCode,
  };
  report.summary.behavioralEquivalence =
    host.exitCode === 0
      ? "all six retained contract scenarios pass: results, storage, events and auth; not universal proof"
      : "differential contract scenarios failed; see host-tests.log";
  await writeFile(join(output, "host-tests.log"), host.stdout + host.stderr);
}
report.finishedAt = new Date().toISOString();
await writeFile(
  join(output, "results.json"),
  JSON.stringify(report, null, 2) + "\n",
);
console.log(report.summary);
process.exitCode =
  report.summary.compiled === report.summary.attempted &&
  (compileOnly ||
    (report.hostConformance?.exitCode === 0 &&
      report.coreConformance?.exitCode === 0))
    ? 0
    : 1;
