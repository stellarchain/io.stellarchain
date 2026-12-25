# Security

Security-sensitive areas include upstream relay destinations, browser/server
boundaries, dependency and GitHub Actions permissions, exact chain evidence and
the decompiler's handling of untrusted WASM. The explorer never signs or submits
to Stellar; a task that adds signing or submission changes its trust model and
needs explicit review. Its one write path is off-chain: [alert rules](#alerts-write-path).

## Browser policy

`src/lib/security-headers.ts` defines the headers every response carries:
a Content-Security-Policy, HSTS for this host, `nosniff`, frame denial, and
referrer, opener and permissions policies. `next.config.ts` applies them to
what the server answers. Static files are served without the Worker, so
`public/_headers` repeats the production values, and a unit test keeps the two
identical. `tests/e2e/security-policy.spec.ts` checks the headers and their
enforcement in a browser.

Scripts and connections are limited to the app's own origin. First-party
browser diagnostics record failures and poor performance for public sections,
without full page URLs, search terms or referrers. Images are limited to the
app's own origin, `data:` and `blob:`:
no page loads an image from another host (see [Asset logos](#asset-logos)), and
the image optimizer is configured with no remote host. To let the browser
reach another origin, add it to the policy in that file, copy the new values
into `public/_headers`, and explain the reason in the pull request; a new
origin is a change to the trust model. Inline scripts stay allowed because
prerendered pages start React with them, and a per-request nonce would make
every page render on demand. Evaluating strings is not allowed: Zod runs with
`jitless` in the browser so that it does not probe for it.

## Operational telemetry

A private Cloudflare Tail Worker (`stellarchain-loglane-tail`) projects
operational telemetry from the five StellarChain producer Workers to the
self-hosted observability instance at `https://debug.co` (running the Loglane
engine, branded `debug.co`, on the separate `DEBUG.CO` Cloudflare account).
Ingest tokens stay in Worker secrets (`LOGLANE_*_INGEST_TOKEN`) and are never
shipped to browsers. Keep native OTLP destinations off on the StellarChain
Workers because native request attributes include raw paths and headers.

What crosses the export boundary:

- Allowlisted producer, event, route/section, resource, operation and failure
  labels, plus status codes, durations, CPU/wall times and aggregate counts.
- Request correlation: `requestId` is the Cloudflare Ray ID (`cf-ray`) when one
  is present (validated format) and otherwise a per-invocation random hex ID,
  alongside `cf_ray` and coarse Cloudflare colo (`LHR`) and two-letter country
  codes. Cookies, authorization headers, raw request URLs, query strings,
  request/response bodies, client IPs and user agents are never exported.
- Trace IDs: entry server spans are emitted for the uniform 1% head-sampled
  baseline (`sampled=true`), plus rare uncaught-exception traces. Logs carry a
  `traceId` only when that invocation produced a span, so every trace ID in the
  store has real spans. Orion child client spans are emitted only inside those
  traces.
- Exceptions: uncaught Worker exceptions and `console.error` error metadata
  include `exception.type`, `exception.message` and, when available,
  `exception.stacktrace`. Before leaving the collector, URL query strings and
  fragments are stripped from stack/text URLs, control characters are removed,
  Stellar secret seeds (`S...`) are masked, Stellar account and contract IDs are
  masked in messages, and fields are length-bounded. Dataset ingest rules run
  before issue grouping and delete remaining raw URL/header/body/IP keys, and
  `scrub` with `jwt`, `bearer`, `api_key`, `card`, `email` and `ip` detectors also
  masks those patterns inside exception messages and stack traces.
- HTTP 5xx/429 API logs use `HTTP <status>` messages, and self-hosted ingest also
  treats `HTTP <status> <path>` status lines as generic statuses, so ordinary HTTP
  statuses are measured by dashboards and alerts rather than opened as code
  issues. Next.js framework failure notices (`next_request_failed`), user
  workflow failure notices (`workflow_failed`), chunk-load/deploy-skew failures,
  pipe-teardown messages and untyped browser errors emit at `warn` without
  `exception.*` (deduplicated against uncaught `item.exceptions`), while typed
  browser exceptions (`error_type` in the bounded enum) and real uncaught errors
  still export scrubbed exception details.

Browser monitoring stays Mainnet-only on `https://stellarchain.io` and posts to
its existing same-origin telemetry endpoint. Its strict schema admits bounded
kinds, enum error types, line/column, digests and validated static asset paths —
never raw browser stack messages or error messages. Route/page labels use bounded
route **templates** (such as `/transactions/[id]`, never raw record IDs) from the
same public page templates as page counts. Browser error reports may include a
bounded `frames` string (up to 3 validated `/_next/static/` `path:line:col`
segments, at most 384 characters) and an `error_type` from a fixed enum of JS and
selected non-abort `DOMException` names (`NotFoundError`, `InvalidStateError`,
etc.; `AbortError` excluded). Vital reports may include numeric integer
`ttfb_ms` plus `req_start_ms` (`requestStart`) and `resp_wait_ms` (`responseStart -
requestStart`) on hard LCP navigations, and `live_feed` fallback reports carry a
fixed `reason` enum (`unsupported`, `handshake_timeout`, `worker_init_failed`, `worker_script_error`, `worker_message_error`, plus legacy `worker_error` from older bundles) with an
optional bounded numeric `error_line` (worker `lineno` 0 for script-load failure
or line inside the public worker script — never error text). Client
batches are capped at 6 reports to stay under the relay's 8 KiB limit. The 5%
Web Vitals document sample (`sampled=true`) and unsampled poor readings both
exclude Do Not Track and Global Privacy Control from the baseline.

Account registration on `https://debug.co` is closed (`LOGLANE_DISABLE_SIGNUP`):
password sign-up and new OAuth account creation are refused server-side with 403
and in the UI, while the existing account still signs in. Email sending uses
`noreply@debug.co` and `alerts@debug.co`. Cloudflare's native Workers Logs have
separate retention and access controls. Keep console, API-key and log access
limited to authorized maintainers.

## Optional Google Analytics

On Mainnet, Google Analytics starts only after the visitor chooses **Allow**.
The footer's **Analytics preferences** control can change this choice at any
time. The Explorer stores the decision for 180 days. An earlier opt-in for
generic labels prompts again before sharing public record URLs with Google.
Existing declines remain effective. Do Not Track, Global
Privacy Control and unavailable preference storage keep the tag off.

The Explorer may embed one [isolated frame](../src/lib/google-frame.ts) on
its dedicated Worker origin. The frame receives no referrer. Its policy
allows only the Mainnet parent, a nonce-bound bootstrap, Google's tag script
and Analytics collectors. Both sides check origins. The tag has no access to
the Explorer DOM, form inputs, browser history or storage.
Google receives network and device information when the visitor opts in.
The tag uses host-only, partitioned session cookies. Browser restrictions and
blocking can reduce coverage. Removing consent detaches the frame and stops
future measurement. It cannot retract events that Google already received.

The frame accepts only [public page paths](../src/lib/page-counts.ts) and
[approved events](../src/lib/google-events.ts). Advertising storage, ad user
data, personalization and Google signals are disabled. Page views use
the actual path with any public navigation parameters for both location
and title. The referrer remains empty.
The separate aggregate counter and operational diagnostics retain their own
controls.

## Public section counts

Mainnet counts each visible [public page path](../src/lib/page-counts.ts),
including ledger numbers, account addresses, transaction hashes, asset
issuers, contract IDs, view names and market pairs. Both providers receive
navigation parameters selected by the [share-link rules](../src/lib/page-sharing.ts).
Query-only edits do not add views. Free-text searches, fragments,
tool inputs and unrecognized parameters stay out of reports. Browser diagnostics
keep their separate exclusions. No Stats.co code runs in the browser.
Do Not Track and Global Privacy Control opt out.

The [relay](../src/lib/page-view-relay.ts) accepts a bodyless same-origin POST
without credentials or referrer. A dedicated binding limits requests locally
to 60 per minute per address. The only value sent to the private
[counter](../workers/page-counts.mjs) is the public path with its filters. A 202 means it accepted
the count. Local throttling returns 429. Unavailable storage returns
503. The browser never retries.

One Mainnet Durable Object records aggregate Mainnet view counts per UTC
minute in private Worker logs. It records the number that exceeded each
Stats.co buffer separately. A 202 includes these aggregate-only views.
The counter temporarily holds up to 12 URLs per template plus one retry
for at most 15 minutes. It rotates between templates and sends Stats.co events
from an alarm without the incoming request. Only explicit provider 429s are
retried, respecting Retry-After. The service logs the template and delivery
status. The public dashboard can lag or undercount during sustained throttling,
overflow, expiry or ambiguous failures. Unique visitor, location and device
estimates are unreliable.

## Asset logos

An issuer chooses the image address its asset names, so loading it would tell a
host the issuer controls which visitor looked at which page. The explorer never
loads it. An asset shows a logo only when Orion stored a copy, which the asset
record names as `logo.sha256` together with the address
`<Orion origin>/assets/logos/<sha256>` (`assetRecordLogo` in
`src/lib/asset-icons.ts`); every other asset keeps its letter mark. The
record's `logo_url` and `image` fields are not read.

The browser asks this origin for the copy at `/api/asset-logos/<sha256>`
(`src/lib/asset-logo-relay.ts`). The route adds no upstream destination: it
reads the Orion origin the deployment is already bound to.

| What could go wrong | What answers it here |
| --- | --- |
| The route is made to fetch an address of the caller's choosing | The only request it makes is the 64 lower-case hexadecimal characters it was given, appended to the Orion logo path. Any other name, or a query, is refused before a request is made, and a redirect is refused rather than followed |
| The answer is not the logo that was named | The bytes must hash (SHA-256) to the name |
| Markup or script is served from this origin as a logo | The type comes from the bytes, never from Orion's header: PNG, JPEG, GIF or WebP by their first bytes. SVG, HTML and anything else is refused, and the answer is `nosniff` |
| A large or slow answer ties up the server | One mebibyte, checked against the declared length and again while reading; eight seconds; the read ends when the visitor's request does |
| Logo reads continue while Orion asks for a pause | After a 429 no logo read reaches Orion until the time it gave has passed |
| Another site embeds the logos | `Cross-Origin-Resource-Policy: same-origin` |

A served logo is cacheable for a year and immutable, because its name is the
hash of its bytes; every refusal is `no-store`. Like every response it carries
the app-wide policy above.

Known gaps: the server keeps no copy, so each browser that has not cached a
logo costs one Orion read, and so does each well-formed name Orion does not
store. Those reads are outside the Orion relay's shared leases and its
cooldown. The type check proves how a file begins, not that the rest of it
decodes; decoding is left to the browser.

## Alerts write path

On Mainnet a visitor can register webhook alert rules from the Watchlist. The
relay at `/api/alerts` (`src/lib/alerts-relay.ts`) forwards them to Orion Alerts
with a server-held token, and Orion then sends requests to the visitor's
destination when a watched record changes. Nothing is written to Stellar.

| What could go wrong | What answers it here |
| --- | --- |
| Orion is sent to an internal or operator service | `src/lib/alert-destination.ts` admits only HTTPS on the default port to a public host name: no credentials, addresses, reserved names, or the operator's own domains |
| The service is used to generate requests or fill Orion with rules | Ten changes a minute from one address, counted by the `ALERTS_CHANGE_RATE_LIMITER` binding on Workers and by the process elsewhere; twenty rules for one browser identity; 16 KiB bodies; the health probe is asked at most once in fifteen seconds |
| Another site changes a visitor's rules | A change must come from this origin and carry JSON; the identity cookie is HttpOnly, SameSite=Lax, limited to `/api/alerts` and signed with a server secret |
| One visitor reads another's rules | The identity comes only from the signed cookie, and the bearer token never reaches the browser |
| Upstream detail leaks to the browser | Upstream errors are reduced to a short message and a safe status |

The relay cannot do the following, so Orion Alerts must. Confirm each with its
operator before raising a limit here:

- resolve the destination when sending, refuse private, loopback and
  link-local addresses, and follow no redirect;
- cap rules and deliveries per identity, per destination host and in total,
  because an identity costs nothing to mint;
- time out and back off failing destinations, and sign payloads so a receiver
  can verify the sender.

Known gaps: a public name that resolves to a private address passes the relay's
check, and a per-address limit does not stop a distributed sender.

## Report a vulnerability

Do not put exploit instructions, secrets or private data in a public issue.
Use the repository's **Security → Report a vulnerability** option when private
vulnerability reporting is enabled:

https://github.com/stellarchain/io.stellarchain/security/advisories/new

If the option is unavailable, ask a maintainer through an existing private
contact channel to arrange secure reporting. This repository does not publish
an unverified security email address or promise a response time.

Include the affected commit/version, impact, prerequisites, safe reproduction,
expected/actual behavior and any proposed fix. Use test data and redact secrets.
Do not test by writing to Mainnet, accessing other users' data or exhausting a
public service. Coordinate disclosure with maintainers before publishing details.

## Maintenance

The default maintenance target is current `main`; no supported historical release
matrix is currently declared. Maintainers assess dependency alerts, propose a
minimal reviewed fix and describe affected versions when publishing an advisory.
Do not apply automated dependency fixes with `--force` or assume that a passing
audit establishes application security.

Keep `.env.local` and credentials out of commits, PRs and logs. If a credential
is exposed, revoke/rotate it with the owner and follow up on history/log cleanup;
deleting the latest line alone is insufficient. Preserve licenses and provenance
when importing code, registry blocks, fixtures or generated assets.
