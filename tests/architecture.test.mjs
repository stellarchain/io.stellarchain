import assert from "node:assert/strict";
import { globSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { architectureViolations, buildSourceGraph, findCycles } from "../scripts/check-architecture.mjs";
import { EXPLORER_NETWORKS } from "../src/lib/orion-origin.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));

test("application imports respect ownership and have no dependency cycles", () => {
  const graph = buildSourceGraph(root);
  assert.ok(graph.modules.includes("src/app/layout.tsx"));
  assert.ok(graph.edges.some(edge => edge.to === "src/lib/orion-relay.ts"));
  assert.deepEqual(architectureViolations(graph), []);
});

function assertNoEagerDependencies(entries, onDemand) {
  const graph = buildSourceGraph(root);
  const imports = Map.groupBy(
    graph.edges.filter(edge => edge.kind === "runtime" && edge.to),
    edge => edge.from,
  );
  for (const entry of entries) {
    assert.ok(graph.modules.includes(entry), `Missing entry module ${entry}`);
    const seen = new Set();
    const pending = [[entry]];
    while (pending.length) {
      const path = pending.pop();
      const file = path.at(-1);
      if (seen.has(file)) continue;
      assert.ok(!onDemand.has(file), `Eager dependency: ${path.join(" -> ")}`);
      seen.add(file);
      for (const edge of imports.get(file) ?? []) pending.push([...path, edge.to]);
    }
  }
}

test("eager shell and shared preview imports exclude on-demand record readers", () => {
  assertNoEagerDependencies([
    "src/components/application-shell32.tsx",
    "src/components/explorer/entity-controls.tsx",
    "src/lib/explorer-breadcrumbs.ts",
  ], new Set([
    "src/lib/asset-markets.ts",
    "src/lib/entity-preview.ts",
    "src/lib/market-detail.ts",
    "src/lib/market-history.ts",
    "src/lib/transaction-detail-model.ts",
    "src/lib/transaction-detail-read.ts",
    "src/lib/transaction-evidence.ts",
  ]));
});

test("record metadata and share cards do not load record readers or pricing schemas", () => {
  assertNoEagerDependencies([
    "src/lib/entity-metadata.ts",
    "src/lib/share-card-text.ts",
  ], new Set([
    "src/lib/cex-prices.ts",
    "src/lib/effects.ts",
    "src/lib/operation-detail-read.ts",
    "src/lib/pool-detail.ts",
  ]));
});

test("application and tooling keep Orion origins in the fixed deployment registry", () => {
  const paths = globSync("{src,public,scripts}/**/*.{js,jsx,mjs,cjs,ts,tsx,mts,cts}", { cwd: root });
  const origins = Object.values(EXPLORER_NETWORKS).map(network => network.origin);
  assert.equal(new Set(origins).size, 3);
  for (const origin of origins) {
    const occurrences = paths.filter(path => readFileSync(join(root, path), "utf8").includes(origin));
    assert.deepEqual(occurrences, [join("src", "lib", "orion-origin.mjs")]);
  }
});

function graphFixture(context, files) {
  const root = mkdtempSync(join(tmpdir(), "stellarchain-architecture-"));
  context.after(() => rmSync(root, { recursive: true, force: true }));
  writeFileSync(join(root, "tsconfig.json"), JSON.stringify({
    compilerOptions: {
      moduleResolution: "bundler",
      paths: { "@/*": ["./src/*"], "@fixtures/*": ["./tests/fixtures/*"] },
    },
  }));
  for (const [name, contents] of Object.entries(files)) {
    const path = join(root, name);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, contents);
  }
  return buildSourceGraph(root);
}

test("the source graph resolves aliases and detects both type and lazy cycles", context => {
  const graph = graphFixture(context, {
    "src/lib/type-a.ts": 'import { type B } from "@/lib/type-b"; export type A = B;',
    "src/lib/type-b.ts": 'export type A = import("./type-a").A; export type B = number;',
    "src/lib/lazy-a.ts": 'export const load = () => import("@/lib/lazy-b");',
    "src/lib/lazy-b.ts": 'export { load } from "./lazy-a";',
  });
  const lazyCycle = ["src/lib/lazy-a.ts", "src/lib/lazy-b.ts"];
  const typeCycle = ["src/lib/type-a.ts", "src/lib/type-b.ts"];
  assert.deepEqual(findCycles(graph), [lazyCycle]);
  assert.deepEqual(findCycles(graph, true), [lazyCycle, typeCycle]);
  assert.deepEqual(architectureViolations(graph), [lazyCycle, typeCycle].map(group => `Dependency cycle: ${group.join(", ")}`));
});

test("guard rejects reverse imports, browser relay imports, and vendor runtime leaks", context => {
  const graph = graphFixture(context, {
    "src/app/api/orion/[[...path]]/route.ts": 'export { relay } from "@/lib/orion-gateway";',
    "src/app/api/evidence/transactions/[id]/route.ts": 'export { relay } from "@/lib/orion-gateway";',
    "src/lib/orion-gateway.ts": 'export { relay } from "./orion-relay";',
    "src/components/view.tsx": 'import { relay } from "@/lib/orion-relay";\nimport { Button } from "@/registry/antuikit/ui/button";\nimport type { Theme } from "antd";',
    "src/app/api/internal.ts": 'export { relay } from "@/lib/orion-relay";',
    "src/components/other.tsx": 'export const load = () => import("@/app/api/internal");',
    "src/lib/orion-relay.ts": "export const relay = 1;",
    "src/lib/value.ts": 'import type { Props } from "../components/view";',
    "src/registry/antuikit/ui/button.tsx": 'export { Button } from "../lib/ant-bridge";',
    "src/registry/antuikit/lib/ant-bridge.ts": 'export { Button } from "antd";',
  });
  assert.deepEqual(architectureViolations(graph), [
    "src/app/api/internal.ts:1 imports src/lib/orion-relay.ts. Load a server relay only from its API route.",
    "src/components/other.tsx:1 imports src/app/api/internal.ts. Use the HTTP interface to the API.",
    "src/components/view.tsx:1 imports src/lib/orion-relay.ts. Load a server relay only from its API route.",
    "src/lib/value.ts:1 imports src/components/view.tsx. Libraries cannot import application or presentation modules.",
    "src/components/view.tsx:2 imports @/registry/antuikit/ui/button. Ant Design runtime stays in the vendored registry.",
  ]);
});

test("computed module names cannot bypass dependency checks", context => {
  const graph = graphFixture(context, {
    "src/lib/a.ts": 'const path = "../components/view"; export const load = () => require(path);',
    "src/lib/b.ts": 'export const load = (name: string) => import(`../components/${name}`);',
  });
  assert.deepEqual(architectureViolations(graph), [
    "src/lib/a.ts:1 has a computed runtime import. Use a literal so its dependency can be checked.",
    "src/lib/b.ts:1 has a computed lazy import. Use a literal so its dependency can be checked.",
  ]);
});

test("only declared evidence, SDK and record page routes may use the shared Orion gateway", context => {
  const graph = graphFixture(context, {
    "src/app/api/evidence/payments/[id]/route.ts": 'import { read } from "@/lib/orion-gateway"; export const GET = read;',
    "src/app/api/evidence/transactions/[id]/route.ts": 'import { read } from "@/lib/orion-gateway"; export const GET = read;',
    "src/app/api/other/route.ts": 'import { read } from "@/lib/orion-gateway"; export const GET = read;',
    "src/app/transactions/[id]/page.tsx": 'import { read } from "@/lib/orion-gateway"; export default read;',
    "src/app/ledgers/[id]/page.tsx": 'import { read } from "@/lib/orion-gateway"; export default read;',
    "src/app/accounts/[id]/page.tsx": 'import { read } from "@/lib/orion-gateway"; export default read;',
    "src/components/explorer/entity-route.tsx": 'import { read } from "@/lib/orion-gateway"; export const view = read;',
    "src/lib/orion-gateway.ts": 'export const read = 1;',
  });
  assert.deepEqual(architectureViolations(graph), [
    "src/app/accounts/[id]/page.tsx:1 imports src/lib/orion-gateway.ts. Load the Orion gateway only from an approved route.",
    "src/app/api/other/route.ts:1 imports src/lib/orion-gateway.ts. Load the Orion gateway only from an approved route.",
    "src/components/explorer/entity-route.tsx:1 imports src/lib/orion-gateway.ts. Load the Orion gateway only from an approved route.",
  ]);
});

test("application source cannot import test fixtures", context => {
  const graph = graphFixture(context, {
    "src/loaded-record.ts": 'export { record } from "../tests/fixtures/record";',
    "src/view.ts": 'import { record } from "@fixtures/record"; export const asset = record.asset;',
    "tests/fixtures/record.ts": 'export const record = { asset: "XLM" };',
  });
  assert.deepEqual(architectureViolations(graph), [
    "src/loaded-record.ts:1 imports tests/fixtures/record.ts. Test fixtures must stay outside application source.",
    "src/view.ts:1 imports tests/fixtures/record.ts. Test fixtures must stay outside application source.",
  ]);
});

test("route handlers expose only the explorer's read methods", context => {
  const graph = graphFixture(context, {
    "src/app/api/direct/route.ts": 'export function POST() { return new Response(); }\nexport const { PUT } = { PUT: POST };',
    "src/app/local/route.js": 'const handler = () => new Response();\nexport { handler as PATCH };',
    "src/app/reexport/route.ts": 'export { handler as DELETE } from "../shared";',
    "src/app/read/route.ts": 'export { handler as GET, handler as HEAD, handler as OPTIONS } from "../shared";\nexport type { POST } from "../shared";\nexport type * from "../shared";',
    "src/app/shared.ts": 'export const handler = () => new Response();\nexport const POST = handler;',
    "src/lib/route.ts": 'export const POST = "ordinary source export";',
  });
  assert.deepEqual(architectureViolations(graph), [
    "src/app/api/direct/route.ts:1 exports POST outside the explorer's read-only HTTP methods.",
    "src/app/api/direct/route.ts:2 exports PUT outside the explorer's read-only HTTP methods.",
    "src/app/local/route.js:2 exports PATCH outside the explorer's read-only HTTP methods.",
    "src/app/reexport/route.ts:1 exports DELETE outside the explorer's read-only HTTP methods.",
  ]);
});

test("route handlers name their runtime exports explicitly", context => {
  const graph = graphFixture(context, {
    "src/app/route.ts": 'export * from "./shared";',
    "src/app/shared.ts": 'export * from "./handlers";',
    "src/app/handlers.ts": 'export const GET = () => new Response();',
  });
  assert.deepEqual(architectureViolations(graph), [
    "src/app/route.ts:1 must use explicit ES module exports so the route methods can be checked.",
  ]);
});

test("only the exact contract Read route may export a simulation POST", context => {
  const graph = graphFixture(context, {
    "src/app/api/contracts/read/route.ts": 'export { read as POST, read as PUT } from "@/lib/contract-read-relay";',
    "src/app/api/contracts/read/other/route.ts": 'export { read as POST } from "@/lib/contract-read-relay";',
    "src/components/read.tsx": 'import { read } from "@/lib/contract-read-relay";',
    "src/lib/contract-read-relay.ts": "export const read = () => new Response();",
  });
  assert.deepEqual(architectureViolations(graph), [
    "src/app/api/contracts/read/other/route.ts:1 imports src/lib/contract-read-relay.ts. Load a server relay only from its API route.",
    "src/components/read.tsx:1 imports src/lib/contract-read-relay.ts. Load a server relay only from its API route.",
    "src/app/api/contracts/read/other/route.ts:1 exports POST outside the explorer's read-only HTTP methods.",
    "src/app/api/contracts/read/route.ts:1 exports PUT outside the explorer's read-only HTTP methods.",
  ]);
});

test("only the browser telemetry route may load the log relay and expose its POST", context => {
  const graph = graphFixture(context, {
    "src/app/api/telemetry/browser/route.ts": 'export { submit as POST, submit as PUT } from "@/lib/browser-error-log-relay";',
    "src/app/api/telemetry/other/route.ts": 'export { submit as POST } from "@/lib/browser-error-log-relay";',
    "src/components/report.tsx": 'import { submit } from "@/lib/browser-error-log-relay";',
    "src/lib/browser-error-log-relay.ts": "export const submit = () => new Response();",
  });
  assert.deepEqual(architectureViolations(graph), [
    "src/app/api/telemetry/other/route.ts:1 imports src/lib/browser-error-log-relay.ts. Load a server relay only from its API route.",
    "src/components/report.tsx:1 imports src/lib/browser-error-log-relay.ts. Load a server relay only from its API route.",
    "src/app/api/telemetry/browser/route.ts:1 exports PUT outside the explorer's read-only HTTP methods.",
    "src/app/api/telemetry/other/route.ts:1 exports POST outside the explorer's read-only HTTP methods.",
  ]);
});

test("only the page count route may load the page relay and expose its POST", context => {
  const graph = graphFixture(context, {
    "src/app/api/telemetry/page/route.ts": 'export { submit as POST, submit as PUT } from "@/lib/page-view-relay";',
    "src/app/api/telemetry/other/route.ts": 'export { submit as POST } from "@/lib/page-view-relay";',
    "src/components/report.tsx": 'import { submit } from "@/lib/page-view-relay";',
    "src/lib/page-view-relay.ts": "export const submit = () => new Response();",
  });
  assert.deepEqual(architectureViolations(graph), [
    "src/app/api/telemetry/other/route.ts:1 imports src/lib/page-view-relay.ts. Load a server relay only from its API route.",
    "src/components/report.tsx:1 imports src/lib/page-view-relay.ts. Load a server relay only from its API route.",
    "src/app/api/telemetry/other/route.ts:1 exports POST outside the explorer's read-only HTTP methods.",
    "src/app/api/telemetry/page/route.ts:1 exports PUT outside the explorer's read-only HTTP methods.",
  ]);
});

test("federation and epoch readers stay inside their server owners", context => {
  const graph = graphFixture(context, {
    "src/app/api/federation/route.ts": 'export { read as GET } from "@/lib/federation-relay";',
    "src/app/api/network-epoch/route.ts": 'export { read as GET } from "@/lib/network-epoch-relay";',
    "src/lib/orion-relay.ts": 'import { read } from "./network-epoch-relay";',
    "src/components/invalid.tsx": 'import { read } from "@/lib/federation-relay"; import "@/lib/network-epoch-relay";',
    "src/lib/federation-relay.ts": "export const read = () => new Response();",
    "src/lib/network-epoch-relay.ts": "export const read = () => new Response();",
  });
  assert.deepEqual(architectureViolations(graph), [
    "src/components/invalid.tsx:1 imports src/lib/federation-relay.ts. Load a server relay only from its API route.",
    "src/components/invalid.tsx:1 imports src/lib/network-epoch-relay.ts. Load sandbox epoch server reads only from an approved relay.",
  ]);
});

test("private folders and their descendants are outside the route method check", context => {
  const graph = graphFixture(context, {
    "src/app/api/_internal/nested/route.ts": 'export const POST = () => "private helper";',
    "src/app/api/%5Fpublic/route.ts": 'export const POST = () => new Response();',
  });
  assert.deepEqual(architectureViolations(graph), [
    "src/app/api/%5Fpublic/route.ts:1 exports POST outside the explorer's read-only HTTP methods.",
  ]);
});

test("public route handlers use explicit ES module exports", context => {
  const graph = graphFixture(context, {
    "src/app/api/legacy/route.js": 'const handler = () => new Response();\nexports.POST = handler;\nmodule.exports = { POST: handler };\nmodule["exports"]["PATCH"] = handler;',
    "src/app/api/_internal/route.js": 'exports.POST = () => "private helper";',
    "src/lib/legacy.cjs": 'module.exports = { POST: () => "ordinary helper" };',
  });
  assert.deepEqual(architectureViolations(graph), [
    "src/app/api/legacy/route.js:2 must use explicit ES module exports so the route methods can be checked.",
    "src/app/api/legacy/route.js:3 must use explicit ES module exports so the route methods can be checked.",
    "src/app/api/legacy/route.js:4 must use explicit ES module exports so the route methods can be checked.",
  ]);
});

test("alerts relay permits GET/POST/PATCH/DELETE only on its catch-all route and rejects PUT or non-owner imports", context => {
  const graph = graphFixture(context, {
    "src/app/api/alerts/[[...path]]/route.ts": 'export { alertsRelay as GET, alertsRelay as POST, alertsRelay as PATCH, alertsRelay as DELETE } from "@/lib/alerts-relay";',
    "src/app/api/other/route.ts": 'export { alertsRelay as POST, alertsRelay as PUT } from "@/lib/alerts-relay";',
    "src/components/alerts.tsx": 'import { alertsRelay } from "@/lib/alerts-relay";',
    "src/lib/alerts-relay.ts": "export const alertsRelay = () => new Response();",
  });
  assert.deepEqual(architectureViolations(graph), [
    "src/app/api/other/route.ts:1 imports src/lib/alerts-relay.ts. Load a server relay only from its API route.",
    "src/components/alerts.tsx:1 imports src/lib/alerts-relay.ts. Load a server relay only from its API route.",
    "src/app/api/other/route.ts:1 exports POST outside the explorer's read-only HTTP methods.",
    "src/app/api/other/route.ts:1 exports PUT outside the explorer's read-only HTTP methods.",
  ]);
});
