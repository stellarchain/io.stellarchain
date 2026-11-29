import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const wasm = Buffer.from("0061736d01000000", "hex");
const alternateWasm = Buffer.concat([wasm, Buffer.from([0, 2, 1, 90])]);
const instructions = "// unchanged instructions\n";
const source = "// unchanged SDK source\n";
const digest = (bytes: string | Buffer) => createHash("sha256").update(bytes).digest("hex");
const first = {
  hash: digest(wasm), addresses: ["contract-one"],
  decompilation: { instructions: { sourceSha256: digest(instructions) }, sdk: { functions: [], sourceSha256: digest(source) } },
  sdkBuild: { exitCode: 0, sourceUntouched: true, validWasm: true, sourceSha256: digest(source), rebuiltSha256: digest(wasm) },
};
const second = { ...first, hash: digest(alternateWasm), addresses: ["contract-two"] };
const skipped = { ...second, sdkBuild: { ...second.sdkBuild, exitCode: 1 } };

function writeCorpus(root: string, label: string, programs: (typeof first)[]) {
  const directory = join(root, label);
  const corpus = join(directory, "top100");
  mkdirSync(corpus, { recursive: true });
  writeFileSync(join(corpus, "results.json"), JSON.stringify({ programs }));
  for (const program of programs) {
    const folder = join(corpus, "programs", program.hash);
    mkdirSync(join(folder, "instructions/src"), { recursive: true });
    writeFileSync(join(folder, "instructions/src/lib.rs"), instructions);
    writeFileSync(join(folder, "original.wasm"), program.hash === first.hash ? wasm : alternateWasm);
    if (program.sdkBuild.exitCode !== 0) continue;
    mkdirSync(join(folder, "sdk/src"), { recursive: true });
    writeFileSync(join(folder, "sdk/src/lib.rs"), source);
    writeFileSync(join(folder, "sdk/rebuilt.wasm"), wasm);
  }
  return directory;
}

for (const [script, report, count] of [
  ["check-sdk-authorization.mjs", "authorization-comparison.json", "sdkProjects"],
  ["check-sdk-error-names.mjs", "error-name-comparison.json", "sdkBuilds"],
]) {
  test(`${script} rejects incomplete or contradictory frozen comparisons`, t => {
    const root = mkdtempSync(join(tmpdir(), "stellarchain-frozen-comparison-"));
    t.after(() => rmSync(root, { recursive: true, force: true }));
    const cli = fileURLToPath(new URL(`../scripts/${script}`, import.meta.url));
    const previous = writeCorpus(root, "previous", [first, second]);
    const partial = writeCorpus(root, "partial", [first, skipped]);
    const noBuild = { ...first, sdkBuild: { ...first.sdkBuild, exitCode: 1 } };
    const none = writeCorpus(root, "no-sdk", [noBuild, skipped]);
    const run = (output: string, baseline: string) => spawnSync(process.execPath,
      [cli, "--output", output, "--previous", baseline], { encoding: "utf8" });

    for (const [label, programs, baseline, error] of [
      ["empty", [], previous, /must contain programs/],
      ["subset", [first], previous, /Corpus identity changed/],
      ["duplicate", [first, first], previous, /duplicate program hash/],
      ["lost-sdk-build", [first, skipped], previous, /SDK build coverage changed/],
      ["no-sdk-evidence", [noBuild, skipped], none, /No comparable SDK rebuilds/],
    ] as const) {
      const output = writeCorpus(root, label, [...programs]);
      const result = run(output, baseline);
      assert.equal(result.status, 1, `${label}: ${result.stdout}`);
      assert.match(result.stderr, error);
      assert.throws(() => readFileSync(join(output, report)), { code: "ENOENT" });
    }

    const reordered = writeCorpus(root, "reordered", [skipped, first]);
    const result = run(reordered, partial);
    assert.equal(result.status, 0, result.stderr);
    const receipt = join(reordered, report);
    const recorded = readFileSync(receipt, "utf8");
    assert.equal(JSON.parse(recorded).summary[count], 1);

    rmSync(join(partial, "top100/programs", skipped.hash, "original.wasm"));
    const missing = run(reordered, partial);
    assert.equal(missing.status, 1, missing.stdout);
    assert.match(missing.stderr, /original\.wasm/);
    assert.equal(readFileSync(receipt, "utf8"), recorded);
  });

  test(`${script} verifies artifact bytes against each successful rebuild receipt`, t => {
    const root = mkdtempSync(join(tmpdir(), "stellarchain-frozen-artifact-"));
    t.after(() => rmSync(root, { recursive: true, force: true }));
    const cli = fileURLToPath(new URL(`../scripts/${script}`, import.meta.url));
    const output = writeCorpus(root, "current", [first]);
    const prior = writeCorpus(root, "prior", [first]);
    const run = () => spawnSync(process.execPath, [cli, "--output", output, "--previous", prior], { encoding: "utf8" });
    const receipt = join(output, report);
    const folder = (directory: string) => join(directory, "top100/programs", first.hash);
    const baseline = run();
    assert.equal(baseline.status, 0, baseline.stderr);
    const kept = readFileSync(receipt, "utf8");

    for (const directory of [output, prior]) {
      const path = join(directory, "top100/results.json");
      const recorded = readFileSync(path, "utf8");
      const rejected = JSON.parse(recorded);
      rejected.programs[0].originalError = "Archived original WASM digest changed";
      writeFileSync(path, JSON.stringify(rejected));
      const result = run();
      assert.equal(result.status, 1, result.stdout);
      assert.match(result.stderr, /Frozen corpus original WASM failed validation/);
      assert.equal(readFileSync(receipt, "utf8"), kept);
      writeFileSync(path, recorded);
    }

    for (const [directory, path, changed] of [
      [prior, "original.wasm", alternateWasm],
      [output, "original.wasm", alternateWasm],
      [output, "sdk/rebuilt.wasm", alternateWasm],
      [prior, "sdk/src/lib.rs", "// stale SDK source\n"],
      [output, "instructions/src/lib.rs", "// stale instruction source\n"],
    ] as const) {
      const file = join(folder(directory), path);
      const before = readFileSync(file);
      writeFileSync(file, changed);
      const result = run();
      assert.equal(result.status, 1, result.stdout);
      assert.match(result.stderr, /Frozen corpus digest mismatch/);
      assert.equal(readFileSync(receipt, "utf8"), kept);
      writeFileSync(file, before);
    }

    const invalid = Buffer.from("not WebAssembly");
    for (const directory of [output, prior]) {
      const report = join(directory, "top100/results.json");
      const parsed = JSON.parse(readFileSync(report, "utf8"));
      parsed.programs[0].sdkBuild.rebuiltSha256 = digest(invalid);
      writeFileSync(report, JSON.stringify(parsed));
      writeFileSync(join(folder(directory), "sdk/rebuilt.wasm"), invalid);
    }
    const result = run();
    assert.equal(result.status, 1, result.stdout);
    assert.match(result.stderr, /Invalid frozen corpus SDK rebuild WASM/);
    assert.equal(readFileSync(receipt, "utf8"), kept);
  });
}
