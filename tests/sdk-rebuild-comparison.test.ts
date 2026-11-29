import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const first = { hash: "1".repeat(64), addresses: ["contract-one"], decompilation: { sdk: { functions: [] } }, sdkBuild: { exitCode: 0 } };
const second = { ...first, hash: "2".repeat(64), addresses: ["contract-two"] };
const skipped = { ...second, sdkBuild: { exitCode: 1 } };
const wasm = Buffer.from("0061736d01000000", "hex");

function writeCorpus(root: string, label: string, programs: (typeof first)[]) {
  const directory = join(root, label);
  const corpus = join(directory, "top100");
  mkdirSync(corpus, { recursive: true });
  writeFileSync(join(corpus, "results.json"), JSON.stringify({ programs }));
  for (const program of programs) {
    const folder = join(corpus, "programs", program.hash);
    mkdirSync(join(folder, "instructions/src"), { recursive: true });
    writeFileSync(join(folder, "instructions/src/lib.rs"), "// unchanged instructions\n");
    if (program.sdkBuild.exitCode !== 0) continue;
    mkdirSync(join(folder, "sdk/src"), { recursive: true });
    writeFileSync(join(folder, "sdk/src/lib.rs"), "// unchanged SDK source\n");
    writeFileSync(join(folder, "original.wasm"), wasm);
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
    const none = writeCorpus(root, "no-sdk", [{ ...first, sdkBuild: { exitCode: 1 } }, skipped]);
    const run = (output: string, baseline: string) => spawnSync(process.execPath,
      [cli, "--output", output, "--previous", baseline], { encoding: "utf8" });

    for (const [label, programs, baseline, error] of [
      ["empty", [], previous, /must contain programs/],
      ["subset", [first], previous, /Corpus identity changed/],
      ["duplicate", [first, first], previous, /duplicate program hash/],
      ["lost-sdk-build", [first, skipped], previous, /SDK build coverage changed/],
      ["no-sdk-evidence", [{ ...first, sdkBuild: { exitCode: 1 } }, skipped], none, /No comparable SDK rebuilds/],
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
    assert.equal(JSON.parse(readFileSync(join(reordered, report), "utf8")).summary[count], 1);
  });
}
