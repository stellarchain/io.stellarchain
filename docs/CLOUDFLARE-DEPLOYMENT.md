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

Set `GRAFANA_LOGS_URL` to the Grafana Cloud Logs HTTPS push URL ending in
`/loki/api/v1/push` and `GRAFANA_LOGS_USER` to its numeric Logs instance ID.
Provide `GRAFANA_LOGS_TOKEN` as a Worker secret backed by a stack-scoped
Grafana Cloud Access Policy with `logs:write`. These settings are Worker
runtime bindings. Keep the token out of the build environment. Deploy with
the write credential configured so the Worker can deliver browser reports.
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
neither Orion nor Cloudflare and needs no account. CI runs it on every change.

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
