import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { test, type TestContext } from "node:test";
import { fileURLToPath } from "node:url";
import { StrKey } from "@stellar/stellar-sdk";

const repository = fileURLToPath(new URL("../", import.meta.url));
const posix = { skip: process.platform === "win32" && "The fixture uses POSIX executables and symlinks." };

function replayFixture(t: TestContext, splitPrograms = false) {
  const root = mkdtempSync(join(tmpdir(), "stellarchain top-contracts-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const output = join(root, "report");
  const bin = join(root, "bin");
  const buildLog = join(root, "builds.log");
  for (const folder of ["scripts", "src/lib", "public", "bin"]) mkdirSync(join(root, folder), { recursive: true });
  for (const file of ["scripts/check-top-contracts.mjs", "scripts/check-top-contracts-worker.mjs",
    "scripts/decompiler-worker-inputs.mjs", "scripts/lifter-build-options.mjs", "src/lib/orion-origin.mjs"])
    copyFileSync(join(repository, file), join(root, file));
  symlinkSync(join(repository, "node_modules"), join(root, "node_modules"), "dir");
  symlinkSync(join(repository, "public/decompiler"), join(root, "public/decompiler"), "dir");

  // Distinct IDs share a small set of WASM fixtures to exercise the actual 100-row admission.
  const wasm = readFileSync(join(repository, "tests/fixtures/stellar-examples/hello_world/original.wasm"));
  const digest = createHash("sha256").update(wasm).digest("hex");
  const alternate = Buffer.concat([wasm, Buffer.from([0, 2, 1, 121])]);
  const alternateDigest = createHash("sha256").update(alternate).digest("hex");
  const program = join(output, "programs", digest);
  const rows = Array.from({ length: 100 }, (_, index) => {
    const bytes = Buffer.alloc(32);
    bytes[0] = index;
    const contract_id = StrKey.encodeContract(bytes);
    const folder = join(output, "contracts", contract_id);
    mkdirSync(folder, { recursive: true });
    const second = splitPrograms && index >= 50;
    const input = second ? alternate : wasm;
    const record = { contract_id, executable_type: "wasm", wasm_hash: second ? alternateDigest : digest };
    writeFileSync(join(folder, "orion-code.json"), JSON.stringify({
      ...record, wasm_base64: input.toString("base64"), wasm_size_bytes: input.length,
    }));
    return { ...record, invocations_24h: 100 - index };
  });
  for (const key of ["overall", "wasm"])
    writeFileSync(join(output, `ranking-${key}.json`), JSON.stringify({ _embedded: { records: rows } }));

  for (const tool of ["rustc", "git"])
    writeFileSync(join(bin, tool), `#!/bin/sh\necho ${tool}-fixture\n`, { mode: 0o755 });
  writeFileSync(join(bin, "cargo"), [
    "#!/bin/sh",
    'printf "%s\\n" "$PWD" >> "$TOP_CONTRACTS_LOCKS"',
    'test "$1" = generate-lockfile',
  ].join("\n"), { mode: 0o755 });
  writeFileSync(join(bin, "stellar"), [
    "#!/usr/bin/env node",
    'const fs = require("node:fs");',
    'const { basename, dirname, join } = require("node:path");',
    'const args = process.argv.slice(2);',
    'if (args[0] === "--version") { console.log("stellar fixture"); process.exit(0); }',
    'const manifest = args[args.indexOf("--manifest-path") + 1];',
    'const folder = dirname(manifest);',
    'const name = /^name = "([^"]+)"/m.exec(fs.readFileSync(manifest, "utf8"))[1];',
    'const target = args[args.indexOf("--out-dir") + 1];',
    'fs.appendFileSync(process.env.TOP_CONTRACTS_BUILDS, basename(folder) + "\\n");',
    'if (process.env.TOP_CONTRACTS_MISSING_BUILD !== basename(folder)) {',
    '  fs.mkdirSync(target, { recursive: true });',
    '  fs.copyFileSync(join(dirname(folder), "original.wasm"), join(target, name + ".wasm"));',
    '}',
    'const earlierFile = process.env.TOP_CONTRACTS_EARLIER_FILE;',
    'if (earlierFile && basename(folder) === "sdk" && dirname(folder) !== process.env.TOP_CONTRACTS_EARLIER_PROGRAM) {',
    '  const change = process.env.TOP_CONTRACTS_EARLIER_CHANGE;',
    '  if (change === "append") fs.appendFileSync(earlierFile, earlierFile.endsWith(".rs") ? "\\n// Changed after build\\n" : Buffer.from([0, 2, 1, 120]));',
    '  else fs.unlinkSync(earlierFile);',
    '  if (change === "directory") fs.mkdirSync(earlierFile);',
    '}',
  ].join("\n"), { mode: 0o755 });

  const preload = join(root, "replace-generated-source.mjs");
  writeFileSync(preload, [
    'import fs from "node:fs/promises";',
    'import { syncBuiltinESMExports } from "node:module";',
    'import { join } from "node:path";',
    'import { isMainThread } from "node:worker_threads";',
    'const target = process.env.TOP_CONTRACTS_SOURCE_LANE;',
    'const read = fs.readFile;',
    'if (isMainThread && target) {',
    '  let changed = false;',
    '  fs.readFile = async (file, ...args) => {',
    '    if (!changed && typeof file === "string" && file.endsWith(join(target, "src/lib.rs"))) {',
    '      changed = true;',
    '      if (process.env.TOP_CONTRACTS_REMOVE_SOURCE === "1") await fs.unlink(file);',
    '      else await fs.appendFile(file, "\\n// Source changed after the worker reported its digest\\n");',
    '    }',
    '    return read(file, ...args);',
    '  };',
    '  syncBuiltinESMExports();',
    '}',
  ].join("\n"));

  const lockLog = join(root, "locks.log");
  const run = ({ lane = "", removeSource = false, missingBuild = "", earlierFile = "", earlierChange = "append" } = {}) => {
    const result = spawnSync(process.execPath, ["--import", preload, "scripts/check-top-contracts.mjs", "--replay", "--output", output], {
      cwd: root,
      encoding: "utf8",
      env: { ...process.env, PATH: [bin, process.env.PATH].join(delimiter),
        TOP_CONTRACTS_SOURCE_LANE: lane, TOP_CONTRACTS_REMOVE_SOURCE: removeSource ? "1" : "0",
        TOP_CONTRACTS_MISSING_BUILD: missingBuild,
        TOP_CONTRACTS_EARLIER_PROGRAM: program,
        TOP_CONTRACTS_EARLIER_FILE: earlierFile ? join(program, earlierFile) : "",
        TOP_CONTRACTS_EARLIER_CHANGE: earlierChange,
        TOP_CONTRACTS_LOCKS: lockLog, TOP_CONTRACTS_BUILDS: buildLog },
    });
    const report = JSON.parse(readFileSync(join(output, "results.json"), "utf8"));
    const builds = () => readFileSync(buildLog, "utf8").trim().split("\n");
    const locks = () => readFileSync(lockLog, "utf8").trim().split("\n");
    return { result, report, builds, locks };
  };
  return { run, program, digest };
}

test("Top Contracts excludes an earlier program if a later build changes its archived original", posix, t => {
  const fixture = replayFixture(t, true);
  const { result, report, builds } = fixture.run({ earlierFile: "original.wasm" });
  const changed = readFileSync(join(fixture.program, "original.wasm"));
  assert.equal(WebAssembly.validate(changed), true);
  assert.notEqual(createHash("sha256").update(changed).digest("hex"), fixture.digest);
  assert.deepEqual(builds(), ["instructions", "sdk", "instructions", "sdk"]);
  assert.equal(result.status, 1, result.stderr + result.stdout);
  assert.equal(report.summary.uniquePrograms, 2);
  assert.equal(report.summary.uniqueInstructionRoundTrips, 1);
  assert.equal(report.summary.wasmTop100.instructionRoundTrips, 50);
  assert.equal(report.summary.wasmTop100.sdkBuildPass, 50);
  assert.equal(report.summary.wasmTop100.originalFailures, 50);
  const [affected, good] = report.programs;
  assert.equal(affected.hash, fixture.digest);
  assert.match(affected.originalError, /Archived original WASM digest changed/);
  assert.equal(good.originalError, undefined);
});

test("Top Contracts reports an unreadable earlier original without leaving an incomplete receipt", posix, t => {
  const fixture = replayFixture(t, true);
  const { result, report } = fixture.run({ earlierFile: "original.wasm", earlierChange: "directory" });
  assert.equal(result.status, 1, result.stderr + result.stdout);
  assert.equal(report.summary?.wasmTop100.originalFailures, 50);
  assert.equal(report.summary.wasmTop100.instructionRoundTrips, 50);
  assert.equal(report.summary.wasmTop100.sdkBuildPass, 50);
  const [affected, good] = report.programs;
  assert.equal(affected.hash, fixture.digest);
  assert.match(affected.originalError, /Archived original WASM could not be read \(EISDIR\)/);
  assert.equal(good.originalError, undefined);
});

for (const [lane, output, earlierChange, reason] of [
  ["instructions", "source", "append", /instruction.* source digest changed/i],
  ["instructions", "rebuilt WASM", "remove", /instruction.* rebuilt WASM is missing/i],
  ["sdk", "source", "append", /SDK source digest changed/i],
  ["sdk", "optimized WASM", "append", /SDK optimized WASM digest changed/i],
] as const) {
  test(`Top Contracts excludes earlier ${lane} build evidence with ${earlierChange === "remove" ? "missing" : "changed"} ${output}`, posix, t => {
    const fixture = replayFixture(t, true);
    const earlierFile = join(lane, {
      source: "src/lib.rs", "rebuilt WASM": "rebuilt.wasm",
      "optimized WASM": join("optimized", `top_${lane}_${fixture.digest.slice(0, 16)}.wasm`),
    }[output]);
    const { result, report, builds } = fixture.run({ earlierFile, earlierChange });
    const instructions = lane === "instructions";
    assert.deepEqual(builds(), ["instructions", "sdk", "instructions", "sdk"]);
    assert.equal(report.summary.wasmTop100.instructionRoundTrips, instructions ? 50 : 100);
    assert.equal(report.summary.wasmTop100.sdkBuildPass, instructions ? 100 : 50);
    assert.equal(report.summary.wasmTop100.originalFailures, 0);
    assert.equal(result.status, instructions ? 1 : 0, result.stderr + result.stdout);

    const [affected, good] = report.programs;
    assert.equal(affected.hash, fixture.digest);
    assert.equal(affected.originalError, undefined);
    const rejected = instructions ? affected.instructionBuild : affected.sdkBuild;
    assert.equal(rejected.exitCode, 0);
    assert.equal(rejected.sourceUntouched, output !== "source");
    assert.equal(rejected.validWasm, output === "source");
    assert.match(rejected.evidenceError, reason);
    assert.match(result.stderr, reason);
    const other = instructions ? affected.sdkBuild : affected.instructionBuild;
    assert.equal(other.sourceUntouched, true);
    assert.equal(other.validWasm, true);
    assert.equal(good.instructionBuild.validWasm, true);
    assert.equal(good.sdkBuild.validWasm, true);
  });
}

for (const lane of ["instructions", "sdk"] as const) {
  test(`Top Contracts does not reuse an earlier optimized ${lane} module when a rebuild produces no file`, posix, t => {
    const { run } = replayFixture(t);
    const prior = run();
    assert.equal(prior.result.status, 0, prior.result.stderr);
    assert.equal(prior.report.summary.wasmTop100.instructionRoundTrips, 100);
    assert.equal(prior.report.summary.wasmTop100.sdkBuildPass, 100);

    const { result, report, builds } = run({ missingBuild: lane });
    const instructions = lane === "instructions";
    assert.equal(result.status, instructions ? 1 : 0, result.stderr + result.stdout);
    assert.equal(report.summary.wasmTop100.instructionRoundTrips, instructions ? 0 : 100);
    assert.equal(report.summary.wasmTop100.sdkBuildPass, instructions ? 100 : 0);
    assert.deepEqual(builds().slice(-2), ["instructions", "sdk"]);
    const [program] = report.programs;
    const rejected = instructions ? program.instructionBuild : program.sdkBuild;
    assert.equal(rejected.exitCode, 0);
    assert.equal(rejected.validWasm, false);
    assert.equal(rejected.rebuiltSha256, undefined);
    assert.match(rejected.error, /did not produce .* WASM/);
  });
}

test("Top Contracts compiles both lanes from the shipped worker's exact source", posix, t => {
  const fixture = replayFixture(t);
  const { result, report, builds, locks } = fixture.run();
  assert.equal(result.status, 0, result.stderr);
  assert.equal(report.summary.uniquePrograms, 1);
  assert.equal(report.summary.wasmTop100.instructionRoundTrips, 100);
  assert.equal(report.summary.wasmTop100.sdkBuildPass, 100);
  assert.deepEqual(builds(), ["instructions", "sdk"]);
  assert.equal(locks().length, 2);
  const [program] = report.programs;
  assert.equal(program.instructionBuild.sourceSha256, program.decompilation.instructions.sourceSha256);
  assert.equal(program.sdkBuild.sourceSha256, program.decompilation.sdk.sourceSha256);
  for (const [lane, build] of [["instructions", program.instructionBuild], ["sdk", program.sdkBuild]] as const) {
    const folder = join(fixture.program, lane);
    const rebuilt = readFileSync(join(folder, "rebuilt.wasm"));
    const optimized = readFileSync(join(folder, "optimized", `top_${lane}_${fixture.digest.slice(0, 16)}.wasm`));
    assert.deepEqual(rebuilt, optimized);
    assert.equal(createHash("sha256").update(rebuilt).digest("hex"), build.rebuiltSha256);
  }
});

for (const [lane, removeSource] of [["instructions", false], ["instructions", true], ["sdk", false]] as const) {
  test(`Top Contracts skips ${lane} when worker source is ${removeSource ? "missing" : "replaced"}`, posix, t => {
    const { result, report, builds, locks } = replayFixture(t).run({ lane, removeSource });
    const instructions = lane === "instructions";
    assert.equal(result.status, instructions ? 1 : 0, result.stderr + result.stdout);
    assert.equal(report.summary.wasmTop100.instructionRoundTrips, instructions ? 0 : 100);
    assert.equal(report.summary.wasmTop100.sdkBuildPass, instructions ? 100 : 0);
    assert.deepEqual(builds(), [instructions ? "sdk" : "instructions"]);
    assert.equal(locks().length, 1);
    const [program] = report.programs;
    const rejected = instructions ? program.instructionBuild : program.sdkBuild;
    assert.equal(rejected.exitCode, null);
    assert.equal(rejected.sourceUntouched, false);
    assert.match(rejected.error, /Worker-generated .* source (is missing|digest changed)/);
  });
}
