import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join, relative } from "node:path";
import { test, type TestContext } from "node:test";

const names = ["choose", "roundtrip", "byte", "sequence", "reject", "owner", "flag"];
const original = "0061736d01000000";
const revised = original + "00020179";
const sha = (bytes: Buffer) => createHash("sha256").update(bytes).digest("hex");
const posixOnly = { skip: process.platform === "win32" && "This fixture uses POSIX executables." };

function fixture(t: TestContext) {
  const root = mkdtempSync(join(tmpdir(), "stellarchain-sdk-regressions-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const tools = join(root, "tools/stellar-wasm-lifter"), scripts = join(root, "scripts"), bin = join(root, "bin");
  mkdirSync(tools, { recursive: true });
  mkdirSync(scripts);
  mkdirSync(bin);
  writeFileSync(join(tools, "Cargo.toml"), "");
  for (const name of ["check-sdk-regressions.mjs", "native-lifter.mjs", "cargo-artifact.mjs", "decompiler-fixture-manifest.mjs", "sdk-roundtrip-output.mjs"])
    copyFileSync(new URL(`../scripts/${name}`, import.meta.url), join(scripts, name));
  const executable = (name: string, code: string) => writeFileSync(join(bin, name), `#!/usr/bin/env node\n${code}`, { mode: 0o755 });
  const common = `
    const {readFileSync, writeFileSync, mkdirSync} = require('node:fs');
    const {join, dirname} = require('node:path');
    const args = process.argv.slice(2), mode = process.env.STELLAR_TEST_SDK_BUILD_MODE;
  `;
  executable("cargo", common + `
    if (args[0] === 'test') {
      const bytes = Buffer.from(mode === 'healthy' ? '${original}' : '${revised}', 'hex');
      for (const name of ${JSON.stringify(names)}) {
        const folder = join(process.env.STELLAR_SDK_REGRESSION_FIXTURES, name);
        mkdirSync(folder, {recursive: true});
        writeFileSync(join(folder, 'original.wasm'), bytes);
      }
    } else if (args[0] === 'build') {
      console.log(JSON.stringify({reason:'compiler-artifact', manifest_path:args[args.indexOf('--manifest-path') + 1],
        target:{name:'stellar-wasm-lifter', kind:['bin']}, executable: ${JSON.stringify(join(bin, "lifter"))}}));
    } else process.exit(2);
  `);
  executable("lifter", common + `
    if (args[0] !== '--sdk-report') process.exit(2);
    const hash = require('node:crypto').createHash('sha256').update(readFileSync(args[1])).digest('hex');
    writeFileSync(args[2], JSON.stringify({complete: true, code: '// Generated for ' + hash + '\\n'}));
  `);
  executable("stellar", common + `
    const manifest = args[args.indexOf('--manifest-path') + 1], folder = dirname(manifest);
    const crate = /^name="([^"]+)"/m.exec(readFileSync(manifest, 'utf8'))[1];
    const out = join(args[args.indexOf('--out-dir') + 1], crate + '.wasm');
    mkdirSync(dirname(out), {recursive: true});
    writeFileSync(out, Buffer.from('${original}', 'hex'));
    if (crate === 'sdk_regression_choose' && mode === 'input')
      writeFileSync(join(folder, 'original.wasm'), Buffer.from('${original}', 'hex'));
    if (crate === 'sdk_regression_flag' && mode === 'source')
      writeFileSync(join(dirname(folder), 'choose/src/lib.rs'), '// Replaced after its build\\n');
    if (crate === 'sdk_regression_flag' && mode === 'compiler') {
      console.error('fixture late compiler failure');
      process.exit(1);
    }
  `);
  const output = join(root, "evidence");
  const run = (mode = "healthy") => spawnSync(process.execPath, [join(scripts, "check-sdk-regressions.mjs"), "--output", output], {
    cwd: root, encoding: "utf8",
    env: { ...process.env, PATH: [bin, process.env.PATH].join(delimiter), STELLAR_TEST_SDK_BUILD_MODE: mode },
  });
  return { output, run };
}

function publishedEvidence(output: string) {
  return readdirSync(output, { recursive: true, withFileTypes: true })
    .filter(entry => entry.isFile())
    .map(entry => {
      const path = join(entry.parentPath, entry.name);
      return [relative(output, path), sha(readFileSync(path))];
    }).sort();
}

test("SDK regression builds retain the original, generated source and rebuilt file in the existing receipt shape", posixOnly, t => {
  const { output, run } = fixture(t);
  const healthy = run();
  assert.equal(healthy.status, 0, healthy.stderr);
  const { results, note } = JSON.parse(readFileSync(join(output, "results.json"), "utf8"));
  assert.match(note, /Compilation only/);
  assert.deepEqual(results.map((row: { name: string }) => row.name), names);
  const choose = join(output, "choose");
  const inputSha256 = sha(readFileSync(join(choose, "original.wasm")));
  assert.equal(readFileSync(join(choose, "src/lib.rs"), "utf8"), `// Generated for ${inputSha256}\n`);
  assert.deepEqual(results[0], {
    name: "choose", inputSha256, sourceSha256: sha(readFileSync(join(choose, "src/lib.rs"))),
    rebuiltSha256: sha(readFileSync(join(choose, "rebuilt.wasm"))), unchangedSource: true,
  });
});

for (const [mode, expected] of [
  ["input", /Original changed: choose/],
  ["source", /Source changed: choose/],
  ["compiler", /fixture late compiler failure/],
] as const) {
  test(`SDK regression builds preserve all prior evidence when the ${mode} fails`, posixOnly, t => {
    const { output, run } = fixture(t);
    assert.equal(run().status, 0);
    const before = publishedEvidence(output);
    const failed = run(mode);
    assert.equal(failed.status, 1, failed.stderr);
    assert.match(failed.stderr, expected);
    assert.deepEqual(publishedEvidence(output), before);
  });
}
