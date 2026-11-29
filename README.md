# StellarChain

A Stellar Mainnet explorer and research workspace, built with Next.js, the official
Stellar SDK, the licensed **Panora** widget kit on Ant Design, and shadcn/ui.

## Run

```bash
npm install
npm run dev
```

Open **http://localhost:3000**. Public chain reads need no API key.
For production: `npm run build` then `npm start`.

## Explore

- **Overview:** compact search, live metric sparklines, area/stacked-bar activity
  charts with shareable Live/7D/30D controls, a completed-day snapshot and linked
  ledger records. Transaction rows expand to show the source account, exact fee
  and timestamp; incoming records wait while a preview is open.
  [Overview design and research](docs/OVERVIEW-DESIGN.md).
- **Transactions, ledgers, operations:** live windows plus server-paginated
  historical records. Every record has a direct detail URL.
- **Transaction details:** execution and finality, exact charged fees, decoded
  operations and result codes, movement evidence, account effects, fee-bump payer
  and inner transaction, signed Soroban resource budgets, signatures, and raw XDR.
- **Ledger details:** compact property summary, successful/failed counts, exact
  reconciled paid fees, previous/next navigation, and separate transaction,
  operation, effect, and source-record tabs. Transaction rows preview decoded actions.
- **Operation details:** decoded function and typed arguments, participants,
  evidenced movements, parent transaction, ledger, charged fee, effects, and JSON.
- **Rich list:** Orion balance ranking, XLM supply and concentration, estimated
  USDC values, expandable account previews, personal labels, watchlists and
  cursor-backed infinite scrolling. Filters and column preferences share through
  the URL. Recent account activity remains available. [Rich-list notes](docs/RICH-LIST.md).
- **Accounts:** balances, issuer-specific trustlines, sponsorship-aware reserve
  and available XLM, categorized activity, transactions, balances, payments,
  issued assets, offers, claimable balances, pools, data, signer configuration,
  watchlists, and personal labels. Activity filters use the fetched records.
  Account tabs fill the available row, with only overflow sections under More; daily aggregate charts, a
  coverage-aware calendar and expandable history connect activity to evidence. Specialist
  sections are under More. [Account-page notes](docs/ACCOUNT-PAGE.md).
- **Assets:** exact code+issuer identity, observed supply locations, issuer
  controls, USDC DEX references, price history, pools, and evidenced transfers.
  Holder rankings display an unavailable state when Orion rejects incomplete indexing.
  The market directory adds an XLM trend, asset-network snapshot, transfer mix,
  server-side search/rankings, price sparklines, persistent columns, watchlists
  and saved filtered views. [Asset-directory design and coverage](docs/ASSET-DIRECTORY.md).
  Established defaults to five source-backed issuer reviews; All assets keeps the
  broader catalog and distinguishes other issuers using the same symbol. Official
  evidence opens in centered dialogs. The market-quality adapter is connected and
  validated against Orion's ranking definition and coverage; unavailable or inconsistent
  data does not produce a synthetic score.
  [Ranking API contract](docs/ASSET-RANKING-API-SCOPE.md).
- **Soroban:** a contract leaderboard with server-side address search, executable
  filters, sorting and cursor continuation. 24h ranks use retained observations;
  7D/30D/All time use Orion's period-ranking endpoint and show returned coverage.
  Unavailable queries remain explicit. Columns, saved contracts and filtered views persist locally.
  Network research stays in Analytics and legacy research URLs; unavailable
  metrics retain their missing-data explanations.
  [Contracts research](docs/CONTRACTS-RESEARCH.md) and
  [required Orion endpoints](docs/CONTRACTS-API-SCOPE.md).
  Contract details lead with identity, deployment/state facts and code. Contract
  groups Code, Interface and Storage. The deployed-WASM viewer checks identity,
  SHA-256 and byte size, with hex/base64/module inspection, search, wrapping,
  line links and copy. Published source is separate and currently unavailable.
  Calls has the retained-activity chart and server-filtered expandable invocations;
  Transactions and Events remain connected. Historical usage/resource charts
  use indexed data where available and expose coverage or unavailable states.
  [Contract-detail research and coverage](docs/CONTRACT-DETAIL-DESIGN.md).
  Code now opens a real local **Decompiled** workspace: a standard WASM-to-Rust
  lifter and typed Stellar ABI adapter run in a worker with real progress, Stop/Re-run, validated
  local caching, Rust highlighting, function navigation and linked review warnings.
  Source and WASM remain separate. The included, hash-checked engine needs no Rust
  installation for normal frontend setup. Reconstruction is experimental and is
  never presented as original/verified source. All 24 retained distinct Orion
  programs rebuild unchanged; six real-contract scenarios pass differential host
  execution. Resource costs can differ. [Evidence](docs/DECOMPILER-ROUNDTRIP-FIX.md)
  · [Implementation and limits](docs/CONTRACT-DECOMPILATION.md).
  Generated Rust is pretty-printed, uses recoverable export/parameter names and
  official host API names, and opens directly at an actual contract function.
  **SDK Rust** adds genuinely typed SDK reconstruction with explicit per-method
  coverage; **Instruction Rust** keeps the complete executable reconstruction.
  Five official example contracts recompile from the exact readable output and
  pass original/rebuilt host comparisons. Complex live contracts retain clearly
  marked partial or unavailable SDK recovery. [SDK evidence and limits](docs/SDK-DECOMPILATION-REPORT.md).
  [Top-100 production check](docs/TOP-100-DECOMPILATION-CHECK.md): 100/100 WASM
  addresses recompile as instructions. The [research-led readability pass](docs/CONTRACT-READABILITY-RESEARCH.md)
  recovers 195 SDK methods across 77 addresses, including two complete production
  contracts with original/rebuilt execution checks. Matched token operations now
  use official SDK clients, with clearer authorization and before/after locals.
  Short signatures and reads stay together; long calls have consistent indentation.
  Storage-local names follow observed keys, integer guards lose redundant negation,
  and exact single-use symbol temporaries disappear. Inferred locals are distinct
  from retained public source names.
  [Typed getters](docs/SDK-TYPED-GETTERS.md) remove repeated object decoding in
  20 production programs, with 567 paired local-host checks covering their selected
  methods, wrong types, authorization and rollback. Coverage remains explicit.
  [Named metadata records](docs/SDK-NAMED-RECORDS.md) make nine getters read
  fields such as `metadata.name`, retaining strict shape checks in one shared
  private decoder. Three changed programs have 315 paired metadata checks;
  private helpers do not add entry points or inflate recovery coverage.
  [Retained interface documentation](docs/SDK-INTERFACE-DOCUMENTATION.md) adds
  labeled author context to 49 methods, with contextual function navigation and
  accessible comment contrast. That documentation pass kept all 51 SDK rebuilds
  byte-identical to its predecessor.
  [Readable failure conditions](docs/SDK-NAMED-ERRORS.md) use retained error
  variants where the numeric mapping is unique, keep ambiguous codes explicit,
  and preserve the full `u32` contract-error range on wasm32.
  [Direct typed returns](docs/SDK-DIRECT-RETURNS.md) simplify short getters while
  preserving explicit storage types, failures, defaults and execution order.
  [Readable authorization](docs/SDK-AUTHORIZATION-READABILITY.md) distinguishes
  stored addresses from incoming parameters and simplifies proved address
  guards. Original/rebuilt host checks assert exact authorization trees,
  address identity, failure codes and rejected-change rollback.
  Other contracts have partial
  or unavailable SDK output. [Map recovery and stateful tests](docs/SDK-MAPS-AND-STATEFUL-TESTING.md)
  add exact map checks and 512 seeded original/rebuilt calls.
- **Analytics:** activity/adoption, performance/cost, assets/liquidity, and
  observed applications. Search the complete metric catalog from a compact research
  workspace. Validated date windows, comparisons, area/line/bar/calendar views,
  granularity, coverage and shareable URLs. A chart-linked period table adds interval-aware
  highlights, numeric sorting and five-row pagination using the same loaded data. Analytical ranges
  extend to ten calendar years where source coverage is available. The approved
  hourly activity, blockchain history size and transaction-type charts are individual
  sidebar metrics backed by validated live aggregates. Fee distribution is connected
  but unavailable until its API's inconsistent fee ranges are corrected. No mock
  chart data remains in the analytics workspace.
  History-size growth remains usable when the cumulative baseline is incomplete;
  the page and directory show added bytes while the full history total stays unavailable.
  [Analytics workspace notes](docs/ANALYTICS-WORKSPACE.md).
- **Metric directory:** 39 network metrics and four specialized charts have previews; scalar fields follow
  the catalog and dimensional previews retain one named series. Categories load
  independently, with visible loading and retry states. Four specialized aggregate
  entries use live validators and show unavailable states when data cannot reconcile.
  Eight asset- or market-specific metrics are excluded from network analytics;
  investigate individual assets and markets on asset pages. Failure codes, storage
  changes and contract-function activity have selectable charts, comparisons and
  linked date breakdowns.
- **Footer:** shares the header's logo, navigation components, surface and desktop
  spacing, with a slim explorer-link row. Global search, persisted light/dark/system
  appearance and keyboard-friendly Back to top work throughout. Claimable balances
  stays in specialist navigation.
- **Watchlist:** entities, personal labels, recent searches, and saved analytical
  views persist in this browser. No wallet is required. "Since you last looked"
  compares each watched account, asset, contract, pool and claimable balance
  with what this browser last saw and lists what changed, with exact before and
  after values. It reads one record at a time, twenty a visit.
- **Specialist pages:** liquidity pools and claimable balances.
- **Network status** (`/network`): the live fee market with a suggested
  inclusion fee and its rule, ledger capacity and cadence, fees and capacity by
  day, the protocol and node software in force, and who led recent ledgers.
  Soroban network settings are a preview.
- **Validators** (`/validators`): who closes the ledger, read live from ledger
  headers. Each header names the validator whose proposed value the network
  closed on, so the last 200 headers show which of the 30 validators are
  taking part, how evenly, and how regularly ledgers close (to the
  millisecond). Organisations and fault tolerance come from a reviewed copy of
  Stellar's published validator configuration and are labelled as such.
  Availability by day, node software, hosting and upgrade votes are previews.
- **Directory** (`/directory`): the StellarChain Directory snapshot the explorer
  labels addresses from, with counts by kind, source and verification, search
  and filters in the URL, digests and staleness. An address the Directory
  labels as a scam or phishing carries a warning mark instead of the verified
  tick. Search recognises a federation address (`name*domain`) and explains
  that it needs a resolver; it makes no request.
- **Account flow** (`/accounts/{id}?tab=flow`): who paid the account and whom it
  paid, one asset at a time, drawn from a stated window of payments and never
  presented as an all-time total; a trace re-centres the picture on a
  counterpart. Origin shows who created the account, when, with what balance.
- **Contract research:** compare a contract with another by WASM hash and, when
  they differ, by a line diff of the two local reconstructions; a storage
  expiry timeline; a token widget for token contracts. Version history,
  read-only calls, token holders and rent are previews.
- **Export:** a list's Export control downloads the rows loaded as CSV and says
  when the list is longer. An account statement downloads a period of payments
  or operations, capped at 5,000 records, and marks itself incomplete when the
  cap or a failure cut it short.
- **Tools** (`/tools`): an XDR decoder, an address converter (account, muxed,
  contract, hex, asset to its Stellar Asset Contract) and a ledger and time
  converter. Decoding and conversion run in the browser and send nothing;
  secret keys are refused. Inputs live in the URL fragment.

Use **Cmd/Ctrl+K** or **/** for search. Asset symbols resolve to issuer choices.
`pool:<hash>` disambiguates pool IDs from transaction hashes. `/search?q=USDC`
opens a dedicated results page. Submit Search again to refresh its snapshot;
additional issuers load as you scroll. Account activity stages new actions until you apply them.
Light, dark, and system appearance preferences persist locally.

## Data and correctness

The [Orion research feature requirements](ORION-SOTA-REQUIREMENTS.md) document
data and service dependencies, payload semantics, and acceptance checks for
historical search, reconciled statements, Soroban and market evidence, and alerts.

All live product data comes from [Orion](https://orion.stellarchain.io/guide/), whose
Horizon-compatible endpoint is `https://pubnet.stellarchain.io`. There is **no demo
fallback**. Tests use explicitly isolated deterministic samples.

Ledger and transaction SSE streams are shared across tabs by a `SharedWorker`
through `/api/horizon/*`; the official `@stellar/stellar-sdk` handles Horizon reads.
The read-only relay restricts upstream destinations,
shares concurrent requests, bounds JSON caching, passes SSE without buffering,
preserves reconnect IDs, and respects rate limits. Stream windows are bounded
and React updates are coalesced once per second. Newest-first record lists refresh
every ten seconds, slowing to at least a minute while a scoped stream is connected.
Other queries default to a minute; immutable detail reads can opt out. Hidden tabs
suspend query polling and close scoped streams, then refresh live queries on return.
Previous values remain visible with an error if a refresh fails.

The overview alone loads the global daily analytics. The operations record view
owns its optional operation head; its failure cannot block the network header.
New hidden tabs defer the initial network snapshot until they become visible.
Watchlist changes preserve the displayed Add/Remove intent while merging the
latest saved assets from this browser's other tabs.

Full record lists append cursor pages as you scroll, with loading spinners, retry
and keyboard-accessible Load more controls. Their browsing window stays stable;
New activity applies fresh head records where a stream is available. Account
activity charts use one bounded daily aggregate request, with server-filtered
day/snapshot drilldowns; raw history paginates independently and no longer
discards records after 1,000 operations. Finite overview
previews, holdings and analytical time ranges remain finite.

The account snapshot includes an estimated USDC value shared with the balance
table. The compact account balance table includes exact quantities, daily DEX reference
prices, estimated USDC values and allocation percentages. Percentages use priced holdings
only, with coverage and quote date visible. Missing prices and pool-share values
remain unavailable. These are reference estimates, not USD balances or live bids.
Current holdings remain in the main Balances view. Activity and Value share one compact history Card with aligned plots and one
period selector. Account value is shown once in the snapshot; the history plot
keeps its currency, change/coverage and exact tooltips. The shared selector defaults
to All history, with 30/90/365-day choices and no separate Value tabs or display options. Orion's historical valuations retain exact tooltips and gaps
for partial coverage; changes are not investment returns. Unfinished observations
use a shaded guide, dashed endpoint and focusable Provisional explanation.
Full network analytics also supports All history and custom windows beyond ten years.
See [full-history behavior and API improvements](docs/ALL-HISTORY-API-SCOPE.md).
See the [historical account value API](docs/ACCOUNT-VALUE-HISTORY-API-SCOPE.md).
[Balance-list research](docs/ASSET-BALANCES-RESEARCH.md) records the component references.

Amounts, paid fees, source XDR, and supply sums retain exact string or integer
representations. Charts and abbreviated summaries are rounded. Source inspectors retain exact amount strings. Asset identity always includes issuer; metadata is not a safety
endorsement. Explicit Soroban `asset_balance_changes` transfers are evidence;
a function named `transfer` alone is not.

Analytics compare equal **completed UTC periods**. `24H` means the last completed
UTC day, not a rolling hourly window. Available ranges are 7d, 30d, 90d, 1y, and
custom completed ranges up to ten calendar years. Missing/incomplete periods do not produce
invented growth. Daily unique counts are averaged, not summed into period uniques;
provider rolling unique metrics use the latest complete observation. Daily fee quantiles
are summarized as mean daily quantiles, not period-wide fee distributions.

Coverage is deliberately visible: the account directory shows observed live source
accounts; account payment charts cover loaded records, while Activity uses daily aggregates; asset supply may cover
only observed state; contract metrics do not establish project ownership. Full
holder concentration, new-account history, corrected paid-fee histograms, historical network
TPS, complete project attribution, federation lookup, validator topology, bridge
settlement, external alerts, and wallet writes need additional integrations.
See [research and feature matrix](docs/PRODUCT-RESEARCH.md).

Download and data-export controls are disabled throughout the website.
[Analytics API requirements](docs/ANALYTICS-API-SCOPE.md) cover long history, hourly
activity, fee distributions, blockchain history size and transaction types.

## Components and configuration

The interface is built around **Panora**, a licensed UI8 kit of animated React
widgets on Ant Design v6. Its UI registry and widget shell are vendored in
`src/registry/antuikit` and `src/motion`; the explorer's own widgets, fed by live
network data, are in `src/widgets/stellar`. Every page is a board of widgets on
the kit's grid followed by full-width sheets. The kit's sample widgets are not
shipped: they carry sample data. The [design system](docs/DESIGN-SYSTEM.md)
describes the integration and the few deviations from the kit as shipped.

The shell follows the kit's showcase: a slim top bar with search, the Live switch
and the latest ledger, and a grouped sidebar of every destination. All routes
share its width and gutters, with linked breadcrumbs opening the workspace.
[Shared layout rules](docs/LAYOUT-SYSTEM.md) keep new pages consistent.
DataTable10, IssueDetail2 and Leaderboard1 supply active reusable source patterns.
Dialogs, menus, tables, toolbars and feedback remain the installed shadcn
components, restyled on the kit's tokens. Recharts and TanStack Table v8 handle
charts and complex tables; Motion and NumberFlow drive widget motion and rolling
digits. Icons are Fluent in widgets and Lucide in the existing controls.

A few widgets are **previews**: designed ahead of an Orion endpoint, showing
sample values behind a dashed "Preview" pill. Each one's API requirement is in
[docs/ORION-DATA-REQUIREMENTS.md](docs/ORION-DATA-REQUIREMENTS.md); nothing else
in the explorer uses sample data.

Panora is covered by the UI8 licence of its purchase. Check that licence before
publishing this repository: kit source is normally not redistributable.

Set `SITE_URL` to the deployment's public origin when building (for example
`SITE_URL=https://explorer.example.org npm run build`). Canonical links, the
sitemap, `robots.txt` and share cards are written against it; unset, they point
at `http://localhost:3000`, which is right for local work only.

To install licensed registry additions, put `SHADCNBLOCKS_API_KEY` in `.env.local`
using `.env.example`. It is needed only by the shadcn CLI and never sent to the
browser. Do not overwrite the adapted shell when adding blocks. Project skills
from `shadcn-ui/ui` and `google-labs-code/stitch-skills` are in `.agents/skills`.

The lockfile keeps shadcn 4.23.0 and the existing component foundation. Scoped
development-tool overrides replace its vulnerable `deepmerge` dependency with
the API-compatible, MIT-licensed `@stackline/deepmerge` 1.1.2 and use minimatch
11.0.8 only under ts-morph and typescript-eslint. These are reviewed exceptions
to the parent version ranges, covered by consumer regression tests; see the
decision and removal criteria in [the design review](DESIGN-REVIEW.md).

## Verify

```bash
npm run lint
npm test
npx tsc --noEmit
npm run build
npm audit --omit=dev
```

[Verification results](docs/VERIFICATION.md) record checked journeys, responsive
and accessibility checks, measured performance, remaining limits, and screenshots.
[Detail-page breakdown](docs/ENTITY-BREAKDOWN.md) records the local reference,
new entity sections, source definitions, and coverage limits.
The default Git branch is `main`.

## Contributing and project standards

Start with [AGENTS.md](AGENTS.md) for AI contributor guidance and
[ARCHITECTURE.md](ARCHITECTURE.md) for code boundaries. [CONTRIBUTING.md](CONTRIBUTING.md)
defines commit titles and information, review evidence, validation and releases.
Notable changes belong in [CHANGELOG.md](CHANGELOG.md); security reports follow
[SECURITY.md](SECURITY.md). The [maintainer setup](.github/MAINTAINERS.md) covers
GitHub branch protection and required checks, which must be enabled separately.
