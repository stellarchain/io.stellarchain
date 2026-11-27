import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  renameSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, dirname, join } from "node:path";
import { test, type TestContext } from "node:test";
import { fileURLToPath } from "node:url";

const repository = fileURLToPath(new URL("../", import.meta.url));
const published = join(repository, "public/decompiler");
const manifest = JSON.parse(readFileSync(join(published, "manifest.json"), "utf8"));

function fixture(t: TestContext) {
  const root = mkdtempSync(join(tmpdir(), "stellarchain-decompiler-build-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const inputs = [
    "tools/soroban-auditor/.cargo/config.toml",
    "tools/soroban-auditor/Cargo.toml",
    "tools/soroban-auditor/Cargo.lock",
    "tools/soroban-auditor/LICENSE",
    "tools/soroban-auditor/src",
    "tools/stellar-wasm-lifter/Cargo.toml",
    "tools/stellar-wasm-lifter/Cargo.lock",
    "tools/stellar-wasm-lifter/src",
    "tools/wasm2rs/Cargo.toml",
    "tools/wasm2rs/src",
  ];
  mkdirSync(join(root, "scripts"));
  copyFileSync(join(repository, "scripts/build-decompiler.mjs"), join(root, "scripts/build-decompiler.mjs"));
  for (const input of inputs) {
    mkdirSync(dirname(join(root, input)), { recursive: true });
    symlinkSync(join(repository, input), join(root, input));
  }
  const dir = join(root, "public/decompiler");
  mkdirSync(dir, { recursive: true });
  for (const file of ["manifest.json", "LICENSE.txt", "THIRD-PARTY-NOTICES.txt", manifest.file]) {
    copyFileSync(join(published, file), join(dir, file));
  }
  const run = (...args: string[]) => spawnSync(process.execPath, ["scripts/build-decompiler.mjs", ...args], {
    cwd: root,
    encoding: "utf8",
    env: { ...process.env, PATH: [join(root, "bin"), process.env.PATH].join(delimiter) },
  });
  return { root, dir, run };
}

test("the artifact check requires the content-addressed filename", (t) => {
  const { dir, run } = fixture(t);
  const baseline = run("--check");
  assert.equal(baseline.status, 0, baseline.stderr);
  const file = "engine-preview.wasm";
  copyFileSync(join(dir, manifest.file), join(dir, file));
  writeFileSync(join(dir, "manifest.json"), JSON.stringify({ ...manifest, file }));
  assert.equal(run("--check").status, 1, "The browser worker rejects this engine filename");
});

test("the artifact check rejects WebAssembly that lacks the decompiler interface", (t) => {
  const { dir, run } = fixture(t);
  const moduleHeader = Buffer.from([0, 97, 115, 109, 1, 0, 0, 0]);
  assert.equal(WebAssembly.validate(moduleHeader), true);
  const sha256 = createHash("sha256").update(moduleHeader).digest("hex");
  const file = `engine-${sha256.slice(0, 16)}.wasm`;
  writeFileSync(join(dir, file), moduleHeader);
  writeFileSync(join(dir, "manifest.json"), JSON.stringify({
    ...manifest, file, sha256, bytes: moduleHeader.length,
  }));
  assert.equal(run("--check").status, 1, "A valid empty module cannot run the decompiler");
});

test("the artifact check requires license notices", (t) => {
  const { dir, run } = fixture(t);
  rmSync(join(dir, "THIRD-PARTY-NOTICES.txt"));
  assert.equal(run("--check").status, 1);
});

test("license collection failure preserves the artifact set and a retry honors Cargo's target path", (t) => {
  const { root, dir, run } = fixture(t);
  const files = readdirSync(dir);
  const previous = readFileSync(join(dir, "manifest.json"), "utf8");
  const defaultTarget = join(root, "tools/soroban-auditor/target");
  const target = join(defaultTarget, "wasm32-unknown-unknown/release/soroban_auditor.wasm");
  mkdirSync(dirname(target), { recursive: true });
  // The custom section changes only the file digest.
  writeFileSync(target, Buffer.concat([readFileSync(join(dir, manifest.file)), Buffer.from([0, 2, 1, 120])]));
  const bin = join(root, "bin");
  mkdirSync(bin);
  writeFileSync(join(bin, "cargo"), [
    "#!/bin/sh",
    'case "$1" in +*) shift ;; esac',
    'if [ "$1" = build ]; then exit 0; fi',
    'cat "$(dirname "$0")/metadata.json"',
  ].join("\n"), { mode: 0o755 });
  const failed = run();
  assert.equal(failed.status, 1);
  assert.match(failed.stderr, /collect dependency license notices/);
  assert.equal(readFileSync(join(dir, "manifest.json"), "utf8"), previous);
  assert.deepEqual(readdirSync(dir), files);

  const relocatedTarget = join(root, "custom-target");
  renameSync(defaultTarget, relocatedTarget);
  writeFileSync(join(bin, "metadata.json"), JSON.stringify({
    target_directory: relocatedTarget,
    packages: [{
      name: "soroban-auditor", version: "2.5.1", license: "MIT",
      manifest_path: join(root, "tools/soroban-auditor/Cargo.toml"),
    }],
  }));
  const retried = run();
  assert.equal(retried.status, 0, retried.stderr);
  assert.notEqual(readFileSync(join(dir, "manifest.json"), "utf8"), previous);
  for (const file of files) assert.ok(readdirSync(dir).includes(file), file);
  assert.equal(run("--check").status, 0);
});
