import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import {
  applyPlan, buildPlan, createClient, profileClientEnv, recordDeployment, telemetryQueryBody, verifyPlan,
} from "../scripts/loglane.mjs";

const clientEnv = {
  LOGLANE_URL: "https://logs.example.com",
  LOGLANE_WORKSPACE_ID: `ws_${"a".repeat(32)}`,
  LOGLANE_API_KEY: "llk_example",
  LOGLANE_ACCESS_CLIENT_ID: "example.access",
  LOGLANE_ACCESS_CLIENT_SECRET: "access-secret",
};

test("Loglane plan builds six row-complete dashboards, saved queries and safe checks and alerts", () => {
  const plan = buildPlan(["dest_example"]);
  assert.deepEqual(plan.datasets.map(dataset => dataset.slug), ["mainnet", "testnet", "futurenet"]);
  assert.deepEqual(plan.dashboards.map(board => board.name), [
    "StellarChain Mainnet", "StellarChain Mainnet Browser", "StellarChain Mainnet Page Counts", "StellarChain Mainnet Orion Edge",
    "StellarChain Testnet", "StellarChain Futurenet",
  ]);
  assert.equal(plan.endpoints.length, 20);
  assert.equal(plan.rules.length, 40);
  assert.equal(plan.queries.length, 21);

  for (const { scrub, rules } of plan.datasets) {
    assert.equal(scrub, true);
    assert.ok(rules.some(rule => rule.action === "remove" && rule.keys.includes("url.full")));
    assert.ok(rules.every(rule => rule.action !== "remove" || (!rule.keys.includes("exception.message") && !rule.keys.includes("exception.stacktrace"))),
      "exception messages and stacks survive ingest rules so Issues can group them");
  }

  const expectedDataset = name => name.includes("Mainnet") ? "mainnet" : name.includes("Testnet") ? "testnet" : "futurenet";
  for (const board of plan.dashboards) {
    const slug = expectedDataset(board.name);
    assert.ok(board.widgets.length <= 50);
    assert.equal(board.defaultRange.ms, 60 * 60 * 1000);
    assert.equal(new Set(board.widgets.map(widget => widget.title)).size, board.widgets.length, `unique titles on ${board.name}`);
    let row = 0;
    for (const widget of board.widgets) {
      assert.ok([4, 6, 12].includes(widget.width));
      assert.ok(row + widget.width <= 12, `row fits on ${board.name} at ${widget.title}`);
      row = (row + widget.width) % 12;
      assert.deepEqual(widget.query.datasets, [slug], `${board.name}: ${widget.title} dataset`);
      if (widget.title.startsWith("Sampled ")) {
        assert.ok(widget.query.filters.some(f => f.key === "sampled" && f.type === "boolean" && f.value === "true"),
          `sampled cohort for ${widget.title}`);
      }
      if ((widget.query.calculations ?? []).some(c => c.key === "$metadata.duration")) {
        assert.ok(widget.query.filters.some(f => f.key === "$metadata.type" && f.value === "span"),
          `span duration query filters to spans for ${widget.title}`);
      }
      assert.ok((widget.query.calculations ?? []).every(c => c.operator !== "p50"), "use median, never unsupported p50");
      if (widget.type === "statistic") {
        assert.equal(widget.query.view, "calculations");
        assert.equal(widget.query.calculations.length, 1);
        assert.deepEqual(widget.query.groupBys, []);
      }
      if (widget.type === "list") assert.notEqual(widget.query.view, "calculations");
      if (widget.query.groupBys.length) assert.ok(widget.query.limit >= 10, `group limit set for ${widget.title}`);
      if (widget.query.view === "calculations") {
        assert.ok(widget.query.calculations.every(c => c.operator === "count" || (c.key && c.keyType === "number")));
      }
    }
    assert.equal(row, 0, `full rows on ${board.name}`);
  }

  for (const board of plan.dashboards.filter(item => !item.name.includes("Browser") && !item.name.includes("Page Counts") && !item.name.includes("Orion Edge"))) {
    assert.ok(board.widgets.some(widget => widget.query.view === "traces" && widget.type === "list"));
    assert.ok(board.widgets.some(widget => widget.type === "heatmap" && widget.query.calculations[0].operator === "heatmap"));
    assert.ok(board.widgets.some(widget => widget.title === "API 5xx responses" && widget.type === "statistic"));
  }

  const orionEdge = plan.dashboards.find(board => board.name === "StellarChain Mainnet Orion Edge");
  assert.equal(orionEdge.widgets.length, 15);
  assert.ok(orionEdge.widgets.every(widget => (widget.query.calculations ?? []).every(c => c.operator !== "sum")),
    "never sum cumulative or gauge samples across a window");
  assert.ok(orionEdge.widgets.filter(widget => widget.query.filters.some(f => f.key === "name")).every(widget =>
    widget.query.filters.some(f => f.key === "$metadata.type" && f.value === "metric") &&
    widget.query.calculations.every(c => c.key === "value" && c.keyType === "number")));

  assert.equal(new Set(plan.queries.map(item => item.name.toLowerCase())).size, plan.queries.length);
  assert.ok(plan.queries.every(item => item.name.startsWith("StellarChain ") && item.query.datasets.length === 1));

  for (const endpoint of plan.endpoints) {
    assert.equal(endpoint.method, "GET");
    assert.ok(endpoint.conditions.includes("[STATUS] == 200"));
    assert.deepEqual(endpoint.destinationIds, ["dest_example"]);
  }
  assert.equal(new Set(plan.endpoints.map(endpoint => new URL(endpoint.url).host)).size, 9);
  assert.ok(plan.endpoints.some(endpoint => endpoint.url === "https://stellarchain.io/api/orion/accounts?asset=USDC%3AGA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN&limit=1"));
  assert.ok(plan.endpoints.some(endpoint => endpoint.name === "StellarChain Mainnet Orion readiness"));
  assert.ok(plan.endpoints.some(endpoint => endpoint.name === "StellarChain Mainnet Orion statistics"));
  assert.equal(plan.endpoints.filter(endpoint => endpoint.group === "debug.co Platform").length, 2);
  assert.equal(plan.endpoints.filter(endpoint => endpoint.name.endsWith("explorer shell")).length, 3);
  assert.equal(plan.endpoints.filter(endpoint => endpoint.name.endsWith("Explorer API ledger tip")).length, 3);
  assert.ok(plan.endpoints.some(endpoint => endpoint.conditions.some(condition => condition.includes("network_passphrase"))));
  assert.equal(plan.endpoints.filter(endpoint => endpoint.name.includes("Orion network identity")).every(endpoint => endpoint.conditions.some(condition => condition.includes("network_passphrase"))), true);
  assert.equal(plan.endpoints.filter(endpoint => endpoint.name.endsWith("Explorer relay network identity")).every(endpoint => endpoint.conditions.some(condition => condition.includes("network_passphrase"))), true);

  for (const item of plan.rules) {
    assert.deepEqual(item.destinationIds, ["dest_example"]);
    assert.ok(item.consecutiveBreaches >= 2);
    assert.ok(["zero", "skip", "alert"].includes(item.noData));
    if (!item.name.endsWith("Orion edge 5xx failure burst")) {
      assert.ok(item.query.filters.every(f => f.key !== "reason"), `${item.name} never filters away a failure reason`);
    }
    if (item.comparator === "lt") {
      assert.equal(item.query.datasets.length, 1);
      assert.equal(item.query.datasets[0], "mainnet");
      if (item.name.endsWith("page-count health signal missing")) {
        assert.equal(item.threshold, 1);
        assert.equal(item.query.filters[0].value, "page_health");
      } else if (item.name.endsWith("Orion node readiness degraded")) assert.equal(item.threshold, 0.99);
      else {
        assert.ok(item.name.endsWith("Orion live tip reporting missing"));
        assert.equal(item.threshold, 11);
      }
    } else assert.ok(item.threshold >= 3);
    const isMetricRule = item.query.filters.some(f => f.key === "name" && typeof f.value === "string" && f.value.startsWith("orion."));
    if (isMetricRule) {
      assert.ok(item.query.calculations.every(c => c.operator !== "sum"), `${item.name} never sums cumulative metric samples`);
      if (!item.name.endsWith("Orion live tip reporting missing")) {
        assert.deepEqual(item.query.calculations.map(c => c.key), ["value"]);
      }
    } else if (item.name.endsWith("Orion relay failure burst")) {
      assert.deepEqual(item.query.calculations, [{ operator: "sum", key: "occurrences", keyType: "number" }]);
    } else if (item.name.includes("p95 latency regression")) {
      assert.deepEqual(item.query.calculations, [{ operator: "p95", key: "$metadata.duration", keyType: "number" }]);
    } else assert.deepEqual(item.query.calculations, [{ operator: "count" }]);
  }
  const main5xx = plan.rules.find(item => item.name === "StellarChain Mainnet API 5xx burst");
  assert.equal(main5xx.threshold, 900);
  const edge5xx = plan.rules.find(item => item.name === "StellarChain Mainnet Orion edge 5xx failure burst");
  assert.deepEqual(edge5xx.query.groupBys, [{ value: "orion.node", type: "string" }]);
  assert.deepEqual(edge5xx.query.filters.at(-1),
    { key: "reason", type: "string", operation: "neq", value: "zero_horizon_unindexed_or_catching_up" },
    "mirrors operator live rule edit so apply does not revert it");
  assert.equal(plan.rules.filter(item => item.name.startsWith("Orion ")).length, 0, "legacy unprefixed Orion Mainnet rules are not in the plan");

  const unwired = buildPlan();
  assert.ok(unwired.endpoints.every(endpoint => !("destinationIds" in endpoint)));
  assert.ok(unwired.rules.every(item => !("destinationIds" in item)));
});

function serverFilter(item) {
  // Server sanitiser writes keys in a different order than the plan builder.
  const ordered = { key: item.key, type: item.type, operation: item.operation };
  if (item.value !== undefined) ordered.value = item.value;
  return ordered;
}

function makeServer(initial = {}) {
  const state = {
    datasets: structuredClone(initial.datasets ?? []),
    dashboards: structuredClone(initial.dashboards ?? []),
    queries: structuredClone(initial.queries ?? []),
    endpoints: structuredClone(initial.endpoints ?? []),
    rules: structuredClone(initial.rules ?? []),
  };
  const calls = [];
  let nextId = 1;
  const newId = prefix => `${prefix}_${nextId++}`;
  const asStoredRule = item => ({
    id: item.id ?? newId("rule"), name: item.name, enabled: item.enabled !== false, action: item.action,
    when: item.when ?? [], ...(item.keys !== undefined ? { keys: item.keys } : {}), disabledAt: null,
  });
  const asServerDashboard = board => ({
    ...board, version: board.version ?? 1, updatedAt: 1, createdAt: 1,
    widgets: board.widgets.map(widget => ({
      ...widget, id: widget.id ?? newId("wdg"),
      query: { ...widget.query, calculations: widget.query.calculations ?? [{ operator: "count" }], filters: widget.query.filters.map(serverFilter) },
    })),
  });
  const asServerRule = item => ({
    ...item, version: item.version ?? 1, query: { ...item.query, filters: item.query.filters.map(serverFilter) },
    status: "ok", groups: [], openIncidents: 0, lastEvaluatedAt: null, updatedAt: 1, createdAt: 1,
  });
  const asServerEndpoint = item => ({
    ...item, version: item.version ?? 1, group: item.group ?? "", destinationIds: item.destinationIds ?? [],
    results: [], status: "up", uptime: { day: 1, week: 1, month: 1 }, updatedAt: 1, createdAt: 1,
  });
  const lists = { datasets: state.datasets, dashboards: state.dashboards, queries: state.queries, endpoints: state.endpoints, rules: state.rules };

  const client = async (method, resource, { collection, body } = {}) => {
    const payload = body === undefined ? undefined : JSON.parse(JSON.stringify(body));
    const kind = resource === "alerts" ? String(collection).split("/")[0] : resource;
    calls.push({ method, kind, collection });
    if (method === "GET") {
      const items = lists[kind];
      const shaped = kind === "dashboards" ? items.map(asServerDashboard)
        : kind === "rules" ? items.map(asServerRule)
        : kind === "endpoints" ? items.map(asServerEndpoint)
        : kind === "queries" ? items.map(item => item.query ? ({
          ...structuredClone(item),
          query: { ...item.query, calculations: item.query.calculations ?? [{ operator: "count" }], filters: (item.query.filters ?? []).map(serverFilter) },
        }) : structuredClone(item))
        : items.map(item => structuredClone(item));
      return { [kind]: shaped };
    }
    if (method === "POST") {
      let item;
      if (kind === "datasets") item = { ...payload, id: newId("ds"), version: 1, generated: false, scrubKeys: [], rules: (payload.rules ?? []).map(asStoredRule) };
      else if (kind === "dashboards") item = asServerDashboard({ ...payload, id: newId("dash"), version: 1 });
      else if (kind === "rules") item = asServerRule({ ...payload, id: newId("alr"), version: 1, destinationIds: payload.destinationIds ?? [] });
      else if (kind === "endpoints") item = asServerEndpoint({ ...payload, id: newId("ep"), version: 1 });
      else item = { ...payload, id: newId("sq"), version: 1 };
      lists[kind].push(item);
      // Datasets, dashboards and saved queries return bare objects; alerts wrap some writes. Exercise both shapes.
      return kind === "endpoints" || kind === "rules" ? item : structuredClone(item);
    }
    if (method === "PATCH") {
      const id = specCollectionId(kind, collection);
      const items = lists[kind];
      const index = items.findIndex(entry => (kind === "datasets" ? entry.slug : entry.id) === id);
      assert.notEqual(index, -1, `PATCH target exists: ${id}`);
      const current = items[index];
      assert.equal(payload.version, current.version, "PATCH uses the version it read");
      const { version, ...fields } = payload;
      void version;
      const updated = { ...current, ...fields, version: current.version + 1 };
      if (kind === "dashboards") updated.widgets = fields.widgets.map(w => ({ ...w, id: w.id ?? newId("wdg") }));
      items[index] = updated;
      return structuredClone(updated);
    }
    if (method === "DELETE") {
      const items = lists[kind];
      const index = items.findIndex(entry => entry.id === String(collection).split("/").pop());
      assert.notEqual(index, -1, `DELETE target exists: ${collection}`);
      items.splice(index, 1);
      return {};
    }
    throw new Error(`Unexpected method ${method}`);
  };

  function specCollectionId(kind, collection) {
    if (kind === "datasets") return collection;
    return String(collection).split("/").pop();
  }
  return { client, calls, state };
}

test("applyPlan creates missing items once, then reconciles idempotently without writes or counter resets", async () => {
  const plan = buildPlan(["dest_example"]);
  const server = makeServer();
  const first = await applyPlan(server.client, plan);
  assert.ok(first.every(entry => entry.action === "created"), JSON.stringify(first.filter(e => e.action !== "created")));
  assert.equal(server.calls.filter(call => call.method === "PATCH").length, 0);
  assert.equal(server.state.dashboards.length, 6);
  assert.equal(server.state.rules.length, 40);
  assert.equal(server.state.queries.length, 21);

  server.calls.length = 0;
  const second = await applyPlan(server.client, plan);
  assert.ok(second.every(entry => entry.action === "existing"), JSON.stringify(second.filter(e => e.action !== "existing")));
  assert.deepEqual(server.calls.map(call => call.method), ["GET", "GET", "GET", "GET", "GET"]);
});

test("applyPlan reconciles drift with current versions, preserves widget IDs and keeps operator edits out of scope", async () => {
  const plan = buildPlan();
  const server = makeServer();
  await applyPlan(server.client, plan);

  const dash = server.state.dashboards[0];
  const originalIds = dash.widgets.map(widget => widget.id);
  dash.description = "Manual note on dashboard";

  const rule = server.state.rules[0];
  rule.threshold = 999;
  rule.destinationIds = ["dest_operator_added"];

  const queryItem = server.state.queries[0];
  queryItem.description = "Edited query note";

  server.state.endpoints[0].timeoutSeconds = 25;
  server.state.datasets[0].rules = [];
  server.state.dashboards.push({ id: "dash_custom", name: "Operator dashboard", widgets: [], version: 3 });

  server.calls.length = 0;
  const updated = await applyPlan(server.client, plan);
  const byKind = updated.filter(entry => entry.action === "updated");
  assert.equal(byKind.length, 5, JSON.stringify(updated.filter(e => e.action !== "existing")));

  assert.equal(server.state.dashboards[0].description, plan.dashboards[0].description);
  assert.deepEqual(server.state.dashboards[0].widgets.map(widget => widget.id), originalIds);
  assert.equal(server.state.rules[0].threshold, plan.rules[0].threshold);
  assert.deepEqual(server.state.rules[0].destinationIds, ["dest_operator_added"], "destination wiring preserved when plan omits it");
  assert.equal(server.state.queries[0].description, plan.queries[0].description);
  assert.equal(server.state.endpoints[0].timeoutSeconds, plan.endpoints[0].timeoutSeconds);
  assert.equal(server.state.datasets[0].rules.length, 1);
  assert.ok(server.state.dashboards.some(item => item.name === "Operator dashboard" && item.version === 3));
});

test("applyPlan sets explicit destination IDs on existing rules and endpoints when requested", async () => {
  const server = makeServer();
  await applyPlan(server.client, buildPlan());
  await applyPlan(server.client, buildPlan(["dest_new"]));
  assert.ok(server.state.rules.every(item => item.destinationIds.length === 1 && item.destinationIds[0] === "dest_new"));
  assert.ok(server.state.endpoints.every(item => item.destinationIds.length === 1 && item.destinationIds[0] === "dest_new"));
});

test("applyPlan prune deletes only stale plan-prefixed orphans and never runs by default or on datasets", async () => {
  const plan = buildPlan(["dest_example"]);
  const server = makeServer();
  await applyPlan(server.client, plan);
  server.state.rules.push({ id: "alr_stale", name: "StellarChain Mainnet Retired rule", version: 1, query: { filters: [] } });
  server.state.rules.push({ id: "alr_orion_stale", name: "Orion Mainnet Retired duplicate", version: 1, query: { filters: [] } });
  server.state.rules.push({ id: "alr_operator", name: "Operator custom rule", version: 1, query: { filters: [] } });
  server.state.rules.push({ id: "alr_orion_operator", name: "Orion Other unprefixed operator rule", version: 1, query: { filters: [] } });
  server.state.endpoints.push({ id: "ep_stale", name: "StellarChain Mainnet Retired check", version: 1, conditions: [] });
  server.state.endpoints.push({ id: "ep_ops", name: "External ops check", version: 1, conditions: [] });
  server.state.dashboards.push({ id: "dash_stale", name: "StellarChain Retired dashboard", widgets: [], version: 1 });
  server.state.queries.push({ id: "sq_stale", name: "StellarChain Retired query", version: 1 });
  server.state.datasets.push({ slug: "StellarChain lookalike dataset", description: "never prune datasets" });

  const preview = await applyPlan(server.client, plan);
  assert.ok(!preview.some(entry => entry.action === "deleted"), "prune is off unless requested");
  assert.ok(server.state.rules.some(item => item.id === "alr_stale"));

  server.calls.length = 0;
  const pruned = await applyPlan(server.client, plan, { prune: true });
  assert.equal(pruned.filter(entry => entry.action === "deleted").length, 5);
  assert.ok(!server.state.rules.some(item => item.id === "alr_stale"));
  assert.ok(!server.state.rules.some(item => item.id === "alr_orion_stale"), "legacy Orion Mainnet duplicate rules are pruned on request");
  assert.ok(server.state.rules.some(item => item.id === "alr_operator"), "operator rules are untouched");
  assert.ok(server.state.rules.some(item => item.id === "alr_orion_operator"), "unprefixed operator rules are untouched");
  assert.ok(server.state.endpoints.some(item => item.id === "ep_ops"), "operator endpoints are untouched");
  assert.ok(!server.state.endpoints.some(item => item.id === "ep_stale"));
  assert.ok(!server.state.dashboards.some(item => item.id === "dash_stale"));
  assert.ok(!server.state.queries.some(item => item.id === "sq_stale"));
  assert.ok(server.state.datasets.some(item => item.slug === "StellarChain lookalike dataset"), "datasets are never pruned");
  const deletes = server.calls.filter(call => call.method === "DELETE");
  assert.equal(deletes.length, 5);
  assert.ok(deletes.every(call => call.kind !== "datasets"));
  assert.deepEqual(deletes.map(call => call.collection).sort(),
    ["dash_stale", "endpoints/ep_stale", "rules/alr_stale", "rules/alr_orion_stale", "sq_stale"].sort());
});

test("release markers use the deployed revision, network and Worker version to make retries safe", async () => {
  const items = [];
  const client = async (method, resource, { search, body }) => {
    assert.equal(resource, "markers");
    if (method === "GET") {
      assert.equal(search.environment, "testnet");
      assert.equal(search.type, "deployment");
      assert.equal(search.service, "explorer");
      return { markers: items };
    }
    assert.equal(method, "POST");
    assert.equal(body.type, "deployment");
    assert.equal(body.status, "succeeded");
    assert.equal(body.release, "a".repeat(40));
    assert.equal(body.commit, body.release);
    const marker = { id: "mrk_example", ...body };
    items.push(marker);
    return { marker };
  };
  const options = { network: "testnet", release: "A".repeat(40), deploymentId: "version-123" };
  await assert.rejects(recordDeployment(client, { ...options, release: "main" }), /Git commit SHA/);
  assert.deepEqual(await recordDeployment(client, options), { action: "created", id: "mrk_example" });
  assert.deepEqual(await recordDeployment(client, options), { action: "existing", id: "mrk_example" });
  assert.equal(items.length, 1);
});

test("authenticated API requests forbid redirects and keep upstream error bodies out of diagnostics", async () => {
  const client = createClient(clientEnv, async (url, options) => {
    assert.equal(url.href, `https://logs.example.com/api/v1/alerts/${clientEnv.LOGLANE_WORKSPACE_ID}/endpoints`);
    assert.equal(options.redirect, "error");
    assert.equal(options.headers.authorization, `Bearer ${clientEnv.LOGLANE_API_KEY}`);
    assert.equal(options.headers["cf-access-client-secret"], clientEnv.LOGLANE_ACCESS_CLIENT_SECRET);
    return Response.json({ error: "secret from API response" }, { status: 403 });
  });
  await assert.rejects(client("GET", "alerts", { collection: "endpoints" }), { message: "Loglane GET alerts/endpoints returned HTTP 403." });
  assert.throws(() => createClient({ ...clientEnv, LOGLANE_URL: "https://secret-value@logs.example.com" }), /^Error: Set LOGLANE_URL to the HTTPS origin/);
});

test("profile fallback reads the saved CLI profile without overriding explicit environment credentials", () => {
  const dir = mkdtempSync(join(tmpdir(), "stellarchain-loglane-profile-"));
  try {
    const file = join(dir, "config.json");
    writeFileSync(file, JSON.stringify({
      currentProfile: "stellarchain",
      profiles: { stellarchain: { url: "https://logs.example.com", apiKey: "llk_profile", workspaceId: `ws_${"b".repeat(32)}` } },
    }), { mode: 0o600 });
    const resolved = profileClientEnv({}, file);
    assert.equal(resolved.LOGLANE_URL, "https://logs.example.com");
    assert.equal(resolved.LOGLANE_API_KEY, "llk_profile");
    assert.equal(resolved.LOGLANE_WORKSPACE_ID, `ws_${"b".repeat(32)}`);
    const explicit = { LOGLANE_URL: "https://other.example.com", LOGLANE_API_KEY: "llk_explicit", LOGLANE_WORKSPACE_ID: `ws_${"c".repeat(32)}` };
    assert.deepEqual(profileClientEnv(explicit, file), explicit);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("telemetryQueryBody types filter values and omits valueless filter values", () => {
  const body = telemetryQueryBody({
    view: "events", range: { kind: "relative", ms: 3600_000 }, datasets: ["mainnet"], calculations: [{ operator: "count" }],
    filters: [
      { key: "http_status", type: "number", operation: "gte", value: "500" },
      { key: "sampled", type: "boolean", operation: "eq", value: "true" },
      { key: "url", type: "string", operation: "exists", value: "ignored" },
    ],
    filterCombination: "and", groupBys: [],
  }, 10_000_000);
  assert.deepEqual(body.timeframe, { from: 6_400_000, to: 10_000_000 });
  assert.equal(body.limit, 100);
  assert.deepEqual(body.parameters.filters, [
    { key: "http_status", type: "number", operation: "gte", value: 500 },
    { key: "sampled", type: "boolean", operation: "eq", value: true },
    { key: "url", type: "string", operation: "exists" },
  ]);
  const defaultNow = telemetryQueryBody({ view: "calculations", range: { kind: "relative", ms: 60_000 }, datasets: ["mainnet"], filters: [] });
  assert.ok(Number.isFinite(defaultNow.timeframe.from) && Number.isFinite(defaultNow.timeframe.to), "default clock returns numeric timeframe");

});

test("verifyPlan checks every widget query and rule preview without mutating state", async () => {
  const plan = buildPlan(["dest_example"]);
  const seen = [];
  const client = async (method, resource, { collection, body } = {}) => {
    seen.push({ method, resource, collection });
    if (resource === "telemetry") {
      assert.equal(collection, "query");
      assert.ok(body.timeframe.to > body.timeframe.from);
      return { run: { status: "COMPLETED" }, statistics: { engine: body.parameters.filters?.some(f => f.key === "$metadata.type") ? "fast-path" : "lake" } };
    }
    assert.equal(resource, "alerts");
    assert.equal(collection, "rules/preview");
    assert.ok(body.threshold !== undefined && body.comparator);
    return { groups: [{ groupKey: "", value: 0, status: "healthy" }] };
  };
  const result = await verifyPlan(client, plan);
  assert.equal(result.ok, true);
  const widgetCount = plan.dashboards.reduce((sum, board) => sum + board.widgets.length, 0);
  assert.deepEqual(result.checked, { widgets: widgetCount, rules: plan.rules.length });
  assert.equal(seen.length, widgetCount + plan.rules.length);
  assert.ok(seen.every(call => call.method === "POST"));
});
