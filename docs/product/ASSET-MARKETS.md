# Asset markets

See the [subsequent design review](../reviews/DESIGN-REVIEW.md) for panel alignment, shared
UI corrections and the latest production verification.

Asset Overview previews trading pairs and links to the Markets section at
`/assets/{encoded-code-and-issuer}/pairs`. Existing asset `/markets` URLs still
open Price history. The asset summary remains visible in every section.

Every pair links to `/markets/{encoded-base}/{encoded-quote}`. The route
retains orientation and both full asset identities, with `XLM` as the readable
native-asset segment. Source venue is observation metadata, separate from the
pair URI. Existing `/markets/sdex/{base}/{quote}` links receive a permanent 308
redirect that preserves query preferences. Sorting and changing activity cannot
change the pair identity. Pool markets retain their existing `/liquidity-pools/{id}` pages.

The global `/markets` directory is available from Explore and the footer. It
uses the same validated, paginated view without an asset filter. Pair breadcrumbs
link to this global directory; each page also links to its base-asset market list.
Both global and asset tables follow the supplied market-table reference: pair
links, quote-denominated price, +2%/−2% depth, 24-hour volume, volume share and
source liquidity. Values never assume a stablecoin equals USD.

## Source and coverage

Market listings use the existing read-only Orion relay exclusively:

- `/markets?asset={code:issuer|native}&limit=50&sort=trades_24h&order=desc`
  returns trading-pair observations, exact decimal strings, venue, opaque cursor,
  total count and source coverage. The overview requests five rows. The full view
  offers explicit continuation through every page. A pair page adds exact
  `base_asset` and `counter_asset` filters, validates both returned sides and
  preserves the returned venue observations instead of scanning unrelated asset markets.
- `/markets?limit=50&sort=volume_24h&order=desc` provides the global index. The
  observed source on 15 November reports 168 pairs, with the same rolling-window
  and snapshot rules. Global volume comparisons use known XLM reference volumes
  (direct native quantities or explicitly observed source conversions). Unpriced
  rows remain unknown. Volume shares use the known volume in loaded rows, not
  an implied total for Stellar, and change when more rows load. Rounded reference
  values are marked approximate; original decimal amounts remain inspectable.
- `/liquidity_pools?reserves={code:issuer|native}&limit=50&order=desc` returns
  classic pool markets, including pairs without recent indexed trades. Pool links
  lead to the existing pool inspector. Its pagination is independent of pairs.
  Global pool reads omit the reserve filter. Legacy pools can have an unreported
  modification time; a null timestamp does not discard a valid pool page.
- `/order_book` uses the complete selling/buying asset filters and requests
  12 price levels per side. `markets` and `order_book` are the newly allowlisted
  read collections; the host, read-only methods, timeouts, cache bounds and rate-limit coordination
  remain unchanged. Displayed source amounts use quote units for bids and base
  units for asks, matching the upstream [Horizon aggregation implementation](https://github.com/stellar/stellar-horizon/blob/main/internal/db2/history/orderbook.go).
  Directory depth loads only when requested, using a separate 200-level read.
  Its reference is the best bid/ask midpoint; the displayed values are ask/bid
  quote notionals within +2%/−2%. A band cut short by the source's level cap is
  marked with a lower-bound symbol. Empty, crossed or invalid books do not become
  zero depth. The figure is a rounded visual estimate, not an executable quote.
  Mobile users can request depth from the row inspector.
- `/trades` uses exact pair filters and `trade_type=orderbook`, with 25 records
  per page and explicit continuation. Each row retains its source rational price,
  decimal amounts, opaque cursor and supporting operation identity. The visual
  price is explicitly approximate; it does not replace the source ratio.
- `/trade_aggregations` requests 7, 30 or 90 completed UTC days in a bounded
  200-record page. The terminal defaults to daily OHLC candles and base-volume
  bars. Line view uses daily close, split into contiguous observation segments
  so missing dates remain gaps.
  Exact OHLC, VWAP, quantities and trade counts are exposed in the observation
  table. The source can aggregate `sdex` and `amm`; its venues and coverage stay
  visible, separately from the rolling pair observation and order book snapshot.

The observed pair response on 14 November 2026 reports a rolling **24-hour**
index with venue `sdex`. A complete flag applies to that source window; it does
not prove a registry of every idle order book or every Soroban DEX pool. The UI
shows the source window and completeness above the list, with full UTC endpoints,
ledger and limitations in an accessible coverage disclosure. No centralized exchange,
external DEX API or third-party market registry is queried by these listings.
Existing Price history functionality retains its separate source and scope.

## Integrity and lifecycle

The adapter validates both assets against full code-and-issuer identities (or
native/contract identity). A different issuer cannot enter the selected asset's
list. Pair identity includes both full assets; row identity also retains the
source venue so distinct observations cannot overwrite one another. Pool reserves are checked
against the selected identity. Amounts and opaque cursors remain strings;
formatting groups integer digits without floating-point conversion. Missing
statistics stay unavailable rather than becoming zero. Prices are observations,
not executable quotes or inferred USD values.

Continuation reconstructs the original Orion path and filters using only the
source cursor; upstream links cannot redirect reads elsewhere. Market pages
from different coverage windows, source bundles, ledgers or reported totals are
rejected with a refresh action. Lists use shared bounded caching and explicit
refresh/continuation rather than continuously moving market snapshots. Loading,
failure and stale states use the existing record-feed components. Search filters
loaded pairs, full issuers, venues and pool IDs; further pages remain available.
Pair/pool selection (`market_view`), loaded-pair sorting (`market_sort`), venue
filter (`market_venue`), search (`market_q`) and chart range (`market_range`) use
URL state. Pool rows load when their view is opened. Summary values and activity
bars describe loaded pairs, not extrapolated totals or market capitalization.
Liquidity uses Orion's `tvl_xlm` only when it is actually reported. The directory
does not invent the liquidity scores shown in the visual reference, estimate
unreported TVL, or make an initial order-book request for every row.

Pair pages use independent reads for observation, history, book and trades. One
unavailable panel does not erase the others, and failed reads are not represented
as empty results. The history chart is loaded separately from the directory.
Unsupported contract venues retain their source observation without claiming
unconfirmed order book or historical integrations. Invalid identities are rejected
before market reads; route parameters use the project's existing URI decoder.

## Pair terminal design

The Binance spot page supplied by the user informed the compact ticker and
three-column layout: order book, interactive candle chart, and a sidebar with
related markets and recent executions. The existing application theme, shell and
installed controls remain shared. Narrow layouts expose selectable Chart, Order
book, Trades and Markets panels with URL state; the ticker scrolls locally.
Market search, chart style, completed-bucket range, pan/zoom reset and exact
records remain available. There is no wallet or transaction-submission flow.

Prices are drawn by the explorer's own canvas renderer, shared with the XLM CEX
chart; no third-party chart engine is loaded. The week reads 5-minute candles
and longer ranges daily ones, with volume in its own pane and a price scale that
ignores outlier wicks. Colours come from the shared OKLCH tokens and follow
theme changes. Chart values are rounded visual summaries; exact source OHLC,
volumes, ratios and operation links remain accessible.
The Binance page is a design reference only. No Binance data or exchange API is
used. All market reads still use the restricted Orion relay.

This is a local UI/data-adapter change with no migration. Rollback can remove
the new pair-route links/pages and the `order_book` allowlist entry while retaining
the asset directory reads and pool routes.

## Regression coverage

`tests/asset-markets.test.ts` checks issuer matching, native identity, exact
decimals, cursor preservation, distinct venues, snapshot validation and pool
reserves. The relay suite verifies the allowlisted read-only destination.
`tests/e2e/asset-markets.spec.ts` exercises overview navigation, multiple pages,
keyboard inspection, local-only data requests and stable summary metrics across
sections on desktop and mobile. The existing holder journey also checks the
shared metrics. Executed checks and live-provider limits are recorded below.

`tests/market-detail.test.ts` additionally checks route identity, exact decimal
sorting and sums, pair-filter enforcement, book identities, source price ratios,
trade-to-operation evidence and bounded UTC chart gaps. Browser coverage includes
reloadable pair pages, keyboard navigation, persisted search/ranges, exact daily
observations and independent order book error recovery.

## Venue-free terminal verification — 15 November 2026

Fresh final checks on Darwin 25.5.0 arm64, Node 24.22.2, npm 11.19.1,
Next.js 16.4.6 and installed Chrome all exited 0:

| Check | Result |
| --- | --- |
| `npm run lint` | Passed |
| `npm test` | 387 passed, none skipped |
| `npm run typecheck` | Passed |
| `npm run build` | Passed, including decompiler integrity and TypeScript checks |
| `npm run test:workflow` | 15 passed |
| `PLAYWRIGHT_BASE_URL=http://localhost:3107 npm run test:e2e` | 152 passed against the final production build |
| `git diff --check` | Passed |

The market journeys cover venue-free navigation, legacy redirects with query
preferences, persisted candle/line styles and completed-day ranges, exact daily
records, independent book failures, mobile panel selection and keyboard ticker
scrolling. The daily segmentation regression prevents lines connecting across
missing observations. Legacy pool timestamps remain nullable without discarding
valid source records. No application test fixtures enter live readers.

A separate live-Orion review checked the global directory, Circle-USDC directory
and USDC/XLM terminal at 1440/light, 390/dark and 320/light. Eight additional
mobile panel states were selected with keyboard controls. All 17 reviewed states
had no page-wide overflow, browser page errors or axe-core WCAG 2 A/AA, 2.1 AA or
2.2 AA violations. A scrolling ticker initially needed a focus target; the final
implementation and keyboard regression include it. Canvas chart values remain
rounded visual summaries with exact records available separately. These checks
cover the observed routes and states, rather than exhaustive accessibility or
complete on-chain venue coverage.

During development, stale generated Turbopack chunks caused repeated reloads;
the generated development cache was preserved outside the repository and rebuilt.
The final development smoke loaded the venue-free page and live candle canvas
without a browser error. An intermediate production suite was interrupted for
the ticker accessibility correction; the final full run above passed afterwards.

The tested combined working tree is based on
`e0e9204eb59cb227a2f4023fcefac70002721f5d`. Its 894-file code/artifact snapshot
has SHA-256
`c5d596e83fd2926bbf488cae4ca957e92241f19d7d9c47ba330ef2671930a1f5`.
The digest uses the sorted compact JSON mapping and documentation/image
exclusions described below. Existing unrelated transfer and audit work was
unchanged from the task baseline; browser-generated documentation screenshots
were restored from that baseline. Codex implemented and locally reviewed the
market changes. No dependency, upstream host, live-chain write, commit or
deployment was added. Port 3000 remains the development server; the temporary
production validation server is stopped after verification.

## Earlier directory verification — 15 November 2026 (before terminal changes)

The directory snapshot below predates the venue-free URI and terminal changes.
The tables use the supplied visual reference while retaining issuer
identities, explicit quote units and existing themes/layout tokens. The global
route, asset views and all pair pages use Orion exclusively. No dependency,
wallet integration, external exchange source or upstream host was added.

Fresh local checks on Darwin 25.5.0 arm64, Node 24.22.2, npm 11.19.1, Next.js
16.4.6 and installed Chrome all exited 0:

| Check | Result |
| --- | --- |
| `npm run lint` | Passed |
| `npm test` | 387 passed, none skipped |
| `npm run typecheck` | Passed |
| `npm run build` | Passed, including decompiler integrity check |
| `npm run test:workflow` | 15 passed |
| `PLAYWRIGHT_BASE_URL=http://localhost:3107 npm run test:e2e` | 150 passed against the production build |
| `git diff --check` | Passed |

The tests cover global pagination and navigation, exact issuer-based pair routes,
reloads, URL search/sorting/ranges, large decimal amounts, chart gaps, exact daily
observations, supporting trade operations, independent panel failures/recovery,
and explicit depth requests. The global directory performs no initial book reads
in the fixture journey; requesting one row loads its depth independently. Domain
checks also cover truncated depth bands, unavailable reference volumes, different
issuers, malformed books and mismatched trade evidence.

Separate live-provider checks reviewed global, Circle-USDC and USDC/XLM pair
views at 1440/light, 390/dark and 320/light. All nine reviewed states had no
page-wide horizontal overflow, browser page errors or axe-core WCAG 2 A/AA,
2.1 AA or 2.2 AA violations. Desktop checks requested real 200-level depth and
inspected its quote-unit display. These checks establish the observed UI/data
paths, not exhaustive accessibility certification or complete Soroban coverage.
The index's rolling window and missing liquidity remain explicit.

The verified combined working tree is based on
`e0e9204eb59cb227a2f4023fcefac70002721f5d`. Its 892-file code/artifact snapshot
has SHA-256
`b4622214778863b547bf67155185d12f2f218b0206bc7640b8389d7d869884f1`,
using the sorted compact JSON digest format and documentation/image exclusions
specified in the earlier verification below. That earlier source snapshot was unchanged
after its checks. Existing unrelated badge and transfer work was preserved;
browser-generated documentation screenshot changes were restored from the task
baseline. Codex implemented and locally reviewed these changes. Nothing was
committed or deployed. The user's development server remains on port 3000; the
temporary production server is stopped after validation.

## Local verification — 14 November 2026

Executed on Darwin 25.5.0 arm64, Node 24.22.2, npm 11.19.1, Next.js 16.4.6
and installed Chrome. All commands below exited 0:

| Check | Result |
| --- | --- |
| `npm run lint` | Passed |
| `npm test` | 375 passed, none skipped |
| `npm run typecheck` | Passed |
| `npm run build` | Passed, including shipped decompiler integrity check |
| `npm run test:workflow` | 15 passed |
| `PLAYWRIGHT_BASE_URL=http://localhost:3107 npm run test:e2e` | 144 passed against the production build |
| `git diff --check` | Passed |

The production browser suite includes desktop/mobile asset summary navigation,
55-row multi-page market fixtures, exact amounts beyond JavaScript's safe integer
range, issuer-specific links, keyboard disclosure, pool links and checks that
market data requests remain on the application origin. These fixtures establish
UI behavior, not live index completeness.

Separate live-provider reviews loaded 25 indexed pairs and the first 50 pool
records for Circle USDC at 1440/light and 390/dark, and XLM at 320/light.
No horizontal overflow, browser page errors or axe-core WCAG 2 A/AA, 2.1 AA or
2.2 AA violations were found in those reviewed views. An initial XLM pool wait
exceeded the 30-second review deadline; subsequent requests and browser checks
rendered the 50 live pools successfully without a code change. An invalid issuer
URL displayed the identity error without starting market requests or raising a
browser page error. These checks do not establish exhaustive accessibility or
complete Soroban venue coverage.

The tested combined working tree is based on
`e0e9204eb59cb227a2f4023fcefac70002721f5d`; it includes unrelated existing badge
and concurrent asset-transfer work that was preserved. Its 884-file code/artifact
snapshot has SHA-256
`7ebebd42099622efb5665722bdd75cd86dccd377ce8e74e218d704873ceb0e11`.
The digest covers a sorted compact JSON mapping of repository-relative paths to
file SHA-256 values, followed by a newline, for tracked and nonignored untracked
files. Markdown and PNG/JPG/JPEG/PDF files are excluded so subsequent evidence
updates do not change the tested source identity. The snapshot was unchanged
after validation. Existing browser-generated documentation screenshots were
restored from the task baseline.

Codex implemented and locally reviewed this feature. No dependencies, upstream
destinations, live-chain writes, commits or deployments were added. The user's
development server remains on port 3000; the temporary production test server
is stopped after verification.


## Application refinement follow-up

The current implementation and route-level evidence are recorded in
[APP-REFINEMENT.md](../reviews/APP-REFINEMENT.md). Pair terminals use fresh ten-second
reads coordinated by the existing cache and pause/visibility lifecycle. The
completed-UTC daily window advances at midnight without fitting an inspected
chart again. A compact live trade window links to `/markets/{base}/{quote}/trades`,
where older records remain available through the existing opaque cursor API.
Exact quantities, full identities and daily observations share the Market details
surface; the normal terminal omits routine loaded-count and source commentary.

## History extension — 15 November 2026

Pair charts now support `market_range=all`, `365`, and custom completed-UTC
windows (`market_range=custom&market_from=YYYY-MM-DD&market_to=YYYY-MM-DD`, both
selected dates inclusive). Bounded date traversal replaces the 90-day chart cap;
All and Reset frame the complete selected range. Exact observations use display
pagination without dropping older rows. Classic pool executions join order-book
history, with oldest-available and venue selection. Source retention and backfill
limits are recorded in [ORION-HISTORY-LIMITATIONS.md](../upstream/ORION-HISTORY-LIMITATIONS.md);
“All” does not certify a missing upstream archive as complete.
