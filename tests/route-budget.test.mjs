import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomBytes } from "node:crypto";
import { gzipSync } from "node:zlib";
import test from "node:test";

// The budget check serves a production build and adds up the scripts each page names. Here
// the build is a handful of files and `next start` a few lines, so every verdict can be checked.

/** Bytes that do not compress, so a chunk's cost is its size. */
const noise = kilobytes => randomBytes(kilobytes * 1024).toString("base64").slice(0, kilobytes * 1024);

function fixture(context, { pages, budgets, chunks, build = true }) {
  const root = mkdtempSync(join(tmpdir(), "stellarchain-budget-"));
  context.after(() => rmSync(root, { recursive: true, force: true }));
  mkdirSync(join(root, "scripts"));
  mkdirSync(join(root, "node_modules/next"), { recursive: true });
  mkdirSync(join(root, ".next/static/chunks"), { recursive: true });
  cpSync(new URL("../scripts/check-route-budget.mjs", import.meta.url), join(root, "scripts/check-route-budget.mjs"));
  writeFileSync(join(root, "package.json"), "{}");
  writeFileSync(join(root, "scripts/route-budget.json"), JSON.stringify({ measure: "kept as written", routes: budgets }));
  if (build) writeFileSync(join(root, ".next/BUILD_ID"), "fixture");
  for (const [name, content] of Object.entries(chunks)) writeFileSync(join(root, ".next/static/chunks", name), content);
  writeFileSync(join(root, "node_modules/next/package.json"), JSON.stringify({ bin: { next: "cli.cjs" } }));
  // `next start --hostname 127.0.0.1 --port <port>`, serving the fixture's pages and recording its environment.
  writeFileSync(join(root, "node_modules/next/cli.cjs"), `
    const pages = ${JSON.stringify(pages)};
    const port = Number(process.argv[process.argv.indexOf("--port") + 1]);
    require("node:fs").writeFileSync(${JSON.stringify(join(root, "server-env.json"))}, JSON.stringify({
      argv: process.argv.slice(2), proxy: process.env.HTTPS_PROXY, useProxy: process.env.NODE_USE_ENV_PROXY, noProxy: process.env.NO_PROXY,
    }));
    require("node:http").createServer((request, response) => {
      const page = pages[request.url];
      if (!page) { response.writeHead(404); response.end("not found"); return; }
      response.writeHead(page.status ?? 200, { "content-type": "text/html" });
      response.end(page.html);
    }).listen(port, "127.0.0.1");
  `);
  const run = (...args) => spawnSync(process.execPath, ["scripts/check-route-budget.mjs", ...args], { cwd: root, encoding: "utf8", timeout: 60_000 });
  return { root, run, recorded: () => JSON.parse(readFileSync(join(root, "scripts/route-budget.json"), "utf8")) };
}

const script = name => `<script src="/_next/static/chunks/${name}" async></script>`;
const shell = noise(40), list = noise(20), detail = noise(60);
const chunks = { "shell.js": shell, "list.js": list, "detail.js": detail };
const kilobytes = (...contents) => contents.reduce((sum, content) => sum + gzipSync(content, { level: 9 }).length, 0) / 1024;
const pages = {
  "/": { html: `<html>${script("shell.js")}</html>` },
  "/list": { html: `<html>${script("shell.js")}${script("list.js")}</html>` },
  "/detail/1": { html: `<html>${script("shell.js")}<link rel="preload" as="script" href="/_next/static/chunks/detail.js"/><script>self.__next_f.push([1,"/_next/static/chunks/detail.js"])</script></html>` },
};

test("every route within its budget passes, and each is listed with what it loads", (context) => {
  const budgets = { "/": Math.ceil(kilobytes(shell)), "/list": Math.ceil(kilobytes(shell, list)), "/detail/1": Math.ceil(kilobytes(shell, detail)) + 5 };
  const { run } = fixture(context, { pages, budgets, chunks });
  const result = run();
  assert.equal(result.status, 0, result.stderr);
  for (const route of Object.keys(budgets)) assert.match(result.stdout, new RegExp(`^ok\\s+${route.replace("/", "\\/")}\\s`, "m"));
  assert.doesNotMatch(result.stdout, /OVER/);
});

test("a chunk named twice on a page is counted once", (context) => {
  // The detail page names detail.js in a preload and again in its payload.
  const { run } = fixture(context, { pages, budgets: { "/detail/1": Math.ceil(kilobytes(shell, detail)) }, chunks });
  assert.equal(run().status, 0);
});

test("a route over its budget fails and is named with the overrun", (context) => {
  const budgets = { "/": Math.ceil(kilobytes(shell)), "/list": Math.ceil(kilobytes(shell, list)) - 7 };
  const { run } = fixture(context, { pages, budgets, chunks });
  const result = run();
  assert.equal(result.status, 1);
  assert.match(result.stdout, /^OVER \/list\s/m);
  assert.match(result.stdout, /^ok\s+\/\s/m);
  assert.match(result.stderr, /\/list is 7 KB over/);
  assert.match(result.stderr, /check:budget -- --update/);
  assert.doesNotMatch(result.stderr, /\/ is \d+ KB over/);
});

test("the check does not rewrite the budgets; --update records what the build measures, with headroom", (context) => {
  const budgets = { "/": 1, "/list": 1 };
  const { run, recorded } = fixture(context, { pages, budgets, chunks });
  assert.equal(run().status, 1);
  assert.deepEqual(recorded().routes, budgets);
  const result = run("--update");
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(recorded(), {
    measure: "kept as written",
    routes: { "/": Math.ceil(kilobytes(shell) * 1.03), "/list": Math.ceil(kilobytes(shell, list) * 1.03) },
  });
  assert.equal(run().status, 0, "the recorded budgets hold for the build they were measured on");
});

test("the server is started on a local port with outbound requests refused", (context) => {
  const { root, run } = fixture(context, { pages, budgets: { "/": 100 }, chunks });
  assert.equal(run().status, 0);
  const server = JSON.parse(readFileSync(join(root, "server-env.json"), "utf8"));
  assert.deepEqual(server.argv.slice(0, 3), ["start", "--hostname", "127.0.0.1"]);
  assert.equal(server.useProxy, "1");
  assert.equal(server.proxy, "http://127.0.0.1:9");
  assert.equal(server.noProxy, "localhost,127.0.0.1");
});

test("what cannot be measured fails with its reason, never as a pass", async (context) => {
  await context.test("no production build", (step) => {
    const result = fixture(step, { pages, budgets: { "/": 100 }, chunks, build: false }).run();
    assert.equal(result.status, 1);
    assert.match(result.stderr, /no production build/);
  });
  await context.test("a route that is not a page", (step) => {
    const result = fixture(step, { pages, budgets: { "/": 100, "/missing": 100 }, chunks }).run();
    assert.equal(result.status, 1);
    assert.match(result.stderr, /\/missing answered 404/);
  });
  await context.test("a page that names no script", (step) => {
    const result = fixture(step, { pages: { "/": { html: "<html></html>" } }, budgets: { "/": 100 }, chunks }).run();
    assert.equal(result.status, 1);
    assert.match(result.stderr, /names no script chunk/);
  });
  await context.test("a page that names a chunk the build does not contain", (step) => {
    const result = fixture(step, { pages: { "/": { html: `<html>${script("gone.js")}</html>` } }, budgets: { "/": 100 }, chunks }).run();
    assert.equal(result.status, 1);
    assert.match(result.stderr, /gone\.js, which the build does not contain/);
  });
  await context.test("a failed update leaves the recorded budgets alone", (step) => {
    const { run, recorded } = fixture(step, { pages, budgets: { "/": 5, "/missing": 5 }, chunks });
    assert.equal(run("--update").status, 1);
    assert.deepEqual(recorded().routes, { "/": 5, "/missing": 5 });
  });
});
