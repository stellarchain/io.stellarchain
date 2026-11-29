import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "node:test";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, posix } from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync, spawnSync } from "node:child_process";
import { loadGitHubPullRequest, validateCommit, validatePullRequest, validateTitle } from "../scripts/check-change.mjs";


const repo = new URL("../", import.meta.url);

function frozenFixtureCheckout(t) {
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
  const files = ["original.wasm", "expected.rs"].map(path => ({ path, captured: `initial ${path}\n` }));
  const manifest = {
    formatVersion: 1,
    files: files.map(({ path, captured }) => {
      writeFileSync(join(fixtureDirectory, path), captured);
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
  return { fixtureDirectory, files, manifestPath, source, examples, provenancePath,
    run: (...args) => spawnSync(process.execPath, [script, ...args], { encoding: "utf8" }) };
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

test("engineering document links resolve in a clean checkout", () => {
  const tracked = new Set(execFileSync("git", ["ls-files", "-z"], { cwd: repo, encoding: "utf8" }).split("\0"));
  const documents = [
    "README.md", "AGENTS.md", "ARCHITECTURE.md", "CONTRIBUTING.md",
    "architecture/MAP.md", "src/widgets/AUTHORING.md", "src/lib/preview/README.md",
    ...[...tracked].filter(path => /^docs\/[^/]+\.md$/.test(path)),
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
  const widgets = execFileSync("git", ["ls-files", "-z", "src/widgets/stellar/*-preview.tsx"], {
    cwd: repo, encoding: "utf8",
  }).split("\0").filter(Boolean);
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
      "## Changelog\nUpdated: CHANGELOG.md describes the reconnect correction.",
      "## AI assistance\nAI assisted implementation; the author reviewed the diff and test output.",
    ].join("\n\n"),
    files: [{ path: "src/lib/orion-relay.ts" }, { path: "CHANGELOG.md" }],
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
  assert.deepEqual(validatePullRequest(pullRequest({ files: [{ filename: "CHANGELOG.md" }] })), []);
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
  const nonbreaking = pr.body.replace("Updated: CHANGELOG.md describes the reconnect correction.", "Not needed: documentation clarifies the existing review process.");
  assert.deepEqual(validatePullRequest({ title: "docs: explain contribution checks", body: `${nonbreaking}\n\n${breaking}`, files: ["CONTRIBUTING.md"] }), []);
});

test("feature, fix, performance and breaking changes require a changelog diff", () => {
  for (const title of ["feat(accounts): add balance history", "fix(relay): preserve reconnect cursors", "perf(charts): batch stream updates", "refactor(api)!: replace response schema"]) {
    const body = pullRequest().body.replace("Updated: CHANGELOG.md describes the reconnect correction.", "Not needed: implementation detail without a user-visible change.");
    assert.ok(validatePullRequest(pullRequest({ title, body, files: ["src/lib/orion-relay.ts"] })).some(error => error.includes("CHANGELOG.md")), title);
  }
});

test("internal work may explain why no release note is needed", () => {
  const body = pullRequest().body.replace("Updated: CHANGELOG.md describes the reconnect correction.", "Not needed: documentation clarifies the existing review process.");
  assert.deepEqual(validatePullRequest(pullRequest({ title: "docs: explain contribution checks", body, files: ["CONTRIBUTING.md"] })), []);
});

test("changelog claims must agree with the files actually changed", () => {
  assert.ok(validatePullRequest(pullRequest({ files: ["src/lib/orion-relay.ts"] })).some(error => error.includes("CHANGELOG.md")));
  const body = pullRequest().body.replace("Updated: CHANGELOG.md describes the reconnect correction.", "Not needed: documentation clarifies the existing review process.");
  assert.ok(validatePullRequest(pullRequest({ title: "docs: explain contribution checks", body })).some(error => error.includes("Changelog")));
});

test("removed, unchanged and unknown file statuses cannot prove an updated changelog", () => {
  for (const status of ["removed", "unchanged", "unknown", null]) {
    const files = [{ filename: "CHANGELOG.md", status }];
    assert.ok(validatePullRequest(pullRequest({ files })).some(error => error.includes("CHANGELOG.md")), String(status));
  }
});

test("changelog evidence follows the canonical path in either rename direction", () => {
  const away = [{ filename: "docs/RELEASE-HISTORY.md", previous_filename: "CHANGELOG.md", status: "renamed" }];
  assert.ok(validatePullRequest(pullRequest({ files: away })).some(error => error.includes("CHANGELOG.md")));
  const body = pullRequest().body.replace("Updated: CHANGELOG.md describes the reconnect correction.", "Not needed: documentation clarifies the existing review process.");
  assert.ok(validatePullRequest(pullRequest({ title: "docs: move release history", files: away, body })).some(error => error.includes("Changelog")));
  const copy = [{ ...away[0], status: "copied" }];
  assert.deepEqual(validatePullRequest(pullRequest({ title: "docs: copy release history", files: copy, body })), []);

  for (const file of [
    { filename: "CHANGELOG.md", previous_filename: "RELEASE-HISTORY.md", status: "renamed" },
    { filename: "CHANGELOG.md", status: "added" },
    { filename: "CHANGELOG.md", status: "modified" },
    { filename: "CHANGELOG.md", status: "changed" },
    { filename: "CHANGELOG.md", previous_filename: "RELEASE-HISTORY.md", status: "copied" },
    { filename: "CHANGELOG.md" },
    { path: "CHANGELOG.md" },
    "CHANGELOG.md",
  ]) {
    assert.deepEqual(validatePullRequest(pullRequest({ files: [file] })), []);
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

test("GitHub file pagination finds release notes beyond the first hundred files", async () => {
  const requests = [];
  const firstPage = Array.from({ length: 100 }, (_, i) => ({ filename: `src/file-${i}.ts` }));
  const responses = [{ ...pullRequest(), changed_files: 101 }, firstPage, [{ filename: "CHANGELOG.md" }]];
  const pr = await loadGitHubPullRequest({
    repository: "example/explorer", number: 123, token: "test-token",
    fetchImpl: async (url, options) => {
      requests.push(url);
      assert.equal(options.headers.Authorization, "Bearer test-token");
      return { ok: true, json: async () => responses.shift() };
    },
  });
  assert.equal(pr.files.length, 101);
  assert.match(requests[2], /per_page=100&page=2$/);
  assert.deepEqual(validatePullRequest(pr), []);
});

test("GitHub file pages cannot count a repeated filename as a different change", async () => {
  const firstPage = Array.from({ length: 100 }, (_, index) => ({ filename: `src/file-${index}.ts` }));
  const responses = [{ ...pullRequest(), changed_files: 101 }, firstPage, [{ ...firstPage[99], status: "removed" }]];
  await assert.rejects(loadGitHubPullRequest({
    repository: "example/explorer", number: 123, token: "test-token",
    fetchImpl: async () => ({ ok: true, json: async () => responses.shift() }),
  }), /incomplete or inconsistent file list/);
});

test("GitHub errors and incomplete or oversized diffs cannot produce success", async () => {
  const config = { repository: "example/explorer", number: 123, token: "test-token" };
  await assert.rejects(loadGitHubPullRequest({ ...config, fetchImpl: async () => ({ ok: false, status: 403 }) }), /HTTP 403/);
  await assert.rejects(loadGitHubPullRequest({ ...config, fetchImpl: async () => ({ ok: true, json: async () => ({ changed_files: 3001 }) }) }), /3,000/);
  let calls = 0;
  await assert.rejects(loadGitHubPullRequest({ ...config, fetchImpl: async () => ({ ok: true, json: async () => ++calls === 1 ? { changed_files: 101 } : [] }) }), /incomplete/);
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
