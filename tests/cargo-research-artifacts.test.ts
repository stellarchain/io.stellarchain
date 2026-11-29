import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { test, type TestContext } from "node:test";
import { fileURLToPath } from "node:url";

const wasm = "0061736d01000000";
const stale = wasm + "00020178";
const reported = wasm + "00020179";

function fixture(t: TestContext) {
  const root = mkdtempSync(join(tmpdir(), "stellarchain cargo fixture "));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const scripts = join(root, "scripts");
  const bin = join(root, "bin");
  mkdirSync(scripts);
  mkdirSync(bin);
  for (const file of ["build-lifter-fixtures.mjs", "lifter-build-options.mjs", "cargo-artifact.mjs",
    "decompiler-fixture-manifest.mjs", "sdk-roundtrip-output.mjs"])
    copyFileSync(new URL(`../scripts/${file}`, import.meta.url), join(scripts, file));
  // This fixture checks which compiler output reaches the core check's public path.
  writeFileSync(join(scripts, "verify-lifter-core.mjs"), [
    'import assert from "node:assert/strict";',
    'import { createHash } from "node:crypto";',
    'import { readFileSync, writeFileSync } from "node:fs";',
    'import { join } from "node:path";',
    'const directory = process.argv[2];',
    'const path = join(directory, "../build-results.json");',
    'const receipt = JSON.parse(readFileSync(path));',
    'const fixture = receipt.fixtures.find(row => row.folder === "core-ops");',
    'const sha = file => createHash("sha256").update(readFileSync(join(directory, file))).digest("hex");',
    'assert.equal(sha("original.wasm"), fixture.inputSha256);',
    'assert.equal(sha("core_ops_fixture.wasm"), fixture.rebuiltSha256);',
    'if (process.env.CARGO_TEST_MODE === "core") throw Error("fixture core comparison failed");',
    'if (process.env.CARGO_TEST_MODE === "source") writeFileSync(join(process.argv[2], "src/lib.rs"), "source changed after build");',
    'if (process.env.CARGO_TEST_MODE === "receipt") {',
    '  fixture.rebuiltSha256 = "0".repeat(64);',
    '  writeFileSync(path, JSON.stringify(receipt));',
    '}',
    'writeFileSync(join(process.argv[2], "conformance.json"), JSON.stringify({ comparisons: 33118 }));',
  ].join("\n"));
  const rejectPublication = join(root, "reject-publication.mjs");
  writeFileSync(rejectPublication, [
    'import fs from "node:fs";',
    'import { syncBuiltinESMExports } from "node:module";',
    'import { join } from "node:path";',
    'const rename = fs.renameSync;',
    'let fail = true;',
    'fs.renameSync = (from, to) => {',
    '  if (fail && to.endsWith(join("output", "build-results.json"))) {',
    '    fail = false;',
    '    throw Error("fixture report publish failed");',
    '  }',
    '  return rename(from, to);',
    '};',
    'syncBuiltinESMExports();',
  ].join("\n"));
  writeFileSync(join(bin, "cargo"), [
    "#!/usr/bin/env node",
    'const fs = require("node:fs");',
    'const path = require("node:path");',
    'const args = process.argv.slice(2);',
    'const mode = process.env.CARGO_TEST_MODE;',
    'const wasm = Buffer.from(' + JSON.stringify(wasm) + ', "hex");',
    'const targetName = folder => path.basename(folder).replaceAll("-", "_") + "_fixture";',
    'if (args[0] === "run") {',
    '  const folder = args[args.indexOf("--") + 1];',
    '  const name = process.env.CARGO_TEST_RENAME === "1" && path.basename(folder) === "reserved-export"',
    '    ? "renamed_fixture" : targetName(folder);',
    '  fs.mkdirSync(path.join(folder,"src"), { recursive: true });',
    '  fs.writeFileSync(path.join(folder,"src/lib.rs"), "// Source from " + mode + "\\nconst SOURCE: bool = true;");',
    '  fs.writeFileSync(path.join(folder,"original.wasm"), wasm);',
    '  fs.writeFileSync(path.join(folder,"Cargo.toml"), `[package]\\nname = "${name}"\\n[lib]\\ncrate-type = ["cdylib"]\\n`);',
    '} else if (args[0] === "build") {',
    '  const manifest = fs.realpathSync(args[args.indexOf("--manifest-path") + 1]);',
    '  const folder = path.dirname(manifest);',
    '  const name = /^name = "([^"]+)"/m.exec(fs.readFileSync(manifest, "utf8"))[1];',
    '  const normal = path.join(process.env.CARGO_TARGET_DIR,"wasm32v1-none/release",targetName(folder)+".wasm");',
    '  const current = path.join(process.env.CARGO_TARGET_DIR,"actual artifacts",name+".wasm");',
    '  fs.mkdirSync(path.dirname(normal), { recursive: true });',
    '  fs.mkdirSync(path.dirname(current), { recursive: true });',
    '  fs.writeFileSync(normal, Buffer.from(' + JSON.stringify(stale) + ', "hex"));',
    '  fs.writeFileSync(current, Buffer.from(mode === "healthy" ? ' + JSON.stringify(reported) + ' : ' + JSON.stringify(stale) + ', "hex"));',
    '  console.error("compiler diagnostic");',
    '  if (fs.existsSync(path.join(folder,"Cargo.lock"))) console.error(fs.readFileSync(path.join(folder,"Cargo.lock"), "utf8"));',
    '  console.log(JSON.stringify({reason:"compiler-artifact",manifest_path:manifest,target:{name,kind:["cdylib"]},filenames:[current],fresh:true}));',
    '  console.log(JSON.stringify({reason:"build-finished",success:true}));',
    '} else process.exit(2);',
  ].join("\n"), { mode: 0o755 });
  const output = join(root, "output");
  const run = (rename: boolean, mode = "healthy", cache?: string) => spawnSync(process.execPath, [
    ...(mode === "publish" ? ["--import", rejectPublication] : []), join(scripts, "build-lifter-fixtures.mjs"), output,
    ...(cache ? ["--cache-from", cache] : []),
  ], {
    cwd: root,
    encoding: "utf8",
    env: { ...process.env, PATH: [bin, process.env.PATH].join(delimiter), CARGO_TEST_RENAME: rename ? "1" : "0", CARGO_TEST_MODE: mode },
  });
  return { output, run };
}

const posixOnly = { skip: process.platform === "win32" && "This fixture uses POSIX executables." };

test("core conformance checks the exact pair before instantiating or replacing its report", t => {
  const root = mkdtempSync(join(tmpdir(), "stellarchain core comparison "));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const directory = join(root, "relocated core");
  mkdirSync(directory);
  const original = Buffer.from("original with invalid WASM header");
  const rebuilt = Buffer.from(reported, "hex");
  const sha = (bytes: Buffer) => createHash("sha256").update(bytes).digest("hex");
  const record = { folder: "core-ops", inputSha256: sha(original), rebuiltSha256: sha(rebuilt) };
  const receipt = join(root, "build-results.json");
  const report = join(directory, "conformance.json");
  const prior = "{\"comparisons\":33118}\n";
  writeFileSync(join(directory, "original.wasm"), original);
  writeFileSync(join(directory, "core_ops_fixture.wasm"), rebuilt);
  writeFileSync(report, prior);
  const script = fileURLToPath(new URL("../scripts/verify-lifter-core.mjs", import.meta.url));

  for (const [fixtures, diagnostic] of [
    [[record, record], /Expected exactly one core-ops fixture receipt/],
    [[{ ...record, inputSha256: sha(rebuilt) }], /Lifter core fixture digest mismatch: .*original\.wasm/],
    [[{ ...record, rebuiltSha256: sha(original) }], /Lifter core fixture digest mismatch: .*core_ops_fixture\.wasm/],
  ] as const) {
    writeFileSync(receipt, JSON.stringify({ fixtures }));
    const result = spawnSync(process.execPath, [script, directory], { cwd: root, encoding: "utf8" });
    assert.equal(result.status, 1, result.stderr);
    assert.match(result.stderr, diagnostic);
    assert.equal(readFileSync(report, "utf8"), prior);
  }
});

test("research fixtures copy the reported WASM into the documented fixture names", posixOnly, t => {
  const { output, run } = fixture(t);
  const directory = join(output, "core-ops");
  mkdirSync(directory, { recursive: true });
  const lockfile = join(directory, "Cargo.lock");
  writeFileSync(lockfile, "fixture lockfile seed\n");
  const result = run(false);
  assert.equal(result.status, 0, result.stderr);
  assert.equal(readFileSync(join(directory, "core_ops_fixture.wasm"), "hex"), reported);
  const log = readFileSync(join(directory, "build.log"), "utf8");
  assert.match(log, /compiler diagnostic/);
  assert.match(log, /fixture lockfile seed/);
  assert.equal(readFileSync(lockfile, "utf8"), "fixture lockfile seed\n");
  assert.ok(existsSync(join(output, "build-target/actual artifacts/core_ops_fixture.wasm")));
  assert.doesNotMatch(log, /compiler-artifact/);
  assert.equal(JSON.parse(readFileSync(join(output, "build-results.json"), "utf8")).fixtures.length, 5);
});

test("a renamed compiler target cannot silently reuse the old fixture output", posixOnly, t => {
  const { output, run } = fixture(t);
  const result = run(true);
  assert.equal(result.status, 1, result.stderr);
  assert.match(result.stderr, /Cargo did not report exactly one WASM artifact for reserved_export_fixture/);
  assert.equal(existsSync(join(output, "reserved-export/reserved_export_fixture.wasm")), false);
  assert.equal(existsSync(join(output, "build-results.json")), false);
});

test("research fixtures can publish separately from the existing target cache and lockfiles", posixOnly, t => {
  const { output, run } = fixture(t);
  const cache = join(output, "../fixture cache");
  const priorLock = join(cache, "core-ops/Cargo.lock");
  mkdirSync(join(cache, "core-ops"), { recursive: true });
  writeFileSync(priorLock, "retained fixture resolution\n");
  const result = run(false, "healthy", cache);
  assert.equal(result.status, 0, result.stderr);
  assert.equal(readFileSync(join(output, "core-ops/Cargo.lock"), "utf8"), "retained fixture resolution\n");
  assert.equal(readFileSync(priorLock, "utf8"), "retained fixture resolution\n");
  assert.ok(existsSync(join(cache, "build-target/actual artifacts/core_ops_fixture.wasm")));
  assert.equal(existsSync(join(output, "build-target")), false);
});

test("research fixtures reject an active producer for the same target cache", posixOnly, t => {
  const { output, run } = fixture(t);
  const cache = join(output, "../fixture cache");
  mkdirSync(join(cache, ".lifter-fixtures-publish.lock"), { recursive: true });
  const result = run(false, "healthy", cache);
  assert.equal(result.status, 1, result.stdout + result.stderr);
  assert.match(result.stderr, /Another lifter fixtures/);
  assert.equal(existsSync(join(cache, "build-target")), false);
  assert.equal(existsSync(join(output, "build-results.json")), false);
});

for (const [mode, reason] of [
  ["core", /fixture core comparison failed/],
  ["source", /Lifter fixture changed during verification/],
  ["receipt", /Lifter fixture receipt changed during verification/],
  ["publish", /fixture report publish failed/],
] as const) {
  test(`a ${mode} failure leaves the prior research fixture evidence intact`, posixOnly, t => {
    const { output, run } = fixture(t);
    const initial = run(false);
    assert.equal(initial.status, 0, initial.stderr);
    const unrelated = join(output, "core-ops/host-proof.txt");
    writeFileSync(unrelated, "independent evidence\n");
    const paths = ["build-results.json", "core-ops/original.wasm", "core-ops/src/lib.rs", "core-ops/core_ops_fixture.wasm",
      "core-ops/conformance.json", "reserved-export/reserved_export_fixture.wasm", "core-ops/host-proof.txt"];
    const digest = () => paths.map(path => createHash("sha256").update(readFileSync(join(output, path))).digest("hex"));
    const prior = digest();

    const failure = run(false, mode);
    assert.equal(failure.status, 1, failure.stdout);
    assert.match(failure.stderr, reason);
    assert.deepEqual(digest(), prior);
    assert.equal(readdirSync(output).some(name => name.startsWith(".lifter-fixtures-")), false);
  });
}
