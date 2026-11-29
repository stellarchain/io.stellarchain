import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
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
  for (const file of ["scripts/verify-contract-roundtrip.mjs", "scripts/cargo-artifact.mjs", "src/lib/orion-origin.mjs"])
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
    'import { parentPort } from "node:worker_threads";',
    'parentPort.postMessage({ ok: true, computeMs: 1, result: { code: "#![no_std]\\npub fn generated() {}\\n", lines: 2, diagnostics: [] } });',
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
    '  if (generated && mode === "changed-source") fs.appendFileSync(join(folder, "src/lib.rs"), "// compiler changed source\\n");',
    '  const invalid = generated ? mode === "invalid-generated" : mode === "invalid-control";',
    `  const wasm = ${JSON.stringify(minimalWasm)} + (generated && mode === "different-wasm" ? "00020141" : "");`,
    '  fs.writeFileSync(artifact, invalid ? Buffer.from("invalid WASM") : Buffer.from(wasm, "hex"));',
    '  console.log(JSON.stringify({ reason: "compiler-artifact", manifest_path: manifest, target: { name, kind: ["cdylib"] }, filenames: [artifact] }));',
    '} else throw Error("Unexpected Cargo action");',
  ].join("\n"), { mode: 0o755 });

  return (mode: string) => {
    const result = spawnSync(process.execPath, [join(scripts, "verify-contract-roundtrip.mjs"), "--offline", "--output", output], {
      encoding: "utf8",
      env: { ...process.env, PATH: [bin, process.env.PATH].join(delimiter), ROUNDTRIP_FIXTURE_MODE: mode },
    });
    const report = JSON.parse(readFileSync(join(output, "results.json"), "utf8"));
    assert.equal(report.finishedAt.length > 0, true, result.stderr);
    return { result, report };
  };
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
    const { result, report } = fixture(t)(mode);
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
