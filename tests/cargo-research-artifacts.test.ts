import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { test, type TestContext } from "node:test";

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
  for (const file of ["build-lifter-fixtures.mjs", "lifter-build-options.mjs", "cargo-artifact.mjs"])
    copyFileSync(new URL(`../scripts/${file}`, import.meta.url), join(scripts, file));
  // This fixture checks which compiler output reaches the core check's public path.
  writeFileSync(join(scripts, "verify-lifter-core.mjs"), [
    'import { readFileSync } from "node:fs";',
    'import { join } from "node:path";',
    'readFileSync(join(process.argv[2], "core_ops_fixture.wasm"));',
  ].join("\n"));
  writeFileSync(join(bin, "cargo"), [
    "#!/usr/bin/env node",
    'const fs = require("node:fs");',
    'const path = require("node:path");',
    'const args = process.argv.slice(2);',
    'const wasm = Buffer.from(' + JSON.stringify(wasm) + ', "hex");',
    'const targetName = folder => path.basename(folder).replaceAll("-", "_") + "_fixture";',
    'if (args[0] === "run") {',
    '  const folder = args[args.indexOf("--") + 1];',
    '  const name = process.env.CARGO_TEST_RENAME === "1" && path.basename(folder) === "reserved-export"',
    '    ? "renamed_fixture" : targetName(folder);',
    '  fs.mkdirSync(path.join(folder,"src"), { recursive: true });',
    '  fs.writeFileSync(path.join(folder,"src/lib.rs"), "const SOURCE: bool = true;");',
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
    '  fs.writeFileSync(current, Buffer.from(' + JSON.stringify(reported) + ', "hex"));',
    '  console.error("compiler diagnostic");',
    '  console.log(JSON.stringify({reason:"compiler-artifact",manifest_path:manifest,target:{name,kind:["cdylib"]},filenames:[current],fresh:true}));',
    '  console.log(JSON.stringify({reason:"build-finished",success:true}));',
    '} else process.exit(2);',
  ].join("\n"), { mode: 0o755 });
  const output = join(root, "output");
  const run = (rename: boolean) => spawnSync(process.execPath, [join(scripts, "build-lifter-fixtures.mjs"), output], {
    cwd: root,
    encoding: "utf8",
    env: { ...process.env, PATH: [bin, process.env.PATH].join(delimiter), CARGO_TEST_RENAME: rename ? "1" : "0" },
  });
  return { output, run };
}

const posixOnly = { skip: process.platform === "win32" && "This fixture uses POSIX executables." };

test("research fixtures copy the reported WASM into the documented fixture names", posixOnly, t => {
  const { output, run } = fixture(t);
  const result = run(false);
  assert.equal(result.status, 0, result.stderr);
  const directory = join(output, "core-ops");
  assert.equal(readFileSync(join(directory, "core_ops_fixture.wasm"), "hex"), reported);
  const log = readFileSync(join(directory, "build.log"), "utf8");
  assert.match(log, /compiler diagnostic/);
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
