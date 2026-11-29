import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, dirname, join } from "node:path";
import { test as nodeTest } from "node:test";

const cli = "check-sdk-roundtrip.mjs";
const realContracts = "check-sdk-real-contracts.mjs";
const faithful = "verify-faithful-roundtrip.mjs";

const test = (title, run) => nodeTest(title, {
  skip: process.platform === "win32" && "This fixture exercises POSIX executables and signals.",
}, run);

function fixture(t) {
  const root = mkdtempSync(join(tmpdir(), "stellarchain native lifter "));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const bin = join(root, "bin");
  const cwd = join(root, "caller cwd");
  const scripts = join(root, "scripts");
  const crate = join(root, "tools/stellar-wasm-lifter");
  const fixtures = join(root, "tests/fixtures/stellar-examples");
  for (const folder of [bin, cwd, scripts, crate, join(fixtures, "sample")])
    mkdirSync(folder, { recursive: true });
  for (const file of [cli, realContracts, faithful, "native-lifter.mjs", "cargo-artifact.mjs", "lifter-build-options.mjs"]) {
    const source = new URL("../scripts/" + file, import.meta.url);
    copyFileSync(source, join(scripts, file));
  }

  const input = Buffer.from("0061736d01000000", "hex");
  const inputSha256 = "93a44bbb96c751218e4c00d479e4c14358122a389acca16205b1e4d0dc5f9476";
  writeFileSync(join(fixtures, "sample/original.wasm"), input);
  writeFileSync(join(fixtures, "provenance.json"), JSON.stringify({
    samples: [{ name: "sample", inputSha256 }],
  }));
  const corpus = join(root, "corpus.json");
  writeFileSync(corpus, JSON.stringify({
    samples: [{ label: "sample", id: "fixture", directory: "tests/fixtures/stellar-examples/sample", hash: inputSha256 }],
  }));
  for (const name of ["harvest", "swap-if", "yeet", "swap", "write-prices", "amm-swap"]) {
    const directory = join(root, "docs/decompilation-roundtrip/2026-11-07", name);
    mkdirSync(directory, { recursive: true });
    writeFileSync(join(directory, "original.wasm"), input);
  }
  writeFileSync(join(crate, "Cargo.toml"), "[package]\n");

  function fakeLifter(path, message) {
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, '#!/bin/sh\nprintf "%s\\n" "' + message + '" >&2\nexit 1\n', { mode: 0o755 });
  }
  fakeLifter(join(crate, "target/debug/stellar-wasm-lifter"), "default lifter");
  const relocated = join(cwd, "relocated target/debug/stellar-wasm-lifter");
  fakeLifter(relocated, "relocated lifter");
  mkdirSync(relocated + "-directory");
  writeFileSync(relocated + "-incompatible", input, { mode: 0o755 });
  writeFileSync(relocated + "-interpreter", "#!/stellarchain-fixture-interpreter-unavailable\n", { mode: 0o755 });
  writeFileSync(relocated + "-signal", "#!/bin/sh\nkill -TERM $$\n", { mode: 0o755 });

  writeFileSync(join(bin, "cargo"), [
    "#!/usr/bin/env node",
    'const {dirname, join, resolve} = require("node:path");',
    "const args = process.argv.slice(2);",
    'if (args[0] !== "build" || !args.includes("--locked")) process.exit(2);',
    'if (!args.includes("--message-format=json-render-diagnostics")) process.exit(0);',
    'if (args[args.indexOf("--bin") + 1] !== "stellar-wasm-lifter") process.exit(3);',
    'const manifest = args[args.indexOf("--manifest-path") + 1];',
    'const target = process.env.CARGO_TARGET_DIR ?? join(dirname(manifest), "target");',
    'const mode = process.env.CARGO_FIXTURE_MODE;',
    'const emit = (value) => console.log(JSON.stringify(value));',
    'const row = {reason:"compiler-artifact", manifest_path:manifest, target:{name:"stellar-wasm-lifter",kind:["bin"]}, executable:resolve(target,"debug/stellar-wasm-lifter"), fresh:mode==="fresh"};',
    'console.error("Cargo fixture diagnostic");',
    'emit({...row, manifest_path:join(dirname(manifest), "unrelated/Cargo.toml")});',
    'emit({...row, target:{...row.target,kind:["example"]}});',
    'if (["missing-file","directory","incompatible","interpreter","signal"].includes(mode)) row.executable += "-" + mode;',
    'if (mode !== "missing") emit(row);',
    'if (mode === "duplicate") emit({...row, executable:row.executable+"-second"});',
    'if (mode === "failed") process.exit(7);',
    'emit({reason:"build-finished",success:true});',
  ].join("\n"), { mode: 0o755 });

  const output = join(root, "report");
  const report = join(output, "results.json");
  const assessment = join(output, "real-contract-assessment.json");
  const run = (mode, cargoTargetDir, script = cli) => {
    const env = {
      ...process.env,
      PATH: [bin, process.env.PATH].join(delimiter),
      CARGO_FIXTURE_MODE: mode,
    };
    if (cargoTargetDir === undefined) delete env.CARGO_TARGET_DIR;
    else env.CARGO_TARGET_DIR = cargoTargetDir;
    const args = [join(scripts, script), "--output", output];
    if (script === faithful) args.push("--corpus", corpus, "--compile-only");
    return spawnSync(process.execPath, args, { cwd, env, encoding: "utf8" });
  };
  return { report, assessment, run };
}

test("a default target accepts Cargo's up-to-date native executable and preserves diagnostics", (t) => {
  const { report, run } = fixture(t);
  const result = run("fresh");
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stderr, /Cargo fixture diagnostic/);
  assert.equal(JSON.parse(readFileSync(report, "utf8")).results[0].reason, "default lifter");
});

test("a relocated Cargo target takes precedence over a stale default executable", (t) => {
  const { report, run } = fixture(t);
  const result = run("new", "relocated target");
  assert.equal(result.status, 0, result.stderr);
  const [sample] = JSON.parse(readFileSync(report, "utf8")).results;
  assert.equal(sample.status, "unsupported");
  assert.equal(sample.reason, "relocated lifter");
  assert.match(result.stdout, /sample: explicitly unsupported/);
});

for (const mode of ["missing", "duplicate"]) {
  test("native evidence stops when Cargo reports a " + mode + " executable", (t) => {
    const { report, run } = fixture(t);
    const result = run(mode, "relocated target");
    assert.equal(result.status, 1, result.stderr);
    assert.match(result.stderr, /Cargo did not report exactly one executable for stellar-wasm-lifter/);
    assert.equal(existsSync(report), false);
  });
}

test("failed Cargo builds retain diagnostics and never execute the reported binary", (t) => {
  const { report, run } = fixture(t);
  const result = run("failed", "relocated target");
  assert.equal(result.status, 1, result.stderr);
  assert.match(result.stderr, /Cargo fixture diagnostic/);
  assert.equal(existsSync(report), false);
});

test("a missing executable file cannot become an unsupported reconstruction", (t) => {
  const { report, run } = fixture(t);
  const result = run("missing-file", "relocated target");
  assert.equal(result.status, 1, result.stderr);
  assert.match(result.stderr, /Cargo reported an unavailable native lifter/);
  assert.equal(existsSync(report), false);
});

test("a Cargo-reported directory cannot be used as a lifter", (t) => {
  const { report, run } = fixture(t);
  const result = run("directory", "relocated target");
  assert.equal(result.status, 1, result.stderr);
  assert.match(result.stderr, /Cargo reported an unavailable native lifter/);
  assert.equal(existsSync(report), false);
});

for (const [script, mode, diagnostic] of [
  [cli, "incompatible", /ENOEXEC|Incompatible executable format/],
  [cli, "signal", /SIGTERM/],
  [realContracts, "interpreter", /ENOENT/],
  [faithful, "signal", /SIGTERM/],
]) {
  test(script + " stops after a native lifter " + mode + " failure", (t) => {
    const { report, assessment, run } = fixture(t);
    const result = run(mode, "relocated target", script);
    assert.equal(result.status, 1, result.stderr);
    assert.match(result.stderr, diagnostic);
    assert.equal(existsSync(report), false);
    assert.equal(existsSync(assessment), false);
  });
}
