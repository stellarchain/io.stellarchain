import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { copyFileSync, existsSync, linkSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, symlinkSync, unlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, dirname, join } from "node:path";
import { test, type TestContext } from "node:test";

const minimalWasm = "0061736d01000000";
const samples = [
  ["harvest", "CBGSBKYMYO6OMGHQXXNOBRGVUDFUDVC2XLC3SXON5R2SNXILR7XCKKY3"],
  ["swap-if", "CBAF4BHE4IBUZCR2HUOI7D6NCQT34R3EJUC3SLDSRICUQYHAWKTVJT33"],
  ["yeet", "CCBVCCNPIFMCXW7S3GBM6IOQBD5TEUCSQ6WWJGB5VIXZCRVJJQHQQE23"],
  ["swap", "CDPXVYXI3IEFKOK5KSJHEIBNW7LC2EV7KZV5CSWG2CIAY33METHJV2SO"],
  ["write-prices", "CA526Y2NQWGWVVQ7RFFPGAZMU66PSYJ3UC2MTVAV4ZU7OM5BOPHDXUSG"],
  ["amm-swap", "CBBMQBNHB2FYVZYV7VNHOJHUMTFJLR4PUMRVQYNW6RHIKZO2NQMIBUCV"],
];

function fixture(t: TestContext) {
  const root = mkdtempSync(join(tmpdir(), "stellarchain roundtrip admission "));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const bin = join(root, "bin");
  const output = join(root, "output");
  const scripts = join(root, "scripts");
  const release = join(root, "public/decompiler");
  for (const folder of [bin, scripts, release, join(root, "src/lib")]) mkdirSync(folder, { recursive: true });
  for (const file of ["scripts/verify-contract-roundtrip.mjs", "scripts/cargo-artifact.mjs", "scripts/sdk-roundtrip-output.mjs",
    "scripts/decompiler-fixture-manifest.mjs", "src/lib/orion-origin.mjs"])
    copyFileSync(new URL("../" + file, import.meta.url), join(root, file));

  const wasm = Buffer.from(minimalWasm, "hex");
  const sha256 = createHash("sha256").update(wasm).digest("hex");
  writeFileSync(join(release, "engine.wasm"), wasm);
  writeFileSync(join(release, "manifest.json"), JSON.stringify({ file: "engine.wasm", sha256, version: "fixture" }));
  for (const [label, contract_id] of samples) {
    const record = join(output, label, "orion-code.json");
    mkdirSync(dirname(record), { recursive: true });
    writeFileSync(record, JSON.stringify({
      contract_id, executable_type: "wasm", wasm_base64: wasm.toString("base64"), wasm_hash: sha256, wasm_size_bytes: wasm.length,
    }));
  }

  writeFileSync(join(scripts, "decompiler-roundtrip-worker.mjs"), [
    'import { parentPort, workerData } from "node:worker_threads";',
    'import { basename, dirname } from "node:path";',
    'if (process.env.ROUNDTRIP_FIXTURE_MODE === "failed-analysis" && basename(dirname(workerData.input)) === "harvest") {',
    '  parentPort.postMessage({ ok: false, error: "fixture analysis unavailable" });',
    '} else parentPort.postMessage({ ok: true, computeMs: 1, result: { code: "#![no_std]\\npub fn generated() {}\\n", lines: 2, diagnostics: [] } });',
  ].join("\n"));
  writeFileSync(join(bin, "rustc"), "#!/bin/sh\necho rust-fixture\n", { mode: 0o755 });
  writeFileSync(join(bin, "stellar"), '#!/bin/sh\nif [ "$1" = "--version" ]; then echo stellar-fixture; else echo "[]"; fi\n', { mode: 0o755 });
  writeFileSync(join(bin, "cargo"), [
    "#!/usr/bin/env node",
    'const fs = require("node:fs");',
    'const { dirname, join } = require("node:path");',
    'const [action, ...args] = process.argv.slice(2);',
    'if (action === "--version") { console.log("cargo fixture"); process.exit(0); }',
    'const manifest = args[args.indexOf("--manifest-path") + 1];',
    'const folder = dirname(manifest);',
    'const name = /^name = "([^"]+)"/m.exec(fs.readFileSync(manifest, "utf8"))[1];',
    'if (action === "metadata") {',
    '  const dep = name => ({ name, req: "^25.1.0" });',
    '  const pkg = (name, dependencies) => ({ name, version: "25.1.0", dependencies });',
    '  console.log(JSON.stringify({ packages: [pkg("soroban-sdk", [dep("soroban-sdk-macros")]), pkg("soroban-sdk-macros", [dep("soroban-spec-rust"), dep("soroban-spec")])] }));',
    '} else if (action === "update") {',
    '  fs.writeFileSync(join(folder, "Cargo.lock"), \'name = "\' + name + \'"\\n\');',
    '} else if (action === "build") {',
    '  const artifact = join(folder, "reported.wasm");',
    '  const generated = name.startsWith("generated_");',
    '  const mode = process.env.ROUNDTRIP_FIXTURE_MODE;',
    '  if ((mode === "failed-build" && name.startsWith("generated_harvest_")) || (mode === "failed-control" && !generated)) {',
    '    console.error("fixture compiler exited without an artifact");',
    '    process.exit(101);',
    '  }',
    '  if (mode === "later-write" && name.startsWith("generated_swap_if_")) {',
    '    const earlier = join(dirname(dirname(folder)), "harvest/sdk-25.1.0/rebuilt.wasm");',
    '    fs.appendFileSync(earlier, Buffer.from("00020141", "hex"));',
    '  }',
    '  if (generated && mode === "changed-source") fs.appendFileSync(join(folder, "src/lib.rs"), "// compiler changed source\\n");',
    '  const invalid = generated ? mode === "invalid-generated" : mode === "invalid-control";',
    `  const wasm = ${JSON.stringify(minimalWasm)} + (generated && ["different-wasm", "publish-failure"].includes(mode) ? "00020141" : "");`,
    '  fs.writeFileSync(artifact, invalid ? Buffer.from("invalid WASM") : Buffer.from(wasm, "hex"));',
    '  console.log(JSON.stringify({ reason: "compiler-artifact", manifest_path: manifest, target: { name, kind: ["cdylib"] }, filenames: [artifact] }));',
    '} else throw Error("Unexpected Cargo action");',
  ].join("\n"), { mode: 0o755 });

  const rejectPublication = join(root, "reject-publication.mjs");
  writeFileSync(rejectPublication, [
    'import fs from "node:fs";',
    'import { syncBuiltinESMExports } from "node:module";',
    'import { join } from "node:path";',
    'const rename = fs.renameSync;',
    'let reject = true;',
    'fs.renameSync = (from, to) => {',
    '  if (reject && to.endsWith(join("output", "results.json"))) {',
    '    reject = false;',
    '    throw Error("receipt replacement failed");',
    '  }',
    '  return rename(from, to);',
    '};',
    'syncBuiltinESMExports();',
  ].join("\n"));

  const offlineProvider = join(root, "live-fixture.mjs");
  const providerRecords = Object.fromEntries(samples.map(([label, id]) =>
    [id, JSON.parse(readFileSync(join(output, label, "orion-code.json"), "utf8"))]));
  writeFileSync(offlineProvider, [
    `const records = ${JSON.stringify(providerRecords)};`,
    'globalThis.fetch = async url => {',
    '  const id = new URL(url).pathname.split("/")[2];',
    '  if (!records[id]) throw Error("Unexpected provider request");',
    '  return Response.json(records[id]);',
    '};',
  ].join("\n"));

  const run = (mode: string) =>
    spawnSync(process.execPath, [
      ...(mode === "publish-failure" ? ["--import", rejectPublication] : []),
      ...(mode === "fresh-capture" ? ["--import", offlineProvider] : []),
      join(scripts, "verify-contract-roundtrip.mjs"),
      ...(mode === "fresh-capture" ? [] : ["--offline", "--output", output]),
    ], {
      encoding: "utf8",
      env: { ...process.env, PATH: [bin, process.env.PATH].join(delimiter), ROUNDTRIP_FIXTURE_MODE: mode },
    });
  const readReport = () => JSON.parse(readFileSync(join(output, "results.json"), "utf8"));
  return { run, output, readReport, defaultOutput: join(root, "docs/decompilation-roundtrip") };
}

const posix = { skip: process.platform === "win32" && "The build fixtures are POSIX executables." };
for (const [mode, recompiled, exact, exit] of [
  ["healthy", 6, 6, 0],
  ["different-wasm", 6, 0, 1],
  ["changed-source", 0, 0, 1],
  ["invalid-generated", 0, 0, 1],
  ["invalid-control", 0, 0, 1],
] as const) {
  test(`offline contract roundtrip reports ${mode} build evidence accurately`, posix, t => {
    const { run, readReport } = fixture(t);
    const result = run(mode);
    const report = readReport();
    assert.equal(typeof report.finishedAt, "string", result.stderr);
    assert.equal(report.summary.contractsRecompiled, recompiled);
    assert.equal(report.summary.exactMatches, exact);
    assert.equal(result.status, exit, result.stdout + result.stderr);
    assert.equal(report.controls[0].validWasm, mode !== "invalid-control");
    for (const { builds: [build] } of report.samples) {
      assert.equal(build.exitCode, 0);
      assert.equal(build.sourceUntouched, mode !== "changed-source");
      assert.equal(build.validWasm, mode !== "invalid-generated");
      assert.equal(build.controlPassed, mode !== "invalid-control");
      assert.equal(build.exactHashMatch, build.sourceUntouched && build.validWasm ? mode !== "different-wasm" : null);
    }
  });
}

test("offline contract roundtrip refuses later changes to an earlier verified WASM", posix, t => {
  const { run, output, readReport } = fixture(t);
  const first = run("healthy");
  assert.equal(first.status, 0, first.stderr);
  const files = ["harvest/sdk-25.1.0/rebuilt.wasm", "harvest/orion-code.json", "results.json"];
  const previous = files.map(file => readFileSync(join(output, file)));
  const digest = readReport().samples[0].builds[0].sha256;

  const retry = run("later-write");
  const rebuilt = readFileSync(join(output, files[0]));
  assert.ok(WebAssembly.validate(rebuilt));
  assert.equal(createHash("sha256").update(rebuilt).digest("hex"), digest);
  assert.deepEqual(files.map(file => readFileSync(join(output, file))), previous);
  assert.equal(retry.status, 1, retry.stdout + retry.stderr);
  assert.match(retry.stderr, /Contract roundtrip evidence changed:.*harvest.*rebuilt\.wasm/);
  const diagnostic = retry.stderr.match(/^Contract roundtrip diagnostics: (.+)$/m)?.[1];
  assert.ok(diagnostic);
  assert.notDeepEqual(readFileSync(join(diagnostic, files[0])), previous[0]);
});

test("offline contract roundtrip restores existing evidence if receipt publication fails", posix, t => {
  const { run, output, readReport } = fixture(t);
  assert.equal(run("healthy").status, 0);
  const files = ["results.json", "harvest/original.wasm", "harvest/sdk-25.1.0/rebuilt.wasm", "harvest/orion-code.json"];
  const previous = files.map(file => readFileSync(join(output, file)));
  const input = join(output, files[3]);
  const originalInode = statSync(input, { bigint: true }).ino;
  const notes = join(output, "harvest/notes.txt");
  writeFileSync(notes, "Independent research notes\n");
  const failure = run("publish-failure");
  assert.equal(failure.status, 1, failure.stdout + failure.stderr);
  assert.match(failure.stderr, /receipt replacement failed/);
  assert.deepEqual(files.map(file => readFileSync(join(output, file))), previous);
  const retry = run("different-wasm");
  assert.equal(retry.status, 1, retry.stdout + retry.stderr);
  assert.equal(readReport().summary.exactMatches, 0);
  assert.notDeepEqual(readFileSync(join(output, files[2])), previous[2]);
  assert.deepEqual(readFileSync(input), previous[3]);
  assert.equal(statSync(input, { bigint: true }).ino, originalInode);
  assert.equal(readFileSync(notes, "utf8"), "Independent research notes\n");
  assert.equal(existsSync(join(output, ".contract-roundtrip-publish.lock")), false);
});

test("offline contract roundtrip leaves saved Orion records untouched when an output is locked", posix, t => {
  const { run, output } = fixture(t);
  const original = join(output, "harvest/orion-code.json");
  const bytes = readFileSync(original);
  mkdirSync(join(output, ".contract-roundtrip-publish.lock"));
  const locked = run("healthy");
  assert.equal(locked.status, 1, locked.stdout + locked.stderr);
  assert.match(locked.stderr, /Another contract roundtrip operation/);
  assert.deepEqual(readFileSync(original), bytes);
  assert.deepEqual(readdirSync(join(output, "harvest")), ["orion-code.json"]);
});

test("a fresh capture still publishes the default dated directory and Orion records", posix, t => {
  const { run, defaultOutput } = fixture(t);
  const result = run("fresh-capture");
  assert.equal(result.status, 0, result.stdout + result.stderr);
  const stamped = readdirSync(defaultOutput);
  assert.equal(stamped.length, 1);
  assert.match(stamped[0], /^\d{4}-\d\d-\d\dT/);
  const output = join(defaultOutput, stamped[0]);
  const report = JSON.parse(readFileSync(join(output, "results.json"), "utf8"));
  assert.equal(report.dataMode, "live Orion");
  assert.equal(report.summary.exactMatches, 6);
  for (const [label, id] of samples) {
    const record = JSON.parse(readFileSync(join(output, label, "orion-code.json"), "utf8"));
    assert.equal(record.contract_id, id);
    assert.equal(readFileSync(join(output, label, "original.wasm"), "hex"), minimalWasm);
  }
});

for (const target of ["harvest/meta.json", "results.json"]) {
  test(`offline contract roundtrip protects a saved record linked into ${target}`, posix, t => {
    const { run, output } = fixture(t);
    const source = join(output, "harvest/orion-code.json");
    const original = readFileSync(source);
    const aliased = join(output, target);
    writeFileSync(aliased, original);
    unlinkSync(source);
    symlinkSync(aliased, source);
    const priorInode = statSync(source, { bigint: true }).ino;

    const replay = run("healthy");
    assert.deepEqual(readFileSync(source), original);
    assert.equal(statSync(source, { bigint: true }).ino, priorInode);
    assert.equal(replay.status, 1, replay.stdout + replay.stderr);
    assert.match(replay.stderr, /output would replace a saved Orion record/i);
    assert.equal(existsSync(join(output, "harvest/original.wasm")), false);
  });
}

test("offline contract roundtrip can replace a separate hardlink to saved bytes", posix, t => {
  const { run, output, readReport } = fixture(t);
  const source = join(output, "harvest/orion-code.json");
  const original = readFileSync(source);
  linkSync(source, join(output, "harvest/meta.json"));
  const replay = run("healthy");
  assert.equal(replay.status, 0, replay.stdout + replay.stderr);
  assert.equal(readReport().summary.exactMatches, 6);
  assert.deepEqual(readFileSync(source), original);
  assert.deepEqual(JSON.parse(readFileSync(join(output, "harvest/meta.json"), "utf8")), []);
});

for (const [mode, missing] of [
  ["failed-build", "harvest/sdk-25.1.0/rebuilt.wasm"],
  ["failed-control", "controls/control_25_1_0/rebuilt.wasm"],
  ["failed-analysis", "harvest/analysis.json"],
] as const) {
  test(`offline contract roundtrip retains prior evidence when ${mode} has no replacement`, posix, t => {
    const { run, output, readReport } = fixture(t);
    const success = run("healthy");
    assert.equal(success.status, 0, success.stdout + success.stderr);
    assert.equal(readReport().summary.exactMatches, 6);
    const previousArtifact = readFileSync(join(output, missing));
    const receipt = join(output, "results.json");
    const previousReceipt = createHash("sha256").update(readFileSync(receipt)).digest("hex");

    const failure = run(mode);
    assert.equal(failure.status, 1, failure.stdout + failure.stderr);
    assert.deepEqual(readFileSync(join(output, missing)), previousArtifact);
    assert.equal(createHash("sha256").update(readFileSync(receipt)).digest("hex"), previousReceipt);
    const diagnostics = failure.stderr.match(/^Contract roundtrip diagnostics: (.+)$/m)?.[1];
    assert.ok(diagnostics);
    const report = JSON.parse(readFileSync(join(diagnostics, "results.json"), "utf8"));
    assert.ok(report.summary.exactMatches < 6);
    assert.equal(existsSync(join(diagnostics, missing)), false);
  });
}

test("offline contract roundtrip publishes diagnostics when no earlier rebuild would be left behind", posix, t => {
  const { run, output, readReport } = fixture(t);
  for (let attempt = 0; attempt < 2; attempt++) {
    const failure = run("failed-build");
    assert.equal(failure.status, 1, failure.stdout + failure.stderr);
    const report = readReport();
    assert.equal(report.summary.exactMatches, 5);
    assert.equal(report.samples[0].builds[0].exitCode, 101);
    assert.equal(existsSync(join(output, "harvest/sdk-25.1.0/rebuilt.wasm")), false);
    assert.match(readFileSync(join(output, "harvest/sdk-25.1.0/compile.log"), "utf8"), /fixture compiler exited/);
    assert.doesNotMatch(failure.stderr, /^Contract roundtrip diagnostics:/m);
  }
});
