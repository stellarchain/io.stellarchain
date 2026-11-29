import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  readdirSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, dirname, join } from "node:path";
import { test as nodeTest } from "node:test";

const cli = "check-sdk-roundtrip.mjs";
const realContracts = "check-sdk-real-contracts.mjs";
const faithful = "verify-faithful-roundtrip.mjs";
const changedWasm = Buffer.from("0061736d0100000000020141", "hex");
const officialSdkReceipt = JSON.stringify({ sourceCommit: "fixture", results: [] }) + "\n";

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
  for (const file of [cli, realContracts, faithful, "native-lifter.mjs", "cargo-artifact.mjs", "lifter-build-options.mjs", "decompiler-fixture-manifest.mjs", "sdk-roundtrip-output.mjs"]) {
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
  const writeCorpus = samples => writeFileSync(corpus, JSON.stringify({ samples }));
  writeCorpus([{ label: "sample", id: "fixture", directory: "tests/fixtures/stellar-examples/sample", hash: inputSha256 }]);
  const hostNames = ["harvest", "swap-if", "yeet", "swap", "write-prices", "amm-swap"];
  const archive = join(root, "docs/decompilation-roundtrip/2026-11-07");
  const frozen = join(root, "tests/fixtures/decompiler");
  const frozenFiles = [];
  for (const name of hostNames) {
    const path = `2026-11-07/${name}/original.wasm`;
    for (const file of [join(archive, name, "original.wasm"), join(frozen, path)]) {
      mkdirSync(dirname(file), { recursive: true });
      writeFileSync(file, input);
    }
    frozenFiles.push({ path, sha256: inputSha256, bytes: input.length });
  }
  writeFileSync(join(frozen, "manifest.json"), JSON.stringify({ formatVersion: 1, files: frozenFiles }));
  writeFileSync(join(crate, "Cargo.toml"), "[package]\n");

  function fakeLifter(path, message) {
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, '#!/bin/sh\nprintf "%s\\n" "' + message + '" >&2\nexit 1\n', { mode: 0o755 });
  }
  const defaultLifter = join(crate, "target/debug/stellar-wasm-lifter");
  fakeLifter(defaultLifter, "default lifter");
  const relocated = join(cwd, "relocated target/debug/stellar-wasm-lifter");
  fakeLifter(relocated, "relocated lifter");
  mkdirSync(relocated + "-directory");
  writeFileSync(relocated + "-incompatible", input, { mode: 0o755 });
  writeFileSync(relocated + "-interpreter", "#!/stellarchain-fixture-interpreter-unavailable\n", { mode: 0o755 });
  writeFileSync(relocated + "-signal", "#!/bin/sh\nkill -TERM $$\n", { mode: 0o755 });

  writeFileSync(join(bin, "cargo"), [
    "#!/usr/bin/env node",
    'const fs = require("node:fs");',
    'const {dirname, join, resolve} = require("node:path");',
    "const args = process.argv.slice(2);",
    'const mode = process.env.CARGO_FIXTURE_MODE;',
    'const emit = (value) => console.log(JSON.stringify(value));',
    'const manifest = args[args.indexOf("--manifest-path") + 1];',
    'if (mode.startsWith("faithful") && args[0] === "test") {',
    '  const labels = ' + JSON.stringify(hostNames) + ';',
    '  const inputRoot = process.env.STELLAR_LIFT_INPUT_DIR;',
    '  const artifactRoot = process.env.STELLAR_LIFT_ARTIFACT_DIR;',
    '  const evidenceRoot = process.env.STELLAR_LIFT_EVIDENCE_DIR;',
    '  const reportPath = join(artifactRoot, "results.json");',
    '  const buildReceipt = fs.existsSync(reportPath) ? JSON.parse(fs.readFileSync(reportPath)) : null;',
    '  const inputs = labels.map(label => fs.readFileSync(join(inputRoot, label, "original.wasm"), "hex"));',
    '  const rebuilt = labels.map(label => fs.readFileSync(join(artifactRoot, label, "rebuilt.wasm"), "hex"));',
    '  const fixture = fs.readFileSync(join(artifactRoot, "fixtures/host-memory/original.wasm"), "hex");',
    '  fs.mkdirSync(evidenceRoot);',
    '  fs.writeFileSync(join(evidenceRoot, "verified.json"), JSON.stringify({ inputs, rebuilt, fixture }));',
    '  if (mode.startsWith("faithful-host-change-fixture")) {',
    '    const fixtureRoot = join(artifactRoot, "fixtures");',
    '    const changed = Buffer.from("' + changedWasm.toString("hex") + '", "hex");',
    '    fs.writeFileSync(join(fixtureRoot, "host-memory/host_memory_fixture.wasm"), changed);',
    '    if (mode === "faithful-host-change-fixture-and-receipt") {',
    '      const path = join(fixtureRoot, "build-results.json");',
    '      const receipt = JSON.parse(fs.readFileSync(path));',
    '      receipt.fixtures[0].rebuiltSha256 = require("node:crypto").createHash("sha256").update(changed).digest("hex");',
    '      fs.writeFileSync(path, JSON.stringify(receipt));',
    '    }',
    '  }',
    '  if (mode === "faithful-host-change-build-receipt") fs.writeFileSync(reportPath, "changed receipt");',
    '  if (mode === "faithful-host-alias-build-receipt") {',
    '    const copy = join(evidenceRoot, "receipt-control.json");',
    '    fs.copyFileSync(reportPath, copy);',
    '    fs.unlinkSync(reportPath);',
    '    fs.symlinkSync(copy, reportPath);',
    '  }',
    '  emit({ args, inputRoot, artifactRoot, inputs, buildReceipt, ammOverride: process.env.STELLAR_LIFT_AMM_WASM });',
    '  process.exit(mode === "faithful-host-failure" ? 1 : 0);',
    '}',
    'if (mode.startsWith("faithful") && args.includes("--target")) {',
    '  const name = /^name = "([^"]+)"/m.exec(fs.readFileSync(manifest, "utf8"))[1];',
    '  const file = join(dirname(manifest), "cargo-reported.wasm");',
    '  if (fs.existsSync(join(dirname(manifest), "Cargo.lock"))) console.error(fs.readFileSync(join(dirname(manifest), "Cargo.lock"), "utf8"));',
    '  console.error(process.env.CARGO_TARGET_DIR);',
    '  fs.writeFileSync(file, Buffer.from("' + input.toString("hex") + '", "hex"));',
    '  emit({reason:"compiler-artifact",manifest_path:manifest,target:{name,kind:["cdylib"]},filenames:[file]});',
    '  process.exit(0);',
    '}',
    'if (args[0] !== "build" || !args.includes("--locked")) process.exit(2);',
    'if (!args.includes("--message-format=json-render-diagnostics")) process.exit(0);',
    'if (args[args.indexOf("--bin") + 1] !== "stellar-wasm-lifter") process.exit(3);',
    'if (mode === "recapture") {',
    '  const original = resolve(dirname(manifest), "../../tests/fixtures/decompiler/2026-11-07/harvest/original.wasm");',
    '  fs.writeFileSync(original, Buffer.from("' + changedWasm.toString("hex") + '", "hex"));',
    '}',
    'const target = process.env.CARGO_TARGET_DIR ?? join(dirname(manifest), "target");',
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
  const run = (mode, cargoTargetDir, script = cli, compileOnly = true, preload, paths = {}) => {
    const env = {
      ...process.env,
      PATH: [bin, process.env.PATH].join(delimiter),
      CARGO_FIXTURE_MODE: mode,
    };
    if (cargoTargetDir === undefined) delete env.CARGO_TARGET_DIR;
    else env.CARGO_TARGET_DIR = cargoTargetDir;
    const args = [join(scripts, script), "--output", paths.output ?? output];
    if (script === faithful) {
      env.STELLAR_LIFT_INPUT_DIR = join(root, "stale original root");
      env.STELLAR_LIFT_AMM_WASM = join(root, "stale amm override.wasm");
      args.push("--corpus", paths.corpus ?? corpus);
      if (compileOnly) args.push("--compile-only");
    }
    if (preload) args.unshift("--import", preload);
    return spawnSync(process.execPath, args, { cwd, env, encoding: "utf8" });
  };
  const failRoundtripPublication = (receipt = "results.json") => {
    const preload = join(root, "fail-publication.mjs");
    writeFileSync(preload, [
      'import fs from "node:fs";',
      'import { syncBuiltinESMExports } from "node:module";',
      'import { join } from "node:path";',
      'const rename = fs.renameSync;',
      'let fail = true;',
      'fs.renameSync = (from, to) => {',
      `  if (fail && to.endsWith(join("report", ${JSON.stringify(receipt)}))) {`,
      '    fail = false;',
      '    throw Error("fixture publication failed");',
      '  }',
      '  return rename(from, to);',
      '};',
      'syncBuiltinESMExports();',
    ].join("\n"));
    return preload;
  };
  const prepareHostReplay = (additionalLabels = []) => {
    rmSync(archive, { recursive: true });
    writeFileSync(defaultLifter, '#!/bin/sh\nprintf "%s\\n" "$1" > "$2"\n', { mode: 0o755 });
    writeFileSync(join(scripts, "build-lifter-fixtures.mjs"), [
      'import { mkdirSync, writeFileSync } from "node:fs";',
      'import { join } from "node:path";',
      'import { createHash } from "node:crypto";',
      'const [root, flag, cache] = process.argv.slice(2);',
      'if (process.env.CARGO_FIXTURE_MODE === "faithful-core-failure") throw Error("fixture core check failed");',
      'mkdirSync(cache, { recursive: true });',
      'mkdirSync(join(root, "host-memory/src"), { recursive: true });',
      `const wasm = Buffer.from(${JSON.stringify(input.toString("hex"))}, "hex");`,
      'const source = "// host-memory fixture\\n";',
      'const sha = bytes => createHash("sha256").update(bytes).digest("hex");',
      'writeFileSync(join(root, "host-memory/original.wasm"), wasm);',
      'writeFileSync(join(root, "host-memory/host_memory_fixture.wasm"), wasm);',
      'writeFileSync(join(root, "host-memory/src/lib.rs"), source);',
      'const fixtures = [{ folder: "host-memory", inputSha256: sha(wasm), sourceSha256: sha(source), rebuiltSha256: sha(wasm) }];',
      'writeFileSync(join(root, "build-results.json"), JSON.stringify({ fixtures, stage: root }));',
      'console.log(JSON.stringify({ root, flag, cache }));',
    ].join("\n"));
    writeFileSync(join(bin, "stellar"), [
      "#!/usr/bin/env node",
      'const fs = require("node:fs");',
      'const {dirname, join} = require("node:path");',
      'const args = process.argv.slice(2);',
      'const folder = dirname(args[args.indexOf("--manifest-path")+1]);',
      'const target = args[args.indexOf("--out-dir")+1];',
      'const name = /^name = "([^"]+)"/m.exec(fs.readFileSync(join(folder, "Cargo.toml"), "utf8"))[1];',
      'fs.mkdirSync(target, { recursive: true });',
      'fs.copyFileSync(join(folder, "cargo-reported.wasm"), join(target, name + ".wasm"));',
    ].join("\n"), { mode: 0o755 });
    return [...hostNames, ...additionalLabels].map((label, index) => {
      const directory = "explicit corpus/" + index;
      const bytes = Buffer.concat([input, Buffer.from([0, 2, 1, 65 + index])]);
      mkdirSync(join(root, directory), { recursive: true });
      writeFileSync(join(root, directory, "original.wasm"), bytes);
      return { label, id: label, directory, hash: createHash("sha256").update(bytes).digest("hex"), hex: bytes.toString("hex") };
    });
  };
  const prepareRealAssessment = ({
    supported = [], revision = "A", compiler = "normal", preseed = false, malformedReport, harvestReport, sideFile,
  } = {}) => {
    writeFileSync(defaultLifter, [
      "#!/usr/bin/env node",
      'const fs = require("node:fs");',
      'const { basename, dirname, join } = require("node:path");',
      'const [mode, input, report] = process.argv.slice(2);',
      'if (mode !== "--sdk-report" || !fs.readFileSync(input).equals(Buffer.from("' + input.toString("hex") + '", "hex"))) process.exit(2);',
      'const name = basename(dirname(report));',
      `const supported = ${JSON.stringify(supported)}.includes(name);`,
      ...(preseed ? [
        'if (supported) {',
        '  const optimized = join(dirname(report), "optimized");',
        '  fs.mkdirSync(optimized);',
        '  fs.copyFileSync(input, join(optimized, "sdk_real_" + name.replaceAll("-", "_") + ".wasm"));',
        '}',
      ] : []),
      ...(malformedReport ? [`if (name === ${JSON.stringify(malformedReport)}) { fs.writeFileSync(report, "{"); process.exit(0); }`] : []),
      `const code = supported ? ${JSON.stringify(`// assessment revision ${revision}\npub fn recovered() {}\n`)} : null;`,
      'const omitted = {name: "omitted", recovered: false, reason: "fixture method was not recovered"};',
      'const functions = supported ? [{name: "recovered", recovered: true, reason: null}, omitted] : [omitted];',
      'const sdkReport = {code, complete: false, functions};',
      ...(harvestReport ? [`if (name === "harvest") Object.assign(sdkReport, ${JSON.stringify(harvestReport)});`] : []),
      'fs.writeFileSync(report, JSON.stringify(sdkReport));',
    ].join("\n"), { mode: 0o755 });
    writeFileSync(join(bin, "stellar"), [
      "#!/usr/bin/env node",
      'const fs = require("node:fs");',
      'const { dirname, join } = require("node:path");',
      'const args = process.argv.slice(2);',
      'const manifest = args[args.indexOf("--manifest-path") + 1];',
      'const name = /^name="([^"]+)"/m.exec(fs.readFileSync(manifest, "utf8"))[1];',
      'const out = args[args.indexOf("--out-dir") + 1];',
      `const mode = ${JSON.stringify(compiler)};`,
      'if (mode === "missing") process.exit(0);',
      'if (mode === "change-source") fs.appendFileSync(join(dirname(manifest), "src/lib.rs"), "// changed by compiler\\n");',
      'if (mode === "change-previous" && name === "sdk_real_swap_if") fs.appendFileSync(join(dirname(dirname(manifest)), "harvest/rebuilt.wasm"), "changed after earlier build");',
      ...(sideFile ? [`fs.writeFileSync(join(dirname(dirname(manifest)), ${JSON.stringify(sideFile)}), "unexpected compiler output");`] : []),
      'fs.mkdirSync(out, { recursive: true });',
      'fs.writeFileSync(join(dirname(manifest), "Cargo.lock"), "# Cargo lock fixture\\n");',
      `fs.writeFileSync(join(out, name + ".wasm"), Buffer.from(${JSON.stringify(Buffer.concat([input, Buffer.from([0, 2, 1, revision.charCodeAt(0)])]).toString("hex"))}, "hex"));`,
    ].join("\n"), { mode: 0o755 });
  };
  const prepareSdkRoundtrip = (inputSdk, {
    recapture = false, names = ["sample"], revision = "A", compileFailure, unsupported,
  } = {}) => {
    for (const name of names) {
      const folder = join(fixtures, name);
      mkdirSync(folder, { recursive: true });
      writeFileSync(join(folder, "original.wasm"), input);
    }
    writeFileSync(join(fixtures, "provenance.json"), JSON.stringify({
      sdk: inputSdk, samples: names.map(name => ({ name, inputSha256 })),
    }));
    const original = join(fixtures, "sample/original.wasm");
    const consumed = join(root, "roundtrip-lifter-input.json");
    writeFileSync(defaultLifter, [
      "#!/usr/bin/env node",
      'const fs = require("node:fs");',
      'const { createHash } = require("node:crypto");',
      'const { basename, dirname } = require("node:path");',
      'const [mode, path, source] = process.argv.slice(2);',
      'if (mode !== "--sdk") process.exit(2);',
      ...(unsupported ? [`if (basename(dirname(dirname(source))) === ${JSON.stringify(unsupported)}) { console.error("fixture SDK method is unsupported"); process.exit(1); }`] : []),
      ...(recapture ? [`fs.writeFileSync(${JSON.stringify(original)}, Buffer.from(${JSON.stringify(changedWasm.toString("hex"))}, "hex"));`] : []),
      'const sha256 = createHash("sha256").update(fs.readFileSync(path)).digest("hex");',
      `fs.writeFileSync(${JSON.stringify(consumed)}, JSON.stringify({ path, sha256 }));`,
      `fs.writeFileSync(source, ${JSON.stringify(`// revision ${revision}\npub fn sample() {}\n`)});`,
    ].join("\n"), { mode: 0o755 });
    writeFileSync(join(bin, "stellar"), [
      "#!/usr/bin/env node",
      'const fs = require("node:fs");',
      'const { join } = require("node:path");',
      'const args = process.argv.slice(2);',
      'const manifest = fs.readFileSync(args[args.indexOf("--manifest-path") + 1], "utf8");',
      'const name = /^name = "([^"]+)"/m.exec(manifest)[1];',
      'const sdk = /^soroban-sdk = "=([^\"]+)"/m.exec(manifest)[1];',
      'const out = args[args.indexOf("--out-dir") + 1];',
      'fs.mkdirSync(out, { recursive: true });',
      ...(compileFailure ? [`if (name === ${JSON.stringify(`sdk_roundtrip_${compileFailure}`)}) {
        fs.writeFileSync(join(out, name + ".wasm"), "tentative compilation output");
        console.error("fixture compiler failed");
        process.exit(1);
      }`] : []),
      `fs.writeFileSync(join(out, name + ".wasm"), Buffer.from(${JSON.stringify(Buffer.concat([input, Buffer.from([0, 2, 1, revision.charCodeAt(0)])]).toString("hex"))}, "hex"));`,
      'console.log(sdk);',
    ].join("\n"), { mode: 0o755 });
    return { original, consumed, inputSha256, fixtures };
  };
  return { report, assessment, run, writeCorpus, prepareHostReplay, prepareRealAssessment, prepareSdkRoundtrip, failRoundtripPublication, output,
    archive, frozen, frozenFiles };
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

test("SDK roundtrip reports the rebuild pin separately from input SDK provenance", (t) => {
  const { output, report, run, prepareSdkRoundtrip } = fixture(t);
  const inputSdk = "28.0.1";
  prepareSdkRoundtrip(inputSdk);
  const result = run("fresh");
  assert.equal(result.status, 0, result.stderr);
  const buildSdk = readFileSync(join(output, "sample/build.log"), "utf8").trim();
  const { sdk, inputSdk: originalSdk, results } = JSON.parse(readFileSync(report, "utf8"));
  assert.equal(results[0].status, "compiled");
  assert.equal(sdk, buildSdk);
  assert.equal(originalSdk, inputSdk);
});

test("SDK roundtrip lifts the pinned bytes if the original changes after the digest check", (t) => {
  const { report, run, prepareSdkRoundtrip } = fixture(t);
  const { original, consumed, inputSha256 } = prepareSdkRoundtrip("28.0.0", { recapture: true });
  const result = run("fresh");
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(readFileSync(original), changedWasm);
  const input = JSON.parse(readFileSync(consumed, "utf8"));
  const [record] = JSON.parse(readFileSync(report, "utf8")).results;
  assert.equal(input.sha256, inputSha256);
  assert.equal(record.inputSha256, input.sha256);
  assert.equal(record.status, "compiled");
  assert.equal(existsSync(input.path), false);
});

test("SDK roundtrip checks every declared input before rebuilding or replacing evidence", t => {
  const { output, report, run, prepareSdkRoundtrip } = fixture(t);
  const names = ["sample", "later"];
  prepareSdkRoundtrip("28.0.0", { names });
  assert.equal(run("fresh").status, 0);
  const paths = [report, join(output, "sample/rebuilt.wasm"), join(output, "sample/src/lib.rs")];
  const before = paths.map(path => readFileSync(path));

  const { fixtures } = prepareSdkRoundtrip("28.0.0", { names, revision: "B" });
  writeFileSync(join(fixtures, "later/original.wasm"), changedWasm);
  const retry = run("fresh");
  assert.equal(retry.status, 1, retry.stdout);
  assert.match(retry.stderr, /Input changed: later/);
  assert.doesNotMatch(retry.stderr, /Cargo fixture diagnostic/);
  assert.deepEqual(paths.map(path => readFileSync(path)), before);
});

test("SDK roundtrip preserves prior evidence on a later compiler failure and reports a fresh failure", t => {
  const names = ["sample", "later"];
  const existing = fixture(t);
  existing.prepareSdkRoundtrip("28.0.0", { names });
  assert.equal(existing.run("fresh").status, 0);
  const paths = [existing.report, join(existing.output, "sample/rebuilt.wasm"), join(existing.output, "sample/src/lib.rs")];
  const before = paths.map(path => readFileSync(path));

  const options = { names, revision: "B", compileFailure: "later" };
  existing.prepareSdkRoundtrip("28.0.0", options);
  const retry = existing.run("fresh");
  assert.equal(retry.status, 1);
  assert.deepEqual(paths.map(path => readFileSync(path)), before);
  assert.match(retry.stderr, /fixture compiler failed/);

  const fresh = fixture(t);
  fresh.prepareSdkRoundtrip("28.0.0", options);
  const initial = fresh.run("fresh");
  assert.equal(initial.status, 1);
  const { results } = JSON.parse(readFileSync(fresh.report, "utf8"));
  assert.deepEqual(results.map(row => row.status), ["compiled", "compile-failed"]);
  assert.match(readFileSync(join(fresh.output, "later/build.log"), "utf8"), /fixture compiler failed/);
  assert.equal(existsSync(join(fresh.output, "later/optimized/sdk_roundtrip_later.wasm")), false);
});

test("SDK roundtrip rolls back a failed receipt replacement and preserves unrelated files", t => {
  const { output, report, run, prepareSdkRoundtrip, failRoundtripPublication } = fixture(t);
  prepareSdkRoundtrip("28.0.0");
  assert.equal(run("fresh").status, 0);
  const unrelated = join(output, "sample/host-normal.json");
  writeFileSync(unrelated, "reviewed host output\n");
  const paths = [report, join(output, "sample/rebuilt.wasm"), join(output, "sample/src/lib.rs"), unrelated];
  const before = paths.map(path => readFileSync(path));
  prepareSdkRoundtrip("28.0.0", { revision: "B" });
  const failed = run("fresh", undefined, cli, true, failRoundtripPublication());
  assert.equal(failed.status, 1, failed.stdout);
  assert.match(failed.stderr, /fixture publication failed/);
  assert.deepEqual(paths.map(path => readFileSync(path)), before);
  const success = run("fresh");
  assert.equal(success.status, 0, success.stderr);
  const [row] = JSON.parse(readFileSync(report, "utf8")).results;
  const rebuilt = readFileSync(paths[1]);
  assert.notDeepEqual(rebuilt, before[1]);
  assert.equal(createHash("sha256").update(rebuilt).digest("hex"), row.rebuiltSha256);
  assert.deepEqual(readFileSync(unrelated), before[3]);
});

test("SDK roundtrip retires verified binaries when a sample becomes unsupported", t => {
  const { output, report, run, prepareSdkRoundtrip } = fixture(t);
  prepareSdkRoundtrip("28.0.0");
  assert.equal(run("fresh").status, 0);
  const rebuilt = join(output, "sample/rebuilt.wasm");
  const optimized = join(output, "sample/optimized/sdk_roundtrip_sample.wasm");
  const otherFile = join(output, "sample/host-normal.json");
  writeFileSync(otherFile, "reviewed host output\n");
  assert.ok(existsSync(rebuilt));
  assert.ok(existsSync(optimized));

  prepareSdkRoundtrip("28.0.0", { unsupported: "sample" });
  const retry = run("fresh");
  assert.equal(retry.status, 0, retry.stderr);
  const [row] = JSON.parse(readFileSync(report, "utf8")).results;
  assert.equal(row.status, "unsupported");
  assert.match(row.reason, /fixture SDK method is unsupported/);
  assert.equal(existsSync(rebuilt), false);
  assert.equal(existsSync(optimized), false);
  assert.equal(readFileSync(otherFile, "utf8"), "reviewed host output\n");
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

test("real contract assessment uses its pinned inputs without the research archive", (t) => {
  const { assessment, run, prepareRealAssessment, archive, frozenFiles } = fixture(t);
  prepareRealAssessment();
  rmSync(archive, { recursive: true });
  const result = run("fresh", undefined, realContracts);
  assert.equal(result.status, 0, result.stderr);
  const { results } = JSON.parse(readFileSync(assessment, "utf8"));
  assert.deepEqual(results.map(record => [record.name, record.inputSha256, record.status]), frozenFiles.map(entry =>
    [entry.path.split("/")[1], entry.sha256, "unsupported"]));
  assert.equal(existsSync(archive), false);
});

test("real contract assessment rejects a changed committed input before running Cargo", (t) => {
  const { assessment, run, prepareRealAssessment, frozen, frozenFiles, output } = fixture(t);
  prepareRealAssessment();
  writeFileSync(join(frozen, frozenFiles.at(-1).path), changedWasm);
  const result = run("fresh", undefined, realContracts);
  assert.equal(result.status, 1, result.stdout);
  assert.match(result.stderr, /Decompiler fixture digest mismatch: 2026-11-07\/amm-swap\/original\.wasm/);
  assert.doesNotMatch(result.stderr, /Cargo fixture diagnostic/);
  assert.equal(existsSync(assessment), false);
  assert.equal(existsSync(output), false);
});

test("real contract assessment lifts the verified bytes if a fixture changes during Cargo", (t) => {
  const { assessment, run, prepareRealAssessment, frozen, frozenFiles } = fixture(t);
  prepareRealAssessment();
  const result = run("recapture", undefined, realContracts);
  assert.equal(result.status, 0, result.stderr);
  const [first] = frozenFiles;
  assert.deepEqual(readFileSync(join(frozen, first.path)), changedWasm);
  const [record] = JSON.parse(readFileSync(assessment, "utf8")).results;
  assert.equal(record.inputSha256, first.sha256);
  assert.equal(record.status, "unsupported");
});

for (const [compiler, diagnostic] of [
  ["missing", /did not produce.*WASM/i],
  ["change-source", /source changed during build/i],
  ["change-previous", /rebuilt WASM changed before publication: harvest/i],
]) {
  test(`real contract assessment preserves the last checked batch after ${compiler}`, t => {
    const { output, report, assessment, run, prepareRealAssessment } = fixture(t);
    const supported = ["harvest", "swap-if"];
    prepareRealAssessment({ supported });
    const first = run("fresh", undefined, realContracts);
    assert.equal(first.status, 0, first.stdout + first.stderr);
    writeFileSync(report, officialSdkReceipt);
    const files = [assessment, report, ...[
      "harvest/src/lib.rs", "harvest/sdk-report.json", "harvest/rebuilt.wasm", "harvest/optimized/sdk_real_harvest.wasm",
      "swap-if/src/lib.rs", "swap-if/rebuilt.wasm", "swap-if/optimized/sdk_real_swap_if.wasm",
    ].map(path => join(output, path))];
    const before = files.map(path => ({ bytes: readFileSync(path), inode: statSync(path).ino }));

    prepareRealAssessment({ supported, revision: "B", compiler });
    const retry = run("fresh", undefined, realContracts);
    assert.equal(retry.status, 1, retry.stdout + retry.stderr);
    assert.match(retry.stderr, diagnostic);
    assert.deepEqual(files.map(path => ({ bytes: readFileSync(path), inode: statSync(path).ino })), before);
  });
}

test("real contract assessment retires verified partial binaries and keeps sibling evidence", t => {
  const { output, report, assessment, run, prepareRealAssessment } = fixture(t);
  prepareRealAssessment({ supported: ["harvest"] });
  assert.equal(run("fresh", undefined, realContracts).status, 0);
  const source = join(output, "harvest/src/lib.rs");
  const rebuilt = join(output, "harvest/rebuilt.wasm");
  const optimized = join(output, "harvest/optimized/sdk_real_harvest.wasm");
  const [row] = JSON.parse(readFileSync(assessment, "utf8")).results;
  assert.equal(row.status, "partial-compiled");
  assert.equal(row.sourceSha256, createHash("sha256").update(readFileSync(source)).digest("hex"));
  assert.equal(row.rebuiltSha256, createHash("sha256").update(readFileSync(rebuilt)).digest("hex"));
  assert.deepEqual(readFileSync(optimized), readFileSync(rebuilt));
  writeFileSync(report, officialSdkReceipt);
  const sibling = join(output, "harvest/host-normal.json");
  writeFileSync(sibling, "reviewed host output\n");

  prepareRealAssessment();
  const retry = run("fresh", undefined, realContracts);
  assert.equal(retry.status, 0, retry.stdout + retry.stderr);
  assert.equal(JSON.parse(readFileSync(assessment, "utf8")).results[0].status, "unsupported");
  assert.equal(existsSync(rebuilt), false);
  assert.equal(existsSync(optimized), false);
  assert.equal(readFileSync(report, "utf8"), officialSdkReceipt);
  assert.equal(readFileSync(sibling, "utf8"), "reviewed host output\n");
});

test("real contract assessment rolls back a failed receipt replacement", t => {
  const { output, assessment, run, prepareRealAssessment, failRoundtripPublication } = fixture(t);
  const supported = ["harvest"];
  prepareRealAssessment({ supported });
  assert.equal(run("fresh", undefined, realContracts).status, 0);
  const files = [assessment, join(output, "harvest/src/lib.rs"), join(output, "harvest/rebuilt.wasm")];
  const before = files.map(path => readFileSync(path));

  prepareRealAssessment({ supported, revision: "B" });
  const retry = run("fresh", undefined, realContracts, true, failRoundtripPublication("real-contract-assessment.json"));
  assert.equal(retry.status, 1, retry.stdout + retry.stderr);
  assert.match(retry.stderr, /fixture publication failed/);
  assert.deepEqual(files.map(path => readFileSync(path)), before);
});

test("real contract assessment excludes an optimizer file produced before the build", t => {
  const { output, run, prepareRealAssessment } = fixture(t);
  prepareRealAssessment({ supported: ["harvest"], compiler: "missing", preseed: true });
  const result = run("fresh", undefined, realContracts);
  assert.equal(result.status, 1, result.stdout + result.stderr);
  assert.match(result.stderr, /Optimizer directory existed before build: harvest/);
  assert.equal(existsSync(join(output, "harvest/rebuilt.wasm")), false);
});

test("real contract assessment keeps first-run diagnostic rows for malformed lifter reports", t => {
  const { output, assessment, run, prepareRealAssessment } = fixture(t);
  prepareRealAssessment({ supported: ["harvest"], malformedReport: "swap-if" });
  const result = run("fresh", undefined, realContracts);
  assert.equal(result.status, 1, result.stdout + result.stderr);
  const { results } = JSON.parse(readFileSync(assessment, "utf8"));
  assert.deepEqual(results.slice(0, 2).map(record => record.status), ["partial-compiled", "failed"]);
  assert.match(results[1].error, /Invalid SDK lifter report: swap-if/);
  assert.equal(existsSync(join(output, "swap-if/rebuilt.wasm")), false);
});

for (const sideFile of ["results.json", "harvest/host-normal.json"]) {
  test(`real contract assessment does not replace unowned ${sideFile}`, t => {
    const { output, assessment, run, prepareRealAssessment } = fixture(t);
    const supported = ["harvest"];
    prepareRealAssessment({ supported });
    const initial = run("fresh", undefined, realContracts);
    assert.equal(initial.status, 0, initial.stdout + initial.stderr);
    assert.equal(readFileSync(join(output, "harvest/Cargo.lock"), "utf8"), "# Cargo lock fixture\n");
    const sibling = join(output, sideFile);
    writeFileSync(sibling, sideFile === "results.json" ? officialSdkReceipt : "retained sibling evidence\n");
    const files = [assessment, join(output, "harvest/rebuilt.wasm"), sibling];
    const before = files.map(path => ({ bytes: readFileSync(path), inode: statSync(path).ino }));

    prepareRealAssessment({ supported, revision: "B", sideFile });
    const retry = run("fresh", undefined, realContracts);
    assert.equal(retry.status, 1, retry.stdout + retry.stderr);
    assert.ok(retry.stderr.includes(`Unexpected generated SDK assessment file: ${sideFile}`), retry.stderr);
    assert.deepEqual(files.map(path => ({ bytes: readFileSync(path), inode: statSync(path).ino })), before);
  });
}

for (const malformed of [null, { name: "", recovered: true }, { name: "recovered", recovered: "yes" }]) {
  test(`real contract assessment rejects malformed function ${JSON.stringify(malformed)} before publishing`, t => {
    const { output, assessment, run, prepareRealAssessment } = fixture(t);
    prepareRealAssessment({ supported: ["harvest"], harvestReport: { functions: [malformed] } });
    const result = run("fresh", undefined, realContracts);
    assert.equal(result.status, 1, result.stdout + result.stderr);
    assert.match(result.stderr, /Invalid SDK lifter report: harvest/);
    const [first] = JSON.parse(readFileSync(assessment, "utf8")).results;
    assert.equal(first.status, "failed");
    assert.equal(existsSync(join(output, "harvest/sdk-report.json")), false);
    assert.equal(existsSync(join(output, "harvest/rebuilt.wasm")), false);
  });
}

for (const [description, harvestReport] of [
  ["complete with omitted methods", { complete: true }],
  ["partial with all methods recovered", { functions: [{ name: "recovered", recovered: true }] }],
  ["code missing for recovered methods", { code: null }],
  ["code without recovered methods", { functions: [{ name: "omitted", recovered: false }] }],
  ["complete without functions", { code: null, complete: true, functions: [] }],
]) {
  test(`real contract assessment rejects inconsistent recovery ${description}`, t => {
    const { output, assessment, run, prepareRealAssessment } = fixture(t);
    prepareRealAssessment({ supported: ["harvest"], harvestReport });
    const result = run("fresh", undefined, realContracts);
    assert.equal(result.status, 1, result.stdout + result.stderr);
    assert.match(result.stderr, /Invalid SDK lifter report: harvest/);
    const [first] = JSON.parse(readFileSync(assessment, "utf8")).results;
    assert.equal(first.status, "failed");
    assert.equal(existsSync(join(output, "harvest/rebuilt.wasm")), false);
  });
}

for (const operation of ["identical rebuild", "conflicting rebuild", "retirement"]) {
  test(`real contract assessment protects a co-located faithful sample on ${operation}`, t => {
    const { output, report, assessment, run, prepareRealAssessment } = fixture(t);
    const supported = ["yeet"];
    const assess = () => run("fresh", undefined, realContracts);
    prepareRealAssessment({ supported });
    const first = assess();
    assert.equal(first.status, 0, first.stderr);
    const { inputSha256, rebuiltSha256, sourceSha256 } = JSON.parse(readFileSync(assessment, "utf8")).results.find(row => row.name === "yeet");
    const sample = { label: "yeet", inputSha256, rebuiltSha256, sourceSha256, compileExit: 0, sourceUntouched: true, validWasm: true };
    writeFileSync(report, JSON.stringify({ samples: [sample] }));
    const faithfulFiles = [report, ...["rebuilt.wasm", "src/lib.rs", "Cargo.toml", "Cargo.lock"].map(path => join(output, "yeet", path))];
    const snapshot = paths => paths.map(path => ({ bytes: readFileSync(path), inode: statSync(path).ino }));
    const stable = snapshot(faithfulFiles);
    const assessed = snapshot([assessment]);
    if (operation === "conflicting rebuild") prepareRealAssessment({ supported, revision: "B" });
    if (operation === "retirement") prepareRealAssessment();
    const retry = assess();
    if (operation === "conflicting rebuild") {
      assert.equal(retry.status, 1, retry.stdout + retry.stderr);
      assert.match(retry.stderr, /SDK assessment would replace a faithful replay artifact: yeet[/\\]/);
      assert.deepEqual(snapshot([assessment]), assessed);
    } else {
      assert.equal(retry.status, 0, retry.stderr);
    }
    assert.deepEqual(snapshot(faithfulFiles), stable);
    if (operation === "retirement") {
      assert.equal(JSON.parse(readFileSync(assessment, "utf8")).results.find(row => row.name === "yeet").status, "unsupported");
      assert.equal(existsSync(join(output, "yeet/optimized/sdk_real_yeet.wasm")), false);
    }
  });
}

test("real contract assessment publishes next to a disjoint faithful receipt", t => {
  const { output, report, assessment, run, prepareRealAssessment } = fixture(t);
  mkdirSync(join(output, "different"), { recursive: true });
  writeFileSync(report, JSON.stringify({ samples: [{ label: "different" }] }));
  const other = join(output, "different/rebuilt.wasm");
  writeFileSync(other, changedWasm);
  prepareRealAssessment({ supported: ["yeet"] });
  const result = run("fresh", undefined, realContracts);
  assert.equal(result.status, 0, result.stderr);
  assert.equal(JSON.parse(readFileSync(assessment, "utf8")).results.find(row => row.name === "yeet").status, "partial-compiled");
  assert.deepEqual(readFileSync(other), changedWasm);
});

test("faithful compile-only rejects an empty corpus before building", (t) => {
  const { report, run, writeCorpus } = fixture(t);
  writeCorpus([]);
  const result = run("new", undefined, faithful);
  assert.equal(result.status, 1, result.stderr);
  assert.match(result.stderr, /corpus must contain at least one sample/i);
  assert.equal(existsSync(report), false);
});

test("faithful host replay requires the six named original inputs", (t) => {
  const { report, run, prepareHostReplay, writeCorpus, output } = fixture(t);
  const samples = prepareHostReplay();
  // Evidence retained from an older run must not fill the omitted sample.
  const omitted = join(output, samples[0].label);
  mkdirSync(omitted, { recursive: true });
  writeFileSync(join(omitted, "original.wasm"), Buffer.from(samples[0].hex, "hex"));
  writeCorpus(samples.slice(1));
  const result = run("faithful", undefined, faithful, false);
  assert.equal(result.status, 1, result.stderr);
  assert.match(result.stderr, /host comparisons require the six named samples/i);
  assert.equal(existsSync(report), false);
});

test("faithful host replay compiles extra samples and passes checked originals to the full suite", (t) => {
  const { output, report, run, prepareHostReplay, writeCorpus } = fixture(t);
  const samples = prepareHostReplay(["additional"]);
  writeCorpus(samples);
  const existing = join(output, "additional");
  mkdirSync(existing, { recursive: true });
  writeFileSync(join(existing, "original.wasm"), "stale original");
  writeFileSync(join(existing, "rebuilt.wasm"), "stale rebuild");
  writeFileSync(join(existing, "Cargo.lock"), "existing faithful lock\n");
  const result = run("faithful", undefined, faithful, false);
  assert.equal(result.status, 0, result.stderr + result.stdout);
  const host = JSON.parse(readFileSync(join(output, "host-tests.log"), "utf8"));
  assert.deepEqual(host.inputs, samples.slice(0, -1).map(sample => sample.hex));
  assert.equal(host.artifactRoot, host.inputRoot);
  assert.equal(dirname(host.inputRoot), output);
  assert.equal(host.ammOverride, "");
  assert.deepEqual(host.buildReceipt.samples.map(sample => sample.inputSha256), samples.map(sample => sample.hash));
  assert.ok(host.buildReceipt.samples.every(sample => sample.compileExit === 0 && sample.sourceUntouched && sample.validWasm));
  assert.equal(host.buildReceipt.hostConformance, undefined);
  assert.equal(host.buildReceipt.finishedAt, undefined);
  assert.deepEqual(host.args, [
    "test",
    "--locked",
    "--manifest-path",
    join(realpathSync(dirname(output)), "tools/stellar-lifter-conformance/Cargo.toml"),
    "--",
    "--test-threads=1",
  ]);
  assert.equal(JSON.parse(readFileSync(report, "utf8")).summary.compiled, samples.length);
  const fixtures = JSON.parse(readFileSync(join(output, "core-tests.log"), "utf8"));
  assert.deepEqual(fixtures, { root: join(host.artifactRoot, "fixtures"), flag: "--cache-from", cache: join(output, "fixtures") });
  assert.equal(readFileSync(join(output, "fixtures/host-memory/original.wasm"), "hex"), "0061736d01000000");
  assert.equal(JSON.parse(readFileSync(join(output, "fixtures/build-results.json"), "utf8")).stage, fixtures.root);
  const hostEvidence = JSON.parse(readFileSync(join(output, "host-evidence/verified.json"), "utf8"));
  assert.deepEqual(hostEvidence.inputs, host.inputs);
  assert.deepEqual(hostEvidence.rebuilt, host.inputs.map(() => "0061736d01000000"));
  assert.equal(hostEvidence.fixture, "0061736d01000000");
  assert.equal(WebAssembly.validate(readFileSync(join(existing, "rebuilt.wasm"))), true);
  for (const sample of samples) {
    const inputPath = join(output, sample.label, "original.wasm");
    assert.equal(readFileSync(inputPath, "hex"), sample.hex);
    assert.equal(readFileSync(join(output, sample.label, "src/lib.rs"), "utf8").trim(), join(host.inputRoot, sample.label, "original.wasm"));
  }
  const compileLog = readFileSync(join(existing, "compile.log"), "utf8");
  assert.ok(compileLog.includes("existing faithful lock"));
  assert.ok(compileLog.includes(join(output, "build-target")));
  assert.equal(readdirSync(output).some(name => name.startsWith(".faithful-roundtrip-")), false);
});

for (const [mode, diagnostic] of [
  ["faithful-host-change-fixture", /Faithful fixture evidence changed: .*host_memory_fixture\.wasm/],
  ["faithful-host-change-fixture-and-receipt", /Faithful fixture evidence changed: .*build-results\.json/],
  ["faithful-host-change-build-receipt", /Faithful build receipt changed during host conformance/],
  ["faithful-host-alias-build-receipt", /Faithful build receipt changed during host conformance/],
]) {
  test(`faithful replay preserves its last batch when ${mode} succeeds with changed evidence`, t => {
    const { output, report, run, prepareHostReplay, writeCorpus } = fixture(t);
    writeCorpus(prepareHostReplay());
    const first = run("faithful", undefined, faithful, false);
    assert.equal(first.status, 0, first.stderr);
    const paths = [report, ...[
      "harvest/rebuilt.wasm", "fixtures/host-memory/host_memory_fixture.wasm",
      "fixtures/build-results.json", "host-tests.log", "host-evidence/verified.json",
    ].map(path => join(output, path))];
    const prior = paths.map(path => readFileSync(path));

    const retry = run(mode, undefined, faithful, false);
    assert.equal(retry.status, 1, retry.stdout + retry.stderr);
    const stage = retry.stderr.match(/^Faithful replay diagnostics: (.+)$/m)?.[1];
    assert.ok(stage);
    assert.ok(existsSync(join(stage, "host-evidence/verified.json")));
    if (mode === "faithful-host-alias-build-receipt") {
      const { buildReceipt } = JSON.parse(readFileSync(join(stage, "host-tests.log"), "utf8"));
      const copy = readFileSync(join(stage, "host-evidence/receipt-control.json"), "utf8");
      assert.equal(createHash("sha256").update(copy).digest("hex"),
        createHash("sha256").update(JSON.stringify(buildReceipt, null, 2) + "\n").digest("hex"));
    }
    assert.match(retry.stderr, diagnostic);
    assert.deepEqual(paths.map(path => readFileSync(path)), prior);
  });
}

test("faithful host replay rejects duplicate output labels", (t) => {
  const { report, run, prepareHostReplay, writeCorpus } = fixture(t);
  const samples = prepareHostReplay();
  writeCorpus([...samples, samples[0]]);
  const result = run("faithful", undefined, faithful, false);
  assert.equal(result.status, 1, result.stderr);
  assert.match(result.stderr, /corpus sample labels must be unique/i);
  assert.equal(existsSync(report), false);
});

for (const [description, extraLabels, diagnostic] of [
  ["an ancestor path alias", ["extra/../harvest"], /portable directory name/i],
  ["a backslash path alias", ["extra\\..\\harvest"], /portable directory name/i],
  ["an empty label", [""], /portable directory name/i],
  ["a dot label", ["."], /portable directory name/i],
  ["a parent label", [".."], /portable directory name/i],
  ["a label containing NUL", ["extra\0sample"], /portable directory name/i],
  ["an ill-formed Unicode label", ["extra\ud800"], /portable directory name/i],
  ["a case alias", ["HARVEST"], /corpus sample labels must be unique/i],
  ["a Unicode spelling alias", ["café", "cafe\u0301"], /corpus sample labels must be unique/i],
  ["the target directory", ["BUILD-TARGET"], /reserved output name/i],
  ["the results file", ["results.json"], /reserved output name/i],
  ["the generated fixture directory", ["fixtures"], /reserved output name/i],
  ["the host evidence directory", ["HOST-EVIDENCE"], /reserved output name/i],
  ["the core test log", ["core-tests.log"], /reserved output name/i],
  ["the host test log", ["host-tests.log"], /reserved output name/i],
]) {
  test("faithful host replay rejects " + description + " before publishing output", (t) => {
    const { output, run, prepareHostReplay, writeCorpus } = fixture(t);
    writeCorpus(prepareHostReplay(extraLabels));
    const result = run("faithful", undefined, faithful, false);
    assert.equal(result.status, 1, result.stderr);
    assert.match(result.stderr, diagnostic);
    assert.equal(existsSync(output), false);
  });
}

for (const relative of ["additional", "additional/original.wasm", "additional/rebuilt.wasm"]) {
  test("faithful host replay rejects an existing output alias at " + relative, (t) => {
    const { output, report, run, prepareHostReplay, writeCorpus } = fixture(t);
    const samples = prepareHostReplay(["additional"]);
    writeCorpus(samples);
    const harvest = join(output, "harvest");
    const original = join(harvest, "original.wasm");
    const alias = join(output, relative);
    mkdirSync(harvest, { recursive: true });
    writeFileSync(original, Buffer.from(samples[0].hex, "hex"));
    mkdirSync(dirname(alias), { recursive: true });
    symlinkSync(relative === "additional" ? harvest : original, alias);
    const result = run("faithful", undefined, faithful, false);
    assert.equal(result.status, 1, result.stderr);
    assert.match(result.stderr, /output path aliases existing evidence/i);
    assert.equal(readFileSync(original, "hex"), samples[0].hex);
    assert.equal(existsSync(report), false);
  });
}

test("faithful replay stops before publishing an original with the wrong digest", (t) => {
  const { output, report, run, prepareHostReplay, writeCorpus } = fixture(t);
  const samples = prepareHostReplay();
  samples[0].hash = samples[1].hash;
  writeCorpus(samples);
  const result = run("faithful", undefined, faithful, false);
  assert.equal(result.status, 1, result.stderr);
  assert.match(result.stderr, /Input changed: harvest/);
  assert.equal(existsSync(join(output, "harvest", "original.wasm")), false);
  assert.equal(existsSync(report), false);
});

test("faithful replay preserves the verified evidence if an optimizer retry fails", t => {
  const { output, report, run, prepareHostReplay, writeCorpus } = fixture(t);
  const samples = prepareHostReplay();
  writeCorpus(samples);
  const first = run("faithful", undefined, faithful, false);
  assert.equal(first.status, 0, first.stderr);
  const paths = [report, join(output, "harvest/original.wasm"), join(output, "harvest/rebuilt.wasm"), join(output, "host-tests.log")];
  const stable = paths.map(path => readFileSync(path));
  const recorded = JSON.parse(stable[0]);
  assert.equal(recorded.hostConformance.exitCode, 0);

  const updated = Buffer.from("0061736d010000000002015a", "hex");
  samples[0].hash = createHash("sha256").update(updated).digest("hex");
  writeFileSync(join(dirname(output), samples[0].directory, "original.wasm"), updated);
  writeCorpus(samples);
  writeFileSync(join(dirname(output), "bin/stellar"), "#!/bin/sh\necho optimizer-fixture-failure >&2\nexit 1\n", { mode: 0o755 });

  const retry = run("faithful", undefined, faithful, false);
  assert.equal(retry.status, 1);
  assert.match(retry.stderr, /optimizer-fixture-failure/);
  assert.equal(createHash("sha256").update(readFileSync(paths[1])).digest("hex"), recorded.samples[0].inputSha256);
  assert.deepEqual(paths.map(path => readFileSync(path)), stable);
  const failureDirectory = retry.stderr.match(/^Faithful replay diagnostics: (.+)$/m)?.[1];
  assert.ok(failureDirectory);
  assert.match(readFileSync(join(failureDirectory, "harvest/optimize.log"), "utf8"), /optimizer-fixture-failure/);
});

for (const [mode, hostRan, preload] of [
  ["faithful-core-failure", false, false],
  ["faithful-host-failure", true, false],
  ["faithful", true, true],
]) {
  test(`faithful replay leaves its last verified batch available after ${preload ? "publication" : mode} fails`, t => {
    const { output, report, run, prepareHostReplay, writeCorpus, failRoundtripPublication } = fixture(t);
    const samples = prepareHostReplay();
    writeCorpus(samples);
    const first = run("faithful", undefined, faithful, false);
    assert.equal(first.status, 0, first.stderr);
    const evidence = [report, ...[
      "harvest/original.wasm", "harvest/rebuilt.wasm", "fixtures/host-memory/original.wasm",
      "fixtures/build-results.json", "core-tests.log", "host-tests.log", "host-evidence/verified.json",
    ].map(path => join(output, path))];
    const stable = evidence.map(path => readFileSync(path));
    const updated = Buffer.from("0061736d010000000002015a", "hex");
    samples[0].hash = createHash("sha256").update(updated).digest("hex");
    writeFileSync(join(dirname(output), samples[0].directory, "original.wasm"), updated);
    writeCorpus(samples);

    const retry = run(mode, undefined, faithful, false, preload ? failRoundtripPublication() : undefined);
    assert.equal(retry.status, 1, retry.stdout + retry.stderr);
    assert.deepEqual(evidence.map(path => readFileSync(path)), stable);
    const failureDirectory = retry.stderr.match(/^Faithful replay diagnostics: (.+)$/m)?.[1];
    assert.ok(failureDirectory);
    const failed = JSON.parse(readFileSync(join(failureDirectory, "results.json"), "utf8"));
    assert.equal(failed.samples[0].inputSha256, samples[0].hash);
    assert.equal(existsSync(join(failureDirectory, "host-tests.log")), hostRan);
    if (!hostRan) assert.match(readFileSync(join(failureDirectory, "core-tests.log"), "utf8"), /fixture core check failed/);
  });
}

test("faithful compile-only publishes its report for a different nonempty corpus", t => {
  const { output, report, run, prepareHostReplay, writeCorpus } = fixture(t);
  const samples = prepareHostReplay(["additional"]);
  writeCorpus(samples.slice(-1));
  const result = run("faithful", undefined, faithful);
  assert.equal(result.status, 0, result.stdout + result.stderr);
  const record = JSON.parse(readFileSync(report, "utf8"));
  assert.equal(record.compileOnly, true);
  assert.equal(record.summary.compiled, 1);
  assert.equal(record.hostConformance, undefined);
  assert.equal(readFileSync(join(output, "additional/rebuilt.wasm"), "hex"), "0061736d01000000");
  assert.equal(existsSync(join(output, "core-tests.log")), false);
});

test("faithful replay never starts a second producer against the same target cache", t => {
  const { output, run, prepareHostReplay, writeCorpus } = fixture(t);
  writeCorpus(prepareHostReplay(["additional"]).slice(-1));
  const activeLock = join(output, ".faithful-roundtrip-publish.lock");
  mkdirSync(activeLock, { recursive: true });
  const result = run("faithful", undefined, faithful);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /Another faithful roundtrip/);
  assert.doesNotMatch(result.stdout, /Faithful round trip/);
  assert.deepEqual(readdirSync(output), [".faithful-roundtrip-publish.lock"]);
});

const retainedCorpusAliases = ["direct", "symlink", "manifest symlink"];
if (process.platform === "darwin") retainedCorpusAliases.push("data volume");
for (const alias of retainedCorpusAliases) {
  test(`faithful replay preserves the retained corpus when output is a ${alias} alias`, t => {
    const { output, run, prepareHostReplay } = fixture(t);
    const sample = prepareHostReplay()[0];
    const retained = join(dirname(output), "retained corpus");
    const corpus = join(retained, "results.json");
    const original = join(retained, sample.label, "original.wasm");
    const directory = alias === "manifest symlink" ? join("retained corpus", sample.label) : sample.label;
    const manifest = JSON.stringify({ samples: [{ ...sample, directory }] });
    const bytes = Buffer.from(sample.hex, "hex");
    mkdirSync(dirname(original), { recursive: true });
    writeFileSync(corpus, manifest);
    writeFileSync(original, bytes);
    if (alias === "symlink") symlinkSync(retained, output, "dir");
    const corpusAlias = join(dirname(output), "corpus alias.json");
    if (alias === "manifest symlink") symlinkSync(corpus, corpusAlias, "file");
    let destination = alias === "symlink" ? output : retained;
    if (alias === "data volume") {
      destination = "/System/Volumes/Data" + realpathSync(retained);
      if (!existsSync(destination)) return t.skip("The temporary directory has no backing data volume alias.");
      const identities = [retained, destination].map(path => statSync(path, { bigint: true }));
      if (identities[0].dev !== identities[1].dev || identities[0].ino !== identities[1].ino)
        return t.skip("The temporary directory is on a separate volume.");
    }

    const replay = run("faithful", undefined, faithful, true, undefined, {
      corpus: alias === "manifest symlink" ? corpusAlias : corpus,
      output: destination,
    });
    assert.equal(readFileSync(corpus, "utf8"), manifest);
    assert.deepEqual(readFileSync(original), bytes);
    assert.equal(replay.status, 1, replay.stdout + replay.stderr);
    assert.match(replay.stderr, /Output directory overlaps retained corpus/);
    assert.doesNotMatch(replay.stdout, /Faithful round trip/);
    assert.deepEqual(readdirSync(retained).sort(), [sample.label, "results.json"].sort());
  });
}

test("faithful replay cannot replace pinned originals routed through the output directory", t => {
  const { output, run, prepareHostReplay } = fixture(t);
  const samples = prepareHostReplay().slice(0, 2);
  const retained = join(dirname(output), "retained corpus");
  const corpus = join(retained, "results.json");
  mkdirSync(retained);
  symlinkSync(output, join(retained, "originals"), "dir");
  for (const [index, sample] of samples.entries()) {
    const other = samples[1 - index];
    const path = join(output, other.label, "original.wasm");
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, Buffer.from(sample.hex, "hex"));
    sample.directory = `originals/${other.label}`;
  }
  const manifest = JSON.stringify({ samples });
  writeFileSync(corpus, manifest);
  const replay = run("faithful", undefined, faithful, true, undefined, { corpus });
  for (const sample of samples)
    assert.equal(readFileSync(join(retained, sample.directory, "original.wasm"), "hex"), sample.hex);
  assert.equal(readFileSync(corpus, "utf8"), manifest);
  assert.equal(replay.status, 1, replay.stdout + replay.stderr);
  assert.match(replay.stderr, /Output directory overlaps retained corpus/);
  assert.doesNotMatch(replay.stdout, /Faithful round trip/);
  assert.equal(existsSync(join(output, "results.json")), false);
});

test("faithful replay accepts a symlink to a separate sibling output directory", t => {
  const { output, run, prepareHostReplay } = fixture(t);
  const sample = prepareHostReplay()[0];
  const retained = output + "-archive";
  const corpus = join(retained, "results.json");
  const original = join(retained, sample.label, "original.wasm");
  const manifest = JSON.stringify({ samples: [{ ...sample, directory: sample.label }] });
  const bytes = Buffer.from(sample.hex, "hex");
  mkdirSync(dirname(original), { recursive: true });
  mkdirSync(output);
  writeFileSync(corpus, manifest);
  writeFileSync(original, bytes);
  const outputAlias = output + "-alias";
  symlinkSync(output, outputAlias, "dir");
  const replay = run("faithful", undefined, faithful, true, undefined, { corpus, output: outputAlias });
  assert.equal(replay.status, 0, replay.stdout + replay.stderr);
  assert.equal(readFileSync(corpus, "utf8"), manifest);
  assert.deepEqual(readFileSync(original), bytes);
  assert.equal(JSON.parse(readFileSync(join(output, "results.json"), "utf8")).summary.compiled, 1);
});
