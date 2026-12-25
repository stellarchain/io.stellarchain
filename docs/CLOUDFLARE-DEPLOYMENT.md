# Deploy to Cloudflare Workers

Each Worker has one Stellar network, its own browser origin, and a fixed Orion
upstream. Use the repository's pinned OpenNext and Wrangler versions from a clean
checkout with `npm ci`. Keep production credentials out of the build environment.
OpenNext can include the contents of local dotenv files in the Worker, so the
Cloudflare commands reject those files.

```sh
export CLOUDFLARE_ACCOUNT_ID=your-stellarchain-account-id
export NEXT_PUBLIC_EXPLORER_MAINNET_URL=https://stellarchain.io
export NEXT_PUBLIC_EXPLORER_TESTNET_URL=https://stellarchain-explorer-testnet.stellarchain.workers.dev
export NEXT_PUBLIC_EXPLORER_FUTURENET_URL=https://stellarchain-explorer-futurenet.stellarchain.workers.dev

NEXT_PUBLIC_EXPLORER_NETWORK=mainnet npm run preview:cloudflare
```

Use the selected network origin as the canonical URL by leaving `SITE_URL`
unset. The Mainnet Explorer permits only same-origin scripts.
Visitors who opt in load a separate [measurement frame](#google-analytics). Leave Cloudflare's automatic Web Analytics
injection off for these hostnames: the browser would block its beacon. Static
files are served without the Worker and take their headers from
`public/_headers`; see the [browser policy](SECURITY.md#browser-policy).

## Google Analytics

Deploy the dedicated measurement Worker before the Mainnet Explorer using
`npx wrangler deploy --config wrangler.measurement.jsonc`. Its workers.dev
hostname must match `googleFrameOrigin` and the Explorer frame policy. It
has no application bindings. Direct visits return 404. The isolated frame
loads the Google tag only after a valid message from the Mainnet parent.

In a fresh production browser, check for zero Google requests before consent
and after declining. Allow measurement, then verify one manual `page_view`
per visible pathname change in Realtime for stream `G-HJ4KD73KKX`. Open two
different ledgers with a tab in the URL. Confirm that the reported paths have
the real ledger numbers and the selected tab. Query-only edits and fragment
changes should produce no extra views. Withdraw consent through the footer.
Check the [privacy boundary](SECURITY.md#optional-google-analytics) on both
desktop and mobile. The Stats.co relay's response is independent of Google.

The action names are `search_select`, `share`, `watchlist_add`,
`watchlist_remove` and `csv_download`. Sharing counts successful native shares
and link copies. Downloads count the handoff to the browser. Google events
`web_vital_lcp`, `web_vital_inp`, `web_vital_fcp` and `web_vital_ttfb` use
milliseconds for `value`. `web_vital_cls` uses thousandths. Browsers report
metrics when available. Page counts and performance samples have different
coverage.

## Alerts

Watchlist alert rules work on Mainnet when the Worker has `ORION_ALERTS_TOKEN`
and `ORION_ALERTS_COOKIE_SECRET` as secrets; `ORION_ALERTS_ORIGIN` overrides the
default `<Orion origin>/alerts`. `wrangler.jsonc` binds
`ALERTS_CHANGE_RATE_LIMITER`, which counts rule changes per address across
isolates. Without the secrets the page reports that alerts are not configured.
The controls and their limits are in the
[alerts write path](SECURITY.md#alerts-write-path).

## Mainnet monitoring

Mainnet sends a limited set of browser events through its rate-limited Worker
route. Reports use normalized page names such as `/accounts` and allowlisted
diagnostics. Keep full URLs, query strings, entity identifiers, request bodies,
raw errors, and session identifiers out of telemetry. Workspace pages are excluded.
If the build sets `NEXT_PUBLIC_EXPLORER_RELEASE` to its Git commit SHA, reports
include `release`. The Worker adds `worker_version` when version metadata is
available. Keep these values and `cf_ray` in JSON event fields.
[Workers version metadata](https://developers.cloudflare.com/workers/runtime-apis/bindings/version-metadata/)

For optional Grafana delivery, set `GRAFANA_LOGS_URL` to the Grafana Cloud Logs HTTPS push URL ending in
`/loki/api/v1/push` and `GRAFANA_LOGS_USER` to its numeric Logs instance ID.
Provide `GRAFANA_LOGS_TOKEN` as a Worker secret backed by a stack-scoped
Grafana Cloud Access Policy with `logs:write`. These settings are Worker
runtime bindings. Keep the token out of the build environment. Accepted browser
diagnostics also enter the private Tail Worker path below.
[Grafana Logs write credentials](https://grafana.com/docs/grafana-cloud/platform/security-and-account-management/security-and-access/authentication-and-permissions/access-policies/manage-cloud-data-source-credentials/) ·
[Loki push API](https://grafana.com/docs/loki/latest/reference/loki-http-api/#ingest-logs)

Browser reports use the Grafana Cloud Logs allowance. Check stack usage and
retain the data only as long as needed for triage. The published free tier
includes 50 GB per month and 14 days of retention.
[Grafana Cloud Logs plans](https://grafana.com/products/cloud/logs/)

### Investigate in Grafana Explore

Count reported query impact by normalized page, resource, and state. The states
are `blocked`, `stale`, `recovered`, and `slow`. Slow reads took at least 2,500 ms.
Recovery duration starts at the first observed failure for that query in the tab.

```logql
sum by (page, resource, state) (
  count_over_time({app="stellarchain-explorer", environment="production", source="browser"}
    | json | name="query_impact" | __error__="" [15m])
)
```

Find Orion reads that returned a 5xx to the browser. Use the Worker event below
to check the upstream outcome and correlate Ray IDs where available.

```logql
sum by (resource, http_status, relay_failure) (
  count_over_time({app="stellarchain-explorer", environment="production", source="browser"}
    | json | name="orion_read_failed" | http_status=~"5[0-9][0-9]" | __error__="" [15m])
)
```

Count poor Web Vitals by page and metric. The event's `value` is in milliseconds
for `LCP` and `INP`, and thousandths for `CLS`.

```logql
sum by (page, metric) (
  count_over_time({app="stellarchain-explorer", environment="production", source="browser"}
    | json | name="poor_web_vital" | __error__="" [1h])
)
```

Group browser crashes by release and the location or error type available in the
report. For other browser symptoms, open the same stream in Explore and filter
`name` to `live_feed`, `script_load_attempt_failed`, `stylesheet_load_failed`, or
`workflow_failed`. For `live_feed`, distinguish `initial_snapshot_failed` from
a stall after data loaded. `initial_snapshot_recovered` includes the time until
the first successful snapshot.

```logql
sum by (release, kind, error_type, react_code, digest, script, line, column) (
  count_over_time({app="stellarchain-explorer", environment="production", source="browser"}
    | json | name="browser_error" | __error__="" [15m])
)
```

Treat counts as observed reports, subject to deduplication and delivery limits.
They have no request or session denominator. A starting alert threshold is five
reports for the same 5xx group in 15 minutes. Tune it against normal volume.
Confirm availability with the probe below, including when the browser stream is
quiet. No alert rules are configured by this repository.
[LogQL metric queries](https://grafana.com/docs/loki/latest/query/metric_queries/) ·
[Loki alerting](https://grafana.com/docs/grafana/latest/datasources/loki/alerting/)

### Investigate in Cloudflare Workers Observability

- Filter `service = browser-telemetry` and `event = telemetry_delivery_failed`.
  Group by `reason`. Values are `configuration`, `rate_limiter`,
  `upstream_timeout`, `upstream_network`, and `upstream_http`. Check `http_status`
  for `upstream_http`. Worker logs capture these failures independently of Grafana.
- Filter `service = orion-relay` and `event = orion_relay_read`. Group by
  `resource`, `operation`, and `outcome`. Inspect `http_status` and `cf_ray`
  when present. Worker log sampling and relay deduplication affect counts.
- Filter `service = explorer` and `event = next_request_failed` for unhandled
  render or route exceptions. Use the route category, error digest, and Ray ID
  to connect a server error with the corresponding request in Worker logs.

[Cloudflare Query Builder](https://developers.cloudflare.com/workers/observability/query-builder/) ·
[Workers Logs sampling](https://developers.cloudflare.com/workers/observability/logs/workers-logs/)

## Self-hosted Loglane (`debug.co`)

The observability backend runs the self-hosted Loglane engine on the dedicated
`DEBUG.CO` Cloudflare account (`d94426a1c6e4de62c626ee69bf0fb4e7`) so its cost is
separate from the StellarChain account (`af4953a04fa7f90854db6a8dad73875c`).
User-facing branding is **debug.co**: the web logo/mark/favicon, `<title>` and
page titles (`· debug.co`), metadata, OpenAPI/Scalar and MCP titles, auth and
alert email sender names and subjects. Engine identifiers stay unchanged
(`loglane` CLI and packages, `x-loglane-token` / `x-loglane-dataset` headers,
`LOGLANE_*` variables, `loglane-*` worker names). It uses Workers, D1, KV, Durable
Objects, queues, Analytics Engine, R2 and Basin (catalog, pipeline, lake SQL).

- Console, API and MCP: `https://debug.co` (MCP at `https://debug.co/mcp`, OpenAPI
  document at `https://debug.co/api/openapi.json`).
- Ingest: JSON events `https://events.debug.co`, OTLP over HTTP `https://otel.debug.co`,
  and native OTLP gRPC `otel-grpc.debug.co:443` (`https://otel-grpc.debug.co`) over
  HTTP/2. Native gRPC works end to end (`grpc-status: 0` verified on an
  authenticated export); `otel.debug.co/health` and `events.debug.co/health`
  both return `{"status":"ok"}`. Standard gRPC has no `/settings/grpc` zone
  toggle: `long_lived_grpc` is the separate "Increased timeouts for gRPC
  connections" entitlement, which remains off and non-editable on Pro and is not
  required for gRPC. Zone `http2` and `http3` are both `on` (`alt-svc` advertises
  `h3`); HTTP/2 gRPC and HTTP/3 web traffic coexist.

### Account, billing and local patches

The `DEBUG.CO` account has monthly `workers_paid` ($5), metered `r2_paid` ($0 base)
and a **Pro** zone plan on `debug.co` ($25/month), giving a $30/month fixed base
plus metered usage. Checkout also attached `observability_paid` and
`images_v2_stream_basic` PAYGO add-ons ($0 base; `observability_paid` bills extra
log ingestion/storage above its included allowance). Cloudflare has **no hard
dollar spend cap for `observability_paid`**: to bound Workers Logs volume, all six
Loglane workers run with `logs.head_sampling_rate: 0.01` (1%) and traces off, set
in `packages/cli/src/config.ts` so `loglane deploy` preserves them (this samples
only Cloudflare's native Workers Logs viewer, never telemetry sent to `debug.co`).
Non-blocking account budget alerts (`billing_budget_alert`) email at $10, $20, $50
and $100. Email Sending is enabled for `debug.co` (`noreply@debug.co` for auth,
`alerts@debug.co` for alerts). The `workers.dev` subdomain is `debug-co` (the six
workers themselves have `workers.dev` disabled and use custom domains).

The checkout is `/Users/admin/Documents/codegen/loglane-stellarchain` (Loglane
`v1.5.0`, commit `9c5a95d`, `loglane.config.json` is gitignored and untracked).
Keep these local patches applied across updates and never commit them upstream:

- `disableSignup: true` (`LOGLANE_DISABLE_SIGNUP="true"` on `loglane-api`),
  `alertEmailFrom`, and closed-signup handling in `apps/api` and web auth pages.
  `/api/auth/signup` returns 403 (`Registration is closed on this debug.co
  instance. Existing users can sign in.`), new OAuth users are refused, GitHub and
  Google sign-in are off, and `/api/auth/session` reports `signupEnabled: false`.
  To invite someone later, temporarily set `disableSignup: false`, run
  `bun run loglane deploy --only api,web`, have them sign up, then restore `true`.
- 1% `head_sampling_rate` in `packages/cli/src/config.ts`.
- `debug.co` branding in `apps/web` (`LoglaneLogo.vue`, `LoglaneMark.vue`,
  `favicon.svg`, `nuxt.config.ts` and strings) and `apps/api` (`auth-emails.ts`,
  `alerts/delivery.ts`, `app.ts`, `mcp.ts`, `auth.ts`, `authenticate.ts`).

Deploy updates from the checkout root with
`LOGLANE_TELEMETRY=0 CI=1 CLOUDFLARE_ACCOUNT_ID=d94426a1c6e4de62c626ee69bf0fb4e7 bun run loglane deploy`
(use `--only api,web` only when neither ingest nor Durable Object packages changed).
It regenerates `wrangler.generated.jsonc`, applies idempotent D1 migrations,
reuses the deployed `LOGLANE_SESSION_SECRET` on `loglane-api` and
`loglane-workspace-objects` without rotating it (so existing sessions and sealed
data stay readable), and deploys workers in binding-safe order. `loglane deploy`
does not maintain `loglane-api`'s runtime secrets: `BASIN_SQL_TOKEN`,
`ANALYTICS_ENGINE_API_TOKEN` and `LAKE_CATALOG_TOKEN` hold the account-scoped
runtime token stored at `~/.config/loglane/debug-runtime-token` (`0600`, directory
`0700`).

### Datasets, issues and scrubbing

`scripts/loglane.mjs` manages three datasets (`mainnet`, `testnet`, `futurenet`).
Each dataset has `scrub: true` (`jwt`, `bearer`, `api_key`, `card`, `email`, `ip`
detectors) and one `remove` rule (`drop-request-details`) deleting raw URLs,
query strings, request/response headers and bodies, client IPs, `user.id` and
`user_agent.original`. It deliberately keeps `exception.message` and
`exception.stacktrace` because Loglane runs ingest rules *before* issue grouping
(`annotateIssues`); removing them strips stack traces and collapses issues into
generic names. With them kept, Loglane groups exceptions by type, normalized
stack frames and message signature into **Issues** with culprit frames and
linked trace IDs. Issue creation is deliberately narrow on non-exception
telemetry. An entry only opens an Issue when it carries `exception.*` keys or
an `_error` value outside Loglane's `GENERIC_ERRORS` pattern. Two layers keep
Issues actionable while keeping all evidence queryable:

- Self-hosted `loglane-ingest` (checkout `/Users/admin/Documents/codegen/loglane-stellarchain`,
  `packages/receptors/processor/issues.ts`) extends `GENERIC_ERRORS` to
  `HTTP [1-5]\d\d(?:\s+\S.*)?` so bare `HTTP <status>` and `HTTP <status> <path>`
  status lines (such as `orion-edge-node` tail `error` logs `HTTP 503 /accounts`)
  are stored as ordinary logs **without `issueId`** and never open or reopen
  Issues. Entries with real `exception.type`/`exception.message` are unaffected
  and still create Issues. Local unit tests and loglane's ingest processor tests
  cover this (`bun test` in `packages/receptors`, 123 pass).
- Tail mapping (`workers/loglane-tail.mjs`): `orion_read_failed` and
  `orion_relay_read` failures emit at `warn`; `script_load_attempt_failed`,
  `stylesheet_load_failed`, `workflow_failed`, `next_request_failed` and
  non-typed `browser_error` (including `chunk_load_failed` deploy skew and
  digest/`react_code`-only reports) also emit at `warn` **without** `exception.*`
  or error-level fallback, so their alert rules (which filter by `event`, not
  level) and dashboards count them unchanged. Only `browser_error` with a bounded
  JS `error_type` (`TypeError`, `RangeError`, `ReferenceError`, `SyntaxError`,
  `URIError`, `AggregateError`) emits `exception.*` at `error`. Uncaught invocation
  failures export one `worker_invocation_failed` exception log with scrubbed
  stack; matching `errorInfo` `console_exception` duplicates and Next's
  `failed to pipe response` stream-teardown noise are skipped (non-fatal
  `console.error` exceptions still export one scrubbed `console_exception`).
  Browser asset reports keep `script` and `stylesheet` as validated same-origin
  `/_next/static/` **pathnames only**. Browser `route` labels are bounded route
  **templates** (`monitoringPage` resolves via `pageBucket`, e.g.
  `/transactions/[id]` vs `/transactions`; raw record IDs or malformed URLs are
  dropped at both relay and tail via `monitoringPageTemplates`). Typed
  `browser_error` (`error_type` in the JS/DOMException enum, which includes
  `NotFoundError`/`InvalidStateError`/`SecurityError`/`DataError`/`EncodingError`/
  `QuotaExceededError` and excludes `AbortError`) also carries a validated
  `frames` string (up to 3 `/_next/static/` `path:line:col` segments, <=384
  chars), and tail emits `exception.stacktrace` from those frames so Issues
  fingerprint per component frames and show a stack. Un-typed errors and
  `react_code` reports (such as hydration #418) also keep `frames` in log
  attributes at `warn` so hydration offenders can be located without creating
  Issues. LCP `poor_web_vital`/`web_vital_sample` reports on hard navigations
  include integer `ttfb_ms` (`responseStart`) plus `req_start_ms` (`requestStart`,
  pre-request queue/connect time) and `resp_wait_ms` (`responseStart -
  requestStart`, post-request response wait); `live_feed` `snapshot_fallback` logs
  include `reason` (`unsupported`, `handshake_timeout`, specific `worker_init_failed`/`worker_script_error`/`worker_message_error` sub-reasons, and `worker_error` from pre-split bundles) and,
  on `worker_error`, bounded numeric `error_line` (`lineno`: 0 for script-load
  failure or line inside `public/stellar-live-worker.js`). `public/_headers`
  caches `/stellar-live-worker.js` for 1h (`stale-while-revalidate=86400`) so
  SharedWorker spawns within the hour avoid network `must-revalidate` stalls or
  fetch failures; the URL's `?v=<LIVE_WORKER_VERSION>` version bump still busts
  cache on protocol changes.

`orion-edge-node` itself also exports native OpenTelemetry directly to `debug.co`
(managed by the Orion server operators, not by this repo's tail): environment
keys `ORION_DEBUGCO_OTLP_ENDPOINT`, `ORION_DEBUGCO_INGEST_TOKEN`,
`ORION_DEBUGCO_DATASET` (`mainnet`), `ORION_DEBUGCO_SAMPLE_RATE` (`0.02` uniform
head span sample), `ORION_DEBUGCO_HEARTBEAT_URL` and `ORION_DEBUGCO_RELEASE` in
`/etc/default/orion-edge-node` on each node, loaded via systemd drop-in
`debugco.conf`. Besides traces and `orion_edge_request` tail logs (unsampled
`outcome=failed` and `outcome=slow` lines), it emits unsampled native gauges and
cumulative counters (`name` attribute, values in `value`, labels `orion.node`,
`orion.region`): gauges `orion.readiness.ready`, `orion.runtime.heap_alloc_bytes`,
`orion.runtime.goroutines`, `orion.ledger.live_tip`, `orion.market_state.lag_ledgers`,
`orion.cache.hit_ratio`, and monotonic counters `orion.requests.total`,
`orion.responses.5xx.total`, `orion.responses.slow_1s.total`,
`orion.telemetry.dropped.total`. Because Loglane's alert engine exposes only
single-calculation operators (`count`, `sum`, `avg`, `min`, `max`, quantiles) and
no counter `rate`/delta or cross-query ratio formula, alert rules and dashboards
**never `sum` cumulative `.total` counters across samples** (summing a running
counter multiplies its value by sample count); `orion.*` alerts use gauges or
`count`, and exact unsampled 5xx failure counts come from `orion_edge_request`
`outcome=failed` tail logs (verified against the `orion.responses.5xx.total`
delta per window).

Loglane's **Services** and **Service map** views read entry (server) spans and
client spans. Because HTTP 5xx, 429 and slow logs are captured at 100% while 2xx
logs are sampled at 1%, turning every log into a span previously made Services
report a ~59% error rate and ~2.5s median latency. The collector therefore emits
entry server spans **only for `sampled=true`** (the uniform 1% head sample) plus
rare uncaught-exception traces, and emits child Orion client spans only inside a
trace it already emitted. Every span trace links to that invocation's logs by
`traceId`; logs on unsampled invocations omit `traceId` and correlate by
`requestId` (`cf-ray`) in Explore's `invocations` view. Custom-attribute lake
queries lag the ~60s Basin sink roll (typically 1–2 minutes behind live); span
queries on `$metadata`/`$span` columns can run on the Analytics Engine fast path.

### Install and connect

1. Ingest tokens and tail secrets: three `lli_` tokens named
   `StellarChain mainnet collector`, `StellarChain testnet collector` and
   `StellarChain futurenet collector` live as secrets on `stellarchain-loglane-tail`
   (deployed from the StellarChain account via `wrangler.loglane-tail.jsonc`,
   keeping `LOGLANE_FUTURENET_INGEST_TOKEN`, `LOGLANE_MAINNET_INGEST_TOKEN` and
   `LOGLANE_TESTNET_INGEST_TOKEN`). `wrangler deploy` preserves existing secrets.
2. Tail collector deploy (from a clean worktree, never a dirty tree carrying
   unreviewed features):

   ```sh
   npx wrangler deploy --config wrangler.loglane-tail.jsonc
   npx wrangler secret list --config wrangler.loglane-tail.jsonc
   node scripts/smoke-loglane.mjs
   ```

3. Analytics plan reconciliation from the Explorer checkout:

   ```sh
   node scripts/loglane.mjs plan
   node scripts/loglane.mjs apply --destination-id dest_2a907f25300104hdzw6717dq
   node scripts/loglane.mjs verify --destination-id dest_2a907f25300104hdzw6717dq
   ```

   Credentials come from `LOGLANE_URL`, `LOGLANE_WORKSPACE_ID` and `LOGLANE_API_KEY`,
   or the signed-in profile in `~/.config/loglane/config.json` (`profiles.stellarchain`
   points to `https://debug.co`, workspace `stellarchain`; select another with
   `LOGLANE_PROFILE`). The profile API key needs `datasets`, `dashboards`,
   `queries` (saved queries), `alerts` and `markers` read/write scopes. On macOS,
   local mDNS may cache a stale `debug.co` NXDOMAIN; scripts that query `debug.co`
   directly can use `dns.promises.Resolver` (`1.1.1.1`, `8.8.8.8`) with an undici
   `Agent({ allowH2: true, connect: { lookup } })` and build query bodies with
   `telemetryQueryBody`.

   `apply` manages 3 datasets, 6 dashboards (143 widgets total: Mainnet 32,
   Browser 23, Page Counts 9, Orion Edge 15, Testnet 32, Futurenet 32), 21 saved
   Explore queries, 40 alert rules and 20 uptime checks. Unchanged items are left
   alone so versions, rule counters and widget IDs stay stable; changed items are
   patched with the version read. CLI `apply` **never prunes by default**; explicit
   `--prune` deletes unlisted `StellarChain `-prefixed dashboards, saved queries
   and rules, legacy `Orion Mainnet `-prefixed rules, and unlisted `StellarChain `- or
   `debug.co `-prefixed uptime checks (never datasets). On this shared workspace
   `--prune` also removes operator-created items under those prefixes (including
   the parallel session's `StellarChain Mainnet — Orion Edge` board), so review
   deletions first and prefer non-pruning `apply`. Omitting `--destination-id` on
   a later run preserves existing `destinationIds` on rules and checks (and
   `bodyFor` fills them from `current` so they do not cause spurious patches). `verify` is read-only: it runs every widget query and every
   rule preview, reporting fast-path/lake counts and exiting nonzero on failure.
   `verify` proves queries execute; zero-baseline failure rules also show zero
   matches, so judge coverage from live signals and endpoint statuses.

4. Producer bindings: `tail_consumers` for `stellarchain-loglane-tail` is bound on
   all three Explorer environments (`wrangler.jsonc` `env.testnet`/`env.futurenet`),
   `wrangler.page-counts.jsonc` and `wrangler.measurement.jsonc`. Deploy Explorer
   from a clean worktree with only the monitoring changes applied, Testnet then
   Futurenet then Mainnet, setting `CLOUDFLARE_ACCOUNT_ID`,
   `NEXT_PUBLIC_EXPLORER_RELEASE` (commit SHA), `NEXT_PUBLIC_EXPLORER_NETWORK` and
   `NEXT_PUBLIC_EXPLORER_MAINNET_URL=https://stellarchain.io`,
   `NEXT_PUBLIC_EXPLORER_TESTNET_URL=https://stellarchain-explorer-testnet.stellarchain.workers.dev`,
   `NEXT_PUBLIC_EXPLORER_FUTURENET_URL=https://stellarchain-explorer-futurenet.stellarchain.workers.dev`,
   then `npm run deploy:cloudflare`. Verify each with
   `node scripts/check-explorer-availability.mjs --network <network> --origin <origin>`.

### Dashboards, alerts and uptime checks

All six managed boards open on the last hour (`StellarChain Mainnet`, `Testnet`,
`Futurenet` 32 widgets each; `StellarChain Mainnet Browser` 23;
`StellarChain Mainnet Page Counts` 9; `StellarChain Mainnet Orion Edge` 15).
Outside the managed names, the workspace also keeps Loglane's built-in `HTTP` and
`Overview` boards and operator boards (`StellarChain Mainnet — Orion Edge`) —
non-pruning `apply` leaves all of them untouched. Key coverage:

| Area | What is tracked |
| --- | --- |
| API latency & reliability | Unbiased server-span `median`/`p95`/`p99`/`$span.route` p95 and latency heatmap on `$metadata`/`$span` fields; exact unsampled counts of 5xx, 429, slow (>=2.5s) responses, worker invocation failures, Next.js `next_request_failed` and failed Orion `sum(occurrences)`; `resource` and `operation` labels on `/api/orion` `api_request` events (canonical `orionReadLabels`, no account IDs or query strings). |
| Traces, invocations, service map | `Recent API traces` (real spans only), `Recent request invocations` grouped by `$metadata.requestId`, `Top error and warning patterns`, `Recent exception events`, plus Service Map edges from `explorer-api` to HTTP target hosts (`pubnet.stellarchain.io`, `testnet.stellarchain.io`, `futurenet.stellarchain.io`) from Orion client spans. |
| Worker runtime failures and async errors | `worker_invocation_failed` for failed invocation outcomes and `worker_async_exception` (`warn`, non-issue) for background rejections on `outcome: ok` responses, plus `console_exception` logs with `errorInfo` stacks. |
| Worker CPU, wall and cron | `worker_request` on 1% uniform `sampled=true` baseline carries `cpu_time_ms` and `wall_time_ms` (p95 tiles and per-route CPU p95); non-HTTP runs emit sampled `worker_job` records (`trigger`, `cron`, `cpu_time_ms`, `wall_time_ms`) and failures emit `worker_invocation_failed`. |
| Mainnet browser | LCP/INP/CLS p75 on the 5% document sample (`sampled=true`, `sampleKey` on 5% of non-DNT/GPC documents) **with sample size `n` beside it**; LCP also carries `ttfb_ms` so post-TTFB client delay (`value - ttfb_ms`) is measurable; unsampled `poor_web_vital` counts by template route; browser errors by template route/kind (`frames` up to 3 validated `path:line:col` segments + `script` pathname, never raw stacks or URLs); asset failures and chunk-load deploy skew at `warn` with `script`/`stylesheet` pathnames (Issues only for typed `browser_error` `error_type`, fingerprinted with `stacktrace` from `frames`); query impact, live feed (`snapshot_fallback` `reason` enum), Orion read failures (at `warn`) and workflow failures. |
| Mainnet Orion edge (`StellarChain Mainnet Orion Edge`) | Direct `orion-edge-node` signals: unsampled `orion_edge_request` failed counts by node/reason/resource (all reasons included) and slow tail counts; 2%-sampled server-span p95; browser 5xx impact events; native gauges per `orion.node` (heap bytes avg, goroutines avg, cache hit ratio avg, market lag max, readiness avg, live-tip gauge avg). |
| Mainnet page counts | Admitted views and overflow by route template, queue depth and peak depth, delivery wait and outcomes, and measurement frame observations. |

Alert rules (40 total in `buildPlan`; rules are enabled, reference email
destination `dest_2a907f25300104hdzw6717dq` when applied with `--destination-id`,
with no `reason` exclusions except `Orion edge 5xx failure burst`, whose
`reason != zero_horizon_unindexed_or_catching_up` filter mirrors the operator's
deliberate live edit during zero-Horizon catchup work; other 5xx and browser
impact rules remain unfiltered on `reason`). Note: the email destination object itself currently has
`enabled: false` in `debug.co` (turned off during upstream noise); rules evaluate
and track incidents in the workspace regardless, but email delivery only resumes
when an operator re-enables that destination. `noData` is `"zero"` for event
counts, `"skip"` for latency/memory/lag gauges so quiet periods never fabricate
values, and `"alert"` for node readiness/live-tip reporting liveness:

| Rule (`StellarChain ` prefix omitted) | Measure / filters | Threshold | Window / evaluation | Policy |
| --- | --- | --- | --- | --- |
| Mainnet API 5xx burst | count of event eq `api_request` and http_status gte 500 | >= 900 over window | 15 min window, eval every 5 min | critical, 2/2 breaches/healthy checks, noData `zero`, 2h renotify |
| Mainnet Internal API 5xx burst | count of event eq `api_request` and http_status eq 500 | >= 5 over window | 15 min window, eval every 5 min | critical, 2/2 breaches/healthy checks, noData `zero`, 2h renotify |
| Mainnet API slow response burst | count of event eq `api_request` and outcome eq `slow` | >= 300 over window | 15 min window, eval every 5 min | warning, 2/2 breaches/healthy checks, noData `zero`, 6h renotify |
| Mainnet API p95 latency regression | p95($metadata.duration) of $metadata.type eq `span` and $span.kind eq `server` and $metadata.service eq `explorer-api` | >= 3000 ms over window | 15 min window, eval every 5 min | warning, 2/2 breaches/healthy checks, noData `skip`, 3h renotify |
| Mainnet Orion rate-limit burst | count of event eq `api_request` and route eq `/api/orion` and outcome eq `rate_limited` | >= 5 over window | 15 min window, eval every 5 min | warning, 2/2 breaches/healthy checks, noData `zero`, 1h renotify |
| Mainnet Worker invocation failure burst | count of event eq `worker_invocation_failed` | >= 3 over window | 15 min window, eval every 5 min | critical, 2/2 breaches/healthy checks, noData `zero`, 1h renotify |
| Mainnet Next.js request failure burst | count of event eq `next_request_failed` | >= 3 over window | 15 min window, eval every 5 min | critical, 2/2 breaches/healthy checks, noData `zero`, 1h renotify |
| Mainnet Orion relay failure burst | sum(occurrences) of event eq `orion_relay_read` and outcome eq `failed` | >= 1500 over window | 15 min window, eval every 5 min | warning, 2/2 breaches/healthy checks, noData `zero`, 3h renotify |
| Mainnet Worker HTTP 5xx burst | count of event eq `worker_request` and http_status gte 500 | >= 5 over window | 15 min window, eval every 5 min | warning, 2/2 breaches/healthy checks, noData `zero`, 1h renotify |
| Mainnet browser error burst | count of event eq `browser_error` | >= 30 over window | 15 min window, eval every 5 min | warning, 2/2 breaches/healthy checks, noData `zero`, 6h renotify |
| Mainnet page-count health signal missing | count of event eq `page_health` | < 1 over window | 6 min window, eval every 2 min | warning, 3/2 breaches/healthy checks, noData `zero`, 1h renotify |
| Mainnet Browser asset load failure burst | count of event in `script_load_attempt_failed,stylesheet_load_failed` | >= 900 over window | 15 min window, eval every 5 min | warning, 2/2 breaches/healthy checks, noData `zero`, 12h renotify |
| Mainnet Workflow failure burst | count of event eq `workflow_failed` | >= 3 over window | 15 min window, eval every 5 min | warning, 2/2 breaches/healthy checks, noData `zero`, 3h renotify |
| Mainnet Orion edge 5xx failure burst | count of event eq `orion_edge_request` and outcome eq `failed` | >= 250 over window per `orion.node` | 15 min window, eval every 5 min | critical, 2/2 breaches/healthy checks, noData `zero`, 2h renotify |
| Mainnet Orion edge slow request burst | count of event eq `orion_edge_request` and outcome eq `slow` | >= 400 over window per `orion.node` | 15 min window, eval every 5 min | warning, 2/2 breaches/healthy checks, noData `zero`, 3h renotify |
| Mainnet Orion edge p95 latency regression | p95($metadata.duration) of $metadata.type eq `span` and $span.kind eq `server` and $metadata.service eq `orion-edge-node` and sampled eq `true` and orion.cache neq `NATIVE-SSE` | >= 2000 ms over window per `orion.node` | 15 min window, eval every 5 min | warning, 2/2 breaches/healthy checks, noData `skip`, 3h renotify |
| Mainnet Orion node readiness degraded | avg(value) of $metadata.type eq `metric` and name eq `orion.readiness.ready` | < 0.99 over window per `orion.node` | 5 min window, eval every 1 min | critical, 3/2 breaches/healthy checks, noData `alert`, 1h renotify |
| Mainnet Orion live tip reporting missing | count of $metadata.type eq `metric` and name eq `orion.ledger.live_tip` | < 11 over window | 5 min window, eval every 1 min | critical, 3/2 breaches/healthy checks, noData `alert`, 1h renotify |
| Mainnet Orion heap pressure (FRA1 primary) | avg(value) of $metadata.type eq `metric` and name eq `orion.runtime.heap_alloc_bytes` and orion.node eq `orion-fra1-primary` | >= 9.00 GB over window | 15 min window, eval every 5 min | warning, 2/2 breaches/healthy checks, noData `skip`, 3h renotify |
| Mainnet Orion heap pressure (NYC3 replica) | avg(value) of $metadata.type eq `metric` and name eq `orion.runtime.heap_alloc_bytes` and orion.node eq `orion-nyc3-replica` | >= 5.20 GB over window | 15 min window, eval every 5 min | warning, 2/2 breaches/healthy checks, noData `skip`, 3h renotify |
| Mainnet Orion market state lag | max(value) of $metadata.type eq `metric` and name eq `orion.market_state.lag_ledgers` | >= 60 over window per `orion.node` | 15 min window, eval every 5 min | warning, 2/2 breaches/healthy checks, noData `skip`, 3h renotify |
| Mainnet Browser Orion 5xx impact burst | count of event in `orion_read_failed,query_impact` and http_status gte 500 | >= 900 over window | 15 min window, eval every 5 min | warning, 2/2 breaches/healthy checks, noData `zero`, 2h renotify |
| Testnet API 5xx burst | count of event eq `api_request` and http_status gte 500 | >= 300 over window | 15 min window, eval every 5 min | critical, 2/2 breaches/healthy checks, noData `zero`, 2h renotify |
| Testnet Internal API 5xx burst | count of event eq `api_request` and http_status eq 500 | >= 5 over window | 15 min window, eval every 5 min | critical, 2/2 breaches/healthy checks, noData `zero`, 2h renotify |
| Testnet API slow response burst | count of event eq `api_request` and outcome eq `slow` | >= 300 over window | 15 min window, eval every 5 min | warning, 2/2 breaches/healthy checks, noData `zero`, 6h renotify |
| Testnet API p95 latency regression | p95($metadata.duration) of $metadata.type eq `span` and $span.kind eq `server` and $metadata.service eq `explorer-api` | >= 3000 ms over window | 15 min window, eval every 5 min | warning, 2/2 breaches/healthy checks, noData `skip`, 3h renotify |
| Testnet Orion rate-limit burst | count of event eq `api_request` and route eq `/api/orion` and outcome eq `rate_limited` | >= 5 over window | 15 min window, eval every 5 min | warning, 2/2 breaches/healthy checks, noData `zero`, 1h renotify |
| Testnet Worker invocation failure burst | count of event eq `worker_invocation_failed` | >= 3 over window | 15 min window, eval every 5 min | critical, 2/2 breaches/healthy checks, noData `zero`, 1h renotify |
| Testnet Next.js request failure burst | count of event eq `next_request_failed` | >= 3 over window | 15 min window, eval every 5 min | critical, 2/2 breaches/healthy checks, noData `zero`, 1h renotify |
| Testnet Orion relay failure burst | sum(occurrences) of event eq `orion_relay_read` and outcome eq `failed` | >= 1500 over window | 15 min window, eval every 5 min | warning, 2/2 breaches/healthy checks, noData `zero`, 3h renotify |
| Testnet Worker HTTP 5xx burst | count of event eq `worker_request` and http_status gte 500 | >= 5 over window | 15 min window, eval every 5 min | warning, 2/2 breaches/healthy checks, noData `zero`, 1h renotify |
| Futurenet API 5xx burst | count of event eq `api_request` and http_status gte 500 | >= 300 over window | 15 min window, eval every 5 min | critical, 2/2 breaches/healthy checks, noData `zero`, 2h renotify |
| Futurenet Internal API 5xx burst | count of event eq `api_request` and http_status eq 500 | >= 5 over window | 15 min window, eval every 5 min | critical, 2/2 breaches/healthy checks, noData `zero`, 2h renotify |
| Futurenet API slow response burst | count of event eq `api_request` and outcome eq `slow` | >= 300 over window | 15 min window, eval every 5 min | warning, 2/2 breaches/healthy checks, noData `zero`, 6h renotify |
| Futurenet API p95 latency regression | p95($metadata.duration) of $metadata.type eq `span` and $span.kind eq `server` and $metadata.service eq `explorer-api` | >= 3000 ms over window | 15 min window, eval every 5 min | warning, 2/2 breaches/healthy checks, noData `skip`, 3h renotify |
| Futurenet Orion rate-limit burst | count of event eq `api_request` and route eq `/api/orion` and outcome eq `rate_limited` | >= 5 over window | 15 min window, eval every 5 min | warning, 2/2 breaches/healthy checks, noData `zero`, 1h renotify |
| Futurenet Worker invocation failure burst | count of event eq `worker_invocation_failed` | >= 3 over window | 15 min window, eval every 5 min | critical, 2/2 breaches/healthy checks, noData `zero`, 1h renotify |
| Futurenet Next.js request failure burst | count of event eq `next_request_failed` | >= 3 over window | 15 min window, eval every 5 min | critical, 2/2 breaches/healthy checks, noData `zero`, 1h renotify |
| Futurenet Orion relay failure burst | sum(occurrences) of event eq `orion_relay_read` and outcome eq `failed` | >= 1500 over window | 15 min window, eval every 5 min | warning, 2/2 breaches/healthy checks, noData `zero`, 3h renotify |
| Futurenet Worker HTTP 5xx burst | count of event eq `worker_request` and http_status gte 500 | >= 5 over window | 15 min window, eval every 5 min | warning, 2/2 breaches/healthy checks, noData `zero`, 1h renotify |

Why the Mainnet thresholds look like this (calibrated 2026-12-25 ~10:45 UTC):
`api_request` HTTP 503s return in ~0.27–0.6s, which pulls global `p95` **down**
(observed p95 ~186 ms while hundreds of 5xx were served). Rules therefore guard
availability by unsampled failure counts per edge node (`orion.node` groupBys),
user-experienced browser 5xx impacts and uptime probes on an entity-index-backed
route, rather than p95 alone. During active upstream catchup degradation, only two
rules previewed breaching: `Orion edge 5xx failure burst` on `orion-fra1-primary`
(~333 in 15m vs 250) and `Orion node readiness degraded` on `orion-nyc3-replica`
(readiness gauge avg 0 vs <0.99); both reflect real server state (left open for
the Orion operators to clear) rather than alerting noise. Legacy `Orion Mainnet ...`
rules (one of which excluded `reason = zero_horizon_unindexed_or_catching_up`) were
replaced by the unified `StellarChain ...` set; deleting a rule in Loglane resolves
its open incidents while keeping incident history.

The 20 managed uptime checks (`group` `StellarChain <network>`, `Mainnet` for the two adopted operator checks, and `debug.co Platform`; all
probed with `GET`, 10s timeout, 3-failure/2-success hysteresis, 60-minute renotify,
email destination attached):

- Per network (5 each):
  - `explorer shell` on the Explorer origin `/` (`200`).
  - `Orion network identity` on the **direct Orion origin** `/` (`network_passphrase`
    check) and `Orion ledger tip` on direct `/ledgers?limit=1&order=desc` (record
    sequence check). Direct origins are `https://pubnet.stellarchain.io`,
    `https://testnet.stellarchain.io`, `https://futurenet.stellarchain.io`.
  - `Explorer relay network identity` on the **Explorer origin** `/api/orion`
    (passphrase check) and `Explorer API ledger tip` on Explorer
    `/api/orion/ledgers?limit=1&order=desc`. Explorer origins are
    `https://stellarchain.io` for Mainnet and the `*.workers.dev` origins
    (`https://stellarchain-explorer-testnet.stellarchain.workers.dev` and
    `https://stellarchain-explorer-futurenet.stellarchain.workers.dev`) for Testnet
    and Futurenet. Comparing direct Orion checks with Explorer relay checks
    separates an Orion origin outage from an Explorer Worker failure.
- Mainnet accounts coverage (1 new, URL later refined by operator and adopted
  here so `apply` never reverts it): `StellarChain Mainnet Explorer API accounts
  read` on `https://stellarchain.io/api/orion/accounts?asset=USDC%3AGA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN&limit=1`
  (`[STATUS] == 200`, every 60s), probing entity-index-backed accounts reads.
- Adopted operator Mainnet checks (2, kept by exact name/group/URL so `apply`
  reconciles them in place and never prunes them): `StellarChain Mainnet Orion
  readiness` on `https://mainnet.stellarchain.io/__orion/ready` and
  `StellarChain Mainnet Orion statistics` on
  `https://mainnet.stellarchain.io/statistics?categories=all&granularity=1mo&limit=12`
  (both every 60s, `group` `Mainnet`).
- `debug.co Platform` (2): `debug.co OTLP ingest health` (`https://otel.debug.co/health`,
  `[STATUS] == 200` and `[BODY].status == "ok"`) and `debug.co JSON ingest health`
  (`https://events.debug.co/health`, same conditions).

Two native Orion node heartbeats (`hb_...` monitors in Loglane, not managed by
`scripts/loglane.mjs`) are pinged by `orion-edge-node` itself via
`ORION_DEBUGCO_HEARTBEAT_URL` (`StellarChain Mainnet Orion FRA1 Publisher` and
`StellarChain Mainnet Orion NYC3 Replica`, 60s interval, 180s grace).

Self-hosted engine patches carried in `/Users/admin/Documents/codegen/loglane-stellarchain`
(checkout holds local branding plus these two fixes; redeploy with `wrangler deploy
-c wrangler.generated.jsonc` from the app directory and `CLOUDFLARE_ACCOUNT_ID`
set to the `DEBUG.CO` account):
- `packages/receptors/processor/issues.ts` (`loglane-ingest`): `GENERIC_ERRORS`
  HTTP status+path exemption described above.
- `apps/api/src/engine/run-query.ts` (`loglane-api`): `patternsView` fetches bucket
  series in batches of `PATTERN_SERIES_BATCH = 50` templates. Previously a 300-template
  `groupMatchSql` `OR` chain exceeded the lake (DataFusion) expression limit and made
  every `patterns` query on `mainnet` return HTTP 400 (`kind: rejected`), breaking the
  `Top error and warning patterns` widget and the UI Patterns view. Covered by a batching
  unit test in `run-query.test.ts` (engine suite 113 pass, `tsc --noEmit` pass).

DNS and self-monitoring caveats:
- `testnet.stellarchain.io` and `futurenet.stellarchain.io` are **unproxied A records**
  pointing to `164.90.160.108` (Orion Horizon directly, `application/hal+json`).
  User traffic to those names never reaches Cloudflare Workers, which is why
  Testnet/Futurenet Explorer datasets have little organic traffic and why Explorer
  shell/relay uptime probes for them use their `*.workers.dev` URLs (cross-account
  probes from `DEBUG.CO` are allowed and return 200). Do not repoint those DNS
  records without explicitly deciding where Horizon should live. Browser RUM is
  Mainnet-only by product design.
- Do **not** add a Loglane uptime check for `https://debug.co` itself: a Worker on
  the `DEBUG.CO` zone fetching the apex `debug.co` hits Cloudflare's same-zone loop
  guard (edge `522` observed in `/endpoints/test`), which would page falsely while
  the site is healthy. Check `https://debug.co` from outside Cloudflare instead.
- The old `logs.stellarchain.io` stack on StellarChain was deleted after cutover
  (six workers, custom domains/DNS, two D1 databases, KV namespace, three R2
  buckets including incomplete multipart uploads, two queues, Basin
  stream/sink/pipeline/catalog, lake-ops container, and `mail-logs.stellarchain.io`
  Email Sending). On StellarChain, only `orion*` buckets, Explorer/Orion workers
  (and `stellarchain-loglane-tail`) and StellarChain's unrelated mail/DNS remain.
  WAE/lake history and incident state were not migrated across accounts; `debug.co`
  history begins at the 17:10 UTC cutover.

Point-in-time baseline findings (2026-12-24 evening UTC, to verify or update
against live data rather than treat as permanent):

- Chronic upstream Orion `503`s were already occurring before cutover: in the hour
  ending 19:07 UTC, `transactions`/`detail` had ~1,030 failed occurrences (avg
  ~0.57s per read) and `accounts`/`operations` ~898 failed occurrences (avg ~2.9s,
  near a 3s timeout) with `upstream_status: 503` and `reason: upstream_http`
  (origin `pubnet.stellarchain.io` 503s passed through by the relay), while
  non-503 HTTP 500s were ~0/hour (`http_status == 500` count was 0 over the hour
  ending ~19:48 UTC).
- Before the tail sampling fix, unsampled error logs became spans and made Services
  show ~59% `errorRate` and ~2.5s `p50` — that was a sampling artifact. After the
  fix, on the clean window starting 19:40 UTC (measured during a traffic surge),
  `services` for `explorer-api` (`basis: "entry"`) reported `errorRate` ~1.9%
  (15/790 sampled entry spans), `p50` ~14 ms, `p95` ~1,110 ms, `p99` ~2,441 ms.
- At 19:10 UTC (before the new tail at 19:35 and Explorer deploys at 19:36-19:38),
  a traffic surge started ramping: 1% uniform `sampled=true` `api_request` counts
  per 5-minute bucket rose 39 -> 131 -> 321 -> 490 -> 683 -> 833 -> 1,328 across
  19:05 -> 19:35. Both `page_totals` page views (~20x, 38,661 in 19:30-19:45 vs
  1,918 in 18:30-18:45) and API calls rose together, concentrated on US / IAD
  (`country=US` ~6.2k, `colo=IAD` ~5.7k vs `LHR` ~27 in the sampled 15m logs, 100%
  `GET` mostly on `/api/orion` and `/api/directory`). Upstream `transactions/detail`
  503 occurrences reached ~4,372 per 15m and API slow (>=2.5s) logs reached the
  thousands per 15m. Two alert rules (`API p95 latency regression` and `API slow
  response burst`) were legitimately `firing` on that live event at verification
  time and were intentionally left open. Investigate the traffic source (e.g.
  IAD-region crawlers/automation and `pubnet.stellarchain.io` capacity on
  `transactions/detail`) using `telemetryOutliers` on `colo`, `country`, `route`
  and `resource` — do not simply raise those thresholds to hide an active surge.

### Deployment markers and agent access

Record exact deployed commit and Cloudflare Worker version IDs after deploys so
latency and errors can be compared across releases (charts draw deployment
markers). The marker API key needs `markers:read` and `markers:write`. `service`
defaults to `explorer` and can also be `loglane-tail` or `measurement`.

```sh
node scripts/loglane.mjs mark --network mainnet --release "$DEPLOYED_SHA" --deployment-id "$WORKER_VERSION"
node scripts/loglane.mjs mark --network mainnet --service loglane-tail --release "$DEPLOYED_SHA" --deployment-id "$TAIL_VERSION"
```

For incident investigations, connect the MCP server at `https://debug.co/mcp` with
a separate read-only workspace `llk_` API key (`Authorization: Bearer llk_...`),
or use the local `loglane` CLI profile (`~/.config/loglane/config.json`). Use
`issuesList` (open issues with stacks/culprits), `servicesList` and
`service-map`, `markersList` to correlate a regression with a deploy, and
`telemetryOutliers` (break down by `route`, `resource`, `colo`, `country` or
`release`) to isolate what differs on bad requests. Remember `requestId` equals
`cf-ray` on requests that carried one, so a user-reported Ray ID can be searched
directly with `$metadata.requestId == <ray>` or `invocations` filtered by it.

The [telemetry privacy policy](SECURITY.md#operational-telemetry) describes the
collector's field restrictions. Alerts and uptime checks hosted by Cloudflare
share that provider's availability. Use the independent availability probe
below when diagnosing Cloudflare or collector outages.

## Build and verify

Run `NEXT_PUBLIC_EXPLORER_NETWORK=mainnet npm run deploy:cloudflare` for
Mainnet and repeat with `testnet` and `futurenet`. Each command builds the
matching Worker before uploading it. Use separate checkouts to build in parallel.

Check the `workers.dev` URLs before routing production traffic. Verify the
network menu, Orion status and ledger reads, a live stream, and a static asset
served with `Cache-Control: public, max-age=31536000, immutable`. On Mainnet,
fetch a known transaction page with `curl` and check that its HTML names the
transaction's ledger: closed records are read on the server for the first HTML.
Fingerprinted Next.js assets and decompiler engines use Cloudflare's static
asset service. OpenNext reads prerendered pages from that same service. Ledger,
account and contract streams preserve the relay's live response headers.
Application reads keep the relay's cache policy: a leased read is
`public, max-age` for the rest of its lease and is shared between isolates
through the Cache API, and everything else is `no-store`. Every build leaves Cache Components and partial
prefetching off until OpenNext supports them on workerd, so the build that the
browser journeys test renders the same way as the Worker that ships.

`npm run test:worker` serves a built bundle with workerd on a free local port
and checks what only that runtime shows: the bundle boots, a prerendered page
comes from the populated cache with its heading in the HTML, documents and
static files carry the same response policy, and the alerts relay refuses a
cross-site change and limits the eleventh change in a minute. It contacts
neither Orion nor Cloudflare and needs no account. It also verifies that the
Loglane Tail bundle projects and links OTLP logs and spans in workerd against
a stub receiver. CI runs these checks on every change.

```sh
NEXT_PUBLIC_EXPLORER_NETWORK=mainnet npm run build:cloudflare
npm run test:worker
```

Use the [availability probe](../scripts/check-explorer-availability.mjs) to
verify the published shell, Orion network identity, and latest ledger from the
same origin the browser uses. It also checks the retained-history handshake on
sandbox networks. The report includes HTTP status, elapsed time, and the
Cloudflare Ray ID when present. Critical failures produce a nonzero exit status.

```sh
node scripts/check-explorer-availability.mjs --network mainnet --origin https://stellarchain.io
node scripts/check-explorer-availability.mjs --network testnet --origin https://stellarchain-explorer-testnet.stellarchain.workers.dev
node scripts/check-explorer-availability.mjs --network futurenet --origin https://stellarchain-explorer-futurenet.stellarchain.workers.dev
```

`--transaction` accepts a known Mainnet transaction hash and identifies a
missing or retired record separately from deployment health.
Run the live stream and browser checks after the probe.

For the apex and `www` cutover, copy the complete current DNS zone into
Cloudflare and compare all records, including mail and Orion subdomains.
Keep those service records on their existing targets. Update the registrar
delegation after verifying the copied zone and its DNSSEC state. Once the
Cloudflare zone is active, bind `stellarchain.io` to the Mainnet Worker and
point `www` to the canonical hostname with a path- and query-preserving
redirect. Verify both hostnames over HTTPS and check the mail and Orion records
again. Keep the prior zone and origin available during DNS propagation.

[OpenNext deployment guide](https://opennext.js.org/cloudflare/get-started) ·
[Workers Custom Domains](https://developers.cloudflare.com/workers/configuration/routing/custom-domains/) ·
[Cloudflare DNS migration](https://developers.cloudflare.com/dns/zone-setups/full-setup/setup/)
