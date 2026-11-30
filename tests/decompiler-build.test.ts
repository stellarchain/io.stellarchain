import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, dirname, join } from "node:path";
import { test, type TestContext } from "node:test";
import { fileURLToPath } from "node:url";
import { runEngineViews } from "../public/decompiler/runtime.mjs";

const repository = fileURLToPath(new URL("../", import.meta.url));
const published = join(repository, "public/decompiler");
const manifest = JSON.parse(readFileSync(join(published, "manifest.json"), "utf8"));
const inventoryFile = "retained-engines.json";

function retainedInventory(dir: string, engines: string[]) {
  writeFileSync(join(dir, inventoryFile), JSON.stringify({ formatVersion: 1, engines: engines.toSorted() }));
}

function retainFixtureEngine(dir: string) {
  const bytes = Buffer.concat([readFileSync(join(dir, manifest.file)), Buffer.from([0, 2, 1, 120])]);
  const digest = createHash("sha256").update(bytes).digest("hex");
  const file = `engine-${digest.slice(0, 16)}.wasm`;
  writeFileSync(join(dir, file), bytes);
  retainedInventory(dir, [digest]);
  return { file, digest };
}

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
  retainedInventory(dir, []);
  const runWithNodeArgs = (nodeArgs: string[], args: string[] = []) => spawnSync(process.execPath, [...nodeArgs, "scripts/build-decompiler.mjs", ...args], {
    cwd: root,
    encoding: "utf8",
    env: { ...process.env, PATH: [join(root, "bin"), process.env.PATH].join(delimiter) },
  });
  const run = (...args: string[]) => runWithNodeArgs([], args);
  return { root, dir, run, runWithNodeArgs };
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

test("the artifact check requires the exact upstream license bytes", (t) => {
  const { dir, run } = fixture(t);
  const valid = run("--check");
  assert.equal(valid.status, 0, valid.stderr);

  const license = join(dir, "LICENSE.txt");
  writeFileSync(license, Buffer.concat([readFileSync(license), Buffer.from("\n")]));
  const before = publishedFiles(dir);
  const result = run("--check");
  assert.equal(result.status, 1, result.stdout);
  assert.match(result.stderr, /Decompiler LICENSE\.txt differs from the source license/);
  assert.deepEqual(publishedFiles(dir), before);
});

test("the artifact check verifies the published third-party notice digest", (t) => {
  const { dir, run } = fixture(t);
  const valid = run("--check");
  assert.equal(valid.status, 0, valid.stderr);
  const file = join(dir, "THIRD-PARTY-NOTICES.txt");
  writeFileSync(file, Buffer.concat([readFileSync(file), Buffer.from("\n")]));
  const before = publishedFiles(dir);
  const rejected = run("--check");
  assert.equal(rejected.status, 1, rejected.stdout);
  assert.match(rejected.stderr, /Decompiler third-party notice digest mismatch/);
  assert.deepEqual(publishedFiles(dir), before);
  const { thirdPartyNoticesSha256: digest, ...withoutDigest } = manifest;
  assert.equal(typeof digest, "string");
  writeFileSync(join(dir, "manifest.json"), JSON.stringify(withoutDigest));
  assert.match(run("--check").stderr, /Decompiler third-party notice digest mismatch/);
});

test("the artifact check verifies the bytes of retained engines without rewriting them", (t) => {
  const { dir, run } = fixture(t);
  const active = readFileSync(join(dir, manifest.file));
  const { file } = retainFixtureEngine(dir);
  const baseline = run("--check");
  assert.equal(baseline.status, 0, baseline.stderr);

  // Keep a valid engine at the old URL, but give it the wrong content digest.
  writeFileSync(join(dir, file), active);
  const before = publishedFiles(dir);
  const result = run("--check");
  assert.equal(result.status, 1, result.stdout);
  assert.ok(result.stderr.includes(`Retained decompiler engine digest mismatch: ${file}`));
  assert.deepEqual(publishedFiles(dir), before);
});

test("the artifact check refuses a release that lost a listed retained engine", t => {
  const { dir, run } = fixture(t);
  const { file } = retainFixtureEngine(dir);
  const baseline = run("--check");
  assert.equal(baseline.status, 0, baseline.stderr);
  rmSync(join(dir, file));

  const before = publishedFiles(dir);
  const result = run("--check");
  assert.equal(result.status, 1, result.stdout);
  assert.ok(result.stderr.includes(`Missing retained decompiler engine: ${file}`));
  assert.deepEqual(publishedFiles(dir), before);
});

test("the artifact check requires the full retained digest and an exact inventory", t => {
  const { dir, run } = fixture(t);
  const { file, digest } = retainFixtureEngine(dir);
  const differentDigest = digest.slice(0, -1) + (digest.endsWith("0") ? "1" : "0");
  retainedInventory(dir, [differentDigest]);
  const wrong = run("--check");
  assert.equal(wrong.status, 1, wrong.stdout);
  assert.ok(wrong.stderr.includes(`Retained decompiler engine digest mismatch: ${file}`));

  retainedInventory(dir, []);
  const unlisted = run("--check");
  assert.equal(unlisted.status, 1, unlisted.stdout);
  assert.ok(unlisted.stderr.includes(`Unlisted decompiler engine: ${file}`));

  retainedInventory(dir, [digest, digest]);
  assert.match(run("--check").stderr, /Invalid retained decompiler inventory/);
  rmSync(join(dir, inventoryFile));
  assert.match(run("--check").stderr, /Missing retained decompiler inventory/);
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

function replaceHostImport(original: Buffer) {
  const bytes = Buffer.from(original);
  const baseline = new WebAssembly.Module(bytes);
  const callback = Buffer.from("report_progress");
  const replacement = Buffer.from("fixture_missing");
  const offset = bytes.indexOf(callback);
  assert.ok(offset >= 0);
  assert.equal(callback.length, replacement.length);
  replacement.copy(bytes, offset);
  const altered = new WebAssembly.Module(bytes);
  assert.deepEqual(WebAssembly.Module.exports(altered), WebAssembly.Module.exports(baseline));
  assert.deepEqual(WebAssembly.Module.imports(altered), [{ module: "env", name: "fixture_missing", kind: "function" }]);
  return bytes;
}

function activateFixtureEngine(dir: string, bytes: Buffer) {
  const sha256 = createHash("sha256").update(bytes).digest("hex");
  const file = `engine-${sha256.slice(0, 16)}.wasm`;
  writeFileSync(join(dir, file), bytes);
  writeFileSync(join(dir, "manifest.json"), JSON.stringify({ ...manifest, file, sha256, bytes: bytes.length }));
  retainedInventory(dir, [manifest.sha256]);
  return sha256;
}

test("the active artifact check rejects a valid engine the shipped host cannot link", async t => {
  const { dir, run } = fixture(t);
  const bytes = replaceHostImport(readFileSync(join(dir, manifest.file)));
  const changed = activateFixtureEngine(dir, bytes);
  const input = readFileSync(join(repository, "tests/fixtures/stellar-examples/hello_world/original.wasm"));
  await assert.rejects(() => runEngineViews(bytes, input), WebAssembly.LinkError);
  const before = publishedFiles(dir);
  const result = run("--check");
  assert.equal(result.status, 1, result.stdout);
  assert.match(result.stderr, /Unsupported decompiler engine import: env\.fixture_missing \(function\)/);
  assert.deepEqual(publishedFiles(dir), before);

  // Older active URLs keep their content-addressed checks.
  writeFileSync(join(dir, "manifest.json"), JSON.stringify(manifest));
  retainedInventory(dir, [changed]);
  assert.equal(run("--check").status, 0);
});

test("the active artifact check keeps modules that need no host imports", async t => {
  const { dir, run } = fixture(t);
  // One page of memory, three ABI exports, and a fixed JSON result at offset 128.
  const bytes = Buffer.from(
    "AGFzbQEAAAABEQNgAX8Bf2ACf38BfmACf38AAwQDAAECBQMBAAEHPQQGbWVtb3J5AgAPZGVjb21waWxlX2FsbG9jAAANZGVjb21waWxlX3J1bgABDmRlY29tcGlsZV9mcmVlAAIKEwMEAEEQCwkAQoCBgIDQCgsCAAsLXAEAQYABC1V7Im9rIjp0cnVlLCJjb2RlIjoiIyFbbm9fc3RkXVxuIiwic2RrIjp7ImNvZGUiOm51bGwsImNvbXBsZXRlIjpmYWxzZSwiZnVuY3Rpb25zIjpbXX19",
    "base64",
  );
  assert.deepEqual(WebAssembly.Module.imports(new WebAssembly.Module(bytes)), []);
  const viewed = await runEngineViews(bytes, Buffer.from("0061736d01000000", "hex"));
  assert.equal(viewed.code, "#![no_std]\n");
  activateFixtureEngine(dir, bytes);
  const result = run("--check");
  assert.equal(result.status, 0, result.stderr);
});

test("the artifact check requires license notices", (t) => {
  const { dir, run } = fixture(t);
  rmSync(join(dir, "THIRD-PARTY-NOTICES.txt"));
  assert.equal(run("--check").status, 1);
});

function cargoFixture(root: string) {
  const parser = "scripts/cargo-artifact.mjs";
  copyFileSync(join(repository, parser), join(root, parser));
  const bin = join(root, "bin");
  mkdirSync(bin);
  writeFileSync(join(bin, "cargo"), [
    "#!/bin/sh",
    'case "$1" in',
    '  metadata) cat "${0%/*}/metadata.json" ;;',
    '  build) cat "${0%/*}/build.jsonl" ;;',
    '  *) exit 2 ;;',
    'esac',
  ].join("\n"), { mode: 0o755 });

  const crate = realpathSync(join(root, "tools/soroban-auditor"));
  const packageManifest = join(crate, "Cargo.toml");
  const conventionalTarget = join(crate, "target");
  const stale = join(conventionalTarget, "wasm32-unknown-unknown/release/soroban_auditor.wasm");
  mkdirSync(dirname(stale), { recursive: true });
  const original = readFileSync(join(published, manifest.file));
  // The custom sections change the digests without changing the decompiler ABI.
  writeFileSync(stale, Buffer.concat([original, Buffer.from([0, 2, 1, 120])]));
  const chosen = join(root, "relocated build", "provided-engine.wasm");
  mkdirSync(dirname(chosen));
  writeFileSync(chosen, Buffer.concat([original, Buffer.from([0, 2, 1, 121])]));

  const artifact = {
    reason: "compiler-artifact",
    manifest_path: packageManifest,
    target: { name: "soroban_auditor", kind: ["cdylib", "rlib"] },
    filenames: [chosen, join(dirname(chosen), "libsoroban_auditor.rlib")],
    executable: null,
    fresh: true,
  };
  const licenseMetadata = () => writeFileSync(join(bin, "metadata.json"), JSON.stringify({
    target_directory: conventionalTarget,
    packages: [{
      name: "soroban-auditor", version: "2.5.1", license: "MIT",
      manifest_path: packageManifest,
    }],
  }));
  const report = (...messages: unknown[]) => writeFileSync(join(bin, "build.jsonl"), [
    ...messages,
    { reason: "build-finished", success: true },
  ].map(message => JSON.stringify(message)).join("\n") + "\n");
  return { licenseMetadata, report, artifact, stale, chosen };
}

function publishedFiles(dir: string) {
  return readdirSync(dir).map(file => [file, createHash("sha256").update(readFileSync(join(dir, file))).digest("hex")]);
}

test("package notice line endings do not change the published notice or manifest bytes", t => {
  const { root, dir, run } = fixture(t);
  const { licenseMetadata, report, artifact } = cargoFixture(root);
  licenseMetadata();
  report(artifact);
  const input = join(root, "tools/soroban-auditor/NOTICE.fixture");
  const output = join(dir, "THIRD-PARTY-NOTICES.txt");
  const release = join(dir, "manifest.json");

  const noticeText = "Fixture notice grant\nFixture notice conditions\nFixture notice copyright\n";
  writeFileSync(input, noticeText);
  const baseline = run();
  assert.equal(baseline.status, 0, baseline.stderr);
  const notice = readFileSync(output);
  const manifest = readFileSync(release);
  assert.ok(notice.includes(noticeText));

  writeFileSync(input, "Fixture notice grant\r\nFixture notice conditions\nFixture notice copyright\r\n");
  const mixed = run();
  assert.equal(mixed.status, 0, mixed.stderr);
  assert.equal(readFileSync(output).equals(notice), true, "Published notice bytes diverged from the LF release");
  assert.equal(readFileSync(release).equals(manifest), true, "Published manifest bytes diverged from the LF release");
  assert.equal(run("--check").status, 0);
});

test("license failure preserves the release and a retry publishes Cargo's reported WASM", (t) => {
  const { root, dir, run } = fixture(t);
  const retained = retainFixtureEngine(dir);
  const before = publishedFiles(dir);
  const { licenseMetadata, report, artifact, stale, chosen } = cargoFixture(root);
  const failed = run();
  assert.equal(failed.status, 1);
  assert.match(failed.stderr, /collect dependency license notices/);
  assert.deepEqual(publishedFiles(dir), before);

  licenseMetadata();
  report(
    { ...artifact, manifest_path: join(root, "another-crate/Cargo.toml"), filenames: [stale] },
    { ...artifact, target: { name: "another_target", kind: ["cdylib"] }, filenames: [stale] },
    { ...artifact, target: { name: "soroban_auditor", kind: ["bin"] }, filenames: [stale] },
    artifact,
  );
  const retried = run();
  assert.equal(retried.status, 0, retried.stderr);
  const updated = JSON.parse(readFileSync(join(dir, "manifest.json"), "utf8"));
  const bytes = readFileSync(chosen);
  const expectedDigest = createHash("sha256").update(bytes).digest("hex");
  assert.equal(updated.sha256, expectedDigest);
  assert.equal(updated.thirdPartyNoticesSha256, createHash("sha256").update(readFileSync(join(dir, "THIRD-PARTY-NOTICES.txt"))).digest("hex"));
  assert.equal(createHash("sha256").update(readFileSync(join(dir, updated.file))).digest("hex"), expectedDigest);
  assert.deepEqual(JSON.parse(readFileSync(join(dir, inventoryFile), "utf8")), {
    formatVersion: 1, engines: [retained.digest, manifest.sha256].sort(),
  });
  for (const [file] of before) assert.ok(readdirSync(dir).includes(file), file);
  assert.equal(run("--check").status, 0);

  const released = publishedFiles(dir);
  assert.equal(run().status, 0);
  assert.deepEqual(publishedFiles(dir), released);

  report({ ...artifact, filenames: [stale] });
  const restored = run();
  assert.equal(restored.status, 0, restored.stderr);
  assert.equal(JSON.parse(readFileSync(join(dir, "manifest.json"), "utf8")).file, retained.file);
  assert.deepEqual(JSON.parse(readFileSync(join(dir, inventoryFile), "utf8")), {
    formatVersion: 1, engines: [expectedDigest, manifest.sha256].sort(),
  });
  assert.equal(run("--check").status, 0);
});

test("a failed manifest replacement rolls back the staged engine, inventory and release notices", (t) => {
  const { root, dir, run, runWithNodeArgs } = fixture(t);
  retainFixtureEngine(dir);
  const before = publishedFiles(dir);
  const { licenseMetadata, report, artifact, chosen } = cargoFixture(root);
  licenseMetadata();
  report(artifact);
  const inject = join(root, "manifest-rename-failure.cjs");
  writeFileSync(inject, [
    'const fs = require("node:fs");',
    'const { basename } = require("node:path");',
    'const { fileURLToPath } = require("node:url");',
    'const rename = fs.renameSync;',
    'fs.renameSync = (from, to) => {',
    '  if (basename(to instanceof URL ? fileURLToPath(to) : to) === "manifest.json")',
    '    throw Object.assign(new Error("fixture manifest rename denied"), { code: "EACCES" });',
    '  return rename(from, to);',
    '};',
    'require("node:module").syncBuiltinESMExports();',
  ].join("\n"));

  const failed = runWithNodeArgs(["--require", inject]);
  assert.equal(failed.status, 1);
  assert.match(failed.stderr, /fixture manifest rename denied/);
  assert.deepEqual(publishedFiles(dir), before);
  assert.equal(run("--check").status, 0);

  const retried = run();
  assert.equal(retried.status, 0, retried.stderr);
  const nextManifest = JSON.parse(readFileSync(join(dir, "manifest.json"), "utf8"));
  assert.equal(nextManifest.sha256, createHash("sha256").update(readFileSync(chosen)).digest("hex"));
  assert.equal(run("--check").status, 0);
});

test("a competing publisher does not change a release while the writer lock is held", (t) => {
  const { root, dir, run } = fixture(t);
  const before = publishedFiles(dir);
  const { licenseMetadata, report, artifact } = cargoFixture(root);
  licenseMetadata();
  report(artifact);
  const lock = join(dir, ".publish-lock");
  mkdirSync(lock);
  const failed = run();
  assert.equal(failed.status, 1);
  assert.match(failed.stderr, /Another decompiler release is publishing/);
  rmSync(lock, { recursive: true });
  assert.deepEqual(publishedFiles(dir), before);
});

test("a publisher preserves the current release when a retained engine is missing", t => {
  const { root, dir, run } = fixture(t);
  const { file } = retainFixtureEngine(dir);
  const { licenseMetadata, report, artifact } = cargoFixture(root);
  licenseMetadata();
  report(artifact);
  rmSync(join(dir, file));
  const before = publishedFiles(dir);

  const result = run();
  assert.equal(result.status, 1, result.stdout);
  assert.ok(result.stderr.includes(`Missing retained decompiler engine: ${file}`));
  assert.deepEqual(publishedFiles(dir), before);
});

test("unproven build output never replaces the published engine or notices", (t) => {
  const { root, dir, run } = fixture(t);
  const before = publishedFiles(dir);
  const { licenseMetadata, report, artifact, stale } = cargoFixture(root);
  licenseMetadata();
  for (const [description, messages] of [
    ["no artifact", []],
    ["wrong manifest", [{ ...artifact, manifest_path: join(root, "unrelated/Cargo.toml") }]],
    ["ambiguous artifact messages", [artifact, artifact]],
    ["multiple wasm filenames", [{ ...artifact, filenames: [...artifact.filenames, stale] }]],
    ["missing wasm filename", [{ ...artifact, filenames: [artifact.filenames[1]] }]],
    ["relative filename", [{ ...artifact, filenames: ["somewhere/engine.wasm"] }]],
  ] as const) {
    report(...messages);
    const failed = run();
    assert.equal(failed.status, 1, description);
    assert.match(failed.stderr, /Cargo did not report exactly one WASM artifact/, description);
    assert.deepEqual(publishedFiles(dir), before, description);
  }
});

test("a Cargo artifact with an unsupported browser import never replaces the release", t => {
  const { root, dir, run } = fixture(t);
  const before = publishedFiles(dir);
  const { licenseMetadata, report, artifact, chosen } = cargoFixture(root);
  licenseMetadata();
  writeFileSync(chosen, replaceHostImport(readFileSync(chosen)));
  report(artifact);

  const result = run();
  assert.equal(result.status, 1, result.stdout);
  assert.match(result.stderr, /Unsupported decompiler engine import: env\.fixture_missing \(function\)/);
  assert.deepEqual(publishedFiles(dir), before);
  assert.equal(run("--check").status, 0);
});
