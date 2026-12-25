# Changelog

Notable changes are recorded here using
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/) categories.
Versioned releases use [Semantic Versioning](https://semver.org/spec/v2.0.0.html).
This log starts with the contribution workflow; it does not reconstruct earlier
release history. The package version alone is not evidence of a published release.

## [Unreleased]

### Added

- Self-hosted observability on `https://debug.co` (Loglane engine on the
  dedicated `DEBUG.CO` Cloudflare account, branded `debug.co` across the console,
  favicon, API/MCP metadata and auth/alert emails), with account registration
  closed (`LOGLANE_DISABLE_SIGNUP`) while existing users can sign in. The
  `stellarchain-loglane-tail` collector forwards privacy-filtered OTLP logs and
  traces over HTTPS to `https://otel.debug.co`: entry server spans come from the
  uniform 1% trace sample so Services error rates and latency percentiles are
  unbiased, logs correlate by `requestId` (`cf-ray`) and link to traces when a
  span exists, sampled traces carry Orion child client spans for the Service
  Map, and uncaught/runtime exceptions export scrubbed `exception.*` stacks
  that survive dataset ingest rules to group into Issues. The managed plan
  covers 3 datasets, 6 dashboards (143 widgets including an Orion Edge native
  gauge/5xx board), 21 saved queries, 40 unified alert rules (edge 5xx per node
  without `reason` exclusions, node readiness, live-tip reporting liveness,
  heap pressure, market lag and browser 5xx impact rules) and 20 uptime checks
  (including an entity-index-backed `/api/orion/accounts` probe), reconciled
  idempotently with opt-in-only `--prune` (off by default on shared workspaces),
  preserved `destinationIds` and non-mutating `verify`. HTTP `<status> <path>`
  status logs on self-hosted `loglane-ingest` no longer open Issues (while
  remaining stored and counted); browser asset-load, chunk-load deploy-skew,
  untyped/digest-only browser errors, `workflow_failed` and `next_request_failed`
  emit at `warn` without `exception.*` so they feed alerts without Issue spam;
  pipe-teardown and duplicate uncaught `errorInfo` logs are deduplicated;
  page `worker_request` 4xx/5xx lines use generic `HTTP <status>` messages; only
  typed JS `browser_error` `error_type` and real runtime exceptions open Issues.
  Also fixes Loglane `patterns` view lake HTTP 400s on `mainnet` by batching
  series template matches (`PATTERN_SERIES_BATCH = 50`).
- Count visible Mainnet visits across all 36 page templates. Stats.co receives
  public URLs without free-text searches or visitor headers. A private
  counter schedules delivery fairly, retries explicit rate limits and records
  minute totals even when Stats.co cannot keep up. Do Not Track and Global
  Privacy Control suppress counting.

- Account statement CSV exports accept up to ten years of UTC dates. Large
  exports continue from the last verified record in numbered CSV parts of up
  to 5,000 records, with coverage reported across the parts read.
- `npm run check:budget` holds each route's first-load JavaScript to
  `scripts/route-budget.json`. It serves the production build locally with
  outbound requests refused, adds up the compressed size of every script a
  route's HTML names, and fails when a route exceeds its recorded budget. CI
  runs it on the Mainnet build; `-- --update` records a deliberate change.
- Mainnet reports browser errors, Orion read failures, and live feed recovery
  to Grafana Cloud Logs with normalized routes and without session collection.
- Mainnet diagnostics distinguish blocked data, stale data, and recovery. They
  report slow reads, poor Core Web Vitals, failed stylesheets and local workflow
  failures. Cloudflare logs record Orion relay outcomes, server errors and
  Grafana delivery failures for incident diagnosis.
- Warn on transaction, operation, account, contract and asset pages when the
  StellarChain Directory labels the record, its issuer or any participant as a
  warning, such as "Scam" or "Phishing". A caution covers an issued asset that
  shares a verified asset's code from another issuer, dust payments and
  unverified claimable balances sent to another account, and web addresses in
  text memos. Each signal names what it rests on and the Directory snapshot;
  memo addresses are never made links.
- Explain failed transactions using recorded Stellar result codes and link to
  any operations that can be matched to those results.
- Convert XLM, any Stellar asset, US dollars, euros, pounds and bitcoin at the
  live mid-market rate on `/convert`. Currencies are priced through Orion's CEX
  reference price for XLM and assets through the Stellar DEX order book
  midpoint, or the day's average trade when the book is thin, crossed through
  XLM. The page shows both unit rates with each rate's source and time, a
  daily rate history for 7 or 30 UTC days, what selling the amount into the
  direct order book would return, the amount in common currencies, and quick
  conversion tables. The amount and both units live in the link.
- Highlight keys, values and punctuation in JSON viewers across records and
  the XDR decoder while keeping copied JSON exact.
- Share public pages from the header with the device share sheet, a copyable
  link, or direct links to X, LinkedIn and Telegram. Shared URLs keep supported
  public views and omit browser-local drafts.
- Add page-specific social images for Explorer sections and research charts,
  structured site and breadcrumb data, and canonical analytics URLs.
- Deploy Mainnet, Testnet, and Futurenet as separate Cloudflare Workers with
  cached prerendered pages and fingerprinted assets.
- Restore Google Analytics on Mainnet after visitor opt-in. Measure public paths
  across all page templates, five action events and Web Vitals. Isolate the tag
  from the Explorer, disable advertising and support withdrawal in the footer.
  The optional Cloudflare Web Analytics beacon remains disabled.
- Watchlist registers webhook alert rules with Orion Alerts on Mainnet,
  tests them on demand and lists recent deliveries. This is the explorer's
  one write path, and it writes nothing to Stellar.
- `npm run test:worker` starts the built Cloudflare Worker locally and checks
  its pages, security headers, prerendered headings, static assets, relay and
  alert controls. CI builds the Worker and runs it on every change.
- Recorded Orion responses in `tests/fixtures/wire/` check parsers against
  what the provider sends. `npm run fixtures:wire` records them again and
  `npm run test:wire:live` runs the same checks on responses read at that moment.
  A daily workflow (`.github/workflows/wire-live.yml`) runs the live check and
  names any endpoint family that no longer decodes.
- Soroban execution includes shareable frame links, exact recorded arguments
  and returns, a separate authorization view, and portable evidence files.
- Payment receipts pin the operation to its parent transaction and show exact
  movements, memo and fee evidence, alongside historical quotes where recorded.
  The payment locator searches a bounded account history with exact filters
  and reports any evidence or archive gaps.
- Developer tools verify evidence files locally. A read-only evidence API and
  local command-line tools expose the same receipt format.
- Contract Code shows same-hash deployments and executable changes witnessed
  by an exact transaction. Watchlist can replay reported contract changes and
  back up or restore local watches, views and labels.
- Market order books estimate a fill against captured levels. Asset details
  show exact issuer controls and record when issuer reviews expire.
- The network menu switches between isolated Mainnet, Testnet and Futurenet
  Explorer instances while keeping the current record and view.
- Contract flows show operation-backed movement evidence. Mainnet market
  details show covered historical spread and depth, and federation lookup
  reports the source domain and typed memo when supplied.
- Account operations show current and transaction-time reference values
  on hover, keyboard focus or tap. The browser remembers the selected
  display currency for valuation tooltips, with USD, EUR and GBP available.
- Account Flow reports exact net payments by asset for its loaded window.
  Validators and Network show live software, observed SCP participation,
  protocol upgrades and Soroban limits.
- Pools and claimable balances show indexed fees and lifecycle evidence with
  explicit coverage. Contracts show sampled invocation relations, observed
  state lifetimes, and holder and transfer data for verified Stellar Asset
  Contracts. The Read tab supports typed Stellar Asset Contract getters.
- Orion relay warnings summarize upstream failures by read mode and reason,
  with bounded frequency and no request identities or payloads.
- Global Payments and Effects show exact Orion records, loaded-window filters,
  and provider archive coverage. Pool Trades shows validated pool executions
  with exact reserve amounts and rational prices.
- Asset holders show live distribution snapshots, and asset transfer charts
  separate measured completed days from gaps and provisional observations.
- Soroban transaction details decode recorded returns, events, state changes,
  observed call traces and available host metrics. Contract Code downloads the
  hash-checked deployed WASM and displays available source provenance.
- Account Flow links counterparty totals to their contributing operations and
  supports a local evidence download. The Orion handoff records the remaining
  data contracts and acceptance checks.

- **History filters.** An account's Activity, Transactions and Payments open
  with quick filters: "All · By this account · By others", with the count each
  keeps, and "Hide spam", on by default. Likely spam follows three written
  rules (`src/lib/spam.ts`): XLM under 0.01 sent by another account (dust); a
  claimable balance another account created in an asset the StellarChain
  Directory does not verify (unsolicited airdrop); a sender the Directory
  labels as a warning. The account's own actions are never spam. The count of
  hidden rows opens the rules and what each hid; turning the switch off shows
  every row, likely spam tagged with its rule. The Transactions tab
  judges a transaction from its actions in the account's history and reads
  them back as far as its transactions go; the Payments board counts only what
  is left. The network's operations and a ledger's operations hide dust and
  unverified airdrops the same way. Server-side filtering and spam-free
  activity totals are requirement R-ACC-6.

- **Validators** (`/validators`), live from ledger headers. Every header names
  the validator whose proposed value the network closed on
  (`LedgerCloseValueSignature`) and, on current protocols, the close time in
  milliseconds. The page reads the last 200 headers and keeps the window
  current from the shared stream:
  - a leader roll (one column a ledger, one lane an organisation, one track a
    validator) read by pointer or arrow keys; how many of the 30 validators led
    a ledger, by organisation; the newest ledgers and who led them; the close
    rhythm to the millisecond; and a table of organisations that opens to each
    validator's signing key, host, ledgers led and a strip of the window;
  - fault tolerance (how many organisations may stop, and the fewest that halt
    or could split the network), computed from a reviewed copy of Stellar's
    published validator configuration (`src/lib/quorum-registry.ts`) and
    labelled as configuration, not observation. A ledger led by a key the copy
    does not list is called out on the page;
  - Orion observations for daily participation, node software and protocol
    upgrades. Hosting remains a labelled Directory preview (R-DIR-6).
  `src/lib/ledger-close-value.ts` reads the header's bytes directly, so the
  page does not load the Stellar SDK. Leading none in a window is shown as an
  orange ring and worded "led none", never "offline".
- A ledger's page names the validator that led it, linking to that validator.
  A validator's name on the directory page opens the validators page at that
  validator; its key is still copied, never opened as an account.
- The network page's validators widget shows who led the ledgers the stream
  holds and opens `/validators`.

- Eight feature areas, live wherever the current sources allow and as labelled
  previews with written requirements where they do not
  (`docs/ORION-DATA-REQUIREMENTS.md` now lists 40 requirements and who has to
  deliver each):
  - **Network status** (`/network`). Live: the fee market in exact stroops with
    a pressure state, a suggested inclusion fee with its rule printed, capacity
    and fees by day, node software and network identity from the root
    document, and who led recent ledgers. Preview: Soroban network settings
    (R-NET-5). The sample "Fee pressure" widget on
    the transactions page is replaced by the live daily-fee widget.
  - **Directory** (`/directory`) and identity. A browser for the Directory
    snapshot with counts, URL filters, digests and staleness; an identity
    widget on asset, contract and account pages; federation addresses are
    recognised in search and explained without any request. Previews: profile
    fields, projects, risk flags and federation names (R-DIR-1 to R-DIR-3,
    R-IDN-1). `docs/DIRECTORY-SOTA-PROPOSAL.md` proposes the directory changes
    behind them.
  - **Account flow and origin** (`/accounts/{id}?tab=flow`). A payment-flow
    picture per asset from a stated window of payments, a trace that re-centres
    it on a counterpart (path in the URL), a counterparts sheet as its text
    equivalent, and the account's creator chain. Preview: the accounts it
    created (R-ACC-5).
  - **Contract research.** Compare two contracts by WASM hash and by a line
    diff of their local reconstructions (`src/lib/line-diff.ts`), a storage
    expiry timeline and storage classes, and a token widget and badge.
    Previews: version history, read-only calls, token holders and transfers,
    rent (R-CON-3 to R-CON-7).
  - **Watchlist changes.** "Since you last looked" compares watched records
    with baselines kept in this browser and lists exact before and after
    values; reads are sequential, capped per visit and stop at a rate limit.
    Preview: alert rules and delivery (R-MON-1), with no working controls and
    nothing stored.
  - **Export.** CSV of a list's loaded rows from the list's own bar, and a
    period-bounded account statement with progress, cancel, a 5,000-record cap
    and an "incomplete" marker. `src/lib/csv.ts` keeps exact decimal strings
    and neutralises spreadsheet formulas in text cells.
  - **Tools** (`/tools`). An XDR decoder for twenty types, an address converter
    and a ledger and time converter. Decoding and conversion run in the browser
    and send nothing; secret keys and recovery phrases are refused and never
    reach the URL or storage.
  - **Reach.** `sitemap.xml`, `robots.txt`, a share card for the site and one
    per record family, and titles, descriptions and canonical links on every
    route. `SITE_URL` sets the origin they are written against.
- A network menu at the foot of the sidebar and of the phone menu. Mainnet is
  the one network served; Testnet and Futurenet are listed disabled as a
  preview control (R-NET-1). Nothing reads another network.
- Navigation entries for Network status, Validators, Directory and Tools, with
  breadcrumbs.

- A page-by-page quality pass on desktop and phone:
  - **Contracts.** The contract overview gains live widgets for calls per day,
    function mix, latest calls, top callers, callers per day and footprint. The
    directory table updates in place instead of re-mounting its rows on each
    poll.
  - **Claimable balances.** A balance now has its own record page: amount and
    status, each claimant's claim window on one time scale, the reserve held,
    the last change, and the conditions in words with the exact predicate
    behind a disclosure (`src/lib/claim-detail.ts`).
  - **Assets.** A transfers board (evidence mix, largest transfer, senders and
    recipients, time covered), holder concentration, a price axis that draws a
    stablecoin as a level line, and "in the period's range" and "change"
    columns in price history. The asset markets table updates in place.
  - **Accounts.** A balances table with issuer, USD value and share; widget
    interiors that fill their cell at every width; reserve, recency and
    counterparties reworked; resource tabs made phone-safe.
  - **Markets and pools.** Chart and order book share a row at every width;
    rows on `/markets` look further ahead and fill in place; pool figures and
    liquidity list recomposed.
  - **Records.** Transaction, ledger and operation rows align in columns and
    read on phones; ledger capacity shows every loaded ledger; envelope and
    signature sheets use their width; byte arguments render as hex.
- Eleven preview widgets with their Orion requirements (fee pressure, Soroban
  call trace, account net flow, rich-list concentration, asset transfer
  activity, holder sizes, market liquidity history, pool fees and yield,
  claimable-balance history, contract value flows, contract relations): see
  `docs/ORION-DATA-REQUIREMENTS.md`.
- Phones get a tab bar fixed to the bottom edge (Overview, Transactions,
  Assets, Markets, Menu), boards become one column under 320px, and widget
  headers tighten on a phone-width board so titles are not cut.
- The not-found page shows a live board (search, shortcuts, the latest ledger
  and network figures) instead of an empty screen.
- Preview widgets: an element designed ahead of an Orion endpoint may ship as
  a labelled preview (`PreviewPill`, sample values in `src/lib/preview/`) with
  its API requirement written in `docs/ORION-DATA-REQUIREMENTS.md`.

- Boards have no empty cells. `BentoFill` widens widgets until every cell of a
  board is covered, whatever widgets the data yields and however many columns
  the width allows (`src/lib/bento-fill.ts`, `tests/bento-fill.test.ts`).

- Dependencies for the Panora kit: `antd`, `@ant-design/cssinjs`, `motion`,
  `@number-flow/react`, `@fluentui/react-icons`, `tailwind-merge` and `clsx`.
  antd is used at build time only: the theme's variables for both modes are
  generated as static CSS (`npx tsx scripts/build-antuikit-tokens.tsx`), and
  antd itself is not mounted in the browser.

- The `/markets` directory opens with market highlights from the loaded pairs:
  24h XLM volume, trades, indexed pairs and the Orion CEX XLM/USD reference,
  with top gainers, top losers and most traded pairs. Its ranked table adds a
  24h low–high range bar, volume share bars, trade counts, ±2% depth bars and
  7-day lines of daily average prices. Depth and 7-day lines load by themselves
  for classic Stellar DEX rows on screen, with no click per row: at most three
  reads run at a time, the queue holds after a rate limit and pauses with Live
  updates and hidden tabs. A depth bar weighs bids within 2% below the midpoint
  (green) against asks within 2% above it (red), in the pair's quote asset.
  The Liquidity column appears only when a loaded market reports TVL, and the
  table note says when it is hidden. Column headers sort in either direction
  alongside the sort menu, and quote chips filter loaded pairs by XLM, Circle
  USDC or other assets. Market and pool rows are single-line on tablets and
  desktops (41px, about half their former height): issuer links sit beside the
  pair, prices carry their quote-asset code, and columns follow their content
  widths.

- Individual `/effects/{id}` pages preserve exact source fields and link to the
  affected account, operation, transaction and ledger, with raw JSON inspection.

- Market history offers All, 1Y and custom completed-UTC date windows, with
  bounded traversal of every selected daily bucket and paginated exact values.
  Trade history includes classic pool executions, oldest-available access and
  explicit archive coverage limitations.

- Pair trade history has a dedicated, filterable page with cursor-based access to
  older executions, separate from the compact live terminal.

- A global `/markets` directory links every indexed Stellar pair to its page,
  with 24-hour volume, loaded-volume share, source-reported liquidity and
  ±2% order book depth. Unknown liquidity remains unavailable.
- Every indexed market pair has a shareable page with source prices, daily price
  history, exact trade evidence and supporting operation links. Stellar DEX pages
  also show independent order book snapshots; pool markets link to pool pages.
- Asset pages show paginated Stellar trading pairs and classic liquidity pool
  markets from Orion, with exact issuer identities, prices, reserves and source
  windows. The rolling pair index does not establish complete Soroban DEX coverage.
- Ledger records show capacity progress bars, transaction outcomes, applied
  operation counts and adjacent close intervals, with a scoped ledger snapshot.
  Missing capacity stays unavailable; legacy limits retain their transaction unit.
- Orion CEX XLM price charts in Analytics and native-asset history, with USD/BTC
  quotes, candlestick and area views, UTC intervals, zoom and accessible OHLC data.
- On-demand transaction value tooltips compare reported amounts and charged fees
  at a historical reference price and the latest quote, with source timestamps.

### Changed

- Report the actual Mainnet page URL to Stats.co and, after opt-in, Google
  Analytics. Preserve public record IDs, market pairs, tabs and filters.
  Visitors who previously allowed only generic page labels can choose again.
  Saved declines still apply.

- Transactions and Operations open on their records, listed first; the overview
  is one tab away at `?view=overview`. Links written before keep their meaning:
  `?view=records` and the filter links open the records, and an overview link
  that carries its period or a picked hour opens the overview. A bare
  `/transactions` or `/operations` address now opens the records.
- A transaction page's header states what the transaction did: the function it
  invoked and on which contract, or the exact amount, the asset with its issuer
  and the destination it paid. Several operations are counted by kind, a failed
  transaction is stated as attempted, and the outcome follows the statement.
  Until every operation is read, the header names the record and the Action
  cell says why. The Result cell is removed: its outcome is in the header and
  its ledger link is the Lifecycle cell's "Included" step.
- Purple marks Soroban and nothing else. The chips and series that used it for
  other things, such as fee percentiles, balances and the suggested fee, take
  hues their board neighbours do not use, and `tests/colour-rule.test.ts` fails,
  naming the rule, when purple appears anywhere else. Design-system rule 3 now
  claims only what the code holds: a failed outcome is red, a success rate and
  a change keep fixed scales, blue is the focus ring and default series, and
  other chip hues only identify their widget.
- 37 small one-figure widgets share `FigureTile`: a figure is loading (a
  placeholder), unavailable (a dash with its reason) or a value, and zero stays
  a value. The widget parts have one definition each: `ChangePill` replaces
  five change badges, `Track` eleven hand-written share bars, and `HalfGauge`
  and the skeleton block are defined once.
- Icons come from `@fluentui/react-icons` only. The 112 files that used
  `lucide-react` show the Fluent glyph for the same control at the same
  rendered size (the Soroban execution chip now matches its 20px neighbours),
  the spinner draws its own arc and stays a labelled status, and lint rejects
  `lucide-react`.
- Class names have one merger: `cn` from `@/lib/utils`, tailwind-merge with the
  kit's configuration, which the vendored kit re-exports. The `cn` package is
  removed and lint rejects it. It resolved 1,632 of the 1,332,110 ordered class
  pairs the explorer passes differently from the kit's merge; four places now
  render as written: the Live label's line box, the market range-bar labels,
  the ledger tool's emphasised values and the transaction filter descriptions.
- Live transactions are read one small page per ledger instead of streamed.
  Closed ledgers are the clock: a page that shows live transactions reads the
  newest 120 once, then once after each ledger that carried some, and a page
  that shows none reads nothing. The relay serves that page reduced to the nine
  fields a row shows (45 KB where the records are 1.3 MB, as measured) and leases it for two
  seconds, so one Orion read serves every reader of a ledger. A failed read is
  tried again after a short delay; the page reports the transactions
  unavailable after two failures in a row, or at once when Orion asks it to
  wait. The stream of
  every transaction on the network (289-599 KB/s to each open tab when
  measured) is no longer opened, and browsers without a shared worker no longer
  poll a megabyte every ten seconds.
- Pages load without the Stellar SDK. Addresses are checked by
  `src/lib/strkey.ts`; pool ids and asset contract addresses are derived with
  `src/lib/sha256.ts` and `src/lib/asset-xdr.ts`; a row names a Soroban call's
  contract and function from its two fixed-layout arguments. Each is held to
  the SDK's answers by tests. The SDK now loads only where XDR is decoded: a
  transaction or operation page, an expanded operation row, the XDR tools and
  a historical payment search. The entry scripts of every route (framework
  runtime, layout and page) fell by 100-160 KB compressed: the overview from
  571 KB to 422 KB, `/transactions` from 631 KB to 482 KB, a page with no
  content of its own from 441 KB to 338 KB.
- Orion is read through one transport. The SDK's HTTP client and the parallel
  error handling kept for it are gone: fee statistics and the newest-ledger
  read use the same reader as every other request.
- An account's operation stream is the browser's own `EventSource`. It is
  reopened from the last record 15 seconds after it is refused or after 45
  seconds without a record or a heartbeat; the SDK reopened a quiet stream
  every 15 seconds.
- Expanding an operation row loads its decoded details on first use, with a
  short loading line where they will appear.
- A relayed Orion response that every reader receives until its lease expires
  now tells the browser so (`Cache-Control: public, max-age` for the seconds
  left); everything else stays `no-store`. On Cloudflare a lease is also shared
  between Worker isolates through the Cache API, never for sandbox networks or
  failed reads.
- A closed transaction or ledger is in the first HTML of its page on Mainnet.
  The server reads the record through the same relay and lease as a browser,
  waits at most two seconds, and otherwise leaves the read to the browser as
  before. The browser shows the record it was given and does not read it
  again. On the phone profile (150 ms round trip, 1.6 Mbps, 4× CPU) the
  largest paint of a local production build fell from 6.0 s to 1.9 s for a
  transaction and from 5.0 s to 1.8 s for a ledger. Sandbox networks still read
  records in the browser, because their reads are bound to the reader's history.
- What the relay does with each Orion read is written once, in
  `src/lib/orion-endpoints.ts`: the path's shape, how often its answer can
  change (a closed record 5 minutes, a daily aggregate 1 minute, the newest
  page of a per-ledger list 2 seconds, other state 10 seconds), the fields kept
  and the queries refused. `orion-relay.ts` takes leases, refusals and
  reductions from that table instead of a branch per endpoint, and is 409
  lines instead of 788.
- A ledger's page reads its transactions once, 200 to a page, for both the
  list and the fee figures. The relay serves a ledger's transactions and
  `/transactions` pages reduced to the fields a row shows, with the memo; a row
  reads its full record when it is expanded.
- `/api/directory` tags its lists by their digests. A browser that already
  holds them is answered `304 Not Modified` with no body instead of the
  snapshot again, and `directory-checked-at` says when the relay last
  confirmed them. A stale snapshot is never cached.
- An asset shows a logo only when Orion stored a copy, served from
  `/api/asset-logos/<sha256>`. A logo that exists only at its issuer's address
  is no longer loaded; the asset keeps its letter mark.
- Every build renders the same way. Cache Components and partial prefetching
  are off for the default build as they already were for Cloudflare, so the
  build that is tested is the build that ships.
- The Panora kit's unused antd components, the unreachable `DataTable10`
  table, the template SVGs and the theme variables and animations nothing
  names are removed. `antd` and its style engine are development
  dependencies used only to generate the theme variables, and the generated
  stylesheet is 19 KB instead of 52 KB.
- A failed transaction leads its board with "Why it failed", the result, fee,
  time and operation cells beside it: the first failure in plain English with
  its exact result code and what to change before signing again, the error a
  Soroban contract raised with its function and message, and the recorded
  operation results in order, failures first, so a rolled-back success and a
  later failure read as such. The balance-changes cell is left out, since
  nothing committed.
- Move repository guides into the documentation hub and introduce the explorer
  in the README with real Mainnet screenshots.
- License the original StellarChain code and documentation under Apache 2.0.
  Third-party material retains its existing license terms and notices.
- The relay admits Orion's daily XLM candles in EUR and GBP for charts, as it
  already did for USD and BTC. The request shape and its checks are unchanged.
- The Orion relay moved from `/api/horizon/*` to `/api/orion/*`, named for the
  provider it serves. `/api/horizon` no longer answers; the browser SDK, live
  streams, the live worker and evidence links use the new path.
- The header shows the active Stellar network and the display currency on
  desktop and mobile, as 32px controls on the same tinted surface as search
  and the Live pill. On phones the Live pill fills the second row beside the
  currency menu, and from 768px to 1,023px a search button replaces the
  search field, which had been squeezed to a single letter.
- Every expanded list row opens the same way. Transactions, operations,
  effects, ledgers, claimable balances, active accounts and asset markets used
  five different panels: tiles and cards on a grey band, raw lowercase field
  names (`asset_type`), and a full card inside the row. Now each shows its facts
  on the record pages' hairline rows (two columns on wide screens) in sentence
  case, then any list of parts, then "Full transaction →" (or ledger,
  operation…), on the list's own surface with the row's header tinted. A
  transaction's preview drops the repeated status, age and 100-operation bar;
  its operations no longer repeat the transaction's age. Operation rows tag
  every type with a short label that fits ("New account", not "Create acco…"),
  and a one-operation transaction names that operation rather than its family.
- Ages past two months read in months and years ("4y ago", not "1471d ago");
  exact times and their tooltips read one way ("18 Nov 2026, 14:30:47 UTC"),
  replacing "28/11/2026, 23:00:41" and "Wed, 18 Nov 2026 … GMT" on record
  heroes, market pages and tooltips; list footers say "1 matching transaction".
- One name and one look for the same thing across pages: transaction rows say
  "Successful" like the hero and filters; directory names inside addresses are
  set in the text face (monospace stays for raw addresses); addresses shorten
  to the same four characters everywhere; "Copy page link" on every record;
  header actions in one order (Watch, Label, Copy, then extras); "Calls" for
  a contract's invocation count; "Load remaining effects" for one action;
  pairs read "USDC / XLM"; the /ledgers figure carries "#" like the others;
  the footer names Network status and Soroban contracts as the sidebar does;
  the account's recency card keeps one title on every tab.
- Every success gauge and chip uses one colour scale (green from 85%, orange
  from 65%); contracts used a stricter one. Widget "open" arrows point right:
  ↗ is kept for links that leave the site. A rate reads "66.2%" and a close
  time "5.00s". The rich list's share column keeps two decimals, so "0.60%"
  sits beside "0.59%".
- Fixed: the fee could read "0.0029558XLM" without its space; asset widgets
  drew their headers in the compact phone form on desktop; the validators
  search sat inside its card instead of the heading row; on phones a list's
  wrapped actions (Export, sort) and a lone "Hide spam" switch were stranded
  at the right of an empty line.
- A contract's decompiled code reads as one file: every line in one scrolling
  pane instead of 100-line pages opened from a list of functions. The
  functions are an outline that jumps within the file and marks the one being
  read; the function's signature stays pinned while its body scrolls; Find
  searches the whole file with a match count and Enter / Shift+Enter; the file
  downloads as `.rs`. Only the lines in view are drawn and highlighted, so
  large reconstructions stay fast. Line wrapping is gone (lines keep one
  height); links with `codefn` and `line` still open where they point.
- Single-choice toggles (periods such as 30D · 90D · 1Y · All, list filters such
  as "All · By this account · By others", chart styles, XDR format) use the tab
  row's segmented control: one track with the choice raised inside it, instead
  of separate pills. The same goes for the segmented switches inside widgets,
  the theme switch and the operation-type presets on Analytics. A track too
  long for its row scrolls sideways with a fade at its edge. Multiple-choice
  toggles are unchanged.
- Record headers (account, contract, asset, pool, claimable balance, ledger,
  transaction, operation, effect) are two lines at most and share one design.
  Line one is the name with a single mark that says who vouches for it: a
  filled blue tick for a label the StellarChain Directory verified, a red
  warning (never a tick) for a warning label, "· unverified", a person icon
  for the reader's own label, or a question mark when nobody has named the
  record and its identifier leads. Each mark explains itself on hover, focus or
  tap. Line two is the kind, the exact identifier (whole on a wide header,
  shortened in the middle on a narrow one) with a small copy control, and short
  facts. A Directory label now leads over a personal one on contracts too, so a
  warning is never hidden behind a private name. Records without an identicon
  or asset icon get their kind's icon as an avatar.
- Account history opens on 1Y, drawn as a calendar, instead of All: one
  bounded read rather than the whole history. Choosing 1Y leaves
  `activity_range` out of the URL; `activity_range=all` and `=365` links still
  open their period.
- The account's Activity and Value charts are 288px tall instead of 408px, on
  their own board of shorter rows (`bento-charts`), so a year's calendar has
  square days rather than tall slivers. The calendar's key moved to the
  widget's last line; on narrow screens the calendar opens on the newest week;
  All's month-by-year calendar fills its box and labels every other year when
  rows are tight.

- Ledgers and Claimable balances open on Overview. Direct Records links and
  existing search links open the filtered or unfiltered list.

- Analytics cards and widget-header links prefetch on pointer or keyboard intent.
- Watchlist links prefetch their destinations on pointer or keyboard intent.

- CI verifies and builds the app once before the browser tests. The Quality
  and Browser regressions checks still run in order.

- The explorer is rebuilt around Panora, a licensed kit of animated widgets on
  Ant Design v6. Pages are boards of widgets on the kit's 196px grid, followed
  by full-width sheets for tables and records, in place of rows of cards. The
  overview is a board of live widgets: the latest ledger with rolling digits
  over the last 60 ledgers, a ring counting down to the next close, throughput,
  close time, execution success, the fee spread, ledger capacity, live-window
  records, payment activity and the latest completed day's figures. The shell
  follows the kit's showcase: a slim top bar with search, the Live switch and
  the latest ledger, and a grouped sidebar of every destination; below 1,024px
  a full-screen menu replaces the sidebar. Surfaces are the kit's squircle
  widgets on its page colours, data uses the iOS system palette (green
  succeeded, red failed, yellow the latest ledger, purple Soroban), type is the
  system stack with Geist where there is no SF, and numbers that change roll.
  The kit's secondary and tertiary text tones are a step stronger so small
  labels meet AA. The integration is documented in `docs/DESIGN-SYSTEM.md`.

- Phones get first-class support. Info tooltips open on a tap and close on a
  tap elsewhere; Radix ignored taps, so explanations were unreachable on touch.
  The overview's ledger chart scrubs on touch (tap or drag to inspect a ledger,
  then open it from its number) instead of navigating from 4px bars. The search
  palette opens at the top, clear of the on-screen keyboard; account labels and
  domains wrap instead of clipping; pool chart axes use compact numbers so large
  values fit. The browser bar follows the chosen light or dark theme, and the
  explorer can be added to the home screen with a web app manifest and Apple
  touch icon (`node scripts/generate-app-icons.mjs` renders the icons from
  `src/app/icon.svg`). A phone spec checks key routes at 320 and 390px for
  sideways scrolling and the WCAG 2.5.8 target-size rule.

- Address and asset labels come only from the
  [StellarChain Directory](https://github.com/stellarchain/io.stellarchain.directory),
  read through a new `/api/directory` relay. It downloads the address and asset
  lists only when the manifest's digests change, accepts them only when size,
  SHA-256, record count and schema all match, keeps them ten minutes and serves
  the last good copy, marked stale, during an outage. Labels name addresses
  wherever they appear (a personal label still wins), account, contract and
  issued-asset headers, and the rich list with its Labelled filter and search.
  Verified labels carry a check mark, unverified ones say so, and hover explains
  the basis. Global search and the search page find accounts and contracts by
  label. Orion's account labels and categories are no longer shown, and the
  footer links the directory's source notices.

- Market pair pages are redesigned around the price. A headline last price
  and 24h change (with a labelled USD reference for XLM-quoted pairs, from the
  Orion CEX quote) sit over a band of 24h range, base and quote volume, trades
  and VWAP. The daily chart and the order book share a row of matching cards:
  one header row of chart controls, an overlaid OHLC legend, shared-precision
  axis labels and volume in its own pane. A wick reaching past three typical
  daily ranges is clipped, so one outlier trade no longer flattens the candles;
  the chart says so and hover keeps the exact high and low. The order book
  shows price, base amount and quote total over cumulative depth bars, a mid
  and spread row, and ±2% depth from the same 50-level snapshot. Recent trades
  lead with the time (opening the operation), colour each price by its exact
  tick and add totals and venues; the base asset's other markets fill their
  card beside an inline filter. Market details keep identities, source,
  observation and window visible, with exact daily rows behind a disclosure.
  Below 1024px one control switches between chart, book, trades and markets.

- Price charts are drawn by the explorer's own canvas renderer; TradingView
  Lightweight Charts and its shipped licence files are removed, so XLM pages
  load about 150 KiB less script. Market pair and XLM CEX charts share it:
  candles or an area of closes, volume in its own pane when the source reports
  per-candle volume, a price scale that ignores outlier wicks, date and time
  labels, a last-price tag, a crosshair with price and time tags, drag, scroll
  and pinch to pan and zoom, and arrow keys to step through buckets. A selected
  bucket without trades reads "No trades" instead of the latest values.
- The 7D pair range reads genuine 5-minute candles: 2,016 buckets in eleven
  200-bucket pages, refreshed as each bucket completes, with one re-read when
  Orion returns a window empty and incomplete. Longer ranges stay daily. The
  XLM CEX chart adds a 5m interval, the default for 1D and 7D. Orion's
  5-minute series holds price samples one to five minutes apart, so its
  candles group samples into aligned UTC buckets, are labelled as sampled and
  draw no volume.

- One list layout across every directory, record feed, history view and detail
  tab. A tab row sits above the content it switches: tabs on the left; an inline
  search field, period or scope, filters and the ⋯ page menu on
  the right at the 32px control height. Cards hold data and open with a compact
  status bar for counts, quick-filter chips, sort and columns. Search is never
  inside a card or a popover, and page actions no longer occupy a stranded row
  under the breadcrumb. Contracts, Pools, Accounts, trade venues and metric
  categories switch with section tabs; Save view lives in the ⋯ menu and reports
  when the URL is saved; the column chooser no longer reuses the filter icon.
  Pool, metric-directory, operation, recent-account and trade searches persist
  in the URL, and transaction records gain search and a tab-row filter. Account,
  ledger, operation, record and analytics loading reserve their page layout
  instead of a blank spinner. Unreachable legacy activity and metric-detail
  views were removed.

- Removed unused standalone dashboard, chart and statistic components and their
  adapters; retained their design attribution and the active shadcn foundation.
- Transaction families and transaction operation types are separate Analytics
  sections with independent navigation, titles, directory previews and deep links.
  Existing taxonomy URLs keep selecting the appropriate section.
- Design consistency pass across every route. Entity titles, KPI figures,
  chart heights, card surfaces, empty, loading and error states, button sizes
  per role, badge semantics, table numeric alignment and spacing now follow
  one set of rules (`src/lib/ui-classes.ts`, `docs/LAYOUT-SYSTEM.md`).
  Arbitrary font sizes, hand-rolled card surfaces, duplicate back links and
  "Retry"/"Retry loading" label variants are gone. Header navigation uses the
  32px control role; the rate-limit notice renders inside the page container.
- Historical price readers exhaust available continuation instead of silently
  stopping at 12 pages or 5,000 total candles. Caller cohorts follow the selected
  Analytics dates/All range, with display pagination and backfill warnings.
- Matching issuer creation records bound market/DEX reference history to avoid
  impossible pre-issuer candles. Partial source coverage and historical gaps
  remain explicit; current Orion limitations are recorded separately.

- The shared toolbar aligns network, search and appearance controls; search
  restores keyboard focus, mobile navigation shows the current destination and
  redundant network labels are removed from detail pages.
- Market summaries use responsive metric grids and aligned compact panels. Live
  observation, book, related-market and trade reads share pause/visibility rules;
  inspected rows stay stable and daily charts advance at the completed UTC day.
  Exact quantities and identities remain accessible in a coherent details surface.
- Symbol-only asset URLs lead to the existing paginated issuer search. Scrolling
  JSON and overflowing tables support keyboard access; sparse account Payments
  uses one clear state with an explicit older-history path. Claimable balances
  use the full detail width when no related records need a sidebar.
- Account charts stay within Activity. Fee-band labels and hourly analytics are
  readable on narrow screens, with keyboard-visible selection and nonzero tiny values.
- Healthy lists omit end-of-list narration and duplicate source/status footers;
  meaningful empty, partial, unavailable and recovery states remain local.

- Pair pages use venue-free `/markets/{base}/{quote}` URLs and a compact market
  terminal with OHLC candles, volume bars, order book, related markets and trades.
  Old Stellar DEX links redirect with query preferences preserved; mobile panels
  remain selectable and all market data stays read-only through Orion.
- Asset Markets uses separate pair and pool views, compact asset identities,
  loaded-activity summaries, URL-based search and sorting, and accessible source
  details. Market charts retain missing observations as gaps and expose exact
  daily values alongside their rounded visual summaries.
- Native XLM icons use the official Stellar symbol as a sharp local vector with
  a contrasting circular background, replacing the 32-pixel header image.
- Entity pages load only their selected workspace. Chart rendering is separate
  from common UI helpers; transaction previews and secondary ledger tabs load
  on demand with accessible loading states. Workspace navigation prefetches on
  hover or keyboard focus rather than downloading unrelated views on first paint.
- Default Node and lifter regressions use a versioned, hash-pinned fixture set
  rather than ignored research directories. CI runs both locked Rust suites.
- Next.js and its ESLint configuration use 16.4.6; React and React DOM use 19.3.1.
- CI runs the locked Soroban auditor regression suite on the tested Rust toolchain.
- Account balances, dated account value history, rich-list and liquidity estimates
  use Orion CEX XLM/USD. Issued assets retain issuer-specific DEX conversion into
  XLM; USDC is not assumed to equal USD, and missing prices remain unavailable.

### Fixed

- Live-worker spawn reliability and TTFB phase diagnostics: `public/_headers` now
  serves `/stellar-live-worker.js` with `Cache-Control: public, max-age=3600,
  stale-while-revalidate=86400` (was default `max-age=0, must-revalidate` forcing a
  network revalidation on every new SharedWorker spawn inside the 5s handshake
  budget; `?v=` version bump still invalidates cache). `worker_error` fallback
  reports carry bounded numeric `error_line` (`lineno` 0 = script-load failure vs
  line in `public/stellar-live-worker.js`), and hard LCP vitals add `req_start_ms`
  (`requestStart`) and `resp_wait_ms` (`responseStart - requestStart`) beside
  `ttfb_ms` to separate pre-request client/connection time from post-request
  response wait.
  `worker_error` fallback reasons are also split into backward-compatible
  `worker_init_failed`/`worker_script_error`/`worker_message_error` sub-reasons
  (keeping legacy `worker_error` accepted for older bundles) to pinpoint the
  remaining non-handshake failure source.

- Frontend performance, layout stability and browser diagnostics:
  `StellarProvider` and `useStellarNetwork` memoize context values and isolate
  search UI state (`useStellarUi`) from live ledger batches so global search
  triggers/dialogs and static consumers no longer re-render on every feed tick;
  `NetworkNotice` renders as a fixed overlay above the mobile tab bar instead of
  an in-flow banner, eliminating layout shifts when connection status flips;
  `WatchlistPage` starts with a deterministic mount time set on the first
  animation frame instead of `Date.now()` during SSR; non-`unsupported` live
  stream worker/handshake fallbacks retry the shared worker once every 2 minutes
  (when visible/online, timer cleaned up on unmount) instead of latching to HTTP
  polling until reload, while `SharedWorker`-less browsers (iOS Safari) stay on
  intentional polling. Browser telemetry now reports template route labels
  (`/transactions/[id]` etc. via `pageBucket`), bounded multi-frame error frame
  lists (`path:line:col`, <=3 frames, <=384 chars) and DOMException `error_type`s,
  LCP `ttfb_ms` on hard navigations, and `live_feed` `reason`, with transport
  batches reduced to 6 reports to stay under the 8 KiB relay limit. Typed browser
  Issues in tail now carry `stacktrace` built from those frames.

- Prevent Explorer hangs and layout-less 404 500s: bound Orion SSE handshake
  fetches (`ORION_UPSTREAM_SSE_HANDSHAKE_TIMEOUT_MS`, 15s, cleared once headers
  arrive) and race JSON body `reader.read()` against the abort signal of the
  upstream deadline (`ORION_UPSTREAM_JSON_TIMEOUT_MS`, 20s) so abort cancels the
  reader, settles immediately and never accepts partial bytes, so stalled upstreams return a clean 502
  `timeout` notice instead of hanging the Worker. Render `NotFoundBoard` inside
  `StellarProvider` + `TooltipProvider` only when no surrounding `StellarProvider`
  exists, fixing 500s when Next 16 renders its layout-less `/_not-found` tree for
  unknown-action POSTs (previously `Explorer pages require StellarProvider` on
  `NotFoundBoard`'s widgets).

- Show 30-day pool yield when Orion supplies complete daily historical USD
  prices. Keep recent trades visible with a separate archive coverage notice
  and retry when the oldest-trade lookup fails.
- Describe empty account history as an empty window. Check that Watchlist
  releases the visibility listeners it registered when leaving the page.
- Remove Stats.co page tracking and its CSP exceptions because the script
  reads full URLs and observes browser-only navigation. Keep first-party
  error and performance reporting.
- A transaction's Action cell no longer says it decoded the first operation
  when operation details are unavailable.
- Fluent icons keep the display their classes give them after hydration.
  Fluent's own stylesheet set `display: inline` outside every layer, which
  overrode preflight and utilities such as `hidden`.
- The overview's transaction list waits for its first page instead of saying
  "No transactions returned" before any were read, and the Rich list's live
  board says whether it is still reading, unavailable or really empty.
- Alert rule changes made on the site itself were refused as cross-site on the
  Cloudflare deployment, where the server sees a different address from the
  one the browser used. The origin check now follows the browser's
  `Sec-Fetch-Site` verdict, then the `Origin` against the host it addressed.
- Soroban calls name their contract and function again on transaction,
  operation and account pages. Orion labels the host function
  `HostFunctionTypeHostFunctionTypeInvokeContract`; the decoder accepted only
  `invoke_contract`, so calls showed "The ledger" as their target.
- Relayed Orion JSON is served as `application/json`, which the edge
  compresses. Orion's `application/hal+json` label left it uncompressed: a
  1.3 MB transaction snapshot on the home page. Problem documents keep their type.
- A figure that could not be read shows as unavailable instead of zero, none
  or off: issuer and label counts on Search, a contract's storage entries and
  storage class split, its exposed functions when the source lists none, the
  account flags, thresholds, signers, reserve and sponsorship fields Orion did
  not send, a memo without `memo_type`, alert rules, channels and deliveries
  after a failed read, and operation type counts without a complete period.
- Balance changes that a transaction's effects cannot net, such as trades and
  pool deposits or withdrawals, are reported as not derived instead of "No
  account or trustline balance changed".
- Issued assets are named with their issuer where a code alone was shown: the
  converter's units, the summary column of operation CSV exports
  (`CODE:ISSUER`), record previews and the Directory's risk list.
- Exact XLM amounts are no longer rounded through a float: 2.9999999 XLM
  showed as 3.
- Account value says when per-asset quotes are partial or stale, and the value
  chart no longer shows a second total that disagreed with the Value widget.
- Directory warnings also come from the Directory's structured `risk_flags`,
  not only from risk words in labels.
- An account Orion cannot find is no longer called "never funded" or "no
  longer exists" on the strength of one unvalidated history read. An account
  creation count is called complete only when its coverage has no gap and
  reaches the observed ledger; otherwise it names the ledgers not covered.
- Asset prices and their 1-day and N-day changes end on the latest completed
  UTC day, the same day for every row, and the table names that day. An open
  day is used only when no completed day exists, and is marked provisional.
  Prices for 7 and 30 days bridged through XLM say so instead of reading as
  observed asset/USDC.
- Comparisons use complete periods matched by date: contract period pills,
  the highest and lowest month, the measured failed-share peak (no longer a
  fixed 10% floor) and the largest operation family by exact count. XLM
  concentration keeps one slot per month, so a month without a measurement is a
  gap, and an open month is provisional.
- An incomplete 7-day market window says it is incomplete instead of
  reporting days without trades, and is read again after a minute.
- "N can claim" counts only claimants whose window is open at the observed
  time, and names closed, later and unverified windows.
- Search counts every matching label and says how many it lists. Holder shares
  say they are shares of the loaded holders at every width. A market's
  figures name the venue they come from and the venues they leave out. A stale
  XLM/USD reference is labelled stale where it is used. Contract events give
  the retained count and ledger range rather than a total that was not read.
  Validators show the registry's date and say when a network has no registry.
  Fee statistics kept from an earlier read show when they were read.
- Transactions, Operations, Ledgers, Rich list, Assets, Contracts, Liquidity
  pools, Claimable balances and Search show their heading and orientation in
  the prerendered page instead of after their scripts run.
- Mainnet’s newest ledger and transaction requests share a bounded retry for
  brief upstream failures. The relay respects Orion’s retry hints and keeps
  admitted large transaction snapshots in its existing short cache window.
- The live feed preserves the SharedWorker handshake while the tab is hidden
  and avoids repeating a successful snapshot when fallback polling starts.
- The initial page can retry a failed first-party Next.js script once so a
  transient asset failure need not prevent hydration.
- Mainnet browser telemetry distinguishes Orion responses from relay transport,
  deadline, and response-validation failures. Script request failures are
  counted separately from chunk errors reported by the app after retries.

- Give the browser enough time to receive Orion reads that succeed within the
  relay's deadline. Explicit cancellation still stops pending reads.
- Initialize sandbox history from an exact retained checkpoint so an unavailable
  ascending archive query can no longer block all Testnet and Futurenet reads.
- Serve fresh verified cache entries during Orion rate limits, suspend passive
  browser reads while offline, and resume eligible queries on reconnect.
- Let live ledger and transaction subscriptions start independently of fee data.
  A malformed Overview statistics category now leaves healthy categories usable.
- Keep warm Directory refreshes running after the Worker serves its snapshot.
- Wait for the browser watchlist to load before enabling the issued-asset
  watch button, so a page opened in a new tab preserves the clicked action.
- Keep the live switch steady while the first ledger number loads. Load the
  search dialog and rate-limit controls on demand to reduce initial ledger
  page JavaScript.
- Keep one net-flow panel visible when switching between an account and a
  traced account.
- Keep account section controls above the quick navigation bar on short
  two-column layouts.
- Keep the inspected order-book row in place when a pending update makes the
  Latest button available.
- Explain older account history gaps and offer copyable Orion request details.
- The Analytics date range picker shows all nine presets. 1Y to 10Y and All
  history sat in rows hidden inside a one-line track, reachable only by
  scrolling it with nothing to say they were there; a segmented control laid
  out as a grid now grows to show every row.
- Give overlapping market asset icons opaque backgrounds in light and dark mode.
- Keep live records available through short stream retries and deliberate tab
  suspension. Recover stalled streams through bounded snapshot reads.
- Redirect legacy record, directory, asset, chart and resource URLs to their
  current locations. Historical resource pages explain what moved and which
  tools were retired.
- Match the Cloudflare Analytics module and its preload so the browser fetches
  the beacon once.
- Reject malformed live ledger and transaction snapshots before caching them.
  The overview can retry without displaying an internal JavaScript error.
- Restricted provider reads now reject redirects consistently in Node and
  Cloudflare Workers, including for live Orion streams.
- Hide routine archive notes on covered views. The Accounts table shows a short
  partial ranking label beside its existing counts.
- Sandbox ledger reads require matching selected-network RPC evidence. The
  shared live worker corroborates sandbox ledger notifications through the same
  relay before displaying them. Source conflicts and missing witnesses have
  distinct error messages.
- Developer tools keep local evidence verification, XDR decoding, and address
  conversion available during sandbox history outages. Payment and transaction
  exports share stable receipt IDs and identify each included attachment.
- Watch replay labels Orion’s reported changes and gaps without asserting full
  coverage or order within a ledger. The Orion handoff records the provider fixes.
- Record metadata and share cards reject malformed identities. Pool and
  claimable-balance aliases load the correct record at the original URL.
- Ledger leader and close-time evidence now follows the embedded ledger
  sequence. Classic path payment summaries and exports share checked amounts.
- Asset holder pages verify issuer and continuation scope before display or caching.
- Account Payments and Flow reject out-of-order or repeated continuation records.
- Stale Directory snapshots remain visible and can be refreshed.
- Record share cards load fewer server dependencies for identifier checks.
- Contract Code, Compare and Storage can recover a corrected artifact or
  lifetime immediately when the explorer rejects an outdated hash.
- Network copies the exact reported passphrase and identifies known networks
  only when the passphrase matches the Stellar SDK value exactly.
- Claimable views and Watch reject contradictory open observations. Retry can
  fetch a corrected balance immediately, and Watch retains its prior baseline.
- Liquidity pool detail and listings verify that the reported reserve pair
  belongs to the pool before displaying reserves or estimating liquidity.
- Historical Effects verifies embedded pool reserves while keeping the pool
  link, recorded movements and source JSON available.
- Classic pool reads enforce the ledger amount range for reserves and LP
  shares. An invalid observation leaves the same request retryable.
- Operation inspectors verify the parent before displaying its fee and ledger.
  Retry can recover a corrected parent without waiting for the normal cache.
- Watchlist digest checks stay paused after a rate limit, including when
  another tab adds a watch. Resume uses the updated queue.
- Ledger Records and History reject contradictory rows and continuation links.
  Retry keeps accepted rows available for browsing and CSV export.
- Retained SDK assessments publish fresh verified artifacts and protect
  previous assessment and faithful replay evidence during failed reruns.
- Claimable Records and Account Claims keep their exact claimant or asset
  scope through paging and preserve raw conditions in admitted records.
- Search, Account Issued and All Assets verify issued identity and paging
  scope. Established's reviewed selection verifies each exact lookup.
- Orion and Directory reject malformed UTF-8 in provider JSON. Directory
  keeps serving the last verified snapshot if a refresh fails validation.
- Asset Markets and Contract Directory preserve column choices from other
  tabs and viewport sizes and keep Reset available for saved choices.
- Top Contracts rechecks retained source and WASM before counting successful
  builds in its final receipt.
- Market details shows the same observation time and ledger as the venue
  selected for the terminal's headline price.
- Invalid Retry-After values use the existing recovery delay. Valid long
  waits still coordinate browser and relay recovery.
- Transaction valuation shares admitted operation evidence with detail and
  Records and checks scoped operations before displaying transfers.
- Directory uses exact verification values and displays unfamiliar source
  names as published.
- Transaction History uses the same ledger query scope as Search and its
  breadcrumbs. Invalid ledger values open global History.

- Transaction History and Active Accounts reject contradictory transaction
  identities and ledger numbers. Retry keeps the accepted rows and paging.
- Ledgers and Claimable Balances open Overview when a shared search is blank.
- Operation values distinguish empty and whitespace Soroban text from
  undecodable bytes. Disputed operation outcomes withhold derived muxed
  destinations while retaining the recorded changes in Raw JSON.
- The V8 core comparison verifies both WASM buffers against its fixture
  receipt before instantiation.
- All pools keeps verified rows and paging available when an idle refresh
  returns a malformed row or repeats a pool ID under another cursor.
- Trade amount tooltips preserve keyboard focus when resizing exposes the
  desktop panel before its JavaScript update.
- Manage Data names and values show as exact literals. Empty and null
  values retain their recorded JSON representation.
- Faithful replay checks the original and rebuilt WASM against their build
  receipts and rechecks staged fixture files before publication.
- Watchlist uses the saved directory's asset records for its logos. A visible
  logo stays in place while membership changes or the directory loads, and
  the widget leaves rate-limit recovery to the shared Retry.
- Compact market panel controls stay in place when live quotes and venue
  labels arrive, so a tap or click finishes on the selected control.
- Numeric, Randomized and SDK example host comparisons verify their archived
  WASM inputs before running cases or updating their reports.
- Contract summaries reject conflicting identities and leave malformed view
  evidence retryable. Inline previews keep their directory facts until a
  valid summary arrives.
- A touch-selected ledger stays in the chart readout so the reader can open it.
- Historical SDK replay verifies every selected archived WASM pair before
  running cases or rewriting reports.
- Transaction detail, previews and the relay reject impossible ledger numbers
  and ledger numbers that conflict with a recognized transaction paging token.
- Explore shortcuts each take one Tab stop, with visible focus and intent prefetch.
- Native map and struct comparisons verify the archived original and rebuilt
  WASM before running scenarios or writing reports.
- Asset Overview keeps the rendered board in place during startup so its
  market link remains reachable by pointer and keyboard.
- Explore shortcuts wait for hover or keyboard focus before prefetching their
  destinations, keeping those routes out of the initial Overview download.
- Native metadata scenarios verify all three archived WASM pairs against the
  saved build receipt before host execution.
- Markets keeps the last valid order book when an incoming price conflicts with
  its exact ratio or a side exceeds the requested number of levels.
- Native authorization and getter comparisons verify each archived WASM pair
  against its build receipt before running host scenarios.
- Operations rejects duplicate or contradictory pages before counting or exporting
  them and keeps older records and Retry in place during a live refresh.
- The native named-error comparison verifies both archived WASM inputs before
  publishing its host report.
- Account Transactions keeps new rows pending while checking Activity for spam
  and retains checked rows during live updates.
- The SDK getter plan derives storage keys from the source verified by its
  archived build receipt.
- Transaction Records rejects contradictory outcomes, foreign parent IDs and
  out-of-range ledgers before displaying or caching the affected page.
- Account Activity shows one Retry per failed read and preserves keyboard focus
  through recovery.
- Frozen SDK comparisons verify the original WASM in both archives before
  publishing a comparison.
- Account Activity checks continuation links against the requested account and
  date, keeps dated rows within the ledger snapshot, and filters by UTC.
- Account statements reject paging tokens that identify a different operation
  and retain the verified export prefix.
- Top Contracts verifies archived originals before publishing final results, and
  downstream reports reject explicit original-input failures.
- Account Activity checks known operation participants before it adds rows,
  updates Last activity, or refreshes from a live announcement.
- Account Transactions keeps unchecked rows pending during Activity failures
  and retries the failed read from the same cursor.
- Operations statements keep the verified prefix when an unrelated record
  arrives and leave contradictory transaction outcomes blank.
- Top Contracts counts only valid WASM emitted by the current build, including
  when replaying into an existing report directory.
- Account statements check joined memo and outcome evidence against the
  operation's transaction hash. Payment CSVs include only Soroban movements
  attributable to the selected account.
- Account Flow shows reported archive gaps alongside available movements
  and includes the same coverage in downloaded evidence.
- Transaction Records verifies joined operation positions and keeps older
  pages strictly below the requested cursor before showing or caching them.
- The decompiler release check rejects an active engine with imports the
  browser worker cannot supply.
- Account Flow and payment statements use the shared classic payment roles.
  A rejected statement retains its verified rows and reports partial coverage.
- Account payment continuations verify supplied links against the requested
  collection and the last admitted row.
- The top-100 contract check compiles the source pinned by each worker result
  and leaves a changed or missing source uncompiled.
- Short phone screens keep Account section controls accessible, and focused
  controls scroll clear of the fixed mobile bar.
- Transaction Records holds loaded pages while browsing a snapshot and
  follows fresh records again after Show latest.
- Account Payments verifies classic payment membership before displaying
  rows and calculating summaries.
- An incomplete offline roundtrip keeps the previous receipt and artifacts
  together when a reported file has no replacement.
- Account Payments filters and groups records by their recorded UTC day.
- Transaction Effects counts balance changes only from verified transaction
  members and keeps rejected pages retryable.
- Ledger Operations shows and exports only rows admitted to the selected
  ledger.
- The offline roundtrip runner verifies its complete staged evidence before
  publishing and protects retained Orion records during replay.
- Ledger transactions and fee totals share verified ledger membership and
  continuation checks.
- Contract Activity and Overview reject contradictory invocation positions
  and keep rejected pages retryable.
- Account All-history views begin on the earliest verified UTC day.
- Analytical history leaves repeated UTC day buckets unvalued while keeping
  the verified neighboring observations.
- Offline contract roundtrip counts require unchanged source and valid WASM.
- Transaction previews and detail verify operation membership using the
  parent record, and rejected operations remain retryable.
- Contract cohorts leave conflicting return histories as gaps and retain
  independently measured values.
- Established Assets retries a rejected continuation from the current source.
- Holder concentration and running share follow exact loaded balance order.
- Faithful replay rejects output aliases that overlap its retained corpus.
- Contract daily and cohort views leave malformed counts as gaps while
  keeping valid resource medians and exact fee strings.
- Transaction USD tooltips can use the second completed DEX bucket across
  UTC midnight.
- Established Assets keeps its loaded pages with the verified ranking snapshot.
- A failed faithful replay keeps the previous verified artifacts and receipt.
  Replays sharing a Cargo target cannot replace each other's build output.
- Network charts withhold conflicting capacity and fee metrics while retaining
  compatible values. Fee Market distinguishes a rolling median below the
  latest ledger base fee.
- Transaction USD tooltips use completed DEX buckets for the exact issuer and
  period. A rejected quote stays retryable.
- Contract Compare withholds a stale artifact when the active WASM hash changes.
  Retry requests fresh bytes for the affected artifact.
- The lifter fixture generator checks the staged batch before replacing output
  and its receipt. A caught publication failure restores the previous files.

- Network fee and capacity charts keep the read's original UTC cutoff across
  cache hits. Conflicting complete days become gaps, and provisional
  observations cannot replace completed values.
- Account Flow downloads retain the payment window's original observation time
  when the browser reuses its cached head.
- Claimable Balances updates at the exact eligibility boundary, including when
  chain updates are paused or a hidden tab returns.
- Contract Storage refreshes the lifetime of the deployed WASM and retains the
  last verified observation if a refresh fails.
- Frozen SDK comparisons check saved source and rebuilt WASM against the
  producer's receipt before replacing the report.

- Daily Asset Transfers verifies the issuer and UTC window before caching the
  response. It labels explicit archive gaps while keeping verified days.
- Claimable Balances Overview uses the first time that all eligible recipients
  stop being able to claim. A handoff between recipients keeps the balance open.
- Contract Overview and Insights exclude duplicate or out-of-window days from
  call and fee charts and keep verified periods from other chunks.
- Network's daily capacity and fee charts keep the latest completed UTC day
  when a response marks today's or a future day complete.
- SDK getter comparisons require distinct full program hashes and use the
  reviewed setter cases only for the exact archived program.

- Holder Distribution checks the largest-holder share against the highest
  occupied balance range before displaying it.
- Contract Insights keeps its last daily chart during a rate limit and
  refreshes each yearly chunk when the user retries.
- Pool Activity rejects malformed rows and direct reserve changes for
  another pool. A failed continuation keeps the previously verified rows.
- A failed fixture publication restores the previous pinned decompiler corpus.

- Native XLM previews preserve the exact supply from a verified ledger.
  The card keeps its other facts when the returned ledger has no usable supply.
- Pausing the Assets Watchlist keeps its active read and waits to start the
  next batch until updates resume.
- Holder Distribution checks counts and atomic balances against the reported
  ranges. Partial observations remain visible with explicit coverage.
- The SDK regression runner verifies the entire batch before publishing its
  artifacts and receipt.

- Transaction previews use the checked ledger number when the optional
  Horizon link is missing and preserve the requested fee-bump link.
- Claimable Balances Overview rejects replayed pages and keeps the last
  verified sample available for retry.
- Live Contract Calls retain loaded rows and keyboard focus when a new head
  overlaps the current window.
- Research decompiler workers verify the engine and contract bytes before
  recording a result.

- Both saved-contract views stop queued reads when you leave, verify the
  requested contract address, and use the shared rate-limit retry.
- Ledger previews verify the close and hash using one ledger request.
- A failed decompiler publication restores the previous release after caught
  write errors.

- Invalid pool-detail replies leave the exact route available for immediate
  retry. Pool previews show only verified reserve and metadata fields.
- Unsupported Operations filters leave Overview selected. Explicit Records
  links with an unknown family show All operations.
- Explicit history gaps mark contract activity and caller cohorts as partial
  while preserving observed counts and returns.
- Account and issuer history ignore incomplete origin evidence when choosing
  a starting date, keeping earlier Account, asset and Market history in range.

- Transfer and market pagination reject a repeated earlier cursor without
  replacing loaded rows. Retry requests the same page again.
- Returning to a list can load older records after its previous request was
  canceled by a scope change.
- A confirmed missing liquidity pool clears the last reserve snapshot and its
  scoped chart and activity. A transient failure keeps the verified data.
- Operation previews check the requested operation and distinguish its
  reported status from the result reconciled on the detail page.

- Asset transfer continuations verify the requested asset and last returned
  cursor. Rejected pages leave the loaded rows available for retry.
- Payments and Effects leave rejected pages out of the relay cache.
- Market history stops starting pages while paused and catches up after a
  completed UTC interval. A remounted chart starts a fresh read if cleanup
  canceled its previous one. Pool and asset price charts verify source evidence.
- Operation detail withholds disputed parent and outcome claims while keeping
  the source record available.
- The decompiler artifact check verifies the shipped license and notice bytes.

- All pools preserves an already loaded window when Orion returns a different
  head. Latest adopts the new window and clears the prior continuation.
- Rejected asset transfers and CEX candle pages leave the relay available for
  a healthy retry. Daily market fallback quotes verify their reported window.
- Reopening a transaction value tooltip retries rejected historical prices.
- Watch retains verified contract archive status and expiry through an
  explicit gap in instance observations.
- The PR metadata check verifies the head and base around file pagination.

- Scoped market and pool trade pages stay retryable after the explorer rejects
  them. Pool trade history accepts Orion's execution position order within an
  operation and keeps exact cursors for source rows it cannot verify.
- Rejected CEX quotes and wrong-issuer details leave the relay cache available
  for a healthy retry while verified results retain their existing lifetimes.
- Transaction detail checks the reported result against decoded transaction
  XDR, including fee-bump inner outcomes and hashes.
- Asset transfers surface archive gaps from every loaded page and keep exact
  amounts available alongside the coverage notice.
- A partial Major pairs refresh retains previously verified pool rows and
  hands rate limits to the shared Retry control.
- App icon generation validates all destinations and completes all captures
  before replacing files.

- Market and pool trades reconcile asset and venue evidence. Market history
  keeps exact cursor order even when executions share a timestamp.
- Effects and trade history show explicit archive gaps from loaded continuations.
  A partial effects archive no longer supplies transaction balance totals.
  Rejected scoped effect pages leave Retry available immediately.
- Claimable balance details, previews, and Watch verify the requested balance
  and preserve the exact facts the response supports.
- Compact trade tooltips close when their panel hides, preventing the WebKit
  resize feedback from a hidden trade amount.
- SDK roundtrip stages new evidence and preserves the previous report and
  artifacts if a rebuild or publication fails.

- Account details verify the requested owner before showing balances or starting
  history reads. Muxed links read the underlying ledger account.
- Fallback account quotes pause after a rate limit and resume missing quotes on
  the shared Retry action. Rejected quote samples stay eligible for an
  immediate read after cooldown.
- Sorting or filtering a holder list retires pending automatic paging callbacks.
- Market and pool trades verify the operation link against the trade ID and
  cursor before showing an execution.
- Contract rankings reconcile reported outcomes and expose explicit coverage gaps.
- SDK rebuild tools pass the exact verified fixture bytes to the native lifter.

- Rich List supply and ranked balances use the same ledger. Loaded pages stay
  together while paging, and partial account coverage is visible.
- Pool trade history rejects out-of-order or overlapping cursors and withholds
  executions whose IDs disagree with their cursors.
- SDK roundtrip reports distinguish the pinned rebuild version from fixture
  provenance.

- Ledger and operation detail validate exact records and recover from rejected
  responses. Verified partial replies remain available to narrow readers.
- Unsupported Analytics and Account URLs keep the intended default workspace
  and breadcrumb labels.
- Automatic validator repair waits for the shared Retry action after a rate limit.
- SDK replay verifies its case inventory and pinned build evidence before publishing results.

- The saved asset directory checks the exact issuer, stops queued reads when
  leaving, and supports the shared retry after a rate limit.
- Account valuation rejects fallback quotes outside the requested pair and UTC window.
- The compact Market Terminal polls only the visible live panel.
- Foreign or incomplete transaction replies cannot occupy the relay's immutable cache.
- Default fixture verification covers the checked-in Stellar example provenance.

- Watch asks for one review of older values whose source evidence is uncertain.
  Verified balance and supply changes remain available during that review.
- Validator leader history fills missing headers when a late live ledger supplies them.
- Account Origin and issuer-history cutoffs use exact recorded operation times.
- SDK assessment reads and verifies the checked-in contract fixtures from a clean checkout.

- Watch keeps earlier observations when Orion omits values, while letting
  readers acknowledge verified changes from the same response.
- A sparse live ledger replay preserves the last observed capacity and header.
- Account Origin checks exact sequence values and only shows a match when
  both ledger numbers agree.
- The SDK comparison tools reject incomplete or mismatched frozen corpora.

- Watch saves full pool-share IDs and offers a separate review action for
  verified legacy baselines that need a new comparison point.
- An exact asset result remains available to logos and detail when it
  lacks the fields Watch needs.
- Asset holder rows reject contradictory account, contract and asset
  identities while preserving valid legacy records.
- Statements keep returned rows and report partial coverage when the
  provider reports truncation or missing ledger ranges.
- Account Origin checks the creation operation identifiers before showing
  a ledger and keeps funding amounts exact.

- Asset detail, hover previews, Watch and logos verify the exact issuer in
  shared lookups. An unavailable asset collection keeps the Watch baseline.
- Account Watch retains reviewed balances when trustlines reorder and
  preserves the current baseline when balance evidence is unreadable.
- Asset logo reads share the background queue, cancel unused queued work,
  and can recover after a transient error or unverified response.
- Market breadcrumbs, page metadata and share images use the same pair
  admission as the market routes.
- Scoped streams use a delivered record to establish a healthy cadence.
- Holder concentration checks the reported percentages against the
  exact balances and denominator from the same ledger.
- Soroban execution links use the same verified operation positions as
  the transaction's Operations section.

- Pausing and resuming the network feed keeps the latest confirmed ledger
  and transaction window even when the refreshed snapshot is older.
- Asset and pool price history pauses before requesting another page while
  hidden or paused and stops paging after leaving the view.
- Pool valuations require two verified, distinct reserve assets. Incomplete
  pool rows remain readable without a derived valuation.
- Native asset aliases keep their existing links and saved views while
  sharing the canonical XLM page metadata and share card.
- Clearing filters on a legacy contract Calls link keeps Calls selected.
- Transaction preconditions and claim predicates use accessible, copyable
  exact JSON.
- Transaction operation rows display an XDR result only when the source
  records establish its position and compatible action.
- The build checks the retained decompiler engines against their published
  content-addressed filenames.

- Scoped event streams restore their normal fallback cadence after a real
  record arrives on a reconnected stream.
- A failed payment record leaves a payment statement partial and preserves
  the verified rows already collected.
- Directory refreshes cancel the remaining download when a required
  collection fails.
- Operation action cards and Account Activity use neutral wording when the
  result is unavailable. Classic amount summaries retain exact valid values
  and keep malformed amounts in the source view.
- Cached continuation pages count toward the automatic paging limit even
  when the loading state settles between renders.
- The account statement waits through long rate-limit intervals and can be
  cancelled before the next read.
- Related Markets offers Latest when the issuer or link target of a held
  quote changes. Account widget links retain the same preferences as tabs.
- Analytics validates selected UTC interval boundaries and uses the UTC
  calendar dates of equivalent time-zone encodings.
- Watch digests verify the identity of account, issued asset, contract and
  claimable-balance responses before recording changes.
- Finalized live lists keep focus and their paging limit when the refreshed
  head still belongs to the same window.
- Compact effect links retain the Raw JSON tab when the ID is normalized.
- Invalid Classic amounts and malformed Soroban movement entries leave their
  source records readable and stay out of derived transfer summaries.
- Directory unavailability returns an authored message and keeps any last
  verified snapshot usable.
- Network and contract charts skip impossible UTC dates. Account statements
  reject dates that would otherwise roll into the next month.
- Asset issuer search keeps the request and collection selection in sync.
- Changes to stream polling cadence avoid duplicate data reads. Long retry
  delays keep the original deadline.
- The Orion relay honors rate-limit headers even when an error body stalls.
- Soroban invocation summaries require a typed contract address and function
  symbol. Raw recorded parameters remain available.
- Fixture verification detects unpinned decompiler inputs. Capture checks
  every research input before rewriting the frozen corpus.
- Live Account Activity preserves inspected rows while Orion catches up and
  refreshes related summaries when announced operations arrive in the read.
- Finalized live histories keep records that roll off the latest page when
  those records connect to the inspected continuation.
- Live network views retain richer and late evidence within their current
  ledger and transaction windows.
- Recent Trades offers **Latest** when a held trade gains new visible details.
  Liquidity Pools uses the same recovered quote for its reference and estimates.
- Clearing a legacy operation-family filter keeps the Records view open.
- Watchlist pool reserve comparisons preserve issuer identity and require the
  requested pool's verified reserve data. Unreadable evidence stays unknown.
- Contract rankings, summaries and details interpret reported counts consistently.
- Account Activity keeps visible rows through a cooldown and retries the
  failed head or cursor only while its section is active.
- Malformed issued asset IDs stop before classic provider reads. Soroban
  market observations remain available when classic trade history is unavailable.
- Saved and newest contracts ignore ranking periods left over in a link.
  Archived directory and Function mix URLs remain reachable.
- Account Activity keeps the dated snapshot in legacy hour links with a blank
  day. The filter badge reflects the applied origin choice.
- Ledger close intervals require adjacent ledgers with increasing timestamps.
  Streamed ledgers preserve the reported transaction-set operation count.
- A missing or malformed fee capacity reading shows as unavailable. Reported
  usage above 100% remains visible while the gauge track stays bounded.
- Transaction analytics reconcile daily outcomes with overall and per-type
  totals. Fee analytics reject payments attributed to an empty fee band.
- A local decompiler startup failure leaves verified WASM inspection and
  download available. Worker attempts own their cleanup.
- Account Flow and transaction amounts omit asset identities when reported
  fields conflict, while showing the original operation evidence.
- A rate-limited explorer read waits for explicit retry. Timers, returning
  tabs and scoped streams respect its active cooldown.
- Claimant conditions with conflicting or invalid fields show an unverified
  reading alongside the exact provider predicate.
- The footer Appearance menu stays selectable while ledger pagination moves
  its trigger below the viewport.
- Orion rate-limit recovery uses the actual HTTP status and retry delay for
  SDK reads. The shared Retry action resumes a network snapshot after its
  visible cooldown, including after visibility or connectivity changes.
- Contract Storage reads code expiry without WASM bytes and shows it only when
  the returned metadata matches the active executable.
- Invalid explicit `SITE_URL` settings fail the build with a configuration error
  so canonical links use the configured public origin.
- Appearance uses the same system fallback before and after hydration for
  missing, invalid or unavailable stored preferences.
- Personal label dialogs return focus to the opening control after dismissal or save.
- Native asset aliases open the same detail and nested views. A bare issued
  symbol opens issuer search, and an invalid issuer identifier stops before an
  asset lookup.
- Effects and transaction evidence show conflicting asset fields as recorded
  evidence. Issued assets named `pool` retain their issuer-qualified identity.
- The generated 512px home-screen icon matches the source SVG through its bottom edge.
- Section tabs fit the current row during a narrow resize and return keyboard
  focus to the selected tab after using the More menu.
- The Orion relay rejects malformed upstream JSON before caching it. Valid
  response text keeps its original precision.

- Search, XDR and supported transfer evidence recognize Protocol 30 muxed
  contract addresses and preserve the full address and exact multiplexing ID.
- Account statements follow explicit continuation and distinguish complete,
  partial and unconfirmed periods. Ledger, operation and transaction history
  show and export the provider coverage declared for the loaded pages.

- The Liquidity Pools directory uses circular clips to keep its board and table
  painted in wide Chrome windows.

- An address the Directory labels "Scam", "Phishing" or another warning word no
  longer carries the verified tick beside that label. 288 such records are
  verified, so the tick read as an endorsement of the address. They now carry a
  warning mark, are announced as "warning label", and their tooltip says the
  label is the directory's description, not a finding by this explorer.
- Widgets, sheets and board cells are visible in server-rendered HTML. Their
  entrance moved from inline motion styles to CSS, so a record page paints its
  surfaces before its scripts run instead of holding them at zero opacity until
  hydration, and a reader who prefers reduced motion no longer gets a
  server and browser mismatch.
- A pressable widget stays keyboard-focusable under reduced motion.
- Streamed ledgers keep `max_tx_set_size`, so the transaction-set limit follows
  the newest ledger instead of the opening snapshot.

- Structured operation fields keep their JSON nesting, indentation, and exact
  supplied values in both expanded rows and operation details. JSON blocks
  support keyboard scrolling and copying. Soroban arguments retain their XDR types.
- Retrying a chart or history bypasses the browser cache for every page it reads.
- Automatic list pagination waits while the tab is hidden and resumes on return.
- Blank contract analytics values stay unavailable instead of appearing as zero.
- Directory refreshes enforce published byte limits and reject conflicting
  metadata. Unchanged lists are reused independently.
- Account USD history places offset-timestamped CEX candles on their UTC day.
- Transaction net balance changes stay unavailable when any returned effects
  page reports incomplete coverage. Raw effects remain inspectable.
- Concurrent Orion rate limits keep the latest retry deadline, and background
  market reads honor the advertised delay.
- Holder totals count each address once. The holder list rejects overlapping
  pages, retries failed continuations with fresh data, and keeps the visible
  rows while a refresh is pending.
- Closing Save View with Escape or a successful save returns keyboard focus
  to Page actions.
- Analytics and contract history suspend continuation reads while paused or
  hidden and release them when leaving the view, while shared reads finish.
- The decompiler build checks the engine filename, required WASM exports, and
  license notices. Generation prepares the files before replacing the manifest.
- A pinned Linux builder gives the shipped decompiler a repeatable build
  environment. The auditor CLI calls the same library entry point as its tests.
- Queued Markets depth and trend reads are discarded when every row using them
  leaves, the page is paused, or the tab is hidden. Shared reads already in
  flight can finish and populate the cache.
- The Orion relay caps decoded JSON response bodies at 16 MiB and preserves
  upstream error status and retry headers when it discards oversized bodies.
- Overview loads the payment chart when it approaches the viewport, with the
  card, range controls, and analytics link available on the initial load.
- Hydration preserves the saved light or dark theme when the operating system
  uses the other theme.
- The Markets quote chart counts each pair once, by its counter asset.
- Market background reads pause before starting more requests after a rate
  limit. The Orion relay accepts JSON and event-stream responses and preserves
  rate-limit status and retry information from upstream error responses.
- Markets uses circular corners on cards and tables to avoid blank regions
  reproduced in wide Chrome windows under GPU memory pressure.
- The Markets directory draws its figures and bars in place, uses opaque
  navigation surfaces while scrolling, and updates trend cells at UTC day
  boundaries without rebuilding the table on each ledger update.
- Markets shows its heading and highlight cards before hydration. Refreshing
  keeps loaded pages visible and reuses them when Orion returns the same snapshot.
- Pages load less JavaScript: a cold ledger page went from 802 KB to 546 KB
  compressed, back inside the 650 KB budget. antd is not mounted in the browser
  (see below), and chart widgets load on demand, so the chart library no longer
  rides along when a page with charts is prefetched from one without.
- Record pages stream from the server again in production builds, and every
  page loads less JavaScript. antd's `<App>` inside the kit provider left the
  layout's Suspense boundary without its content (React error 419 and a
  client-side fallback on every account, asset, ledger, transaction and other
  record page). antd is no longer mounted at all: the widget surface is a plain
  element and the tooltip and segmented control widgets use are explorer-owned
  (`src/widgets/stellar/_controls.tsx`).
- The next-ledger ring counts from when a ledger arrives rather than from its
  close time, which had it reading "overdue" most of the time; until one ledger
  has arrived it waits without the red state.
- Motion no longer reads as flicker. Page changes swap in place: entrances
  play on the first page of a visit only, and the route placeholder is a still
  frame of empty widget surfaces instead of a blank that the page faded up
  from. The main column is at least
  a viewport tall, so the footer no longer jumps into view while a page loads.
  Widgets no longer lift under the pointer, blur or scale in, or run ambient
  loops (breathing dots, the ledger widget's edge beam, pulsing glows, a
  repeating sweep); sparklines are redrawn instead of morphed; the next-close
  countdown shows whole seconds; springs no longer bounce.
- The overview's ledger widget no longer re-mounts when the stream hands over
  between connections, and its status label no longer flaps between "Live" and
  "Connecting" (`useSteadyStatus`).
- Loading placeholders are visible again. They used a class named `shimmer`,
  which the shadcn stylesheet also defines as a text effect; the collision made
  every placeholder an invisible, endlessly animating block. They are now
  still blocks (`skeleton`).

- A rich-list response without leaderboard figures, or a notable pool read that
  returns another record, now shows the existing unavailable state instead of
  crashing the page; leaderboard figures come only from the validated response.
- Claimable balance analysis rejects unknown or malformed conditions before
  applying negation, preserving exact int64 deadlines and a recoverable error
  state instead of reporting unverified claimability.
- Asset transfer pages no longer silently filter records with missing outcomes
  into an empty history; unverifiable responses offer retry.
- Account annual history and reference-price pagination stop queuing reads after
  navigation, wait while hidden or paused, and resume through the shared history
  lifecycle without aborting cached requests used by other views.
- Development tooling replaces vulnerable transitive merge/glob dependencies
  through scoped, tested overrides while retaining the installed shadcn version.
- Market charts retain their lazy-loaded parent while avoiding a redundant
  nested import that generated a missing Turbopack development preload chunk.
- Contract Analytics preserves unavailable outcome and fee fields instead of
  reporting perfect success or zero refunds. Tiny nonzero fees remain visible.
- Shared record, market and analytical controls include their visible labels in
  accessible names while preserving full identifiers and exact-value inspection.
- Transaction loading reserves its header actions and first viewport to reduce
  layout shifts as source records arrive.
- Shared live feeds and timers suspend when all clients are hidden, retain their
  cursors and resume when a client returns without interrupting visible clients.

- Ledger and operation Effects use compact Operations-style rows with inline
  previews, precise balance/trade changes, linked assets, search and group filters.
- Pool price charts query the exact reserve pair for every range, including 7D
  and 30D, so pairs absent from the global VWAP summary still load. Missing dates
  remain gaps, and unavailable reads show recovery rather than an empty-price claim.
- Market terminal panels share aligned header rules, symmetric insets and square
  internal joins across responsive layouts. Chart and order book panels fill
  their columns, trade headings align with values, and main navigation uses a
  consistent active treatment. Dense record links retain usable hit areas, asset
  supply lists use valid semantics, and transaction XDR tabs expose their panels.
- Asset supply, trustline, pool and contract summaries remain visible while
  navigating between Overview, Markets and Holders.
- Asset transfers use Orion’s per-asset index instead of the empty contract
  payments feed. Exact amounts and supporting operations are retained, and
  incomplete history remains visible even when the index returns no records.
- Ledger fee-capacity statistics show their five-ledger scope and reject invalid
  ratios. Charged-fee labels preserve exact integer stroops.
- Overview transaction and ledger panels use equal-width columns with matching
  expandable rows, aligned headers and consistent history actions.
- Account activity closes its stream and suspends queued automatic refreshes
  while hidden or paused, then resumes pending activity without discarding the
  current list window.
- Archived Rust heuristics edit parsed local identifiers and raw conversion
  expressions, preserving field names, qualified paths, macros and literals.
  Ambiguous scopes retain their original source.
- Account valuation queues suspend new reads and fallback quotes in hidden or
  paused tabs, then resume unfinished work with the existing concurrency limit.
- Price charts evaluate stale timestamps for the selected USD or BTC quote.
- Ledger loading reserves viewport space, and the live ledger control keeps its
  width while the network snapshot loads, preventing mobile layout shifts.
- Auditor transformations retain break-only matches and their observable
  scrutinees, parse declaration names before initializer paths, and restrict
  counted-loop and raw-conversion rewrites to supported, proven forms.
- Operation details and previews show unavailable outcomes without labeling them
  failed or asserting a rollback. Account, ledger and transaction result filters
  include only explicit boolean outcomes under Successful or Failed.
- Open homepage transaction inspectors respect a changed result filter while
  retaining matching records as the live window advances.
- Saved views and personal labels retain entered work and show a recoverable
  error when browser storage rejects a write. Saved-view status follows the
  actual stored URL across reloads and changes in other tabs.
- Non-asset watch actions preserve the displayed Add/Remove intent while merging
  the latest stored entities and labels from other tabs.
- Investigation consumers share one parsed snapshot per stored value, avoiding
  repeated JSON parsing across large watchlists.
- Reconstructed contract-error enums preserve the complete `u32` code range on
  wasm32, including codes above the default signed enum representation's limit.
- Asset trustline totals distinguish unavailable statistics from a reported zero
  in issuer search, asset details and issued-asset lists. Incomplete, invalid or
  unsafe integer counts remain unavailable.
- Issuer search explains its paginated results and refreshes when Search is
  submitted again, avoiding background polling while choosing an asset identity.
- Issuer search uses compact address rows with full-address copying and keeps
  the Open action visible on mobile.
- Claimable-balance summaries now describe the sampled unclaimed entries and
  their last ledger updates. Reserve sponsors are identified as reserve payers;
  the snapshot no longer implies a creation rate or identifies them as senders.
- Claimable overview definition lists preserve valid term/value markup. Multi-year
  samples retain every balance while keeping the chart within 49 time buckets.
- Claimable Records reads and polling stop when the Overview tab is active.

### Added

- Direct typed returns in reconstructed contract getters, with conservative
  import, scope, type-inference and temporary-lifetime checks.

- Clearer decompiled authorization guards and stored-address names, with public
  ABI names preserved and original/rebuilt checks for authorization and rollback.
- Readable decompiler failure conditions using uniquely mapped retained error
  names. Unknown and ambiguous names preserve their exact numeric failure codes.
- Shared record feeds, address rendering, account configuration tools and
  consistent search, filtering, loading and empty states across explorer pages.
- Asset-holder summaries and price histories with explicit sample coverage,
  exact balances and gaps for missing market observations.
- Indexed contract rankings and analytics replace the former mock previews;
  incomplete provider data retains its coverage and unavailable states.
- Decompiler annotations from retained contract-interface documentation, clearly
  labeled as unverified author text. Function navigation includes this context;
  documentation cannot create source, exports or reconstruction diagnostics.
- Repository-specific AI contributor guidance covering Stellar data correctness,
  exact amounts, UI consistency, decompiler provenance and verification evidence.
- A documented commit, pull request, review and release process, with a commit
  template, issue forms, architecture reference and security reporting guidance.
- Local and GitHub review validation for informative Conventional Commit titles,
  change rationale, validation results, rollback notes and changelog declarations.
- GitHub CI for review-tooling tests, lint, unit tests, type checking, artifact
  integrity, production builds and desktop/mobile Playwright regressions.
- Scheduled dependency-update proposals and a repository-settings checklist for
  maintainers. GitHub branch protection and account settings require separate setup.

### Changed

- Newest-first record lists refresh without discarding older loaded pages,
  suspend work in hidden tabs and coalesce scoped stream notifications.
- Global analytics and optional operation feeds load only in the views that use
  them; browser-tab titles identify the current entity and section.

### Security

- Alert rule changes are limited to ten a minute from one address and twenty
  rules for one browser identity. A webhook destination must be a public HTTPS
  host name on the default port, never an address, a reserved name or one of
  StellarChain's own services. Changes from another site and form posts are
  refused, and a body is refused once it passes 16 KiB instead of after it is
  read. `docs/SECURITY.md` records the threat model and what Orion Alerts must
  enforce itself.
- Every response carries a Content-Security-Policy, HSTS, `nosniff`, frame
  denial, and referrer, opener and permissions policies. Scripts and
  connections are limited to the app's own origin and the page counter;
  static files repeat the policy through `public/_headers`.
- No image loads from another host: `img-src` is `'self' data: blob:`. The
  logo route fetches only a SHA-256 name on the Orion origin and serves bytes
  that hash to it and begin as PNG, JPEG, GIF or WebP, up to 1 MiB. Visitors'
  addresses no longer reach the hosts issuers chose for their logos.

- Saved local views reject control characters that browser URL parsing could
  otherwise turn into an external destination.

[Unreleased]: https://github.com/stellarchain/io.stellarchain/commits/main/
