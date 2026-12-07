// Holds each route's first-load JavaScript to scripts/route-budget.json.
//
// What is measured is what a visitor's browser is told to fetch: every script chunk the
// served HTML of a route names, compressed. The production build is served locally and only
// its own pages are read. Outbound requests are refused, so nothing here contacts Orion.
//
//   npm run build && npm run check:budget          compare with the recorded budgets
//   npm run check:budget -- --update               record what the build measures now
import { spawn } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { createServer } from "node:net";
import { dirname, resolve } from "node:path";
import { gzipSync } from "node:zlib";

const project = process.cwd();
const require = createRequire(resolve(project, "package.json"));
const budgetFile = resolve(project, "scripts/route-budget.json");
const chunkDirectory = resolve(project, ".next/static/chunks");
// Room for a build to vary and for small edits. An SDK that slips back into a page costs far more.
const HEADROOM = 1.03;

function freePort() {
  return new Promise((done, fail) => {
    const server = createServer();
    server.once("error", fail);
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      server.close(() => done(port));
    });
  });
}

function nextCli() {
  const manifest = require.resolve("next/package.json");
  return resolve(dirname(manifest), JSON.parse(readFileSync(manifest, "utf8")).bin.next);
}

async function waitUntilServing(origin, server, seconds = 60) {
  for (let second = 0; second < seconds; second += 1) {
    if (server.exitCode !== null) throw new Error(`The production server exited with status ${server.exitCode} before serving.`);
    const served = await fetch(origin, { signal: AbortSignal.timeout(5000) }).then(response => response.body?.cancel().then(() => true), () => false);
    if (served) return;
    await new Promise(next => setTimeout(next, 500));
  }
  throw new Error(`The production server did not answer within ${seconds} seconds.`);
}

const compressed = new Map();
function compressedBytes(name) {
  if (!compressed.has(name)) {
    const file = resolve(chunkDirectory, name);
    if (!file.startsWith(chunkDirectory) || !existsSync(file)) throw new Error(`The page names ${name}, which the build does not contain.`);
    compressed.set(name, gzipSync(readFileSync(file), { level: 9 }).length);
  }
  return compressed.get(name);
}

/** Kilobytes of compressed JavaScript named by one route's HTML. */
async function firstLoad(origin, route) {
  const response = await fetch(origin + route, { redirect: "manual", signal: AbortSignal.timeout(60_000) });
  const html = await response.text();
  if (response.status !== 200) throw new Error(`${route} answered ${response.status}, not a page.`);
  const chunks = new Set(Array.from(html.matchAll(/\/_next\/static\/chunks\/([\w.~-]+\.js)/g), match => match[1]));
  if (!chunks.size) throw new Error(`${route} names no script chunk.`);
  let bytes = 0;
  for (const chunk of chunks) bytes += compressedBytes(chunk);
  return bytes / 1024;
}

async function main() {
  if (!existsSync(resolve(project, ".next/BUILD_ID"))) throw new Error("There is no production build to measure. Run `npm run build` first.");
  const recorded = JSON.parse(readFileSync(budgetFile, "utf8"));
  const routes = Object.keys(recorded.routes);
  const update = process.argv.includes("--update");

  const port = await freePort();
  const origin = `http://127.0.0.1:${port}`;
  const unreachable = "http://127.0.0.1:9";
  const server = spawn(process.execPath, [nextCli(), "start", "--hostname", "127.0.0.1", "--port", String(port)], {
    cwd: project,
    stdio: ["ignore", "ignore", "inherit"],
    env: {
      ...process.env, NODE_USE_ENV_PROXY: "1", NO_PROXY: "localhost,127.0.0.1", no_proxy: "localhost,127.0.0.1",
      HTTP_PROXY: unreachable, http_proxy: unreachable, HTTPS_PROXY: unreachable, https_proxy: unreachable,
    },
  });
  const stop = () => { try { server.kill("SIGTERM"); } catch { /* already gone */ } };
  process.once("SIGINT", () => { stop(); process.exit(130); });

  const measured = {};
  try {
    await waitUntilServing(origin, server);
    for (const route of routes) measured[route] = await firstLoad(origin, route);
  } finally {
    stop();
  }

  if (update) {
    const budgets = Object.fromEntries(routes.map(route => [route, Math.ceil(measured[route] * HEADROOM)]));
    writeFileSync(budgetFile, `${JSON.stringify({ ...recorded, routes: budgets }, null, 2)}\n`);
    console.log(`Recorded ${routes.length} budgets in scripts/route-budget.json.`);
    return 0;
  }

  const over = [];
  for (const route of routes) {
    const kilobytes = Math.ceil(measured[route]), budget = recorded.routes[route];
    const verdict = kilobytes > budget ? "OVER" : "ok  ";
    console.log(`${verdict} ${route.padEnd(84)} ${String(kilobytes).padStart(4)} KB of ${String(budget).padStart(4)}`);
    if (kilobytes > budget) over.push(`${route} is ${kilobytes - budget} KB over`);
  }
  if (!over.length) return 0;
  console.error(`\nFirst-load JavaScript is over budget: ${over.join("; ")}.`);
  console.error("A page that imports @stellar/stellar-sdk outside a lazily loaded part is the usual cause.");
  console.error("If the growth is intended, run `npm run check:budget -- --update` and commit scripts/route-budget.json.");
  return 1;
}

process.exitCode = await main().catch(error => { console.error(error.message); return 1; });
