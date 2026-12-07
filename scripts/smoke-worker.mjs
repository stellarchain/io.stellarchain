// Serves the built Worker bundle with workerd and checks what only that runtime can show:
// the bundle boots, prerendered pages come from the populated cache, and documents, static
// files and API refusals carry the response policy. Nothing here contacts Orion.
import { spawn, spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { createServer } from "node:net";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const project = fileURLToPath(new URL("../", import.meta.url));
const require = createRequire(import.meta.url);

function cli(name, bin) {
  const manifest = require.resolve(`${name}/package.json`);
  return resolve(dirname(manifest), JSON.parse(readFileSync(manifest, "utf8")).bin[bin]);
}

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

/** The policy static files are served with, as written in `public/_headers`. */
function staticPolicy() {
  const line = readFileSync(resolve(project, "public/_headers"), "utf8")
    .split("\n").find(row => row.trim().startsWith("Content-Security-Policy:"));
  if (!line) throw new Error("public/_headers has no Content-Security-Policy line.");
  return line.trim().slice("Content-Security-Policy:".length).trim();
}

async function waitUntilServing(origin, worker, seconds = 120) {
  for (let second = 0; second < seconds; second += 1) {
    if (worker.exitCode !== null) throw new Error(`wrangler exited with status ${worker.exitCode} before serving.`);
    const served = await fetch(origin, { signal: AbortSignal.timeout(5000) }).then(response => response.body?.cancel().then(() => true), () => false);
    if (served) return;
    await new Promise(next => setTimeout(next, 1000));
  }
  throw new Error(`The Worker did not answer within ${seconds} seconds.`);
}

async function checks(origin) {
  const policy = staticPolicy();
  const failures = [];
  const expect = (name, pass, detail = "") => {
    console.log(`${pass ? "ok  " : "FAIL"} ${name}${pass || !detail ? "" : ` (${detail})`}`);
    if (!pass) failures.push(name);
  };
  const get = (path, init) => fetch(origin + path, { redirect: "manual", signal: AbortSignal.timeout(60_000), ...init });

  const home = await get("/");
  await home.body?.cancel();
  expect("the home document is served", home.status === 200 && /^text\/html/.test(home.headers.get("content-type") ?? ""), `status ${home.status}`);
  expect("documents carry the same policy as static files", home.headers.get("content-security-policy") === policy);
  expect("documents refuse framing and sniffing", home.headers.get("x-frame-options") === "DENY" && home.headers.get("x-content-type-options") === "nosniff");

  const list = await get("/transactions");
  const html = await list.text();
  expect("a prerendered list page is served", list.status === 200, `status ${list.status}`);
  expect("its heading is in the server HTML", /<h1[^>]*>(?:<[^>]+>|\s)*Transactions/.test(html));
  expect("it is read from the populated cache", list.headers.get("x-nextjs-cache") !== "MISS", `x-nextjs-cache ${list.headers.get("x-nextjs-cache")}`);

  const chunk = /\/_next\/static\/chunks\/[^"']+\.js/.exec(html)?.[0];
  expect("the page names a script chunk", Boolean(chunk));
  if (chunk) {
    const script = await get(chunk);
    await script.body?.cancel();
    expect("fingerprinted chunks are immutable", script.status === 200 && /immutable/.test(script.headers.get("cache-control") ?? ""), script.headers.get("cache-control") ?? "no cache-control");
    expect("static files carry the policy", script.headers.get("content-security-policy") === policy && script.headers.get("x-content-type-options") === "nosniff");
  }

  const stream = await get("/stellar-live-worker.js");
  await stream.body?.cancel();
  expect("the live-stream worker script is served", stream.status === 200 && /javascript/.test(stream.headers.get("content-type") ?? ""), `status ${stream.status}`);

  const missing = await get("/smoke-check-missing-page");
  await missing.body?.cancel();
  expect("an unknown route is a 404 with the policy", missing.status === 404 && missing.headers.get("content-security-policy") === policy, `status ${missing.status}`);

  const refused = await get("/api/orion/smoke-check-unlisted");
  await refused.body?.cancel();
  expect("the relay refuses an unlisted path itself", refused.status >= 400 && refused.status < 500, `status ${refused.status}`);

  const logo = await get("/api/asset-logos/not-a-hash");
  await logo.body?.cancel();
  expect("the logo route refuses a name that is not a hash itself", logo.status === 400 && logo.headers.get("cache-control") === "no-store", `status ${logo.status}`);

  // Alerts: every answer below is decided by the relay before Orion is asked.
  const rules = await get("/api/alerts/rules");
  expect("Worker variables reach the alerts relay", rules.status === 200 && (await rules.json()).count === 0, `status ${rules.status}`);
  const post = (headers, body = "{}") => get("/api/alerts/rules", { method: "POST", headers, body });
  const status = async headers => {
    const response = await post(headers);
    await response.body?.cancel();
    return response.status;
  };
  const crossSite = await status({ origin: "https://attacker.example", "sec-fetch-site": "cross-site", "content-type": "application/json" });
  expect("a cross-site alert change is refused", crossSite === 403, `status ${crossSite}`);
  const foreign = await status({ origin: "https://attacker.example", "content-type": "application/json" });
  expect("so is one from a browser that only names the page's origin", foreign === 403, `status ${foreign}`);
  // A refusal for the body's type shows the request passed the origin check and was counted.
  const own = await status({ origin, "content-type": "text/plain" });
  expect("this site's page is recognised by the host it addressed", own === 415, `status ${own}`);
  const heard = [own];
  for (let attempt = 1; attempt < 11; attempt += 1) heard.push(await status({ "sec-fetch-site": "same-origin", "content-type": "text/plain" }));
  expect("ten changes a minute are heard and the eleventh is limited", heard.slice(0, 10).every(code => code === 415) && heard[10] === 429, heard.join(" "));
  return failures;
}

async function main() {
  if (!existsSync(resolve(project, ".open-next/worker.js"))) {
    throw new Error("No Worker bundle. Run `npm run build:cloudflare` first.");
  }
  const env = { ...process.env, WRANGLER_SEND_METRICS: "false", CI: "1" };
  delete env.CLOUDFLARE_ENV;
  // A deploy uploads prerendered pages with the static files; a local run must place them the same way.
  const populated = spawnSync(process.execPath, [cli("@opennextjs/cloudflare", "opennextjs-cloudflare"), "populateCache", "local"], { cwd: project, env, encoding: "utf8" });
  if (populated.status !== 0) throw new Error(`Populating the prerender cache failed:\n${populated.stdout}${populated.stderr}`);

  const port = await freePort();
  const origin = `http://127.0.0.1:${port}`;
  let log = "";
  const worker = spawn(process.execPath, [
    cli("wrangler", "wrangler"), "dev", "--port", String(port), "--ip", "127.0.0.1", "--show-interactive-dev-session=false",
    // Placeholders: they mark the alerts relay as configured so its refusals can be observed.
    "--var", "ORION_ALERTS_TOKEN:smoke-check", "--var", "ORION_ALERTS_COOKIE_SECRET:smoke-check",
  ], { cwd: project, env, detached: true, stdio: ["ignore", "pipe", "pipe"] });
  for (const output of [worker.stdout, worker.stderr]) output.on("data", chunk => { log += chunk; });
  const stop = () => { try { process.kill(-worker.pid, "SIGTERM"); } catch { /* already gone */ } };
  process.once("SIGINT", () => { stop(); process.exit(130); });
  try {
    await waitUntilServing(origin, worker);
    const failures = await checks(origin);
    const errors = log.split("\n").filter(line => /\[ERROR\]/.test(line));
    if (errors.length) {
      console.log(`FAIL the Worker logged no errors\n${errors.slice(0, 10).join("\n")}`);
      failures.push("worker log");
    } else {
      console.log("ok   the Worker logged no errors");
    }
    return failures.length ? 1 : 0;
  } catch (error) {
    console.error(`${error.message}\n${log.slice(-4000)}`);
    return 1;
  } finally {
    stop();
  }
}

process.exitCode = await main().catch(error => { console.error(error.message); return 1; });
