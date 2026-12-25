import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { EXPLORER_NETWORKS } from "../src/lib/orion-origin.mjs";

const explorerOrigins = {
  mainnet: "https://stellarchain.io",
  // Testnet and Futurenet public hostnames serve Orion Horizon directly, not the Explorer Workers.
  // Their Explorer Workers are reachable on these cross-account workers.dev origins.
  testnet: "https://stellarchain-explorer-testnet.stellarchain.workers.dev",
  futurenet: "https://stellarchain-explorer-futurenet.stellarchain.workers.dev",
};
const orionOrigins = Object.fromEntries(Object.entries(EXPLORER_NETWORKS).map(([network, value]) => [network, value.origin]));
const minute = 60_000;
const hour = 60 * minute;
const day = 24 * hour;
const count = { operator: "count" };
const numeric = (operator, key) => ({ operator, key, keyType: "number" });
const range = { kind: "relative", ms: hour };
const valueless = new Set(["exists", "is_null"]);
const filter = (key, value, operation = "eq", type = "string") =>
  valueless.has(operation) ? { key, operation, type } : { key, operation, type, value: String(value) };
const event = name => filter("event", name);
const spanType = () => filter("$metadata.type", "span");
const serverSpans = () => [spanType(), filter("$span.kind", "server"), filter("$metadata.service", "explorer-api")];
const clientSpans = () => [spanType(), filter("$span.kind", "client")];
const sampled = () => filter("sampled", true, "eq", "boolean");
const metricNamed = name => [filter("$metadata.type", "metric"), filter("name", name)];
const edgeFailed = () => [event("orion_edge_request"), filter("outcome", "failed")];
const edgeSlow = () => [event("orion_edge_request"), filter("outcome", "slow")];
const browser5xxImpact = () => [filter("event", "orion_read_failed,query_impact", "in"), filter("http_status", 500, "gte", "number")];
const edgeServerSpans = () => [
  spanType(), filter("$span.kind", "server"), filter("$metadata.service", "orion-edge-node"),
  sampled(), filter("orion.cache", "NATIVE-SSE", "neq"),
];
const groupBy = value => typeof value === "string" ? { value, type: "string" } : value;

function query(network, filters, calculation = count, groups = [], limit) {
  return {
    view: "calculations",
    range,
    datasets: [network],
    calculations: calculation ? [calculation] : [],
    filters,
    filterCombination: "and",
    groupBys: groups.map(groupBy),
    ...(groups.length && limit !== null ? { limit: limit ?? 50 } : {}),
  };
}

// Server sanitizeExplorerQuery fills calculations:[{operator:"count"}] on list queries; include it so apply stays idempotent.
const listQuery = (network, view, filters) => ({
  view, range, datasets: [network], calculations: [count], filters, filterCombination: "and", groupBys: [],
});

function dashboard(name, description, network, widgets) {
  const total = widgets.reduce((sum, item) => sum + item.width, 0);
  if (total % 12 !== 0) throw new Error(`Dashboard ${name} has an incomplete widget row.`);
  let row = 0;
  for (const item of widgets) {
    if (row + item.width > 12) throw new Error(`Dashboard ${name} overflows a widget row at ${item.title}.`);
    row = (row + item.width) % 12;
  }
  return { name, description, defaultRange: range, widgets };
}

function coreDashboard(network, label) {
  const widget = (title, type, width, filters, calculation, groups) => ({
    title, type, width, query: query(network, filters, calculation, groups),
  });
  const stat = (title, filters, calculation = count, groups) =>
    widget(title, "statistic", 4, filters, calculation, groups);
  const chart = (title, type, filters, calculation, groups) =>
    widget(title, type, 6, filters, calculation, groups);
  const list = (title, view, filters) => ({ title, type: "list", width: 12, query: listQuery(network, view, filters) });
  const fiveXxLogs = () => [event("api_request"), filter("http_status", 500, "gte", "number")];

  return dashboard(`StellarChain ${label}`, [
    "Uniform server-span KPIs (median/p95/p99/heatmap) come from the 1% head-sampled root spans and run on Analytics Engine.",
    "Unsampled log counts (5xx, 429, slow >= 2.5s, worker failures, Next.js failures, Orion failed reads) are true counts, not",
    "extrapolations. Percentile span dashboards exclude unsampled HTTP errors by construction. Request logs carry requestId = cf-ray.",
  ].join(" "), network, [
    stat("API 5xx responses", fiveXxLogs()),
    stat("API 429 responses", [event("api_request"), filter("http_status", 429, "eq", "number")]),
    stat("Slow API responses", [event("api_request"), filter("outcome", "slow")]),

    stat("API median latency (ms)", serverSpans(), numeric("median", "$metadata.duration")),
    stat("API p95 latency (ms)", serverSpans(), numeric("p95", "$metadata.duration")),
    stat("API p99 latency (ms)", serverSpans(), numeric("p99", "$metadata.duration")),

    stat("Worker invocation failures", [event("worker_invocation_failed")]),
    stat("Next.js request failures", [event("next_request_failed")]),
    stat("Orion failed upstream reads", [event("orion_relay_read"), filter("outcome", "failed")], numeric("sum", "occurrences")),

    chart("API failures and slowdowns by outcome", "stacked", [event("api_request"), filter("outcome", "ok,client_error", "not_in")], count, ["outcome"]),
    chart("Uniform API spans by HTTP status", "stacked", serverSpans(), count, [{ value: "$metadata.statusCode", type: "number" }]),

    chart("API p95 latency by route (ms)", "timeseries", serverSpans(), numeric("p95", "$metadata.duration"), ["$span.route"]),
    chart("Slow API responses by route", "stacked", [event("api_request"), filter("outcome", "slow")], count, ["route"]),

    {
      title: "API latency heatmap (ms)", type: "heatmap", width: 12,
      query: query(network, serverSpans(), numeric("heatmap", "$metadata.duration")),
    },

    chart("API 5xx responses by route", "stacked", fiveXxLogs(), count, ["route"]),
    chart("API 5xx responses by Orion resource", "stacked", fiveXxLogs(), count, ["resource"]),

    chart("Orion failed upstream reads by resource", "stacked", [event("orion_relay_read"), filter("outcome", "failed")], numeric("sum", "occurrences"), ["resource"]),
    chart("Orion failed upstream reads by reason", "stacked", [event("orion_relay_read"), filter("outcome", "failed")], numeric("sum", "occurrences"), ["reason"]),

    chart("Orion upstream client span p95 (ms)", "timeseries", clientSpans(), numeric("p95", "$metadata.duration"), ["$span.target"]),
    chart("Orion relay notices by outcome", "stacked", [event("orion_relay_read")], count, ["outcome"]),

    stat("Sampled Worker CPU p95 (ms)", [event("worker_request"), sampled()], numeric("p95", "cpu_time_ms")),
    stat("Sampled Worker wall p95 (ms)", [event("worker_request"), sampled()], numeric("p95", "wall_time_ms")),
    stat("Sampled cron ticks captured", [event("worker_job"), sampled()]),

    chart("Sampled Worker CPU p95 by route (ms)", "timeseries", [event("worker_request"), sampled()], numeric("p95", "cpu_time_ms"), ["route"]),
    chart("Sampled cron ticks by cron schedule", "timeseries", [event("worker_job"), sampled()], count, ["cron"]),
    chart("Worker async exceptions (warn)", "stacked", [event("worker_async_exception")], count, ["route"]),
    chart("Worker failures by outcome", "stacked", [event("worker_invocation_failed")], count, ["outcome"]),

    list("Recent API traces", "traces", serverSpans()),
    list("Recent request invocations", "invocations", [filter("$metadata.requestId", undefined, "exists")]),
    list("Top error and warning patterns", "patterns", [filter("$metadata.level", "error,warn", "in")]),
    list("Recent exception events", "events", [filter("exception.type", undefined, "exists")]),
    list("Recent error events", "events", [filter("$metadata.level", "error")]),
  ]);
}

function browserDashboard() {
  const network = "mainnet";
  const widget = (title, type, width, filters, calculation, groups) => ({
    title, type, width, query: query(network, filters, calculation, groups),
  });
  const stat = (title, filters, calculation = count) => widget(title, "statistic", 4, filters, calculation);
  const chart = (title, type, filters, calculation, groups) => widget(title, type, 6, filters, calculation, groups);
  const vitalFilters = metric => [
    filter("event", "web_vital_sample,poor_web_vital", "in"), sampled(), filter("metric", metric),
  ];
  const vitalStat = (metric, unit) => stat(`Sampled ${metric} p75 (${unit})`, vitalFilters(metric), numeric("p75", "value"));

  return dashboard("StellarChain Mainnet Browser", [
    "Mainnet browser diagnostics with privacy-filtered attributes (LCP/INP in ms, CLS in thousandths).",
    "Sampled vital percentiles filter sampled=true (the 5% document sample across good and poor readings, DNT/GPC",
    "excluded); sample size n is shown beside them because hourly n can be small. Poor readings are also reported unsampled",
    "and coalesced by client dedupe, so their counts are not rates of all page views.",
  ].join(" "), network, [
    vitalStat("LCP", "ms"), vitalStat("INP", "ms"), vitalStat("CLS", "thousandths"),

    stat("Sampled vital readings (n)", [filter("event", "web_vital_sample,poor_web_vital", "in"), sampled()]),
    stat("Browser error reports", [event("browser_error")]),
    stat("Poor web vital reports (unsampled)", [event("poor_web_vital")]),

    chart("Sampled LCP p75 trend (ms)", "timeseries", vitalFilters("LCP"), numeric("p75", "value")),
    chart("Poor web vitals by metric (unsampled)", "stacked", [event("poor_web_vital")], count, ["metric"]),

    chart("Sampled INP p75 trend (ms)", "timeseries", vitalFilters("INP"), numeric("p75", "value")),
    chart("Poor vitals by route (unsampled)", "stacked", [event("poor_web_vital")], count, ["route"]),

    stat("Slow browser reads", [event("query_impact"), filter("state", "slow")]),
    stat("Failed tool workflows", [event("workflow_failed")]),
    stat("Orion browser read failures", [event("orion_read_failed")]),

    chart("Browser errors by page", "stacked", [event("browser_error")], count, ["route"]),
    chart("Browser errors by kind", "stacked", [event("browser_error")], count, ["kind"]),

    chart("Browser query impact", "stacked", [event("query_impact")], count, ["state"]),
    chart("Live feed states", "stacked", [event("live_feed")], count, ["state"]),

    chart("Browser Orion read failures", "stacked", [event("orion_read_failed")], count, ["outcome"]),
    chart("Workflow failures by stage", "stacked", [event("workflow_failed")], count, ["workflow", "stage"]),

    chart("Browser asset load failures", "stacked", [filter("event", "script_load_attempt_failed,stylesheet_load_failed", "in")], count, ["event"]),
    chart("Browser telemetry delivery failures", "stacked", [event("telemetry_delivery_failed")], count, ["reason"]),

    chart("Asset load failures by script path", "bar", [filter("event", "script_load_attempt_failed,stylesheet_load_failed", "in")], count, ["script"]),
    { title: "Recent browser error events", type: "list", width: 6, query: listQuery(network, "events", [event("browser_error")]) },
  ]);
}

function orionEdgeDashboard() {
  const network = "mainnet";
  const widget = (title, type, width, filters, calculation, groups) => ({
    title, type, width, query: query(network, filters, calculation, groups),
  });
  const stat = (title, filters, calculation = count) => widget(title, "statistic", 4, filters, calculation);
  const chart = (title, type, filters, calculation, groups) => widget(title, type, 6, filters, calculation, groups);
  const byNode = ["orion.node"];
  const gauge = name => metricNamed(name);

  return dashboard("StellarChain Mainnet Orion Edge", [
    "Direct OpenTelemetry from orion-edge-node in the mainnet dataset (native export; never edited by StellarChain tail code).",
    "Edge failed and slow counts come from unsampled orion_edge_request tail logs across ALL failure reasons (including",
    "zero_horizon_unindexed_or_catching_up); they never hide HTTP 503s and never create Issues on their own. Span p95 uses",
    "the uniform 2% server span sample. Resource panels use native orion.* gauges (avg/max of reported values per window):",
    "cumulative .total counters are intentionally not summed across samples because loglane has no counter-rate operator.",
  ].join(" "), network, [
    stat("Edge failed requests (unsampled)", edgeFailed()),
    stat("Edge slow requests (tail)", edgeSlow()),
    stat("Browser 5xx Orion impacts (unsampled)", browser5xxImpact()),

    chart("Edge failed requests by node (unsampled)", "timeseries", edgeFailed(), count, byNode),
    chart("Edge failed requests by reason (unsampled)", "stacked", edgeFailed(), count, ["reason"]),

    chart("Edge failed requests by resource (unsampled)", "bar", edgeFailed(), count, ["resource"]),
    chart("Edge slow requests by node (tail)", "timeseries", edgeSlow(), count, byNode),

    chart("Edge server span p95 (uniform 2% sample, ms)", "timeseries", edgeServerSpans(), numeric("p95", "$metadata.duration"), byNode),
    chart("Browser Orion 5xx impacts by event (unsampled)", "timeseries", browser5xxImpact(), count, ["event"]),

    chart("Go heap allocated bytes (avg by node)", "timeseries", gauge("orion.runtime.heap_alloc_bytes"), numeric("avg", "value"), byNode),
    chart("Go goroutines (avg by node)", "timeseries", gauge("orion.runtime.goroutines"), numeric("avg", "value"), byNode),

    chart("Cache hit ratio (avg by node)", "timeseries", gauge("orion.cache.hit_ratio"), numeric("avg", "value"), byNode),
    chart("Market state lag (max ledgers by node)", "timeseries", gauge("orion.market_state.lag_ledgers"), numeric("max", "value"), byNode),

    chart("Readiness gauge (avg by node)", "timeseries", gauge("orion.readiness.ready"), numeric("avg", "value"), byNode),
    chart("Live tip ledger gauge (avg by node)", "timeseries", gauge("orion.ledger.live_tip"), numeric("avg", "value"), byNode),
  ]);
}

function pageCountsDashboard() {
  const network = "mainnet";
  const widget = (title, type, width, filters, calculation, groups) => ({
    title, type, width, query: query(network, filters, calculation, groups),
  });
  const stat = (title, filters, calculation) => widget(title, "statistic", 4, filters, calculation);
  const chart = (title, type, filters, calculation, groups) => widget(title, type, 6, filters, calculation, groups);

  return dashboard("StellarChain Mainnet Page Counts", [
    "Aggregate Mainnet public page-count pipeline and opt-in measurement frame health.",
    "Views are route-template aggregates from the private counter; overflow is work dropped by the bounded provider queue.",
  ].join(" "), network, [
    stat("Page views admitted", [event("page_totals")], numeric("sum", "views")),
    stat("Provider overflow count", [event("page_totals")], numeric("sum", "overflow")),
    stat("Peak queue depth", [event("page_health")], numeric("max", "pending")),

    chart("Section counts admitted", "bar", [event("page_totals")], numeric("sum", "views"), ["route"]),
    chart("Section count overflow", "timeseries", [event("page_totals")], numeric("sum", "overflow"), ["route"]),

    chart("Page-count queue depth", "timeseries", [event("page_health")], numeric("max", "pending")),
    chart("Page-count delivery outcomes", "stacked", [event("page_delivery")], count, ["outcome"]),

    chart("Page-count delivery wait (s)", "timeseries", [event("page_delivery")], numeric("max", "wait_seconds")),
    chart("Measurement frame observations", "stacked", [event("worker_request"), filter("$metadata.service", "measurement")], count, ["outcome"]),
  ]);
}

function dataset(network, label) {
  return {
    slug: network, description: `StellarChain ${label} operational telemetry`, enabled: true, scrub: true,
    scrubDetectors: ["jwt", "bearer", "api_key", "card", "email", "ip"],
    rules: [{
      id: "drop-request-details", name: "Remove raw request details", enabled: true, action: "remove", when: [],
      keys: [
        "url", "url.full", "url.path", "url.query", "http.url", "http.target", "http.request.url", "http.request.header.*",
        "http.response.header.*", "*.query_string", "request.headers.*", "request.body", "response.body",
        "client.address", "client.ip", "user.id", "user_agent.original",
      ],
    }],
  };
}

function savedQueries(network, label) {
  const save = (name, description, view, filters) => ({
    name: `StellarChain ${label} ${name}`, description, query: listQuery(network, view, filters),
  });
  return [
    save("API 5xx traces", "Server spans with HTTP status 500+ from the uniform trace sample. Open a trace to see its linked logs and Orion child spans.",
      "traces", [...serverSpans(), filter("$metadata.statusCode", 500, "gte", "number")]),
    save("Slow API observations", "Unsampled API responses at or above the slow threshold (2.5 s) that completed with a non-error status.",
      "events", [event("api_request"), filter("outcome", "slow")]),
    save("Unsampled API 5xx logs", "All API 5xx responses (logged at 100% regardless of trace sampling), correlated by requestId (cf-ray).",
      "events", [event("api_request"), filter("http_status", 500, "gte", "number")]),
    save("Orion upstream failures", "Orion relay failure notices. occurrences counts failed upstream reads since the previous coalesced notice.",
      "events", [event("orion_relay_read"), filter("outcome", "failed")]),
    save("Exception events with stacks", "Logs carrying exception.type and exception.message (and stacktrace where available).",
      "events", [filter("exception.type", undefined, "exists")]),
    save("Error and warning logs", "Logs at error or warning severity on this network.",
      "events", [filter("$metadata.level", "error,warn", "in")]),
  ];
}

function rule(network, label, name, filters, threshold, severity, options = {}) {
  const {
    comparator = "gte", calculation = count, groups = [], windowMinutes = 15, evaluationIntervalMinutes = 5,
    consecutiveBreaches = 2, consecutiveHealthy = 2, noData = "zero", renotifyMinutes = 60, destinationIds,
  } = options;
  return {
    name: `StellarChain ${label} ${name}`, enabled: true, severity, query: query(network, filters, calculation, groups),
    comparator, threshold, windowMinutes, evaluationIntervalMinutes,
    consecutiveBreaches, consecutiveHealthy, noData, renotifyMinutes,
    ...(destinationIds?.length ? { destinationIds } : {}),
  };
}

export function buildPlan(destinationIds) {
  const plan = { datasets: [], dashboards: [], queries: [], endpoints: [], rules: [] };
  const check = (name, group, base, path, conditions, intervalSeconds) => ({
    name, group, url: new URL(path, base).href,
    method: "GET", conditions: ["[STATUS] == 200", ...conditions], intervalSeconds,
    timeoutSeconds: 10, failureThreshold: 3, successThreshold: 2, renotifyMinutes: 60, enabled: true,
    ...(destinationIds?.length ? { destinationIds } : {}),
  });
  for (const [network, { label, networkPassphrase }] of Object.entries(EXPLORER_NETWORKS)) {
    plan.datasets.push(dataset(network, label));
    plan.dashboards.push(coreDashboard(network, label));
    plan.queries.push(...savedQueries(network, label));

    const group = `StellarChain ${label}`;
    const named = name => `StellarChain ${label} ${name}`;
    const passphraseCondition = `[BODY].network_passphrase == ${JSON.stringify(networkPassphrase)}`;
    plan.endpoints.push(
      check(named("explorer shell"), group, explorerOrigins[network], "/", [], 120),
      check(named("Orion network identity"), group, orionOrigins[network], "/", [passphraseCondition], 180),
      check(named("Orion ledger tip"), group, orionOrigins[network], "/ledgers?limit=1&order=desc", ["len([BODY]._embedded.records) == 1", "[BODY]._embedded.records[0].sequence > 0"], 180),
      check(named("Explorer relay network identity"), group, explorerOrigins[network], "/api/orion", [passphraseCondition], 180),
      check(named("Explorer API ledger tip"), group, explorerOrigins[network], "/api/orion/ledgers?limit=1&order=desc", ["len([BODY]._embedded.records) == 1", "[BODY]._embedded.records[0].sequence > 0"], 180),
    );

    const addRule = (name, filters, threshold, severity, options) =>
      plan.rules.push(rule(network, label, name, filters, threshold, severity, { ...options, destinationIds: options?.destinationIds ?? destinationIds }));
    // Rate/count signals below use unsampled log events (api_request logs 100% of 5xx/429/slow; orion_edge_request tail logs
    // record 100% of failed and slow edge requests; orion.* metric gauges are unsampled OTLP gauges). Fast 503s pull global p95
    // down, so availability is guarded by failure-count/impact rules per node and browser rather than p95 alone.
    addRule("API 5xx burst", [event("api_request"), filter("http_status", 500, "gte", "number")], network === "mainnet" ? 900 : 300, "critical", {
      consecutiveBreaches: 2, consecutiveHealthy: 2, renotifyMinutes: 120,
    });
    addRule("Internal API 5xx burst", [event("api_request"), filter("http_status", 500, "eq", "number")], 5, "critical", {
      renotifyMinutes: 120,
    });
    addRule("API slow response burst", [event("api_request"), filter("outcome", "slow")], 300, "warning", { renotifyMinutes: 360 });
    addRule("API p95 latency regression", serverSpans(), 3000, "warning", {
      calculation: numeric("p95", "$metadata.duration"), noData: "skip", renotifyMinutes: 180,
    });
    addRule("Orion rate-limit burst", [event("api_request"), filter("route", "/api/orion"), filter("outcome", "rate_limited")], 5, "warning");
    addRule("Worker invocation failure burst", [event("worker_invocation_failed")], 3, "critical");
    addRule("Next.js request failure burst", [event("next_request_failed")], 3, "critical");
    addRule("Orion relay failure burst", [event("orion_relay_read"), filter("outcome", "failed")], 1500, "warning", {
      calculation: numeric("sum", "occurrences"), consecutiveBreaches: 2, consecutiveHealthy: 2, renotifyMinutes: 180,
    });
    addRule("Worker HTTP 5xx burst", [event("worker_request"), filter("http_status", 500, "gte", "number")], 5, "warning");

    if (network === "mainnet") {
      addRule("browser error burst", [event("browser_error")], 30, "warning", { renotifyMinutes: 360 });
      addRule("page-count health signal missing", [event("page_health")], 1, "warning", {
        comparator: "lt", windowMinutes: 6, evaluationIntervalMinutes: 2, consecutiveBreaches: 3, consecutiveHealthy: 2, renotifyMinutes: 60,
      });
      addRule("Browser asset load failure burst", [filter("event", "script_load_attempt_failed,stylesheet_load_failed", "in")], 900, "warning", {
        renotifyMinutes: 720,
      });
      addRule("Workflow failure burst", [event("workflow_failed")], 3, "warning", { renotifyMinutes: 180 });

      // Direct orion-edge-node signals (native OTLP + tail failure logs): close the shallow /ledgers and reason-filter blind spots.
      // Query filter adopted from operator live edit: mute known zero-Horizon catchup reason on this edge-burst
      // rule while catchup is repaired; user-facing 5xx/impact rules stay unfiltered on reason.
      addRule("Orion edge 5xx failure burst", [...edgeFailed(), filter("reason", "zero_horizon_unindexed_or_catching_up", "neq")], 250, "critical", {
        groups: ["orion.node"], consecutiveBreaches: 2, consecutiveHealthy: 2, renotifyMinutes: 120,
      });
      addRule("Orion edge slow request burst", edgeSlow(), 400, "warning", {
        groups: ["orion.node"], consecutiveBreaches: 2, consecutiveHealthy: 2, renotifyMinutes: 180,
      });
      addRule("Orion edge p95 latency regression", edgeServerSpans(), 2000, "warning", {
        calculation: numeric("p95", "$metadata.duration"), groups: ["orion.node"], noData: "skip", renotifyMinutes: 180,
      });
      addRule("Orion node readiness degraded", metricNamed("orion.readiness.ready"), 0.99, "critical", {
        comparator: "lt", calculation: numeric("avg", "value"), groups: ["orion.node"],
        windowMinutes: 5, evaluationIntervalMinutes: 1, consecutiveBreaches: 3, noData: "alert", renotifyMinutes: 60,
      });
      // Two reporting nodes emit ~16 samples per 5m; <11 catches either one node stopping its live-tip metric or total silence.
      addRule("Orion live tip reporting missing", metricNamed("orion.ledger.live_tip"), 11, "critical", {
        comparator: "lt", windowMinutes: 5, evaluationIntervalMinutes: 1, consecutiveBreaches: 3, noData: "alert", renotifyMinutes: 60,
      });
      addRule("Orion heap pressure (FRA1 primary)", [...metricNamed("orion.runtime.heap_alloc_bytes"), filter("orion.node", "orion-fra1-primary")], 9_000_000_000, "warning", {
        calculation: numeric("avg", "value"), noData: "skip", renotifyMinutes: 180,
      });
      addRule("Orion heap pressure (NYC3 replica)", [...metricNamed("orion.runtime.heap_alloc_bytes"), filter("orion.node", "orion-nyc3-replica")], 5_200_000_000, "warning", {
        calculation: numeric("avg", "value"), noData: "skip", renotifyMinutes: 180,
      });
      addRule("Orion market state lag", metricNamed("orion.market_state.lag_ledgers"), 60, "warning", {
        calculation: numeric("max", "value"), groups: ["orion.node"], noData: "skip", renotifyMinutes: 180,
      });
      addRule("Browser Orion 5xx impact burst", browser5xxImpact(), 900, "warning", {
        consecutiveBreaches: 2, consecutiveHealthy: 2, renotifyMinutes: 120,
      });

      plan.dashboards.push(browserDashboard(), pageCountsDashboard(), orionEdgeDashboard());
      plan.queries.push(
        {
          name: "StellarChain Mainnet Browser errors", description: "Privacy-filtered Mainnet browser error reports (script, chunk load and unhandled rejection kinds).",
          query: listQuery("mainnet", "events", [event("browser_error")]),
        },
        {
          name: "StellarChain Mainnet Orion edge failed requests",
          description: "Unsampled orion_edge_request failure tail logs from orion-edge-node across all reasons and nodes (group by orion.node, reason or http.route).",
          query: listQuery("mainnet", "events", edgeFailed()),
        },
        {
          name: "StellarChain Mainnet Browser Orion 5xx impacts",
          description: "Unsampled browser-observed Orion 5xx failures (orion_read_failed and query_impact with http_status >= 500).",
          query: listQuery("mainnet", "events", browser5xxImpact()),
        },
      );
    }
  }
  plan.endpoints.push(
    // Entity-index-backed read: catches upstream catchup 503s that /ledgers and readiness probes mask.
    // URL adopted from operator live edit (USDC issuer asset-scoped accounts probe).
    check("StellarChain Mainnet Explorer API accounts read", "StellarChain Mainnet", explorerOrigins.mainnet,
      "/api/orion/accounts?asset=USDC%3AGA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN&limit=1", [], 60),
    // Adopted operator checks (kept by exact name/group/url so applyPlan reconciles and never prunes them).
    check("StellarChain Mainnet Orion readiness", "Mainnet", "https://mainnet.stellarchain.io",
      "/__orion/ready", ["[BODY].ready == true"], 60),
    check("StellarChain Mainnet Orion statistics", "Mainnet", "https://mainnet.stellarchain.io",
      "/statistics?categories=all&granularity=1mo&limit=12", [], 60),
  );
  plan.endpoints.push(
    check("debug.co OTLP ingest health", "debug.co Platform", "https://otel.debug.co", "/health", ['[BODY].status == "ok"'], 120),
    check("debug.co JSON ingest health", "debug.co Platform", "https://events.debug.co", "/health", ['[BODY].status == "ok"'], 120),
  );
  return plan;
}

function canonical(value) {
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  if (value && typeof value === "object") {
    return `{${Object.keys(value).filter(key => value[key] !== undefined).sort()
      .map(key => `${JSON.stringify(key)}:${canonical(value[key])}`).join(",")}}`;
  }
  return JSON.stringify(value);
}

const pick = (source, keys) => Object.fromEntries(keys.filter(key => source[key] !== undefined).map(key => [key, source[key]]));

function normalizeRules(rules = []) {
  return rules.map(ruleItem => ({
    id: ruleItem.id ?? "", name: ruleItem.name ?? "", enabled: ruleItem.enabled !== false, action: ruleItem.action,
    when: ruleItem.when ?? [],
    ...(ruleItem.keys !== undefined ? { keys: ruleItem.keys } : {}),
    ...(ruleItem.rate !== undefined ? { rate: ruleItem.rate } : {}),
    ...(ruleItem.pattern !== undefined ? { pattern: ruleItem.pattern } : {}),
  }));
}

const datasetSettings = value => ({ ...pick(value, ["description", "enabled", "scrub", "scrubDetectors"]), rules: normalizeRules(value.rules) });
const dashboardFields = value => ({
  ...pick(value, ["name", "description", "defaultRange"]),
  ...(value.widgets ? { widgets: value.widgets.map(widget => pick(widget, ["title", "type", "width", "query"])) } : {}),
});
const savedQueryFields = value => pick(value, ["name", "description", "query"]);
const endpointFields = value => pick(value, [
  "name", "group", "url", "method", "conditions", "intervalSeconds", "timeoutSeconds",
  "failureThreshold", "successThreshold", "renotifyMinutes", "enabled", "destinationIds",
]);
const ruleFields = value => pick(value, [
  "name", "enabled", "severity", "query", "comparator", "threshold", "windowMinutes",
  "evaluationIntervalMinutes", "consecutiveBreaches", "consecutiveHealthy", "noData", "renotifyMinutes", "destinationIds",
]);

function updateWidgets(body, current) {
  const pool = [...(current.widgets ?? [])];
  return body.widgets.map(widget => {
    const index = pool.findIndex(entry => entry.title === widget.title);
    if (index < 0) return widget;
    const [matched] = pool.splice(index, 1);
    return { ...widget, id: matched.id };
  });
}

export async function applyPlan(client, plan, { prune = false } = {}) {
  const saved = [];
  const specs = [
    {
      kind: "datasets", resource: "datasets", collection: undefined, listKey: "datasets", keyField: "slug",
      updateCollection: current => current.slug, bodyFor: body => pick(body, ["description", "enabled", "scrub", "scrubDetectors", "rules"]),
      fields: datasetSettings,
    },
    {
      kind: "dashboards", resource: "dashboards", collection: undefined, listKey: "dashboards", keyField: "name",
      updateCollection: current => current.id,
      bodyFor: (body, current) => ({ ...body, ...(current?.id ? { widgets: updateWidgets(body, current) } : {}) }),
      fields: dashboardFields,
    },
    {
      kind: "queries", resource: "queries", collection: undefined, listKey: "queries", keyField: "name",
      updateCollection: current => current.id, bodyFor: body => body, fields: savedQueryFields,
    },
    {
      kind: "endpoints", resource: "alerts", collection: "endpoints", listKey: "endpoints", keyField: "name",
      updateCollection: current => `endpoints/${current.id}`,
      bodyFor: (body, current) => ({
        ...body,
        ...(body.destinationIds === undefined && current?.destinationIds !== undefined ? { destinationIds: current.destinationIds } : {}),
      }),
      fields: endpointFields,
    },
    {
      kind: "rules", resource: "alerts", collection: "rules", listKey: "rules", keyField: "name",
      updateCollection: current => `rules/${current.id}`,
      bodyFor: (body, current) => ({
        ...body,
        ...(body.destinationIds === undefined && current?.destinationIds !== undefined ? { destinationIds: current.destinationIds } : {}),
      }),
      fields: ruleFields,
    },
  ];

  for (const spec of specs) {
    const entries = plan[spec.kind];
    const existing = await client("GET", spec.resource, { collection: spec.collection });
    const names = new Map((existing[spec.listKey] ?? []).map(entry => [entry[spec.keyField].toLowerCase(), entry]));
    for (const entry of entries) {
      const name = entry[spec.keyField];
      const current = names.get(name.toLowerCase());
      if (!current) {
        const created = await client("POST", spec.resource, { collection: spec.collection, body: entry });
        const record = created?.[spec.kind] ?? created;
        names.set(name.toLowerCase(), record && record[spec.keyField] ? record : { ...entry });
        saved.push({ kind: spec.kind, name, action: "created" });
        continue;
      }
      const body = spec.bodyFor(entry, current);
      const desiredFields = spec.fields(body);
      if (canonical(pick(spec.fields(current), Object.keys(desiredFields))) === canonical(desiredFields)) {
        saved.push({ kind: spec.kind, name, action: "existing" });
        continue;
      }
      await client("PATCH", spec.resource, {
        collection: spec.updateCollection(current), body: { ...body, version: current.version },
      });
      saved.push({ kind: spec.kind, name, action: "updated" });
    }
    if (prune && spec.kind !== "datasets") {
      const planned = new Set(entries.map(entry => entry[spec.keyField].toLowerCase()));
      const prefixes = spec.kind === "endpoints" ? ["StellarChain ", "debug.co "]
        : spec.kind === "rules" ? ["StellarChain ", "Orion Mainnet "] : ["StellarChain "];
      for (const current of (existing[spec.listKey] ?? [])) {
        const name = current[spec.keyField];
        if (typeof name !== "string" || planned.has(name.toLowerCase()) || !prefixes.some(prefix => name.startsWith(prefix))) continue;
        await client("DELETE", spec.resource, { collection: spec.updateCollection(current) });
        saved.push({ kind: spec.kind, name, action: "deleted" });
      }
    }
  }
  return saved;
}

export function createClient(env = process.env, fetcher = fetch) {
  const { LOGLANE_URL, LOGLANE_WORKSPACE_ID, LOGLANE_API_KEY, LOGLANE_ACCESS_CLIENT_ID, LOGLANE_ACCESS_CLIENT_SECRET } = env;
  let origin;
  try {
    const url = new URL(LOGLANE_URL);
    if (url.protocol === "https:" && url.pathname === "/" && !url.username && !url.password && !url.search && !url.hash) origin = url.origin;
  } catch {
    // Keep malformed credentials out of diagnostics.
  }
  if (!origin) throw new Error("Set LOGLANE_URL to the HTTPS origin of the self-hosted instance.");
  if (!/^ws_[a-z0-9]{32}$/.test(LOGLANE_WORKSPACE_ID ?? "")) throw new Error("Set LOGLANE_WORKSPACE_ID to the workspace ID.");
  if (!/^llk_[\w-]+$/.test(LOGLANE_API_KEY ?? "")) throw new Error("Set LOGLANE_API_KEY to a workspace API key.");
  if (Boolean(LOGLANE_ACCESS_CLIENT_ID) !== Boolean(LOGLANE_ACCESS_CLIENT_SECRET)) {
    throw new Error("Set both LOGLANE_ACCESS_CLIENT_ID and LOGLANE_ACCESS_CLIENT_SECRET when using Cloudflare Access.");
  }
  const headers = {
    authorization: `Bearer ${LOGLANE_API_KEY}`,
    accept: "application/json",
    ...(LOGLANE_ACCESS_CLIENT_ID && {
      "cf-access-client-id": LOGLANE_ACCESS_CLIENT_ID,
      "cf-access-client-secret": LOGLANE_ACCESS_CLIENT_SECRET,
    }),
  };

  return async (method, resource, { collection, body, search } = {}) => {
    const endpoint = new URL(`/api/v1/${resource}/${LOGLANE_WORKSPACE_ID}${collection ? `/${collection}` : ""}`, origin);
    if (search) endpoint.search = new URLSearchParams(search).toString();
    const response = await fetcher(endpoint, {
      method, redirect: "error", signal: AbortSignal.timeout(15_000),
      headers: body ? { ...headers, "content-type": "application/json" } : headers,
      body: body ? JSON.stringify(body) : undefined,
    });
    if (!response.ok) {
      await response.body?.cancel().catch(() => {});
      throw new Error(`Loglane ${method} ${resource}${collection ? `/${collection}` : ""} returned HTTP ${response.status}.`);
    }
    return response.json().catch(() => {
      throw new Error(`Loglane ${method} ${resource}${collection ? `/${collection}` : ""} returned invalid JSON.`);
    });
  };
}

export function profileClientEnv(env = process.env, configPath = join(homedir(), ".config", "loglane", "config.json")) {
  if (env.LOGLANE_URL && env.LOGLANE_API_KEY && (env.LOGLANE_WORKSPACE_ID || env.LOGLANE_WORKSPACE)) return env;
  let config;
  try {
    if (!existsSync(configPath)) return env;
    config = JSON.parse(readFileSync(configPath, "utf8"));
  } catch {
    return env;
  }
  const profile = config?.profiles?.[env.LOGLANE_PROFILE || config.currentProfile];
  if (!profile) return env;
  return {
    ...env,
    LOGLANE_URL: env.LOGLANE_URL ?? profile.url,
    LOGLANE_WORKSPACE_ID: env.LOGLANE_WORKSPACE_ID ?? (/^ws_/.test(env.LOGLANE_WORKSPACE ?? "") ? env.LOGLANE_WORKSPACE : profile.workspaceId),
    LOGLANE_API_KEY: env.LOGLANE_API_KEY ?? profile.apiKey,
  };
}

export function telemetryQueryBody(queryValue, now = Date.now) {
  const nowMs = typeof now === "function" ? now() : now;
  const comparisons = new Set(["eq", "neq", "gt", "gte", "lt", "lte"]);
  const filters = (queryValue.filters ?? []).map(item => {
    if (valueless.has(item.operation)) return { key: item.key, type: item.type, operation: item.operation };
    if (item.type === "number" && comparisons.has(item.operation)) return { ...item, value: Number(item.value) };
    if (item.type === "boolean" && (item.operation === "eq" || item.operation === "neq")) return { ...item, value: item.value === "true" };
    return item;
  });
  const ms = queryValue.range?.kind === "relative" ? queryValue.range.ms : hour;
  const from = queryValue.range?.kind === "absolute" ? queryValue.range.from : nowMs - ms;
  const to = queryValue.range?.kind === "absolute" ? queryValue.range.to : nowMs;
  return {
    view: queryValue.view,
    timeframe: { from, to },
    ...(queryValue.view === "events" || queryValue.view === "traces" || queryValue.view === "invocations" ? { limit: 100 } : {}),
    parameters: {
      ...(queryValue.datasets?.length ? { datasets: queryValue.datasets } : {}),
      ...(queryValue.calculations?.length ? { calculations: queryValue.calculations } : {}),
      ...(filters.length ? { filters, filterCombination: queryValue.filterCombination ?? "and" } : {}),
      ...(queryValue.groupBys?.length ? { groupBys: queryValue.groupBys } : {}),
      ...(queryValue.limit ? { limit: queryValue.limit } : {}),
    },
  };
}

async function mapLimit(items, limit, fn) {
  const results = new Array(items.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const index = next++;
      results[index] = await fn(items[index], index);
    }
  }));
  return results;
}

export async function verifyPlan(client, plan) {
  const now = Date.now();
  const failures = [];
  const engines = { "fast-path": 0, lake: 0 };
  const widgets = plan.dashboards.flatMap(board => board.widgets.map(item => ({ dashboard: board.name, ...item })));
  await mapLimit(widgets, 4, async item => {
    try {
      const result = await client("POST", "telemetry", { collection: "query", body: telemetryQueryBody(item.query, now) });
      if (result?.run?.status && result.run.status !== "COMPLETED") failures.push({ kind: "widget", name: `${item.dashboard}: ${item.title}`, error: `status ${result.run.status}` });
      else engines[result?.statistics?.engine === "fast-path" ? "fast-path" : "lake"]++;
    } catch (error) {
      failures.push({ kind: "widget", name: `${item.dashboard}: ${item.title}`, error: error.message });
    }
  });
  await mapLimit(plan.rules, 4, async item => {
    try {
      const result = await client("POST", "alerts", {
        collection: "rules/preview",
        body: {
          query: item.query, comparator: item.comparator, threshold: item.threshold,
          windowMinutes: item.windowMinutes, noData: item.noData,
        },
      });
      if (!Array.isArray(result?.groups)) failures.push({ kind: "rule", name: item.name, error: "Preview returned no groups array" });
    } catch (error) {
      failures.push({ kind: "rule", name: item.name, error: error.message });
    }
  });
  return { ok: failures.length === 0, checked: { widgets: widgets.length, rules: plan.rules.length }, engines, failures };
}

export async function recordDeployment(client, { network, release, deploymentId, service = "explorer" }) {
  if (!Object.hasOwn(EXPLORER_NETWORKS, network)) throw new Error("Choose mainnet, testnet, or futurenet for --network.");
  if (!/^[a-f0-9]{40}$/i.test(release ?? "")) throw new Error("Supply the deployed Git commit SHA for --release.");
  if (!/^[\w-]{1,128}$/.test(deploymentId ?? "")) throw new Error("Supply the deployed Worker version for --deployment-id.");
  if (!/^[a-z][a-z0-9-]{0,63}$/.test(service)) throw new Error("Supply a service slug for --service.");

  const commit = release.toLowerCase();
  const { markers } = await client("GET", "markers", { search: { last: String(30 * day), limit: "1000", service, environment: network, type: "deployment" } });
  const previous = markers.find(marker => marker.metadata?.deploymentId === deploymentId);
  if (previous) return { action: "existing", id: previous.id };
  const { marker } = await client("POST", "markers", {
    body: {
      name: `${EXPLORER_NETWORKS[network].label} ${service} deployment ${commit.slice(0, 8)}`,
      type: "deployment", service, environment: network, release: commit, commit,
      repository: "stellarchain/io.stellarchain", source: "cli", status: "succeeded", metadata: { deploymentId },
    },
  });
  return { action: "created", id: marker.id };
}

const usage = `Usage:
  node scripts/loglane.mjs plan [--destination-id ID ...]
  node scripts/loglane.mjs apply [--destination-id ID ...] [--prune]
  node scripts/loglane.mjs verify [--destination-id ID ...]
  node scripts/loglane.mjs mark --network NETWORK --release SHA --deployment-id ID [--service SERVICE]

apply never prunes by default. Explicit --prune also removes stale StellarChain-prefixed dashboards, saved queries,
StellarChain-/Orion Mainnet-prefixed rules and StellarChain/debug.co-prefixed uptime checks not in the plan (never datasets,
never unprefixed items). On a shared workspace review deleted names first: operator items with matching prefixes are removed.
Rules and checks keep their existing destinationIds when the plan omits them.

apply, verify and mark read LOGLANE_URL, LOGLANE_WORKSPACE_ID and LOGLANE_API_KEY, or fall back to the
signed-in profile in ~/.config/loglane/config.json (select one with LOGLANE_PROFILE). For Cloudflare
Access, also set LOGLANE_ACCESS_CLIENT_ID and LOGLANE_ACCESS_CLIENT_SECRET.`;

async function main(argv) {
  const command = argv[0] ?? "plan";
  if (command === "--help" || command === "-h") {
    console.log(usage);
    return;
  }
  if (!new Set(["plan", "apply", "verify", "mark"]).has(command)) throw new Error(usage);
  const options = command === "mark" ? {
    network: { type: "string" }, release: { type: "string" }, "deployment-id": { type: "string" }, service: { type: "string" },
  } : { "destination-id": { type: "string", multiple: true }, prune: { type: "boolean", default: false }, "no-prune": { type: "boolean", default: false } };
  const { values } = parseArgs({ args: argv.slice(1), options });
  const env = command === "plan" ? process.env : profileClientEnv(process.env);
  const envDestinations = (process.env.LOGLANE_DESTINATION_ID ?? "").split(",").map(value => value.trim()).filter(Boolean);
  const destinationIds = values["destination-id"]?.length ? values["destination-id"] : envDestinations.length ? envDestinations : undefined;
  const result = command === "mark"
    ? await recordDeployment(createClient(env), { network: values.network, release: values.release, deploymentId: values["deployment-id"], service: values.service })
    : command === "apply" ? await applyPlan(createClient(env), buildPlan(destinationIds), { prune: Boolean(values.prune) && !values["no-prune"] })
      : command === "verify" ? await verifyPlan(createClient(env), buildPlan(destinationIds)) : buildPlan(destinationIds);
  console.log(JSON.stringify(result, null, 2));
  if (command === "verify" && !result.ok) process.exitCode = 1;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).catch(error => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
