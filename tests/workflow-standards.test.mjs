import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "node:test";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, posix } from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync, spawnSync } from "node:child_process";
import { loadGitHubPullRequest, validateCommit, validatePullRequest, validateTitle } from "../scripts/check-change.mjs";


const repo = new URL("../", import.meta.url);

function iconGeneratorFixture(t) {
  const root = mkdtempSync(join(tmpdir(), "stellarchain-app-icons-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const script = join(root, "scripts/generate-app-icons.mjs");
  const browser = join(root, "node_modules/@playwright/test");
  const log = join(root, "browser.log");
  const filenames = ["src/app/apple-icon.png", "public/icon-192.png", "public/icon-512.png"];
  for (const folder of [dirname(script), browser, join(root, "src/app"), join(root, "public")])
    mkdirSync(folder, { recursive: true });
  copyFileSync(new URL("scripts/generate-app-icons.mjs", repo), script);
  copyFileSync(new URL("src/app/icon.svg", repo), join(root, "src/app/icon.svg"));
  const icons = filenames.map(file => join(root, file));
  for (const icon of icons) writeFileSync(icon, "previous PNG");
  writeFileSync(join(browser, "package.json"), JSON.stringify({ type: "module", exports: "./index.js" }));
  writeFileSync(join(browser, "index.js"), `
    import { appendFileSync, writeFileSync } from "node:fs";
    const log = process.env.ICON_FIXTURE_LOG;
    export const chromium = { async launch({ channel }) {
      appendFileSync(log, channel + "\\n");
      let size;
      return {
        async newPage() { return {
          async setViewportSize(value) { size = value.width; },
          async setContent() {},
          async screenshot({ path } = {}) {
            if (size === Number(process.env.ICON_FIXTURE_FAILURE)) throw Error("Fixture icon capture failed");
            const bytes = Buffer.from("rendered " + size);
            if (path) writeFileSync(path, bytes);
            return bytes;
          },
        }; },
        async close() { appendFileSync(log, "closed\\n"); },
      };
    } };
  `);
  const run = ({ args = [], failAt = 0 } = {}) => spawnSync(process.execPath, [script, ...args], {
    cwd: root, encoding: "utf8", env: { ...process.env, ICON_FIXTURE_LOG: log, ICON_FIXTURE_FAILURE: String(failAt) },
  });
  return { icons, log, run };
}

test("app icon generation checks every destination before launching Chrome", t => {
  const { icons, log, run } = iconGeneratorFixture(t);
  rmSync(icons[2]);
  mkdirSync(icons[2]);
  const result = run();
  assert.equal(result.status, 1, result.stdout);
  assert.match(result.stderr, /Invalid app icon output: public\/icon-512\.png/);
  assert.deepEqual(icons.slice(0, 2).map(icon => readFileSync(icon, "utf8")), ["previous PNG", "previous PNG"]);
  assert.equal(existsSync(log), false);
});

test("app icon generation leaves all icons unchanged when a late capture fails", t => {
  const { icons, log, run } = iconGeneratorFixture(t);
  const result = run({ failAt: 512 });
  assert.equal(result.status, 1, result.stdout);
  assert.match(result.stderr, /Fixture icon capture failed/);
  assert.deepEqual(icons.map(icon => readFileSync(icon, "utf8")), ["previous PNG", "previous PNG", "previous PNG"]);
  assert.equal(readFileSync(log, "utf8"), "chrome\nclosed\n");
});

test("app icon generation publishes the three captures and rejects unrecognized options", t => {
  const { icons, log, run } = iconGeneratorFixture(t);
  const invalid = run({ args: ["--output", "other.png"] });
  assert.equal(invalid.status, 1, invalid.stdout);
  assert.match(invalid.stderr, /Usage: node scripts\/generate-app-icons\.mjs/);
  assert.equal(existsSync(log), false);
  assert.deepEqual(icons.map(icon => readFileSync(icon, "utf8")), ["previous PNG", "previous PNG", "previous PNG"]);

  const result = run();
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(icons.map(icon => readFileSync(icon, "utf8")), ["rendered 180", "rendered 192", "rendered 512"]);
  assert.equal(readFileSync(log, "utf8"), "chrome\nclosed\n");
});

function frozenFixtureCheckout(t, paths = ["original.wasm", "expected.rs"]) {
  const root = mkdtempSync(join(tmpdir(), "stellarchain-frozen-fixtures-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const fixtureDirectory = join(root, "tests/fixtures/decompiler");
  const manifestPath = join(fixtureDirectory, "manifest.json");
  const script = join(root, "scripts/check-decompiler-fixtures.mjs");
  const source = join(root, "research");
  mkdirSync(fixtureDirectory, { recursive: true });
  mkdirSync(join(root, "scripts"));
  mkdirSync(source);
  copyFileSync(new URL("../scripts/check-decompiler-fixtures.mjs", import.meta.url), script);
  copyFileSync(new URL("../scripts/decompiler-fixture-manifest.mjs", import.meta.url), join(root, "scripts/decompiler-fixture-manifest.mjs"));
  const files = paths.map(path => ({ path, captured: `initial ${path}\n` }));
  const manifest = {
    formatVersion: 1,
    files: files.map(({ path, captured }) => {
      const target = join(fixtureDirectory, path);
      mkdirSync(dirname(target), { recursive: true });
      writeFileSync(target, captured);
      const digest = createHash("sha256").update(captured).digest("hex");
      return { path, sha256: digest, sourceSha256: digest, bytes: Buffer.byteLength(captured) };
    }),
  };
  writeFileSync(manifestPath, JSON.stringify(manifest) + "\n");
  const examples = join(root, "tests/fixtures/stellar-examples");
  const provenancePath = join(examples, "provenance.json");
  const wasm = Buffer.from("0061736d01000000", "hex");
  const samples = ["hello_world", "increment"].map(name => {
    const folder = join(examples, name);
    const reference = `pub fn ${name}() {}\n`;
    mkdirSync(folder, { recursive: true });
    writeFileSync(join(folder, "original.wasm"), wasm);
    writeFileSync(join(folder, "reference.rs"), reference);
    return { name, inputSha256: createHash("sha256").update(wasm).digest("hex"),
      referenceSha256: createHash("sha256").update(reference).digest("hex") };
  });
  writeFileSync(provenancePath, JSON.stringify({ samples }));
  const runWithNodeArgs = (nodeArgs, ...args) => spawnSync(process.execPath, [...nodeArgs, script, ...args], { encoding: "utf8" });
  return { fixtureDirectory, files, manifestPath, source, examples, provenancePath, runWithNodeArgs,
    run: (...args) => runWithNodeArgs([], ...args) };
}

test("the fixture digest check covers the whole frozen corpus", t => {
  const { fixtureDirectory, manifestPath, run } = frozenFixtureCheckout(t);
  writeFileSync(join(fixtureDirectory, "README.md"), "Fixture documentation\n");
  assert.equal(run().status, 0);

  const nested = join(fixtureDirectory, "nested");
  mkdirSync(nested);
  writeFileSync(join(nested, "unpinned.wasm"), "additional fixture\n");
  const extra = run();
  assert.equal(extra.status, 1, extra.stdout);
  assert.match(extra.stderr, /Unlisted decompiler fixture: nested\/unpinned\.wasm/);
  rmSync(nested, { recursive: true });

  const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
  manifest.files.pop();
  writeFileSync(manifestPath, JSON.stringify(manifest));
  const omitted = run();
  assert.equal(omitted.status, 1, omitted.stdout);
  assert.match(omitted.stderr, /Unlisted decompiler fixture: expected\.rs/);
});

test("the fixture digest check verifies each Stellar example original and reference", t => {
  const { examples, run } = frozenFixtureCheckout(t);
  assert.equal(run().status, 0);
  for (const [name, addition] of [["original.wasm", Buffer.from([0, 2, 1, 90])], ["reference.rs", "// Changed source\n"]]) {
    const path = join(examples, "hello_world", name);
    const original = readFileSync(path);
    const changed = Buffer.concat([original, Buffer.from(addition)]);
    writeFileSync(path, changed);
    const result = run();
    assert.equal(result.status, 1, result.stdout);
    assert.ok(result.stderr.includes(`Stellar example digest mismatch: hello_world/${name}`), result.stderr);
    assert.deepEqual(readFileSync(path), changed);
    writeFileSync(path, original);
  }
});

test("the fixture digest check requires complete Stellar example provenance", t => {
  const { examples, provenancePath, run } = frozenFixtureCheckout(t);
  const provenance = JSON.parse(readFileSync(provenancePath, "utf8"));
  const missing = join(examples, "increment/reference.rs");
  const reference = readFileSync(missing);
  rmSync(missing);
  const missingFile = run();
  assert.equal(missingFile.status, 1, missingFile.stdout);
  assert.match(missingFile.stderr, /Missing Stellar example fixture: increment\/reference\.rs/);
  writeFileSync(missing, reference);

  provenance.samples.pop();
  writeFileSync(provenancePath, JSON.stringify(provenance));
  const missingPin = run();
  assert.equal(missingPin.status, 1, missingPin.stdout);
  assert.match(missingPin.stderr, /Unlisted Stellar example fixture: increment\//);
});

test("fixture capture reads the entire research input before updating the frozen corpus", t => {
  const { fixtureDirectory, files, manifestPath, source, examples, run } = frozenFixtureCheckout(t);
  const initial = readFileSync(manifestPath, "utf8");
  writeFileSync(join(source, "original.wasm"), "new original\n");
  const incomplete = run("--capture", source);
  assert.equal(incomplete.status, 1);
  assert.match(incomplete.stderr, /expected\.rs/);
  assert.equal(readFileSync(manifestPath, "utf8"), initial);
  for (const { path, captured } of files)
    assert.equal(readFileSync(join(fixtureDirectory, path), "utf8"), captured);

  writeFileSync(join(source, "expected.rs"), "new expected\n");
  rmSync(join(fixtureDirectory, "expected.rs"));
  const missing = run();
  assert.equal(missing.status, 1);
  assert.match(missing.stderr, /Missing decompiler fixture: expected\.rs/);
  const detachedExamples = join(source, "stellar-examples");
  renameSync(examples, detachedExamples);
  const complete = run("--capture", source);
  assert.equal(complete.status, 0, complete.stderr);
  renameSync(detachedExamples, examples);
  assert.equal(run().status, 0);
  assert.equal(readFileSync(join(fixtureDirectory, "expected.rs"), "utf8"), "new expected\n");
});

test("fixture capture restores the pinned corpus when the manifest cannot be published", t => {
  const { fixtureDirectory, files, manifestPath, source, run, runWithNodeArgs } =
    frozenFixtureCheckout(t, ["original.wasm", "nested/expected.rs"]);
  assert.equal(run().status, 0);
  const initial = readFileSync(manifestPath);
  const archiveEntries = readdirSync(fixtureDirectory);
  for (const { path } of files) {
    const input = join(source, path);
    mkdirSync(dirname(input), { recursive: true });
    writeFileSync(input, `new ${path}\n`);
  }

  const inject = join(source, "deny-manifest.cjs");
  writeFileSync(inject, [
    'const fs = require("node:fs");',
    'const path = require("node:path");',
    `const directory = fs.realpathSync(${JSON.stringify(fixtureDirectory)});`,
    'const manifest = path.join(directory, "manifest.json");',
    'const { renameSync, writeFileSync } = fs;',
    'const rejectManifest = target => {',
    '  if (target !== manifest) return;',
    '  if (fs.readFileSync(path.join(directory, "nested/expected.rs"), "utf8") !== "new nested/expected.rs\\n")',
    '    throw Error("corpus must precede manifest");',
    '  throw Object.assign(Error("fixture manifest replacement denied"), { code: "EACCES" });',
    '};',
    'fs.writeFileSync = (target, ...args) => { rejectManifest(target); return writeFileSync(target, ...args); };',
    'fs.renameSync = (source, target) => { rejectManifest(target); return renameSync(source, target); };',
    'require("node:module").syncBuiltinESMExports();',
  ].join("\n"));

  const failed = runWithNodeArgs(["--require", inject], "--capture", source);
  assert.equal(failed.status, 1);
  assert.match(failed.stderr, /fixture manifest replacement denied/);
  assert.deepEqual(readFileSync(manifestPath), initial);
  for (const { path, captured } of files)
    assert.equal(readFileSync(join(fixtureDirectory, path), "utf8"), captured);
  assert.deepEqual(readdirSync(fixtureDirectory), archiveEntries);
  assert.equal(run().status, 0);

  const retry = run("--capture", source);
  assert.equal(retry.status, 0, retry.stderr);
  for (const { path } of files)
    assert.equal(readFileSync(join(fixtureDirectory, path), "utf8"), `new ${path}\n`);
  assert.equal(run().status, 0);
});

test("fixture capture leaves existing pins available while another publisher holds the lock", t => {
  const { fixtureDirectory, files, manifestPath, source, run } = frozenFixtureCheckout(t);
  const manifest = readFileSync(manifestPath);
  for (const { path } of files) writeFileSync(join(source, path), `new ${path}\n`);
  const lock = join(fixtureDirectory, ".publish-lock");
  mkdirSync(lock);

  const competing = run("--capture", source);
  assert.equal(competing.status, 1);
  assert.match(competing.stderr, /Another decompiler fixture capture is publishing/);
  assert.deepEqual(readFileSync(manifestPath), manifest);
  for (const { path, captured } of files)
    assert.equal(readFileSync(join(fixtureDirectory, path), "utf8"), captured);
  assert.equal(run().status, 0);

  rmSync(lock, { recursive: true });
  const retry = run("--capture", source);
  assert.equal(retry.status, 0, retry.stderr);
  assert.equal(run().status, 0);
});

function sdkReplayCheckout(t) {
  const root = mkdtempSync(join(tmpdir(), "stellarchain-sdk-replay-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const script = join(root, "scripts/replay-sdk-sources.mjs");
  const output = join(root, "evidence");
  const report = join(output, "final-engine-source-replay.json");
  const temporary = join(root, "temporary");
  const put = (path, bytes) => {
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, bytes);
    return createHash("sha256").update(bytes).digest("hex");
  };
  const wasm = Buffer.from("0061736d01000000", "hex");
  const engine = { version: "fixture", file: "engine-fixture.wasm", sha256: put(join(root, "public/decompiler/engine-fixture.wasm"), wasm) };
  put(join(root, "public/decompiler/manifest.json"), JSON.stringify(engine));
  mkdirSync(temporary);
  mkdirSync(dirname(script));
  copyFileSync(new URL("scripts/replay-sdk-sources.mjs", repo), script);

  const instructions = "// Fixture instruction source\n";
  const recovered = "// Fixture recovered SDK source\n";
  put(join(root, "scripts/check-top-contracts-worker.mjs"), `
    import { mkdirSync, writeFileSync } from "node:fs";
    import { join } from "node:path";
    import { parentPort, workerData } from "node:worker_threads";
    import { createHash } from "node:crypto";
    const put = (folder, body) => {
      const target = join(workerData.output, folder, "src");
      mkdirSync(target, { recursive: true });
      writeFileSync(join(target, "lib.rs"), body);
      return createHash("sha256").update(body).digest("hex");
    };
    const sourceSha256 = workerData.input.endsWith(join("sample", "original.wasm")) ? put("sdk", ${JSON.stringify(recovered)}) : null;
    parentPort.postMessage({ ok: true, viewer: { ok: true }, instructions: { sourceSha256: put("instructions", ${JSON.stringify(instructions)}) }, sdk: { functions: [], sourceSha256 } });
  `);

  const corpus = join(output, "top100/programs", engine.sha256);
  const instructionSource = put(join(corpus, "instructions/src/lib.rs"), instructions);
  const instructionWasm = join(corpus, "instructions/rebuilt.wasm");
  const program = {
    hash: put(join(corpus, "original.wasm"), wasm),
    decompilation: { instructions: { sourceSha256: instructionSource }, sdk: { sourceSha256: null, functions: [] } },
    instructionBuild: { exitCode: 0, sourceUntouched: true, validWasm: true, sourceSha256: instructionSource, rebuiltSha256: put(instructionWasm, wasm) },
  };
  const fixture = join(output, "regressions/sample");
  const fixtureWasm = join(fixture, "rebuilt.wasm");
  const sample = {
    name: "sample",
    inputSha256: put(join(fixture, "original.wasm"), wasm),
    sourceSha256: put(join(fixture, "src/lib.rs"), recovered),
    rebuiltSha256: put(fixtureWasm, wasm),
    unchangedSource: true,
  };
  const records = (programs, results, uniquePrograms = programs.length) => {
    put(join(output, "top100/results.json"), JSON.stringify({ engine, programs, summary: { uniquePrograms } }));
    put(join(output, "regressions/results.json"), JSON.stringify({ results }));
  };
  const run = () => spawnSync(process.execPath, [script, "--output", output], {
    env: { ...process.env, TMPDIR: temporary, TMP: temporary, TEMP: temporary }, encoding: "utf8",
  });
  return { report, temporary, program, sample, records, instructionWasm, fixtureWasm, run };
}

test("SDK source replay requires evidence and rejects duplicate cases before writing", t => {
  const { report, temporary, program, records, run } = sdkReplayCheckout(t);
  writeFileSync(report, "Earlier evidence\n");
  for (const [programs, reason] of [[[], /No SDK source replay cases/], [[program, program], /Duplicate SDK source replay program/]]) {
    records(programs, []);
    const result = run();
    assert.equal(result.status, 1, result.stdout);
    assert.match(result.stderr, reason);
    assert.equal(readFileSync(report, "utf8"), "Earlier evidence\n");
    assert.deepEqual(readdirSync(temporary), []);
  }
  records([program], [], 2);
  const truncated = run();
  assert.equal(truncated.status, 1, truncated.stdout);
  assert.match(truncated.stderr, /Incomplete SDK source replay corpus/);
  assert.equal(readFileSync(report, "utf8"), "Earlier evidence\n");
  assert.deepEqual(readdirSync(temporary), []);
});

test("SDK source replay preserves prior evidence when the producer rejected the original", t => {
  const { report, temporary, program, records, run } = sdkReplayCheckout(t);
  writeFileSync(report, "Earlier evidence\n");
  records([{ ...program, originalError: "Archived original WASM digest changed" }], []);

  const result = run();
  assert.equal(result.status, 1, result.stdout);
  assert.match(result.stderr, /SDK source replay original WASM failed validation/);
  assert.equal(readFileSync(report, "utf8"), "Earlier evidence\n");
  assert.deepEqual(readdirSync(temporary), []);
});

test("SDK source replay preflights the complete pinned input and build set", t => {
  const { report, temporary, program, sample, records, instructionWasm, run } = sdkReplayCheckout(t);
  records([program], [sample]);
  writeFileSync(instructionWasm, Buffer.from("0061736d0100000000020141", "hex"));
  const result = run();
  assert.equal(result.status, 1, result.stdout);
  assert.match(result.stderr, /SDK source replay digest mismatch:.*instructions\/rebuilt\.wasm/);
  assert.throws(() => readFileSync(report), { code: "ENOENT" });
  assert.deepEqual(readdirSync(temporary), []);
});

test("SDK source replay checks rebuilt WASM even when its digest matches", t => {
  const { report, temporary, program, sample, records, instructionWasm, fixtureWasm, run } = sdkReplayCheckout(t);
  const invalid = Buffer.from("matching bytes with an invalid WASM header");
  const digest = createHash("sha256").update(invalid).digest("hex");
  for (const [path, build, programs, samples] of [
    [instructionWasm, program.instructionBuild, [program], []],
    [fixtureWasm, sample, [], [sample]],
  ]) {
    writeFileSync(path, invalid);
    build.rebuiltSha256 = digest;
    records(programs, samples);
    const result = run();
    assert.equal(result.status, 1, result.stdout);
    assert.match(result.stderr, /Invalid SDK source replay rebuilt WASM/);
    assert.throws(() => readFileSync(report), { code: "ENOENT" });
    assert.deepEqual(readdirSync(temporary), []);
  }
});

test("SDK source replay keeps the available corpus and fixture evidence modes", t => {
  const { report, temporary, program, sample, records, run } = sdkReplayCheckout(t);
  for (const [programs, samples] of [[[program], [sample]], [[program], []], [[], [sample]]]) {
    records(programs, samples);
    const result = run();
    assert.equal(result.status, 0, result.stderr);
    const replay = JSON.parse(readFileSync(report, "utf8"));
    assert.equal(replay.corpus, programs.length);
    assert.equal(replay.fixtures, samples.length);
    assert.equal(replay.cases, programs.length + samples.length);
    assert.equal(replay.unchangedSourceBuildsReused, true);
    assert.deepEqual(readdirSync(temporary), []);
  }
});

function sdkGetterFixture(t) {
  const root = mkdtempSync(join(tmpdir(), "stellarchain-sdk-getters-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const plan = join(root, "getter-cases.json");
  const receipt = join(root, "top100/results.json");
  const before = '{"cases":[{"method":"previous"}]}\n';
  writeFileSync(plan, before);
  const programs = [];
  const run = changedSdkBinaries => {
    writeFileSync(join(root, "comparison.json"), JSON.stringify({ changedSdkBinaries }));
    const script = fileURLToPath(new URL("scripts/build-sdk-getter-cases.mjs", repo));
    return spawnSync(process.execPath, [script, root], { encoding: "utf8" });
  };
  const source = (hash, rust) => {
    const folder = join(root, "top100/programs", hash, "sdk/src");
    mkdirSync(folder, { recursive: true });
    const file = join(folder, "lib.rs");
    const wasm = Buffer.from("0061736d01000000", "hex");
    const sha256 = bytes => createHash("sha256").update(bytes).digest("hex");
    const sourceSha256 = sha256(rust);
    writeFileSync(file, rust);
    writeFileSync(join(folder, "../rebuilt.wasm"), wasm);
    const program = {
      hash,
      decompilation: { sdk: { sourceSha256 } },
      sdkBuild: { exitCode: 0, sourceUntouched: true, validWasm: true, sourceSha256, rebuiltSha256: sha256(wasm) },
    };
    programs.push(program);
    writeFileSync(receipt, JSON.stringify({ programs }));
    return { file, program };
  };
  return { plan, before, receipt, run, source };
}

test("SDK getter generation rejects missing, empty, duplicate and malformed program lists", t => {
  const { plan, before, run } = sdkGetterFixture(t);
  const hash = "a".repeat(64);
  for (const changed of [[], undefined, "not an array", ["short-id"], [hash, hash]]) {
    const result = run(changed);
    assert.equal(result.status, 1, result.stdout);
    assert.match(result.stderr, /Changed SDK binaries must contain distinct full SHA-256 hashes/);
    assert.equal(readFileSync(plan, "utf8"), before);
  }
});

test("SDK getter generation uses the full reviewed program hash for authorization cases", t => {
  const { plan, before, run, source } = sdkGetterFixture(t);
  const reviewed = "b8ad4504c11e7c763c663b6b27f70b4558b53f688307d634f1aaf4e9b61e3c49";
  const other = reviewed.slice(0, 12) + "0".repeat(52);
  source(other, "pub fn unrelated() {}\n");
  const unrelated = run([other]);
  assert.equal(unrelated.status, 1, unrelated.stdout);
  assert.match(unrelated.stderr, /lacks an executable getter\/authorization case/);
  assert.equal(readFileSync(plan, "utf8"), before);

  source(reviewed, "pub fn unrelated() {}\n");
  const result = run([reviewed]);
  assert.equal(result.status, 0, result.stderr);
  const cases = JSON.parse(readFileSync(plan, "utf8")).cases;
  assert.deepEqual(cases.map(row => [row.hash, row.method, row.requiresAuth]), [
    [reviewed, "set_exec", true], [reviewed, "set_blend", true],
  ]);
});

test("SDK getter generation preserves the existing plan when its source differs from the build receipt", t => {
  const { plan, run, source } = sdkGetterFixture(t);
  const hash = "a".repeat(64);
  const getter = 'impl Contract {\n    pub fn get_admin(env: Env) -> Address {\n' +
    '        env.storage().instance().get::<_, Address>(&symbol_short!("Admin")).unwrap()\n' +
    '    }\n}\n';
  const { file } = source(hash, getter);
  const baseline = run([hash]);
  assert.equal(baseline.status, 0, baseline.stderr);
  const kept = readFileSync(plan, "utf8");
  assert.equal(JSON.parse(kept).cases[0].key, "Admin");

  writeFileSync(file, getter.replace('"Admin"', '"StaleKey"'));
  const result = run([hash]);
  assert.equal(result.status, 1, result.stdout);
  assert.match(result.stderr, /Frozen corpus digest mismatch:.*lib\.rs/);
  assert.equal(readFileSync(plan, "utf8"), kept);
});

test("SDK getter generation requires one admitted build receipt per selected program", t => {
  const { plan, before, receipt, run, source } = sdkGetterFixture(t);
  const reviewed = "b8ad4504c11e7c763c663b6b27f70b4558b53f688307d634f1aaf4e9b61e3c49";
  const { program } = source(reviewed, "pub fn unrelated() {}\n");
  for (const [programs, error] of [
    [[], /Missing saved SDK getter program/],
    [[program, program], /Duplicate saved SDK getter program/],
    [[{ ...program, originalError: "Archived original WASM digest changed" }], /Archived original WASM failed validation/],
    [[{ ...program, sdkBuild: { ...program.sdkBuild, sourceUntouched: false } }], /Missing or inconsistent frozen corpus SDK build/],
  ]) {
    writeFileSync(receipt, JSON.stringify({ programs }));
    const result = run([reviewed]);
    assert.equal(result.status, 1, result.stdout);
    assert.match(result.stderr, error);
    assert.equal(readFileSync(plan, "utf8"), before);
  }
});

test("engineering document links resolve in a clean checkout", () => {
  const tracked = new Set(execFileSync("git", ["ls-files", "-z"], { cwd: repo, encoding: "utf8" }).split("\0"));
  const documents = [
    "README.md", "AGENTS.md", ".github/MAINTAINERS.md",
    "src/widgets/AUTHORING.md", "src/lib/preview/README.md",
    ...[...tracked].filter(path => path.startsWith("docs/") && path.endsWith(".md")),
  ];
  const directories = new Set();
  for (const file of tracked) {
    for (let dir = posix.dirname(file); dir !== "." && !directories.has(dir); dir = posix.dirname(dir))
      directories.add(dir);
  }
  const missing = [];
  for (const document of documents) {
    const markdown = readFileSync(new URL(document, repo), "utf8")
      .replace(/^`{3}[^\n]*\n[\s\S]*?^`{3}[^\n]*/gm, "");
    for (const match of markdown.matchAll(/\]\(<?([^\s)>]+)>?|^\[[^\]\n]+\]:[ \t]+<?([^\s>]+)/gm)) {
      const href = match[1] ?? match[2];
      if (/^(?:#|\/|[a-z][a-z\d+.-]*:)/i.test(href)) continue;
      const target = posix.normalize(posix.join(posix.dirname(document), decodeURIComponent(href.split("#")[0])));
      if (!tracked.has(target) && !directories.has(target)) missing.push(`${document} → ${href}`);
    }
  }
  assert.deepEqual(missing, []);
});

test("the preview catalogue covers the widget and network menu requirement IDs", () => {
  const directory = "src/widgets/stellar/";
  const widgets = readdirSync(new URL(directory, repo))
    .filter(name => name.endsWith("-preview.tsx"))
    .map(name => directory + name);
  const read = path => readFileSync(new URL(path, repo), "utf8");
  const ids = new Set(widgets.flatMap(path =>
    [...read(path).matchAll(/<PreviewPill\b[^>]*\brequirement="(R-[A-Z]+-\d+)"/g)].map(match => match[1]),
  ));
  for (const match of read("src/components/application-shell32.tsx").matchAll(/data-preview="(R-[A-Z]+-\d+)"/g))
    ids.add(match[1]);
  const catalogue = [...read("src/lib/preview/README.md").matchAll(/^\| (R-[A-Z]+-\d+) \|/gm)].map(match => match[1]);
  assert.deepEqual(catalogue.sort(), [...ids].sort());
});

function pullRequest(overrides = {}) {
  return {
    title: "fix(relay): preserve reconnect cursors",
    body: [
      "## Why\nReconnecting clients currently replay already observed records.",
      "## Changes\nForward the last event identifier through the read-only relay.",
      "## Validation\n`npm test` — passed, including the reconnect regression.",
      "## Risks and rollback\nStream resumption changes; revert this PR if duplicates recur.",
      "## Changelog\nUpdated: docs/CHANGELOG.md describes the reconnect correction.",
      "## AI assistance\nAI assisted implementation; the author reviewed the diff and test output.",
    ].join("\n\n"),
    files: [{ path: "src/lib/orion-relay.ts" }, { path: "docs/CHANGELOG.md" }],
    ...overrides,
  };
}

test("titles describe a scoped conventional change", () => {
  for (const title of ["fix(relay): preserve reconnect cursors", "feat(contracts)!: replace the call schema", "docs: explain contribution checks", "revert(relay): restore prior cache behavior"])
    assert.deepEqual(validateTitle(title), [], title);
});

test("titles reject vague, malformed, multiline and oversized subjects", () => {
  for (const title of ["updates", "fix: updates", "chore: misc changes", "Fix(relay): preserve cursors", "fix(relay): preserve cursors.", "fix: preserve\ncursors", `fix: ${"x".repeat(70)}`, "feat(): add a view", "fix:   "])
    assert.ok(validateTitle(title).length > 0, title);
});

test("complete PR evidence passes and accepts GitHub file shapes", () => {
  assert.deepEqual(validatePullRequest(pullRequest()), []);
  assert.deepEqual(validatePullRequest(pullRequest({ files: [{ filename: "docs/CHANGELOG.md" }] })), []);
});

test("review sections must contain evidence after comments are removed", () => {
  const pr = pullRequest();
  for (const section of ["Why", "Changes", "Validation", "Risks and rollback", "Changelog", "AI assistance"]) {
    const body = pr.body.replace(new RegExp(`## ${section}\\n[^#]+?(?=\\n\\n## |$)`), `## ${section}\n<!-- Explain this section. -->`);
    assert.ok(validatePullRequest(pullRequest({ body })).some(error => error.includes(section)), section);
  }
});

test("placeholder evidence and duplicate sections do not pass", () => {
  for (const content of ["TODO", "N/A", "TBD", "- [ ]", "Not run", "..."]) {
    const body = pullRequest().body.replace("`npm test` — passed, including the reconnect regression.", content);
    assert.ok(validatePullRequest(pullRequest({ body })).some(error => error.includes("Validation")), content);
  }
  const body = `${pullRequest().body}\n\n## Why\nA contradictory second explanation.`;
  assert.ok(validatePullRequest(pullRequest({ body })).some(error => error.includes("duplicate")));
});

test("fenced PR examples preserve the surrounding review sections", () => {
  const pr = pullRequest();
  const examples = [
    ["```git status```"],
    ["```markdown", "## Why", "## Validation", "```"],
    ["```markdown", "```<!-- a literal comment -->", "## Why", "```"],
    ["````markdown", "```", "## Why", "    ````", "## Validation", "`````  "],
    ["   ~~~~markdown", "~~~", "````", "~~~~ example", "## Why", "## Validation", "  ~~~~\t"],
  ];
  for (const lines of examples) {
    const body = pr.body.replace("## Risks and rollback", `${lines.join("\n")}\n\n## Risks and rollback`);
    assert.deepEqual(validatePullRequest({ ...pr, body }), [], lines[0]);
    assert.deepEqual(validatePullRequest({ ...pr, body: body.replaceAll("\n", "\r\n") }), [], lines[0]);
  }
  const body = pr.body.replace("`npm test` — passed, including the reconnect regression.", "```text\nnpm test passed the reconnect regression.\n```");
  assert.deepEqual(validatePullRequest({ ...pr, body }), []);
});

test("fenced PR example text cannot supply required metadata", () => {
  const pr = pullRequest();
  const body = pr.body.replace("## AI assistance", "~~~markdown\n## AI assistance");
  assert.ok(validatePullRequest({ ...pr, body }).some(error => error.includes("AI assistance")));

  const breaking = "```text\nBREAKING CHANGE: Read the new ledger_id field instead of id.\n```";
  assert.ok(validatePullRequest({ ...pr, title: "feat(api)!: replace the response schema", body: `${pr.body}\n\n${breaking}` })
    .some(error => error.includes("BREAKING CHANGE")));
  const nonbreaking = pr.body.replace("Updated: docs/CHANGELOG.md describes the reconnect correction.", "Not needed: documentation clarifies the existing review process.");
  assert.deepEqual(validatePullRequest({ title: "docs: explain contribution checks", body: `${nonbreaking}\n\n${breaking}`, files: ["docs/CONTRIBUTING.md"] }), []);
});

test("feature, fix, performance and breaking changes require a changelog diff", () => {
  for (const title of ["feat(accounts): add balance history", "fix(relay): preserve reconnect cursors", "perf(charts): batch stream updates", "refactor(api)!: replace response schema"]) {
    const body = pullRequest().body.replace("Updated: docs/CHANGELOG.md describes the reconnect correction.", "Not needed: implementation detail without a user-visible change.");
    assert.ok(validatePullRequest(pullRequest({ title, body, files: ["src/lib/orion-relay.ts"] })).some(error => error.includes("docs/CHANGELOG.md")), title);
  }
});

test("internal work may explain why no release note is needed", () => {
  const body = pullRequest().body.replace("Updated: docs/CHANGELOG.md describes the reconnect correction.", "Not needed: documentation clarifies the existing review process.");
  assert.deepEqual(validatePullRequest(pullRequest({ title: "docs: explain contribution checks", body, files: ["docs/CONTRIBUTING.md"] })), []);
});

test("changelog claims must agree with the files actually changed", () => {
  assert.ok(validatePullRequest(pullRequest({ files: ["src/lib/orion-relay.ts"] })).some(error => error.includes("docs/CHANGELOG.md")));
  const body = pullRequest().body.replace("Updated: docs/CHANGELOG.md describes the reconnect correction.", "Not needed: documentation clarifies the existing review process.");
  assert.ok(validatePullRequest(pullRequest({ title: "docs: explain contribution checks", body })).some(error => error.includes("Changelog")));
});

test("removed, unchanged and unknown file statuses cannot prove an updated changelog", () => {
  for (const status of ["removed", "unchanged", "unknown", null]) {
    const files = [{ filename: "docs/CHANGELOG.md", status }];
    assert.ok(validatePullRequest(pullRequest({ files })).some(error => error.includes("docs/CHANGELOG.md")), String(status));
  }
});

test("changelog evidence follows the canonical path in either rename direction", () => {
  const away = [{ filename: "docs/RELEASE-HISTORY.md", previous_filename: "docs/CHANGELOG.md", status: "renamed" }];
  assert.ok(validatePullRequest(pullRequest({ files: away })).some(error => error.includes("docs/CHANGELOG.md")));
  const body = pullRequest().body.replace("Updated: docs/CHANGELOG.md describes the reconnect correction.", "Not needed: documentation clarifies the existing review process.");
  assert.ok(validatePullRequest(pullRequest({ title: "docs: move release history", files: away, body })).some(error => error.includes("Changelog")));
  const copy = [{ ...away[0], status: "copied" }];
  assert.deepEqual(validatePullRequest(pullRequest({ title: "docs: copy release history", files: copy, body })), []);

  for (const file of [
    { filename: "docs/CHANGELOG.md", previous_filename: "CHANGELOG.md", status: "renamed" },
    { filename: "docs/CHANGELOG.md", status: "added" },
    { filename: "docs/CHANGELOG.md", status: "modified" },
    { filename: "docs/CHANGELOG.md", status: "changed" },
    { filename: "docs/CHANGELOG.md", previous_filename: "RELEASE-HISTORY.md", status: "copied" },
    { filename: "docs/CHANGELOG.md" },
    { path: "docs/CHANGELOG.md" },
    "docs/CHANGELOG.md",
  ]) {
    assert.deepEqual(validatePullRequest(pullRequest({ files: [file] })), []);
  }
});

test("PR review protects published decompiler engine URLs when the inventory also changes", () => {
  const historical = "public/decompiler/engine-700c68d02b4db2e8.wasm";
  const replacement = "public/decompiler/engine-aaaaaaaaaaaaaaaa.wasm";
  const release = [
    { filename: "docs/CHANGELOG.md", status: "modified" },
    { filename: "public/decompiler/retained-engines.json", status: "modified" },
  ];
  const changes = [
    { filename: historical, status: "removed" },
    { filename: replacement, previous_filename: historical, status: "renamed" },
    { filename: "docs/archived-engine.wasm", previous_filename: historical, status: "renamed" },
  ];
  const errors = changes.map(file => validatePullRequest(pullRequest({ files: [...release, file] })));
  assert.deepEqual(errors, changes.map(() => [`Published decompiler engine must remain available at ${historical}.`]));
});

test("PR review accepts new decompiler engines and manual path-only release evidence", () => {
  const historical = "public/decompiler/engine-700c68d02b4db2e8.wasm";
  const replacement = "public/decompiler/engine-aaaaaaaaaaaaaaaa.wasm";
  const release = ["docs/CHANGELOG.md", "public/decompiler/retained-engines.json"];
  for (const file of [
    { filename: replacement, status: "added" },
    { filename: replacement, previous_filename: historical, status: "copied" },
    { filename: replacement, previous_filename: "tools/rebuild.wasm", status: "renamed" },
    { filename: `docs/${historical.split("/").at(-1)}`, status: "removed" },
    { path: historical },
    { filename: historical },
    historical,
  ]) {
    assert.deepEqual(validatePullRequest(pullRequest({ files: [...release, file] })), []);
  }
});

test("breaking changes explain their migration", () => {
  const pr = pullRequest({ title: "feat(api)!: replace the response schema" });
  assert.ok(validatePullRequest(pr).some(error => error.includes("BREAKING CHANGE")));
  assert.deepEqual(validatePullRequest({ ...pr, body: `${pr.body}\n\nBREAKING CHANGE: Read the new ledger_id field instead of id.` }), []);
});

test("malformed PR metadata fails closed", () => {
  for (const pr of [null, {}, { title: null, body: null, files: null }, pullRequest({ files: [42] })])
    assert.ok(validatePullRequest(pr).length > 0);
});

test("commit messages retain reason, changes and validation with Git comments ignored", () => {
  const message = "fix(relay): preserve reconnect cursors\n\nWhy:\nClients replay records after reconnecting.\n\nChanges:\nForward the last event identifier.\n\nValidation:\nnpm test — passed 324 tests.\n\nRefs: #123\n# git status follows\n";
  assert.deepEqual(validateCommit(message), []);
  assert.deepEqual(validateCommit(message.replace("Forward the last event identifier.", "Forward the last event identifier.\n```")), []);
  assert.ok(validateCommit("fix(relay): preserve reconnect cursors\n").some(error => error.includes("Why")));
  assert.ok(validateCommit(message.replace("npm test — passed 324 tests.", "# npm test passed")).some(error => error.includes("Validation")));
  assert.ok(validateCommit(message.replace("fix(relay):", "fix(relay)!:")).some(error => error.includes("BREAKING CHANGE")));
  assert.deepEqual(validateCommit(`${message}\nBREAKING CHANGE: Read ledger_id instead of id.`.replace("fix(relay):", "fix(relay)!:")), []);
});

test("GitHub's appended PR number does not invalidate a reviewed squash title", () => {
  const title = "fix(relay): preserve reconnect cursors".padEnd(72, "x");
  assert.deepEqual(validateTitle(title), []);
  const message = `${title} (#123)\n\nWhy:\nClients replayed records after reconnecting.\n\nChanges:\nForward the last event identifier.\n\nValidation:\nnpm test passed all reconnect regression checks.\n`;
  assert.deepEqual(validateCommit(message), []);
});

function githubPullRequest(overrides = {}) {
  return { ...pullRequest(), number: 123, changed_files: 1,
    head: { sha: "a".repeat(40) }, base: { sha: "b".repeat(40) }, ...overrides };
}

function loadGitHubFixture(responses, requests = []) {
  return loadGitHubPullRequest({
    repository: "example/explorer", number: 123, token: "test-token",
    fetchImpl: async (url, options) => {
      requests.push(url);
      assert.equal(options.headers.Authorization, "Bearer test-token");
      return { ok: true, json: async () => responses.shift() };
    },
  });
}

test("GitHub file pagination finds release notes beyond the first hundred files", async () => {
  const requests = [];
  const firstPage = Array.from({ length: 100 }, (_, i) => ({ filename: `src/file-${i}.ts` }));
  const metadata = githubPullRequest({ changed_files: 101 });
  const pr = await loadGitHubFixture([metadata, firstPage, [{ filename: "docs/CHANGELOG.md" }], metadata], requests);
  assert.equal(pr.files.length, 101);
  assert.match(requests[2], /per_page=100&page=2$/);
  assert.equal(requests[3], requests[0]);
  assert.deepEqual(validatePullRequest(pr), []);
});

test("GitHub file pages cannot count a repeated filename as a different change", async () => {
  const firstPage = Array.from({ length: 100 }, (_, index) => ({ filename: `src/file-${index}.ts` }));
  const responses = [githubPullRequest({ changed_files: 101 }), firstPage, [{ ...firstPage[99], status: "removed" }]];
  await assert.rejects(loadGitHubFixture(responses), /incomplete or inconsistent file list/);
});

test("GitHub rejects unique file pages collected across different base revisions", async () => {
  const previous = githubPullRequest({ changed_files: 101 });
  const firstPage = [{ filename: "docs/CHANGELOG.md", status: "modified" },
    ...Array.from({ length: 99 }, (_, i) => ({ filename: `old/file-${i}.ts` }))];
  const secondPage = [{ filename: "current/file-100.ts" }];
  const current = { ...previous, base: { sha: "c".repeat(40) } };
  await assert.rejects(loadGitHubFixture([previous, firstPage, secondPage, current]), /revision or file count changed/);
});

test("GitHub rejects changes to the head or the declared file count during collection", async () => {
  const metadata = githubPullRequest();
  const files = [{ filename: "docs/CHANGELOG.md" }];
  for (const update of [{ head: { sha: "c".repeat(40) } }, { changed_files: 2 }]) {
    await assert.rejects(loadGitHubFixture([metadata, files, { ...metadata, ...update }]), /revision or file count changed/);
  }
});

test("GitHub requires matching PR numbers and valid revision fields on both reads", async () => {
  const metadata = githubPullRequest();
  const files = [{ filename: "docs/CHANGELOG.md" }];
  for (const update of [{ number: 124 }, { head: null }, { base: { sha: "short" } }]) {
    const incomplete = { ...metadata, ...update };
    await assert.rejects(loadGitHubFixture([incomplete, files, metadata]), /did not return the requested pull request revision/);
    await assert.rejects(loadGitHubFixture([metadata, files, incomplete]), /did not return the requested pull request revision/);
  }
});

test("GitHub uses the latest title and body after a metadata-only edit", async () => {
  const opening = githubPullRequest({ title: "WIP", body: "Waiting for review notes." });
  const latest = githubPullRequest();
  const pr = await loadGitHubFixture([opening, [{ filename: "docs/CHANGELOG.md", status: "modified" }], latest]);
  assert.equal(pr.title, latest.title);
  assert.equal(pr.body, latest.body);
  assert.deepEqual(validatePullRequest(pr), []);
});

test("GitHub errors and incomplete or oversized diffs cannot produce success", async () => {
  const config = { repository: "example/explorer", number: 123, token: "test-token" };
  await assert.rejects(loadGitHubPullRequest({ ...config, fetchImpl: async () => ({ ok: false, status: 403 }) }), /HTTP 403/);
  await assert.rejects(loadGitHubPullRequest({ ...config, fetchImpl: async () => ({ ok: true, json: async () => ({ changed_files: 3001 }) }) }), /3,000/);
  let calls = 0;
  await assert.rejects(loadGitHubPullRequest({ ...config, fetchImpl: async () => ({ ok: true, json: async () => ++calls === 1 ? githubPullRequest({ changed_files: 101 }) : [] }) }), /incomplete/);
  await assert.rejects(loadGitHubPullRequest({ ...config, token: "" }), /read-only token/);
});

test("the CLI accepts complete PR evidence and returns failure for missing evidence", () => {
  const directory = mkdtempSync(join(tmpdir(), "stellarchain-review-"));
  const file = join(directory, "pr.json");
  const script = fileURLToPath(new URL("../scripts/check-change.mjs", import.meta.url));
  try {
    writeFileSync(file, JSON.stringify(pullRequest()));
    const accepted = spawnSync(process.execPath, [script, "--pr-file", file], { encoding: "utf8" });
    assert.equal(accepted.status, 0, accepted.stderr);
    assert.match(accepted.stdout, /standards passed/);
    writeFileSync(file, JSON.stringify(pullRequest({ body: "No review evidence supplied." })));
    const rejected = spawnSync(process.execPath, [script, "--pr-file", file], { encoding: "utf8" });
    assert.equal(rejected.status, 1);
    assert.match(rejected.stderr, /Validation/);
    const usage = spawnSync(process.execPath, [script], { encoding: "utf8" });
    assert.equal(usage.status, 1);
    assert.match(usage.stderr, /Usage:/);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

const workflowDirectory = new URL(".github/workflows/", repo);
const workflowText = name => readFileSync(new URL(name, workflowDirectory), "utf8");
const pinnedActions = name => [...workflowText(name).matchAll(/^\s*(?:- )?uses: (\S+)(.*)$/gm)];

test("every workflow only reads, pins its actions to commits and bounds each job", () => {
  const names = readdirSync(workflowDirectory).filter(name => /\.ya?ml$/.test(name)).sort();
  assert.deepEqual(names, ["ci.yml", "pr-standards.yml", "wire-live.yml"]);
  for (const name of names) {
    const text = workflowText(name);
    const permissions = /^permissions:\n((?: {2}.+\n)+)/m.exec(text)?.[1].trim().split("\n").map(line => line.trim()) ?? [];
    assert.ok(permissions.length > 0, `${name} declares its permissions`);
    for (const permission of permissions) assert.match(permission, /^[a-z-]+: read$/, `${name} grants ${permission}`);
    // A job may narrow what the workflow grants; nothing in the file may grant a write.
    assert.doesNotMatch(text, /^\s*[a-z-]+:\s*write(?:-all)?\s*$/m, `${name} grants a write permission`);
    const uses = pinnedActions(name);
    assert.ok(uses.length > 0);
    for (const [, action, release] of uses) {
      assert.match(action, /^[\w-]+\/[\w-]+@[0-9a-f]{40}$/, `${name} uses ${action}`);
      assert.match(release, /^ # v\d+\.\d+\.\d+$/, `${name} names the release ${action} was pinned from`);
    }
    const jobs = [...text.matchAll(/^ {4}runs-on: /gm)].length;
    assert.ok(jobs > 0);
    assert.equal([...text.matchAll(/^ {4}timeout-minutes: \d+$/gm)].length, jobs, `${name} bounds every job`);
    assert.equal([...text.matchAll(/persist-credentials: false/g)].length, [...text.matchAll(/uses: actions\/checkout@/g)].length,
      `${name} leaves no token in a checkout`);
  }
});

test("the Orion wire check runs daily and on request, and runs only the read-only check", () => {
  const text = workflowText("wire-live.yml");
  assert.match(text, /^on:\n {2}schedule:\n {4}- cron: "\d{1,2} \d{1,2} \* \* \*"\n {2}workflow_dispatch:\n\n/m);
  assert.match(text, /^permissions:\n {2}contents: read\n\n/m);
  assert.match(text, /^concurrency:\n {2}group: wire-live\n {2}cancel-in-progress: false\n/m);
  // It sends GET requests to the provider: no secret, token, artifact or pull request is involved.
  assert.doesNotMatch(text, /secrets\.|github\.token|upload-artifact|pull_request|env:/);
  const runs = [...text.matchAll(/^\s+(?:- )?run: (.+)$/gm)].map(([, command]) => command);
  assert.deepEqual(runs, ["npm ci", "npm run test:wire:live"]);
  assert.match(text, /node-version-file: \.nvmrc/);
  const scripts = JSON.parse(readFileSync(new URL("package.json", repo), "utf8")).scripts;
  assert.equal(scripts["test:wire:live"], "node scripts/test-wire-live.mjs");
  const ci = new Set(pinnedActions("ci.yml").map(([, action]) => action));
  for (const [, action] of pinnedActions("wire-live.yml")) assert.ok(ci.has(action), `${action} is pinned as CI pins it`);
});

/** The live check with a recorder and a test run that do what the scenario says. */
function wireLiveFixture(t, { recorderStatus = 0, index = { samples: [], missing: [] }, tap = "" }) {
  const root = mkdtempSync(join(tmpdir(), "stellarchain-wire-live-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  for (const folder of ["scripts", "node_modules/tsx/dist"]) mkdirSync(join(root, folder), { recursive: true });
  copyFileSync(new URL("scripts/test-wire-live.mjs", repo), join(root, "scripts/test-wire-live.mjs"));
  const log = join(root, "calls.json");
  writeFileSync(log, "[]");
  const note = `
    const { readFileSync, writeFileSync } = require("node:fs");
    const note = entry => writeFileSync(${JSON.stringify(log)}, JSON.stringify([...JSON.parse(readFileSync(${JSON.stringify(log)}, "utf8")), entry]));
  `;
  writeFileSync(join(root, "scripts/record-wire-fixtures.mjs"), `
    import { createRequire } from "node:module";
    const require = createRequire(import.meta.url);
    ${note}
    const args = process.argv.slice(2), out = args[args.indexOf("--out") + 1];
    note({ recorder: args.filter(arg => arg !== out) });
    if (${JSON.stringify(index)}) writeFileSync(out + "/index.json", ${JSON.stringify(JSON.stringify(index))});
    process.exitCode = ${recorderStatus};
  `);
  writeFileSync(join(root, "node_modules/tsx/dist/cli.mjs"), `
    import { createRequire } from "node:module";
    const require = createRequire(import.meta.url);
    ${note}
    const destinations = process.argv.filter(arg => arg.startsWith("--test-reporter-destination=")).map(arg => arg.split("=")[1]);
    note({ tests: process.argv.slice(2).filter(arg => !arg.startsWith("--test-reporter")), fixtures: process.env.WIRE_FIXTURES === require("node:path").dirname(destinations[1]) });
    if (${JSON.stringify(tap)}) writeFileSync(destinations[1], ${JSON.stringify(tap)});
    process.exitCode = ${/^not ok/m.test(tap) ? 1 : 0};
  `);
  return (env = {}) => {
    const result = spawnSync(process.execPath, ["scripts/test-wire-live.mjs"], { cwd: root, encoding: "utf8", env: { ...process.env, GITHUB_ACTIONS: "", ...env } });
    return { ...result, calls: JSON.parse(readFileSync(log, "utf8")) };
  };
}
const wireTap = (...lines) => `TAP version 13\n${lines.map((line, at) => line.replace("#", String(at + 1))).join("\n")}\n`;
const wireOk = name => `ok # - Orion /path is read as the provider sends it (${name})`;
const wireNotOk = name => `not ok # - Orion /path is read as the provider sends it (${name})`;

test("the live wire check passes when every family was read and decodes", t => {
  const result = wireLiveFixture(t, { tap: wireTap(wireOk("ledgers-live"), wireOk("fee-stats")) })();
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /2 checks passed/);
  // The recorder keeps whole responses, and the checks read the directory it wrote.
  assert.deepEqual(result.calls, [{ recorder: ["--whole", "--out"] }, { tests: ["--test", "tests/wire-contract.test.ts"], fixtures: true }]);
});

test("the live wire check names each family that no longer decodes and exits 1", t => {
  const run = wireLiveFixture(t, { tap: wireTap(wireOk("ledgers-live"), wireNotOk("transactions-live"), wireNotOk("operation-invoke-contract")) });
  const result = run();
  assert.equal(result.status, 1);
  assert.match(result.stderr, /No longer decoded as the app expects: transactions-live, operation-invoke-contract\./);
  assert.doesNotMatch(result.stdout, /::error/);
  assert.match(run({ GITHUB_ACTIONS: "true" }).stdout, /^::error title=Orion wire shape changed::transactions-live, operation-invoke-contract$/m);
});

test("the live wire check exits 75 when the provider could not be read, and says what was not checked", t => {
  const index = { samples: [], missing: [{ name: "fee-stats", reason: "HTTP 502 application/problem+json", unavailable: true }] };
  const run = wireLiveFixture(t, { recorderStatus: 75, index, tap: wireTap(wireOk("ledgers-live")) });
  const result = run();
  assert.equal(result.status, 75);
  assert.match(result.stderr, /Could not be read, so not checked: fee-stats \(HTTP 502 application\/problem\+json\)\./);
  assert.doesNotMatch(result.stderr, /No longer decoded/);
  assert.match(run({ GITHUB_ACTIONS: "true" }).stdout, /^::error title=Orion could not be read::fee-stats \(HTTP 502 application\/problem\+json\)$/m);
});

test("a changed shape outranks an unreadable provider", t => {
  const index = { samples: [], missing: [{ name: "fee-stats", reason: "no response (TimeoutError)", unavailable: true }] };
  const result = wireLiveFixture(t, { recorderStatus: 75, index, tap: wireTap(wireNotOk("ledger")) })();
  assert.equal(result.status, 1);
  assert.match(result.stderr, /Could not be read, so not checked: fee-stats/);
  assert.match(result.stderr, /No longer decoded as the app expects: ledger\./);
});

test("a record that was not at hand is reported without failing the live wire check", t => {
  // None among the newest records, and the one recorded earlier has left the provider's history.
  const index = { samples: [], missing: [{ name: "transaction-failed", reason: "none in the newest records" }, { name: "transaction-fee-bump", reason: "HTTP 404 application/problem+json" }] };
  const result = wireLiveFixture(t, { index, tap: wireTap(wireOk("ledgers-live")) })();
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /Not at hand, so not checked: transaction-failed \(none in the newest records\), transaction-fee-bump \(HTTP 404 application\/problem\+json\)\./);
});

test("the live wire check never passes when nothing was checked", async t => {
  await t.test("the recorder did not finish", step => {
    const result = wireLiveFixture(step, { recorderStatus: 1, index: null })();
    assert.equal(result.status, 1);
    assert.match(result.stderr, /The recorder did not finish; nothing was checked\./);
    assert.deepEqual(result.calls, [{ recorder: ["--whole", "--out"] }], "no check is run on a directory the recorder did not complete");
  });
  await t.test("the checks reported no result", step => {
    const result = wireLiveFixture(step, { tap: "" })();
    assert.equal(result.status, 1);
    assert.match(result.stderr, /No longer decoded as the app expects: no check ran\./);
  });
  await t.test("a failure that is not a sample's is reported by its title", step => {
    const tap = wireTap(wireOk("ledgers-live"), "not ok # - every recorded Orion response has a contract check, and every check has a recording");
    const result = wireLiveFixture(step, { tap })();
    assert.equal(result.status, 1);
    assert.match(result.stderr, /every recorded Orion response has a contract check/);
  });
});

/** The recorder itself, with the provider replaced by the answers in `scenario` (path to a list, one per attempt). */
function recordWire(t, scenario, args) {
  const directory = mkdtempSync(join(tmpdir(), "stellarchain-wire-record-"));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const out = join(directory, "out"), log = join(directory, "requests.log"), stub = join(directory, "provider.mjs");
  writeFileSync(log, "");
  writeFileSync(join(directory, "scenario.json"), JSON.stringify(scenario));
  writeFileSync(stub, `
    import { appendFileSync, readFileSync } from "node:fs";
    const scenario = JSON.parse(readFileSync(${JSON.stringify(join(directory, "scenario.json"))}, "utf8")), attempts = new Map();
    globalThis.fetch = async (input, init = {}) => {
      const url = new URL(String(input)), path = url.pathname + url.search;
      appendFileSync(${JSON.stringify(log)}, JSON.stringify({ origin: url.origin, path, method: init.method ?? "GET", headers: init.headers, redirect: init.redirect, body: init.body ?? null }) + "\\n");
      const answers = scenario[path] ?? [{ status: 404, type: "text/plain", body: "not part of the scenario" }];
      const attempt = attempts.get(path) ?? 0;
      attempts.set(path, attempt + 1);
      const { status, type, body, chunks, unreachable, headers = {} } = answers[Math.min(attempt, answers.length - 1)];
      if (unreachable) throw new TypeError("fetch failed");
      const stream = chunks && new ReadableStream({ start(controller) { for (const chunk of chunks) controller.enqueue(new TextEncoder().encode(chunk)); } });
      return new Response(stream ?? body, { status, headers: { "content-type": type, ...headers } });
    };
  `);
  const script = fileURLToPath(new URL("scripts/record-wire-fixtures.mjs", repo));
  const result = spawnSync(process.execPath, [script, "--out", out, ...args], {
    cwd: fileURLToPath(repo), encoding: "utf8", timeout: 120_000,
    env: { ...process.env, NODE_OPTIONS: `--import=${stub}`, NEXT_PUBLIC_EXPLORER_NETWORK: "" },
  });
  const read = name => readFileSync(join(out, name), "utf8");
  return {
    ...result, read, has: name => existsSync(join(out, name)),
    index: () => JSON.parse(read("index.json")),
    requests: readFileSync(log, "utf8").trim().split("\n").filter(Boolean).map(line => JSON.parse(line)),
  };
}
const wirePins = Object.fromEntries(JSON.parse(readFileSync(new URL("tests/fixtures/wire/index.json", repo), "utf8")).samples.map(sample => [sample.name, sample.path]));
const hal = body => [{ status: 200, type: "application/hal+json; charset=utf-8", body }];
// Spacing, an integer no double holds, and strings that look like structure: a cut must leave all of it alone.
const wireRecords = [
  '{"id":"6","memo":"a,\\"b\\"]","paging_token":"60"}', '{ "id": "5", "n": 9007199254740993 }', '{"id":"4","text":"}],["}',
  '{"id":"3","nested":{"records":[1,2,3]}}', '{"id":"2"}', '{"id":"1","last":"\\\\"}',
];
const wirePage = `{"_links":{"self":{"href":"x"}},"note":"\\"records\\": [1, 2] }","_embedded":{"other":{"records":[9,8,7,6]},"records":[ ${wireRecords.join(" ,\n")} ],"count":6},"has_more":true}`;

test("the recorder keeps a page's newest two records and its last one, and the provider's text for all it keeps", t => {
  const result = recordWire(t, { [wirePins["ledgers-page"]]: hal(wirePage), [wirePins["ledgers-live"]]: hal('{"_embedded":{"records":[{"id":"2"},  {"id":"1"}]}}') }, ["ledgers-page", "ledgers-live"]);
  assert.equal(result.status, 0, result.stderr);
  const kept = [wireRecords[0], wireRecords[1], wireRecords[5]].join(",");
  assert.equal(result.read("ledgers-page.json"), wirePage.replace(wireRecords.join(" ,\n") + " ]", kept + "]"));
  // Fewer records than are kept: the response is written as it arrived.
  assert.equal(result.read("ledgers-live.json"), '{"_embedded":{"records":[{"id":"2"},  {"id":"1"}]}}');
  // The index lists samples in the order they are read, whatever order they were asked for in.
  const [head, page] = result.index().samples;
  assert.equal(head.name, "ledgers-live");
  assert.deepEqual({ ...page, recorded: "" }, {
    name: "ledgers-page", path: wirePins["ledgers-page"], file: "ledgers-page.json", recorded: "", status: 200,
    type: "application/hal+json; charset=utf-8", bytes: Buffer.byteLength(wirePage), records: { kept: 3, of: 6 },
  });
  assert.ok(Math.abs(Date.parse(page.recorded) - Date.now()) < 120_000, "the entry says when it was recorded");
  assert.equal(head.records, undefined);
  assert.deepEqual(result.index().missing, []);
});

test("the recorder keeps every record when asked for whole responses", t => {
  const result = recordWire(t, { [wirePins["ledgers-page"]]: hal(wirePage) }, ["--whole", "ledgers-page"]);
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.read("ledgers-page.json"), wirePage);
  assert.equal(result.index().samples[0].records, undefined);
});

test("the recorder only sends GET requests with an Accept header to the Mainnet origin, and waits out one refusal", t => {
  const refused = { status: 429, type: "application/problem+json", body: "{}", headers: { "retry-after": "1" } };
  const started = Date.now();
  const result = recordWire(t, {
    [wirePins["fee-stats"]]: [refused, ...hal('{"last_ledger":"1"}')],
    [wirePins["problem-not-found"]]: [{ status: 404, type: "application/problem+json; charset=utf-8", body: '{"status":404,"title":"Resource Missing"}' }],
  }, ["fee-stats", "problem-not-found"]);
  assert.equal(result.status, 0, result.stderr);
  assert.ok(Date.now() - started >= 1000, "the Retry-After second was waited");
  assert.equal(result.read("fee-stats.json"), '{"last_ledger":"1"}');
  // A problem document is recorded with the status it is expected to carry.
  assert.equal(result.read("problem-not-found.json"), '{"status":404,"title":"Resource Missing"}');
  assert.equal(result.index().samples.find(sample => sample.name === "problem-not-found").status, 404);
  assert.deepEqual(result.requests.map(request => request.path), [wirePins["fee-stats"], wirePins["fee-stats"], wirePins["problem-not-found"]]);
  for (const request of result.requests) {
    assert.deepEqual({ ...request, path: "" }, { origin: "https://pubnet.stellarchain.io", path: "", method: "GET", headers: { accept: "application/json" }, redirect: "error", body: null });
  }
});

test("the recorder exits 75 and writes nothing for a sample the provider would not serve", t => {
  const failing = { status: 502, type: "application/problem+json; charset=utf-8", body: "{}", headers: { "retry-after": "1" } };
  const result = recordWire(t, {
    [wirePins["fee-stats"]]: [failing],
    [wirePins["order-book"]]: [{ unreachable: true }],
    [wirePins["cex-latest"]]: [{ status: 200, type: "text/html", body: "<html></html>" }],
    [wirePins["ledgers-live"]]: hal('{"_embedded":{"records":[]}}'),
  }, ["fee-stats", "order-book", "cex-latest", "ledgers-live"]);
  assert.equal(result.status, 75);
  assert.ok(!result.has("fee-stats.json") && !result.has("order-book.json") && !result.has("cex-latest.json") && result.has("ledgers-live.json"));
  assert.deepEqual(result.index().missing, [
    { name: "fee-stats", reason: "HTTP 502 application/problem+json; charset=utf-8", unavailable: true },
    { name: "order-book", reason: "no response (TypeError)", unavailable: true },
    { name: "cex-latest", reason: "HTTP 200 text/html", unavailable: true },
  ]);
  // A failing read is tried once more, not more; an answer of the wrong kind is not asked for again.
  const asked = name => result.requests.filter(request => request.path === wirePins[name]).length;
  assert.deepEqual([asked("fee-stats"), asked("order-book"), asked("cex-latest")], [2, 2, 1]);
});

test("the recorder cuts the ledger stream at the end of the event that completes a ledger and a heartbeat", t => {
  const prelude = 'retry: 1000\nevent: open\ndata: "hello"\n\n', ledger = 'id: 7\ndata: {"sequence":7}\n\n', heartbeat = ": heartbeat\n\nevent: heartbeat\ndata: {}\n\n";
  const result = recordWire(t, {
    [wirePins["ledger-stream"]]: [{ status: 200, type: "text/event-stream; charset=utf-8", chunks: [prelude + ledger.slice(0, 9), ledger.slice(9) + heartbeat + 'id: 8\ndata: {"seq'] }],
  }, ["ledger-stream"]);
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.read("ledger-stream.txt"), prelude + ledger + heartbeat);
  assert.deepEqual(result.requests[0].headers, { accept: "text/event-stream" });
});

test("the recorder refuses a sample it does not know", t => {
  const result = recordWire(t, {}, ["no-such-sample"]);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /Unknown sample: no-such-sample/);
  assert.deepEqual(result.requests, []);
});
