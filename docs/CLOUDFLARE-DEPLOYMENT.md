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
unset. The optional `NEXT_PUBLIC_CLOUDFLARE_WEB_ANALYTICS_TOKEN` is the public beacon token
for the Mainnet site. Use either the manual token or Cloudflare's automatic
injection for that hostname.

Mainnet sends browser exceptions, failed script requests, Orion read failures,
and live feed failure or recovery events to its own rate-limited Worker route.
Reports contain normalized route names and approved diagnostic fields.
Workspace pages, request bodies, and session identifiers are excluded.

Set `GRAFANA_LOGS_URL` to the Grafana Cloud Logs HTTPS push URL ending in
`/loki/api/v1/push` and `GRAFANA_LOGS_USER` to its numeric Logs instance ID.
Provide `GRAFANA_LOGS_TOKEN` as a Worker secret backed by a stack-scoped
Grafana Cloud Access Policy with `logs:write`. These settings are Worker
runtime bindings. Keep the token out of the build environment. Deploy with
the write credential configured so the Worker can deliver browser reports.
[Grafana Logs write credentials](https://grafana.com/docs/grafana-cloud/platform/security-and-account-management/security-and-access/authentication-and-permissions/access-policies/manage-cloud-data-source-credentials/) ·
[Loki push API](https://grafana.com/docs/loki/latest/reference/loki-http-api/#ingest-logs)

Query `{app="stellarchain-explorer", source="browser"} | json` in Grafana
Explore or with `gcx logs query`. Browser reports use the Grafana Cloud Logs
allowance, which is separate from Frontend Observability sessions.
[Grafana Cloud Logs pricing](https://grafana.com/products/cloud/logs/)

Run `NEXT_PUBLIC_EXPLORER_NETWORK=mainnet npm run deploy:cloudflare` for
Mainnet and repeat with `testnet` and `futurenet`. Each command builds the
matching Worker before uploading it. Use separate checkouts to build in parallel.

Check the `workers.dev` URLs before routing production traffic. Verify the
network menu, Orion status and ledger reads, a live stream, and a static asset
served with `Cache-Control: public, max-age=31536000, immutable`. Fingerprinted
Next.js assets and decompiler engines use Cloudflare's static asset service.
OpenNext reads prerendered pages from that same service. Ledger and transaction
streams preserve the relay's live response headers. Application reads retain
the relay's cache policy. The Cloudflare build disables Cache Components and
partial prefetching until OpenNext supports them on workerd.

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
[Cloudflare DNS migration](https://developers.cloudflare.com/dns/zone-setups/full-setup/setup/) ·
[Cloudflare Web Analytics](https://developers.cloudflare.com/web-analytics/get-started/)
