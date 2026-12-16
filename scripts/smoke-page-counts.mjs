// Run the actual private Worker, RPC binding and SQLite alarms against a stub provider.
import { strict as assert } from "node:assert";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { setTimeout as wait } from "node:timers/promises";

const require = createRequire(import.meta.url);
const { Miniflare, convertV4MiniflareOptions } = createRequire(require.resolve("wrangler/package.json"))("miniflare");
const output = mkdtempSync(join(tmpdir(), "page-counts-"));
let runtime;
try {
  execFileSync(process.execPath, [join(dirname(require.resolve("wrangler/package.json")), require("wrangler/package.json").bin.wrangler), "deploy", "--dry-run",
    "--config", "wrangler.page-counts.jsonc", "--outdir", output]);
  const attempts = [];
  const binding = { className: "PageCounts", useSQLite: true };
  const compatibilityDate = "2026-10-06";
  runtime = new Miniflare(convertV4MiniflareOptions({ cf: false, workers: [
    {
      name: "site", compatibilityDate,
      modules: true,
      script: `export default { async fetch(request, env) {
        if (new URL(request.url).pathname === "/check") {
          return Response.json(await env.PAGE_COUNTS.getByName("mainnet").checkDelivery());
        }
        const accepted = await env.PAGE_COUNTS.getByName("mainnet").count(new URL(request.url).pathname);
        return new Response(null, {status: accepted ? 202 : 503});
      }}`,
      durableObjects: { PAGE_COUNTS: { ...binding, scriptName: "counter" } },
    },
    {
      name: "counter", compatibilityDate, modulesRoot: output,
      modules: [{ type: "ESModule", path: join(output, "page-counts.js") }],
      durableObjects: { PAGE_COUNTS: binding },
      outboundService: async request => {
        assert.equal(request.url, "https://stats.co/api/event");
        const payload = await request.json();
        const label = new URL(payload.page).pathname;
        assert.deepEqual(payload, { page: "https://stellarchain.io" + label, referrer: "", screen_resolution: "" });
        assert.ok(!JSON.stringify(Object.fromEntries(request.headers)).includes("private-marker"));
        attempts.push({ label, time: Date.now() });
        if (attempts.length === 1) return new Response(null, { status: 429, headers: { "retry-after": "2" } });
        return new Response(null, { status: 204 });
      },
    },
  ] }));
  const count = async path => (await runtime.dispatchFetch("https://example.org" + path, {
    headers: { cookie: "private-marker", "user-agent": "private-marker" },
  })).status;
  assert.equal(await count("/accounts/private-marker"), 503);
  assert.equal(await count("/validators"), 202);
  for (let t = 0; !attempts.length && t < 100; t++) await wait(50);
  assert.equal(attempts.length, 1);
  assert.equal(await count("/search"), 202);
  const health = await (await runtime.dispatchFetch("https://example.org/check")).json();
  assert.equal(health.overdue, false);
  assert.ok(health.pending >= 1);
  assert.equal(attempts.length, 1);
  for (let t = 0; attempts.length < 3 && t < 220; t++) await wait(50);
  assert.deepEqual(attempts.map(attempt => attempt.label).sort(), ["/search", "/validators", "/validators"]);
  assert.ok(attempts[1].time - attempts[0].time >= 1950);
  assert.ok(attempts[2].time - attempts[1].time >= 1200);
  // A filled provider bucket must not reject the next aggregate observation.
  const paths = Array.from({ length: 30 }, (_, i) => "/transactions/" + i.toString(16).padStart(64, "a"));
  const burst = await Promise.all(paths.map(count));
  assert.ok(burst.every(status => status === 202));
  assert.equal(await count("/accounts/private-marker"), 503);
  for (let t = 0; attempts.length < 4 && t < 100; t++) await wait(50);
  assert.ok(paths.includes(attempts[3]?.label));
  console.log("ok   the counter accepts all 30 records and sends an exact transaction path");
  console.log("ok   private page counter accepts Validators, respects Retry-After and sends both labels");
} finally {
  await runtime?.dispose();
  rmSync(output, { recursive: true, force: true });
}
