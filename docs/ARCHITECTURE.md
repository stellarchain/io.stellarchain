# Architecture

StellarChain presents Stellar Mainnet, Testnet, and Futurenet evidence through a
read-only explorer and research workspace. It preserves exact records and makes unavailable
or incomplete coverage visible. See [README.md](../README.md) for product behavior
and [AGENTS.md](../AGENTS.md) for implementation constraints.
The [ownership and dependency map](architecture/MAP.md) links the source graph,
architecture decisions, progress evidence and open governance tasks.

## Data flow

```text
Browser routes and explorer components
  -> shared query/stream hooks and domain adapters
  -> /api/orion/* and the restricted Orion relay
  -> the deployment's approved Orion network

Explicit Stellar Asset Contract getter
  -> POST /api/contracts/read with verified asset identity and typed arguments
  -> restricted Orion simulation on the deployment's network

Exact transaction and payment evidence
  -> dedicated GET /api/evidence routes and admitted receipt projections
  -> shared Orion gateway, bounded canonical JSON and SHA-256 integrity check

Address and asset labels
  -> useDirectory (one read per page session, revalidated by digest)
  -> /api/directory, the StellarChain Directory relay
  -> directory.stellarchain.io manifest and digest-checked bulk lists

Asset logos
  -> /api/asset-logos/<sha256>, only for a logo Orion stored
  -> the Orion origin, bytes checked against the name and image signatures

A closed transaction or ledger page (Mainnet)
  -> the page's server read through the same relay and lease
  -> the first HTML carries the record; the browser does not read it again

Alert rules (Mainnet, the one write path; nothing is written to Stellar)
  -> /api/alerts with a signed browser identity, an address rate limit and a destination policy
  -> Orion Alerts, which sends the webhooks

Public section counts (Mainnet)
  -> SiteTelemetry sends the public path and shareable filters to POST /api/telemetry/page
  -> a private Mainnet Durable Object keeps a bounded queue of URLs per page template
  -> its alarm sends public URLs to Stats.co without visitor headers or device details

Optional Google Analytics (Mainnet)
  -> opt-in mounts a sandboxed frame on the dedicated measurement Worker
  -> public paths with record IDs and filters, action names and numeric Web Vitals cross origins
  -> the isolated Google tag measures those events independently of Stats.co

Decompilation workspace
  -> local browser worker and runtime
  -> shipped hash-checked WASM engine
  -> experimental Rust reconstruction with explicit coverage
```

Next.js routes and server handlers live under `src/app/`. Components under
`src/components/explorer/` compose pages from the Panora widgets in
`src/widgets/stellar/` and the shared UI primitives; the kit itself is vendored in
`src/registry/antuikit/` and `src/motion/` (see `docs/DESIGN-SYSTEM.md`). Domain adapters and
validators in `src/lib/` separate provider payloads from presentation; hooks in
`src/hooks/` own query lifecycles, cancellation, polling and local preferences.

`src/lib/orion-origin.mjs` binds each build and server to one fixed Orion origin
and passphrase. Network navigation is a document navigation to a different
Explorer origin. Each origin has its own server cache, browser storage and
SharedWorker. The same path can identify different records on different chains.
Site metadata uses the selected deployment origin. Directory labels and
external fiat quotes have Mainnet coverage.

Public page metadata names a canonical URL and share image through `src/lib/site.ts`.
The sitemap advertises Mainnet content. Sandbox pages and local workspaces emit
noindex directives while crawler access remains available for link previews.
`src/lib/page-sharing.ts` limits copied and shared links to public navigation
and supported URL state.

`src/lib/legacy-redirects.ts` records the public URL formats verified against
the October 2026 Explorer release. Permanent redirects preserve exact record
identities. The resource pages explain retired charts and editorial features
and link to current sources. Retired directory orders return HTTP 410 without
reading the original order. Keep existing mappings when changing route names.

The client entity dispatcher loads only the selected entity view. Keep chart
components separate from shared presentation helpers, and mount transaction
inspectors and secondary ledger tabs on demand. These boundaries prevent a
simple record page from downloading unrelated account/contract workspaces.
Shell and breadcrumb links defer route prefetching until hover or keyboard focus;
explicit per-link prefetch choices still apply. Navigation retains Next.js Link
behavior and its cache rather than adding a separate routing mechanism.

`src/lib/orion-relay.ts` implements the upstream read boundary. Provider data is
untrusted: validate identities, amounts, cursors and coverage before deriving
summaries. The relay restricts destinations and coordinates requests/rate limits.
Browser streaming workers and hooks share updates and suspend hidden-tab work.
Check the relevant implementation before changing caching or stream behavior.

`src/lib/orion-endpoints.ts` describes each Orion read once: its path shape,
its change class, the fields it keeps, and a plan that admits, refuses or
reduces the answer. The relay takes its leases and refusals from that table; a
path that matches no row is served only under an allowlisted collection, as
plain state. An endpoint that refuses queries (`guarded`) decides before Orion
is asked; every other plan runs on Orion's answer, so a read starts at once.
`tests/orion-endpoints.test.ts` holds the table to its grammar and to the
recorded responses in `tests/fixtures/wire/`. The browser does not import the
table: lifetimes reach it as `Cache-Control`, and each view keeps its own
polling cadence.

The live feed has one stream. `public/stellar-live-worker.js` follows closed
ledgers for every tab of an origin, and those ledgers are the clock for the
rest: a component that shows live transactions asks for them with
`useLiveTransactions()`, and while one is mounted and on screen
`src/hooks/use-stellar-network.ts` reads the newest page once to fill its window
and again after each ledger that carried transactions
(`src/lib/live-transactions.ts`). The relay serves that page reduced to the
fields a row shows and leases it briefly, so one Orion read serves every reader
of a ledger. A page that shows no live transactions reads none. Transaction
lists read row pages the same way: the relay keeps the row's fields and memo
(`TRANSACTION_ROW_FIELDS`) for `/transactions` and a ledger's transactions,
and a row reads its full record when it is expanded.

A relayed read is leased by how its data changes (`LEASE_MS` in the endpoint
table): an immutable record for five minutes, reference prices and statistics
for one, the newest page of a per-ledger list for two seconds, other state for
ten (or two, when it is read newest-first without a cursor). A lease is what
every reader receives until it expires, so the response says so to the browser
(`Cache-Control: public, max-age`), and on Cloudflare
`src/lib/shared-lease-store.ts` shares it between isolates. Sandbox reads are
bound to a network epoch and failures are never leased; both stay `no-store`.

A closed transaction or ledger is read on the server for its page's first HTML
(`src/lib/finalized-record.ts`). The two record pages hand the gateway's reader
to `entity-route.tsx`; they are the only routes besides the API that the import
check lets hold the gateway, and no client module can import a page. The read goes
through the same relay, so the page is given only an answer that relay
verifies and leases to every reader, and the page waits for it at most two
seconds. The detail view takes the record with `seededRead` and
`useExplorerQuery(..., { initial })` and does not read it again on mount. That
tree is now server-rendered with data: its first render must not depend on
anything only the browser knows (motion preference, colour scheme, locale,
clock); use CSS or effects for those. Sandbox networks keep the read in the
browser. Browser journeys answer the browser's reads with fixtures, so
`playwright.config.ts` sends the `explorer-reads=browser` cookie, which keeps
the record out of the page; `tests/outage/seeded-records.spec.ts` checks the
seeded pages against recorded Orion answers.

The dedicated contract Read route accepts only explicit `decimals()` and
`balance(address)` requests for verified Stellar Asset Contracts on that network.
`src/lib/contract-read-relay.ts` constructs the provider request and checks
the observed ledger, read-only outcome and decoded return XDR. The generic
Orion relay handles GET and HEAD and excludes arbitrary RPC access.

`src/lib/alerts-relay.ts` is the only route that changes anything upstream. It
forwards a visitor's webhook alert rules to Orion Alerts and holds the controls
described in [SECURITY.md](SECURITY.md#alerts-write-path).

`src/lib/directory-relay.ts` is the only source of public labels: it reads the
[StellarChain Directory](https://github.com/stellarchain/io.stellarchain.directory)
manifest, downloads the address and asset lists only when their digests change,
and serves them only when size, SHA-256, record count and schema all match; an
outage serves the last good snapshot marked stale. A fresh answer carries a
weak ETag made from the digests, so a browser holding the same lists gets
`304` without a body, and `directory-checked-at` says when the relay last
confirmed them. Labels carry a verification
basis, and unverified labels are shown as such. A personal label stays in the
browser and takes precedence for that user only.

`src/lib/asset-logo-relay.ts` serves a logo only when Orion stored a copy: it
fetches `/assets/logos/<sha256>` from the Orion origin, follows no redirect,
reads at most 1 MiB within eight seconds, and serves the bytes only when they
hash to the name and begin as PNG, JPEG, GIF or WebP. No image loads from
another host (`img-src 'self' data: blob:`).

`src/lib/quorum-registry.ts` is the one other list of names in the repository:
a reviewed copy of the validator configuration Stellar publishes, kept because
the Directory names a validator key but not the organisation that runs it. It
carries its source and review date, the validators page says when a ledger is
led by a key it does not list, and requirement R-DIR-6 moves it into the
Directory. A validator's own name still comes from the Directory when it lists
the key. Which validator led a ledger is read from the ledger's `header_xdr`
by `src/lib/ledger-close-value.ts`, without the SDK.

## Boundaries that matter

- **Chain evidence and display:** retain exact string/integer values and issuer
  identity. Rounded charts and reference prices cannot replace source evidence.
- **Unavailable and empty:** a rejected/incomplete index is unavailable, rather
  than proof of no records. Preserve coverage and errors through adapters and UI.
- **Server and browser:** keep secrets and arbitrary upstream access out of client
  code. A registry installation key is not a runtime product dependency.
- **The Stellar SDK:** pages load without it. Addresses, pool ids, asset
  contract ids and call names are decoded by small modules held to the SDK's
  answers by parity tests; the SDK loads only where XDR is decoded.
  `npm run check:budget` holds each route's first-load JavaScript to
  `scripts/route-budget.json`.
- **Production and test data:** deterministic samples belong in tests and fixtures.
  Do not import them into live data paths or silently fall back to mock values.
  [Labelled previews](../src/lib/preview/README.md) record their required data
  sources separately.
- **Decompiler source and artifacts:** Rust tools generate browser assets. The
  manifest ties engine bytes to source and license notices. TypeScript or UI
  checks alone do not establish execution equivalence of reconstructed contracts.

## Verification and generated files

`tests/*.test.ts` use the Node test runner through tsx. `tests/e2e/` uses Playwright
against an explicitly running application in desktop and mobile configurations.
CI runs those journeys and `tests/outage/` through `scripts/test-provider-outage.mjs`,
which refuses every outbound request the server makes; on Mainnet builds it
answers only the recorded closed records (`tests/fixtures/orion-records-preload.mjs`).
`tests/wire-contract.test.ts` reads each recording in `tests/fixtures/wire/`
through the relay and the app's parsers, and `npm run test:worker` checks the
built Cloudflare Worker.
`tests/workflow-standards.test.mjs` tests the dependency-free review validator
and checks that engineering links resolve from the Git index and preview IDs
match the catalogue. `tools/stellar-lifter-conformance/` and `scripts/` contain
additional Rust/decompiler verification. Tracked guides under `docs/` govern
current engineering work. The optional local research archive holds historical
reports, replays and screenshots.
The default Node and lifter suites use hash-pinned inputs under
`tests/fixtures/decompiler/`; they do not depend on ignored research directories.

Treat `.next/`, build targets and test reports as generated outputs. Shipped
`public/decompiler/` engines and their manifest/notices are intentional versioned
artifacts. Run their generator rather than hand-editing checksums or removing old
engines. Review source and generated output together.

## Recording consequential decisions

When a task changes a durable boundary, introduce a dependency/service or makes
a costly compatibility tradeoff, add a tracked decision note alongside the related
documentation. Include the date/status, problem, constraints, decision, alternatives
considered, consequences, migration/rollback and originating PR. Existing product
and verification documents can host the note; a separate ADR is optional.
Small local edits need no architecture decision record. Update this map when
responsibilities change so future contributors can navigate from actual code.
