# StellarChain feature parity audit and implementation checklist

Audit date: **14 November 2026, UTC**. Target: bring this checkout to functional parity with the existing StellarChain product while retaining this checkout's additional capabilities.

This is a feature and migration audit, not an implementation, penetration test, performance benchmark, or certification of every chain record. It contains **74 open checklist items**, covering additions, compatibility, data dependencies, scope decisions and acceptance checks. Existing implementations are recorded separately so they are not rebuilt unnecessarily.

## 1. Findings and migration scope

**This checkout does not yet have full product parity with the deployed site.** It contains substantial explorer, account-history, analytics, valuation, and local decompiler functionality. The largest missing areas are legacy URL compatibility, multi-network behavior, public account-directory workflows, payment-flow investigations, asset trading tools, several pool activity collections, and ecosystem/commercial content.

The backend is also different. The deployed frontend uses the separate Symfony/API Platform `v4-api`, Horizon, and Soroban services. This checkout uses Orion through its restricted read-only relay. A similar-looking page does not establish equivalent data, coverage, aggregation, verification, or history.

The target should be the **union of working legacy capabilities and current capabilities**, with explicit treatment of broken, dormant, and intentionally restricted features. Rebuilding the old visual design, copying its implementation, or placing a Symfony backend inside this repository is not inherently required for functional parity.

### Audited baselines

| Surface | Snapshot | Evidence and limits |
| --- | --- | --- |
| Production | [stellarchain.io](https://stellarchain.io/) and public read requests during this audit | Desktop and mobile browser observations; production build SHA was not exposed/established. Do not identify the deployment with GitHub `main` solely because the UI resembles it. |
| Legacy frontend | [`stellarchain/v4` at `f80deac9736ed6c4dfba7d7fcd13bc490ae6a6bf`](https://github.com/stellarchain/v4/tree/f80deac9736ed6c4dfba7d7fcd13bc490ae6a6bf), committed 27 October 2026 | Shallow clone; all 68 `page.tsx` route entries inventoried, with feature components and service clients inspected. Source capabilities are distinguished from live behavior below. |
| Legacy backend | [`stellarchain/v4-api` at `064ccd2e5c49d4b5188ecf3cd421256d5d72b7f6`](https://github.com/stellarchain/v4-api/tree/064ccd2e5c49d4b5188ecf3cd421256d5d72b7f6), committed 27 October 2026 | Controllers, API resources/entities, providers, metric catalog, and relevant import/sync services inspected. No PHP service, database migration, importer, decompile POST, or production write was run. |
| This checkout | `e0e9204eb59cb227a2f4023fcefac70002721f5d` plus concurrent shell/asset work described below | The task started on `b9f8b10294722e8968527984870b1ac721318d85` with extensive existing dirty/untracked work. An external commit advanced HEAD during the audit. The primary baseline includes that work. Concurrent changes to the shell, assets and related tests continued afterwards and were inspected separately; they were not reverted or authored by this audit. |
| Local browser | Existing application at `http://localhost:3000` | Representative public read journeys, including direct legacy URLs. This was an existing running server, not a fresh isolated production build. All 24 local `page.tsx` entries were inventoried. |

At 23:36 UTC, a SHA-256 manifest over 282 source, browser-test, package/configuration, and decompiler metadata/runtime files had digest `9ac5cd6918945cbd0114e3f0bc13782db9bb9beae6078fa1aa709d8c07896109`. The modified shell file had SHA-256 `4ce675fc34f04c1f4395cbacfafdd53b2ec86a7ab10a3a257c1b3030671078c7`. Finder metadata was excluded. These identify the primary inspected working-tree snapshot more precisely than HEAD alone.

During final review, concurrent work added `src/lib/asset-transfers.ts`, rewired `asset-evidence.tsx` to Orion’s dedicated native/issued-asset transfer index, restored the asset summary on Holders, and updated related tests/changelog. Those source changes were inspected and are included as implemented transfer functionality below; their new tests/live behavior were not independently run by this audit. Existing modifications to `CHANGELOG.md`, the shell, asset components and tests remain unrelated work.

### Reading the inventory

- **Live:** the UI/behavior was observed in production. This does not mean every control or data row was exhaustively tested.
- **Source:** a capability is implemented in the inspected legacy source, but its successful production behavior was not established.
- **Blocked:** the deployed UI exists, but a sampled upstream request failed during this audit.
- **Present:** corresponding local implementation exists; verification scope is stated in section 10.
- **Partial:** some behavior exists, but data, controls, granularity, coverage, persistence, or routes differ.
- **Missing:** no corresponding local route/implementation was located in the inspected source.
- **Dormant:** source contains code, but the active route does not supply the data needed to expose that capability.

Priorities express delivery order, not permission to omit a feature: **P0** migration/data-loss barriers; **P1** core functional gaps; **P2** remaining product and operational parity. A lower-priority feature still needs implementation or an explicitly recorded retirement before claiming full parity.

## 2. Production findings that affect the comparison

| Observation | Evidence | Consequence for parity |
| --- | --- | --- |
| Statistics overview is temporarily unavailable | `/statistics`, `/analytics`, and `/price` rendered a retry state; `GET /v1/statistics/network?range=7d&bucketMinutes=60&limitBuckets=168&network=mainnet` returned **503 `statistics_unavailable`**. | Preserve the intended feature and qualified error state. Do not report its charts as successfully verified live. |
| Historical chart catalog is reachable, data is unavailable | `/chart` displayed 21 metrics. `/chart/transactions?bucketMinutes=1440&range=30d` displayed bucket/range/export controls; `/v1/network-metrics` returned **503**. | The historical-chart workflow is a genuine surface; its current upstream health is a separate backend issue. |
| Contract directory and sampled detail fail | `/v1/contracts?...` returned **500**. A detail for `CDL74RF5BLYR2YBLCCI7F5FB6TPSCLKEJUBSD2RSVWZ4YHF3VMFAIGWA` also returned **500**, while the UI displayed “Contract Not Found.” The same address loaded locally. | Source establishes legacy contract features; production failure is not evidence that those features were removed, nor proof the contract does not exist. |
| Investigator shell works, evidence reads fail | Basic and bounded two-hop advanced account queries displayed the appropriate forms, then `/v1/payment-flow/investigation` returned **503**. | Port the workflow and its coverage/error semantics; backend availability must be recovered before declaring its data verified. |
| `/charts` differs from repository intent | Live `/charts` rendered the homepage. The pinned `src/app/charts/page.tsx` re-exports Statistics. | Treat this as a deployment/routing discrepancy to resolve, not an intentional homepage requirement. The working catalog URL is singular `/chart`. |
| Public directory, markets, projects, and partners return data | Browser reads and correctly negotiated JSON-LD API reads returned **200**. Projects exposed categories and results; public partners exposed six categories. | These are current product capabilities missing or only partly covered locally. |
| Legacy and local data counts differ | For example, the legacy account list reported 974 tracked records, while the local ranking reported 10,000; contract/asset totals and reference prices also differed. | Counts describe different provider/index snapshots and scopes. Do not claim equality, or copy old totals as acceptance fixtures. |
| Legacy URLs are broken locally | Direct local `/address/{G}`, `/tx/{hash}`, `/markets`, `/statistics`, `/chart/transactions`, and `/effects` returned **404**. | URL compatibility is a confirmed migration blocker, even where an equivalent new page exists. |

API negotiation matters: API Platform collection/item reads require `Accept: application/ld+json`. Initial probes using only `application/json` received 406; those reads were repeated with the expected header. The 406 responses are **not** classified as outages. Observed collection shape was `member`/`totalItems`/`view`; an old README example or a presumed `hydra:member` envelope is not a sufficient adapter contract.

## 3. Feature inventory: deployed product versus this checkout

### 3.1 Navigation, search, preferences, and homepage

Evidence: [legacy shell][v4-navbar], [network state][v4-network], [search routing][v4-search], [homepage][v4-home], [local shell][local-shell], [local search][local-search], [local overview][local-overview].

| Feature | Deployed / legacy evidence | This checkout | Remaining work |
| --- | --- | --- | --- |
| Responsive desktop/mobile navigation, entity links, loading/error screens | Live | Present; shared shell, responsive menus, breadcrumbs, not-found/loading states | Retain; add missing destinations as they are implemented. |
| Mainnet explorer | Live | Present | Retain current read boundary. |
| Mainnet/Testnet/Futurenet selection | Live selector; Source network configuration, persistence, host rules | Missing; Mainnet is a badge and data destination is fixed | N01–N03; requires a deliberate expansion of the current Mainnet-only product boundary. |
| Network-aware URL navigation and wrong-network recovery | Source; account/contract lookup can offer other networks | Missing | N02–N03. |
| Light/dark appearance | Live/Source | Present, with system preference as well | Retain; migrate legacy preference if storage formats differ. |
| Search by account, transaction hash, ledger, contract, asset code | Live/Source | Present; checksum-aware classification and issuer selection improve precision | Preserve valid legacy input/link forms; R02. |
| Search shortcut | Live `/`; local command palette supports Cmd/Ctrl+K | Partial input parity | R03: retain `/` where it does not capture typing; preserve the local shortcut. |
| Trending asset shortcuts | Live XLM/USDC/yXLM/AQUA | Partial; overview links XLM/assets/Soroban/analytics | H04. |
| Latest ledger and linked ledger strip | Live | Present, with previews and measured observed-window throughput | Retain. |
| Live payment/swap/contract activity filter directly on homepage | Live, backed by operation activity | Partial; local homepage shows transaction/ledger rows, with richer browsing on separate pages | H03. A transaction list is not equivalent to a filtered operation feed. |
| Live transaction-flow animation and TPS history | Live; source groups activity types and 50-ledger TPS | Partial; local live network visualization and rolling metrics provide related behavior | H03: preserve the information/filtering outcome; exact animation styling is optional. |
| XLM spot price and 24h price change | Live CoinGecko and on-chain references | Present in XLM analytics/CEX integration; not equivalent placement on homepage | H01. Keep CEX/USD and DEX/USDC references distinct. |
| XLM market cap, circulating supply, total supply, dominance, 24h fiat volume | Live homepage | Partial; CEX schema already supports optional market cap/volume, and rich list has supply facts; full homepage set absent | H01–H02. |
| SDEX 24h volume/trades, active and tracked asset counts, contract count | Live homepage market overview | Partial; local directories and analytics expose different scoped values | H02; establish definitions and freshness before placing overview cards. |
| Burned XLM, SDF mandate, fee pool, base fee, protocol | Live homepage | Partial; protocol/base fee, burn/supply and fee pool exist across local entity/ranking views; SDF mandate overview absent | H02. |
| Network load | Live display | Partial; local ledger capacity explicitly distinguishes classic reference limit and missing Soroban utilization | Preserve the local qualification; do not relabel the ratio as complete network resource utilization. |
| Footer discovery links and release carousel | Live | Partial; local footer exists, release carousel and ecosystem destinations absent | C06; connect new routes without removing current footer utilities. |
| Donation modal, address/QR/copy and external checkout | Live Donate entry; Source modal | Missing | C07; no payment execution is part of this audit. |

### 3.2 Ledgers, transactions, operations, and effects

Evidence: [legacy transaction view][v4-tx], [legacy XDR decoder][v4-xdr], [legacy ledger view][v4-ledger], [legacy effect detail][v4-effect], [local transaction][local-tx], [local transaction metadata][local-tx-model], [local ledger][local-ledger], [local operation][local-operation].

| Feature | Deployed / legacy evidence | This checkout | Remaining work |
| --- | --- | --- | --- |
| Latest/historical transaction list and linked detail | Live/Source | Present; live/history, result/type filtering, expandable inspectors | Retain; legacy route compatibility R01. |
| Successful, failed, and unknown outcomes | Live/Source | Present; local unknown states are explicit | Retain; do not turn missing data into success. |
| Ledger list, ordering, historical continuation | Live | Present | Retain. |
| Ledger hash, previous/next, timestamp, fees/reserve, protocol, supply, fee pool | Live/Source | Present | Retain. |
| Ledger-scoped transactions and operations | Live/Source | Present, plus effects/source-record views and fee reconciliation | Retain. |
| Operation list/type categories and details | Live/Source | Present, with decoded action, parent transaction, ledger, fee, effects, JSON | Retain. |
| Global effects directory and pagination/filtering | Live `/effects` | Missing; effects currently appear within local scopes | E01. |
| Direct effect detail URL | Source `/effects/{id}` | Missing | E02; keep exact cursor/operation identity. |
| Transaction memo, source, sequence, fee, signatures and linked entities | Live/Source | Present | Retain. |
| Decoded classic operations, transfers, path payments, DEX offers | Live/Source | Present; local movement evidence and fee-bump handling are stronger | Preserve tested semantics; no rewrite needed for parity. |
| Soroban function and typed arguments | Live/Source | Present | Retain. |
| Account/trustline balance changes and raw effects | Source trace/effects tooling | Present, including exact signed deltas from metadata | Retain. This is only part of trace parity. |
| Nested Soroban invocation trace, paired calls/returns and return values | Source transaction Trace tab; tab observed live, populated trace not established | Missing as a dedicated decoded local workflow | T01. Raw metadata JSON does not replace an invocation tree. |
| Decoded contract/diagnostic events and state changes within transaction trace | Source | Partial; local effects/balance changes/raw metadata are available, without the same event/state/trace inspection | T02. |
| Raw envelope/result/meta/fee XDR | Source | Present; local raw and decoded JSON inspection | Retain. |
| Resource information | Source | Present; local budgets, footprint, fee bids and returned resource charges are qualified | Retain distinction between declared limits and actual consumption. |

### 3.3 Accounts, identity, saved data, and public labels

Evidence: [legacy account][v4-account], [legacy account loader][v4-account-loader], [public directory][v4-known], [favorites storage][v4-favorites], [label submission][v4-add-label], [order status][v4-order-ui], [risk presentation][v4-risk], [local account][local-account], [local rich list][local-rich], [local saved state][local-personal].

| Feature | Deployed / legacy evidence | This checkout | Remaining work |
| --- | --- | --- | --- |
| Richest-account ranking, balances, supply percentages and pagination | Live | Present; larger Orion ranking, exact supply/concentration and cursor scrolling | Retain scope/freshness labels; do not substitute legacy subset totals. |
| Public known/labeled account directory independent of balance ranking | Live `/known-accounts`, `/accounts/directory` | Missing; local “labeled” rich-list filtering only covers fetched ranking records | A01. |
| Public directory label/address search, balance/activity ordering, counts and status | Live/Source | Partial; local search and public labels exist, but no complete directory workflow or equivalent public verification statuses | A01–A03. |
| Public labels in entity views | Live/Source | Present when Orion provides a source-backed label | Preserve provenance and personal/public separation; enrich coverage rather than rebuilding labels. |
| Directory verification distinct from user label | Live/Source `verified` metadata | Partial; local public labels explicitly do not claim verification | A02; an available name/domain must never imply verified ownership. |
| Scam/hack/malicious/spam banners and risk-aware outbound links | Source on accounts/assets and shared links | Missing corresponding local warning/link behavior | A03. Use qualified source flags; do not infer a verdict from names or a heuristic score. |
| Account balances, asset identity, prices and fiat estimates | Live | Present; exact balances and explicit priced/unpriced coverage | Retain. |
| Account 24h native-balance change | Live/Source | Partial; local dated value history exists, but no equivalent labeled 24h native-balance-change summary was located | A04; distinguish native-unit change from USD price movement. |
| Transactions/operations/history continuation | Live/Source | Present; local activity calendars, bounded drilldown and server aggregate summaries add capability | Retain. |
| Issued assets for issuers | Live/Source | Present | Retain. |
| Account details: domain, sequence, subentries, signers/configuration | Live/Source | Present; local reserves/sponsorship, offers, claims, pool positions and data add capability | Retain. |
| Address QR and copy | Live/Source | Present | Retain. |
| Account favorites and personal labels | Live/Source | Present as watchlists/personal labels, including additional entity types | A05: migrate legacy storage, not just UI behavior. |
| Global saved views, recent searches, multi-entity watchlists | Legacy favorites/case queue cover only part of this | Present local additions | Preserve during migration. |
| Public label submission form and service-tier selection | Live `/add-label` and `/accounts/directory/update` | Missing; local personal label is browser-only | B01. Public paid labeling is a separate product workflow. |
| Label-order creation and status page | Source | Missing | B01–B02; production creation/payment intentionally not exercised. |
| Payment observation, expiry, awaiting verification/completed states, email/support handoff | Source frontend and API | Missing | B02–B03. The backend must validate payment evidence; local browser flags are insufficient. |

### 3.4 Asset directory, prices, trading, holders, and metadata

Evidence: [legacy markets][v4-markets], [legacy asset][v4-asset], [candles][v4-candles], [order book][v4-orderbook], [legacy asset API][api-asset], [local asset directory][local-assets], [local ranking][local-asset-ranking], [local asset detail][local-asset], [local asset evidence][local-asset-evidence], [local CEX prices][local-cex].

| Feature | Deployed / legacy evidence | This checkout | Remaining work |
| --- | --- | --- | --- |
| Broad asset catalog, exact issuer and code lookup | Live `/assets` | Present under All assets and search | Preserve exact identity and full-catalog search access. |
| Ranked market directory | Live `/markets` | Partial; local `/assets` combines discovery and market-quality ranking | M01. Preserve both ranking definitions explicitly. |
| Search/name/code/issuer filters | Live/Source | Present, though controls/provider semantics differ | Test with same-code different issuers; preserve incoming `q` on alias R02. |
| Price/change/trustline/supply/pool columns and sparklines | Live/Source | Present with local USDC references and issuer evidence | Retain. |
| Market-cap, fiat/XLM price, 1h change, volume/trade-count fields and sort choices | Live/Source | Partial; local model/table does not expose the equivalent full market-stat field set | M01–M02. Thirty-day quality rank is not legacy market cap/score or 24h volume. |
| Market overview totals | Live/Source | Partial; local network snapshot differs | H02/M01; define loaded universe, pricing and missingness before summing. |
| Established issuer evidence and market-quality explanations | Legacy has labels/rating | Present local enhancement | Preserve validation, expiry, issuer identity, and unavailable states. |
| Asset header, exact supply, issuer controls and contract references | Live/Source | Present, with stronger observed-supply qualification | Retain; do not replace observed supply with unsupported “circulating” supply. |
| Per-asset DEX candlesticks, OHLC/volume, intraday intervals | Live USDC chart controls; Source chart implementation | Partial; local assets have daily USDC VWAP/area history; XLM CEX candles are a separate product | M03. |
| XLM CEX USD/BTC candles and area view | Different legacy asset-price workflow | Present local addition, observed at `/analytics?section=prices` | Preserve, including interval/range/zoom, data dialog and freshness. |
| Streaming bids/asks, amounts, spread and order-book updates | Live USDC order book; Source stream | Missing | M04. |
| Asset trading-pair/market discovery with per-pair price/volume | Source asset Markets tab | Missing; local “Price history” is not a market-pair directory | M05. |
| Individual executed-trade history with counterparties, amounts and continuation | Source asset Trades tab | Missing dedicated trade history; local Transfers exposes a different evidence set | M06. |
| Exact native/issued-asset transfer history | Source transaction/payment tooling | Present; concurrent local work connects a dedicated asset transfer index with validation, successful-only movement display and coverage | Retain; source reviewed during final reconciliation, new behavior not independently runtime-tested by this audit. |
| Holder rankings, balances and distribution | Source legacy holder workflow | Present integration, provider-dependent; not established as complete | M07; recover complete source coverage or retain explicit unavailable/partial states. |
| Asset-specific liquidity pools | Source through pool discovery | Present locally | Retain. |
| USD converter, bidirectional input and swap | Live asset detail; Source | Missing | M08; reference-only calculations with exact asset identity and timestamp. |
| Rich TOML/about/anchor/redemption/documentation/reserve links | Live website/issuer; Source/API structured metadata | Partial; local identity/domain/control facts exist, but full about/link content does not | M09. Validate external URLs and preserve source provenance. |
| High/low and price-performance comparisons | Live/Source | Partial; local selected-window change exists without full legacy interval/performance set | M02–M03; unavailable observations must not display as zero. |

### 3.5 Liquidity pools and claimable balances

Evidence: [legacy pool][v4-pool], [local pools][local-pools], [local pool][local-pool], [local pool activity][local-pool-activity], [claimable balances][local-claims].

| Feature | Deployed / legacy evidence | This checkout | Remaining work |
| --- | --- | --- | --- |
| Pool directory, exact pairs, reserves, share trustlines, fees and continuation | Live/Source | Present; Major pairs/All pools, search/sort and priced coverage | Retain. |
| Pool overview, exchange ratios, shares and modified ledger | Live | Present, plus exact reserve/share summaries and DEX reference history | Retain reference-price/actual-pool distinction. |
| Pool operation history | Live/Source | Present in Activity | Retain. |
| Separate pool trade history | Live tab and Source implementation | Missing | P01. |
| Separate pool effect history, share changes and linked accounts | Live tab and Source implementation | Missing | P02. |
| Pool-scoped transaction history | Live tab and Source implementation | Missing | P03. An operation list is not an equivalent transaction collection. |
| Claimable-balance global directory/detail and predicates | No dedicated legacy route found | Present local addition | Preserve; no claiming/submission controls. |
| Account-scoped claims, pool positions and trustline state | Legacy exposes part through holdings | Present local additions | Preserve. |

### 3.6 Soroban contracts and code research

Production contract reads were blocked by 500s, so the legacy feature details below are **Source**, not successfully verified live. Evidence: [active legacy contract loader][v4-contract-loader], [legacy contract view][v4-contract], [source/decompilation panel][v4-source], [WASM download][v4-wasm], [legacy contract API][api-contract], [local contract][local-contract], [local contract directory][local-contract-directory], [local code][local-code], [local decompiler documentation][local-decompiler].

| Feature | Legacy source capability | This checkout | Remaining work |
| --- | --- | --- | --- |
| Searchable contract directory and activity ordering | Name/symbol/ID search; activity/transaction/asset-code sorts | Partial; local address search, usage/newest ordering, period ranks and executable filters | S01. Preserve richer current ranking controls. |
| Verified-only/token/type directory filters and named metadata | Public verified metadata and token categories | Partial; local WASM/SAC filters are executable types, not semantic categories or verification | S01–S02. |
| Contract identity, state, code hash, first-seen/activity facts | Source | Present, with stronger TTL/coverage handling | Retain; do not substitute first indexed sighting for deployment time. |
| Contract history/invocations, expandable params, linked transactions | Source | Present; local server-filtered calls and chart | Retain. |
| Paginated contract events, topics and decoded data | Source; lazy event-detail API | Present core event collection/filter/record inspection | S07: compare full payload/lazy-detail availability; only add genuinely missing fields. |
| Contract storage/key/value/durability inspection | Source | Present, including raw XDR and TTL facts | Retain. |
| Function/interface inspection and typed args/returns | Source | Present, with local interface search | Retain. |
| Original/published source distinct from decompiled output | Source panel with indexed/decompiled distinction | Present source-viewer implementation; actual source availability depends on Orion | S02: bridge available published source/metadata without treating a reconstructed program as original. |
| SEP-55 status, source repo, pinned commit and attestation evidence | Source/API fields | Partial; generic verified-source status exists, but no equivalent SEP-55 evidence presentation/integration located | S02. |
| Download deployed `.wasm` | Source | Partial; local hash-checked hex/base64/module viewer and copy exist, explicit binary download absent | S03. |
| Rust reconstruction | Source server-triggered decompile POST | Present local worker-based instruction/SDK reconstruction | Preserve local engine; do not introduce server writes solely to duplicate decompilation. |
| Token name/symbol/decimals/issuer and SAC-specific presentation | Source/API | Partial; local token metadata and built-in executable identity are used, full dedicated token/SAC panels absent | S04. |
| Token holder balances, exact raw balances and pagination | Source `/balances`, indexed transfer-derived summary | Missing equivalent contract-centric holder workflow | S05. These are observed indexed balances unless complete state is proven. |
| Contract holdings of other tokens | Source `/holder-balances`, used by active overview | Missing equivalent local holdings table | S05. Keep “who holds this token” distinct from “what tokens this contract holds.” |
| SAC market-versus-index balance comparison | Source dedicated reconciliation panel | Missing | S06; compare same identities/scopes and disclose incomplete index coverage. |
| Argument-usage lookup | API resource/provider exists; no active frontend consumer located | No equivalent integration located | Backend compatibility task D03; not a confirmed deployed UI gap. |
| Admin/owner/paused, NFT and vault specialist cards | Components/helpers exist, but active loader sets access control, NFT and vault data to `null` | No dedicated equivalent | Dormant; investigate only if restoring intended future capabilities. Exclude from verified parity requirements until an active legacy path/data contract is demonstrated. |

### 3.7 Statistics and historical analytics

Evidence: [legacy chart catalog][v4-chart-catalog], [legacy chart controls][v4-chart], [backend metric catalog][api-metric-catalog], [local analytics][local-analytics], [local metric routing/eligibility][local-series], [local aggregate models][local-aggregates].

| Feature | Deployed / legacy evidence | This checkout | Remaining work |
| --- | --- | --- | --- |
| Statistics overview and categorized metric catalog | Live shell; data blocked | Present with a different, broader Orion catalog | Q01 and metric map below. |
| Network/market/payment/account/contract historical metric pages | 21 routes in Source/live catalog; data blocked | Partial; different metric identities/definitions | Q01–Q02; metric-count comparison alone cannot establish parity. |
| Five-minute/hour/day bucket choice | Live chart controls; Source | Missing equivalent general subdaily metric selection; local network analysis is mainly daily/coarser | Q02. Hour-of-week heatmaps do not replace arbitrary hourly series. |
| One-month/year and historical-window continuation | Live controls; Source | Present/extended local dates and up-to-ten-year state, provider coverage permitting | Retain; translate supported legacy query parameters R02/Q01. |
| Older/current window navigation and exact observation table | Source | Present related local period controls and tables, different window semantics | Q01–Q02. |
| Export current metric page to CSV | Live control; Source serialization | Missing; local analytics intentionally removed downloads in prior work | Q03; add explicitly scoped export as a parity change, retaining units/coverage. |
| Selected previous-period comparison, chart styles and calendars | Legacy time-series toolkit covers part | Present richer local functionality | Preserve. |
| Hourly activity heatmap, fee distribution, chain-history size, transaction families and exact operation-type filtering | Not equivalent to the legacy 21 scalar series | Present local aggregate integrations; some provider-dependent data remains qualified | Preserve; do not claim fee histograms complete when reconciliation fails. |

**Observed catalog distinction:** Orion `/statistics` returned 47 metric definitions. The local eligibility rules exclude eight asset-scoped definitions from network analytics and add four research metrics, yielding **43 visible network metrics**. This is implemented filtering, not evidence that the local product has every legacy series. Asset-scoped definitions also need actual destination UI; “belongs on an asset page” does not itself implement it.

#### Every legacy chart metric mapped

| Legacy `/chart/{key}` | Local relationship | Parity action / semantic constraint |
| --- | --- | --- |
| `trades` | `markets/trades` counts DEX trades, while legacy defines trades involving XLM | Q01: add XLM-pair scope or preserve separate definitions; do not silently equate. |
| `dex-vol-xlm` | Pair base/quote-volume definitions exist but no equivalent all-XLM-side network series | Q02: indexed XLM-side volume, grouped without double counting. |
| `xlm-total-pay` | Payment-count charts and exact entity movements exist, not an equivalent native payment-volume series | Q02: native-unit indexed volume with specified operation coverage. |
| `ledgers` | History-size aggregate includes ledger counts; no same legacy scalar chart/control | Q01–Q02: expose validated ledger-count history with coverage. |
| `tps` | Live observed-window throughput; daily transaction totals | Q02: historical rate series with explicit denominator and 5m/1h/1D support. |
| `ops` | Daily operation totals and hourly activity heatmap | Q02: historical operations/second is a distinct series. |
| `tx-ledger` | Live/entity counts and daily totals, no matching historical control | Q02: transactions-per-ledger denominator and weighting must be documented. |
| `tx-success` | Local transaction overview includes daily successful counts | Daily capability exists; Q01 alias and Q02 subdaily coverage. |
| `tx-failed` | Local overview includes daily failed counts | Daily capability exists; Q01 alias and Q02 subdaily coverage. |
| `ops-ledger` | Related ledger/entity operation counts | Q02: explicit weighted/unweighted historical series. |
| `transactions` | Local transaction overview daily totals and family breakdown | Daily capability exists; Q01 alias and Q02 subdaily coverage. |
| `operations` | Local operation overview daily totals | Daily capability exists; Q01 alias and Q02 subdaily coverage. |
| `avg-ledger-sec` | Live adjacent-ledger mean; no matching historical catalog metric | Q02: historical mean close gaps and aggregation weighting. |
| `output-value` | No mixed-asset sum chart | Keep the legacy “mixed asset units; trend withheld” explanation or explicitly retire it. Never implement a cross-asset monetary total by adding unlike units. |
| `invocations` | Local observed Soroban calls/invocations and daily contract analysis | Q01: legacy detail-text matches are not equivalent to verified complete calls; expose provenance or retire the old definition explicitly. |
| `contracts` | Local directory and created-ledger facts, no matching creation-match history | Q02: distinguish actual deployments from legacy detail-text creation matches. |
| `fee-charged` | Local fee components, daily quantiles, exact entity paid fees | Q02: total charged-fee sum over the specified records; quantiles/component averages are not substitutes. |
| `max-fee` | No equivalent peak-of-five-minute-summed-fee-limits chart | Q02: preserve the actual legacy definition if retained. Do not call it a maximum individual transaction fee. |
| `active-addresses` | Local daily/weekly/monthly active-account statistics | Q02: legacy distinct transaction sources per 5m differ from all active accounts; never sum to claim period uniques. |
| `accounts-created` | No matching local network chart identified | Q02: indexed create-account count, not funded-account snapshot delta. |
| `accounts-merged` | Local individual removed-account history, no matching network chart | Q02: indexed merge count with its own history. |

The backend additionally lists disabled metric keys, including `max-transaction-fee`, market-cap/price/rank keys, `top-payers`, `top-receivers`, and `top-contract-callers`. They are **not** 15 more verified working features. Their existence in a catalog does not authorize displaying fabricated observations.

#### Current Orion metric inventory

These are the 47 provider definitions observed at audit time, grouped by category. Their presence is a catalog contract, not proof that every historical interval is populated. The eight excluded asset-scoped definitions and four extra research views are governed by the local eligibility/model files linked above.

| Category | Observed metric keys |
| --- | --- |
| accounts | `active`, `weekly-active`, `monthly-active`, `returning`, `reactivated`, `stickiness`, `retention-7d`, `retention-30d` |
| assets | `active`, `transferred-value` (asset), `corridors` (source_asset, destination_asset), `trustline-growth`, `trustline-removals`, `stablecoin-transfers` (asset), `stablecoin-volume` (asset) |
| payments | `direct`, `path`, `path-share`, `senders`, `receivers` |
| contracts | `active`, `callers`, `functions` (contract_id, function_name), `events`, `success-rate`, `failed-calls`, `instructions`, `read-bytes`, `write-bytes`, `storage-mutations` (durability, change_type), `resource-fees` |
| markets | `active`, `trades`, `base-volume` (base_asset, counter_asset), `quote-volume` (base_asset, counter_asset), `vwap` (base_asset, counter_asset), `liquidity` (venue, market_id, base_asset, counter_asset) |
| fees | `inclusion`, `resource`, `concentration`, `p50`, `p90`, `p95`, `p99` |
| ledgers | `capacity-utilization`, `peak-capacity`, `failure-codes` (code) |

The four local research views are `network/activity-hours`, `fees/distribution`, `ledgers/history-size`, and `transactions/types`. Asset-scoped exclusions are `assets/transferred-value`, `assets/corridors`, `assets/stablecoin-transfers`, `assets/stablecoin-volume`, `markets/base-volume`, `markets/quote-volume`, `markets/vwap`, and `markets/liquidity`.

### 3.8 Payment-flow investigation and account trust context

Evidence: [live investigator](https://stellarchain.io/investigate), [legacy controller/UI][v4-investigator], [evidence presentation][v4-flow-view], [exports][v4-flow-export], [case queue][v4-case-queue], [payment-flow API][api-flow]. Local [`useInvestigations`][local-personal] manages bookmarks, labels and saved views; its name does **not** mean a payment-flow investigator is implemented.

| Feature | Legacy status | This checkout | Remaining work |
| --- | --- | --- | --- |
| Basic account trust-context lookup | Live form, data blocked | Missing | I01; public identity/evidence context, not a safety certificate. |
| Advanced G-address/transaction investigation | Live form, data blocked | Missing | I01–I02. |
| Incoming/outgoing/both, operation type, ledger/date bounds | Live controls; Source validation | Missing | I02. |
| Exact source/destination asset and minimum-amount filter | Live controls; Source | Missing | I02. Full asset-only API targets are broader than the confirmed frontend form. |
| Bounded two-hop candidate paths | Live controls; Source/API; data blocked | Missing | I03. Require explicit bounds, fan-out/truncation and continuity qualifications. |
| Counterparty groups, asset totals, timeline, map and evidence table | Source; successful live results unavailable | Missing | I04. Account payment tabs only cover part of the required evidence. |
| Directory context, qualified signals, highlights and coverage limitations | Source | Partial public labels elsewhere; no investigation workflow | I04/A02–A03. |
| Shareable filters, cursor page navigation, clear/retry/focus behavior | Source | Missing for investigations | I02. |
| Current-investigation JSON/CSV and printable HTML report | Source | Missing | I05; export returned scope and limitations. |
| Browser-only case queue, watched targets, remove/reopen | Live empty queue and controls; Source persistence | Partial; generic local watchlist does not preserve network/target/watching case schema | I06/A05. |
| Case-queue import/export and concurrent-tab handling | Live controls; Source | Missing equivalent import/export | I06. No alerts/background monitoring are provided by legacy queue. |

### 3.9 Projects, partners, education, news, advertising, and installability

Evidence: [legacy projects][v4-projects], [project detail][v4-project], [partners][v4-partners], [partner administration][v4-partner-admin], [guides][v4-guides], [news][v4-news], [consent][v4-consent], [ads][v4-ads], [PWA worker][v4-sw], [sitemap][v4-sitemap]. No equivalent local routes were located for these sections.

| Feature | Legacy status | This checkout | Remaining work |
| --- | --- | --- | --- |
| Projects directory with categories/search/order and pagination | Live; backed by project/category API | Missing | C01. |
| Project details, website/GitHub, SCF rounds, awarded/team/grant facts and images | Live detail route; Source fields | Missing | C01. Preserve source and award-footnote meaning. |
| Partners directory and six category landing pages | Live wallets, exchanges, ramps, infrastructure, developer tools, advertising | Missing | C02. |
| Listing relationship disclosures, region/availability/network notes, safe external links | Live/Source | Missing | C02. Directory inclusion is not verification or endorsement. |
| Consent-gated aggregate partner click counting | Source/UI disclosure | Missing | C03; optional service write, separate from chain reads. |
| Partner admin unlock/sign-out, listing edits/validation/order/visibility, conflict handling | Live locked shell; Source editing behavior | Missing | B04. No admin credential was requested or used. |
| Partner click CSV by date range | Source authenticated API/UI | Missing | B04. |
| Getting-started, wallet companion address lookup, learn guides | Live | Missing | C04. Wallet companion is an address-to-explorer helper, not wallet connection or transaction submission. |
| News category filters/list/detail/external article link | Live | Missing | C05. The inspected news source is a hard-coded ten-article collection, not an automatically refreshed news feed. |
| Release/changelog content and discovery links | Live homepage | Missing equivalent release content | C06. |
| Donate flow | Live entry; Source address/QR and external checkout | Missing | C07. |
| Optional-cookie acceptance, decline, persistence and preference reopening | Live banner; Source preference events | Missing equivalent consent workflow; current app does not contain these ad/tracking integrations | C03. Required if those optional integrations are restored. |
| Consent-gated responsive Sevio placements | Source homepage/asset/guides, desktop/mobile zones and failure hiding | Missing | C08. Do not restore obsolete Coinzilla code as an extra current feature. |
| Installable manifest/icons, service-worker shell/static caching | Source; worker registration not functionally tested | Missing | O01; live/offline records must never appear newly current because HTML was cached. |
| Robots/sitemap metadata | Source | Partial; local entity/browser metadata exists, no robots/sitemap route located | O02. |
| Optional Sentry monitoring | Source configuration/README; production ingestion not verified | No equivalent integration located | O03 if maintaining operational parity; preserve optional configuration and avoid client secrets. |

## 4. Route and deep-link migration checklist

The existing product generates singular and alias routes that the new route tree does not accept. Permanent redirects or equivalent route handlers are needed, with validated identity/query translation. A generic homepage fallback is not parity.

| Legacy route family | Local destination / required behavior |
| --- | --- |
| `/tx/{hash}`, `/transaction/{hash}`, `/transactions/{hash}` | `/transactions/{hash}`; preserve hash and supported filters/anchors. |
| `/address/{id}`, `/account/{id}`, `/accounts/{id}` | `/accounts/{id}`; preserve supported legacy tab meaning, not just parameter spelling. |
| `/ledger/{sequence}`, `/ledgers/{sequence}` | `/ledgers/{sequence}`; reject invalid/zero identifiers appropriately. |
| `/contract/{id}`, `/contracts/{id}` | `/contracts/{id}`; translate history/WASM/storage/events tabs into current subroutes when possible. |
| `/liquidity-pool/{id}` | `/liquidity-pools/{id}`. |
| `/assets/{CODE-ISSUER}`, `/asset/{code}`, `/markets/{asset}` | Exact `/assets/{CODE:ISSUER}` or native `/assets/XLM`; preserve full identity, numeric legacy suffixes where meaningful, and supported asset tab. Ambiguous symbol-only forms require issuer selection. |
| `/markets?q=...` | New market view or `/assets` with its equivalent query/scope; do not discard search. |
| `/known-accounts`, `/accounts/directory` | New public account directory, distinct from the rich list. |
| `/add-label`, `/accounts/directory/update` | Same supported public-label entry, hosted locally or intentionally delegated to retained legacy service. |
| `/accounts/directory/order/{order_id}` | Safe order-status continuity; no order IDs need inventing to test. |
| `/statistics`, `/charts`, `/analytics`, `/price` | Explicit analytics/catalog destinations. `/charts` production/source mismatch must be resolved; do not reproduce accidental homepage fallback. |
| `/chart` | Metric catalog preserving supported legacy keys. |
| `/chart/{slug}` | Definition-aware metric destination from section 3.7; preserve bucket/range/window state or explain unsupported parameters. |
| `/charts/{chartId}`, `/analytics/{chartId}`, `/price/{chartId}` | Legacy source aliases Statistics rather than guaranteeing a selected metric; decide compatibility from actual incoming links and state. These do not currently match local two-segment metric routing. |
| `/effects`, `/effects/{id}` | Implement global effects and direct effect details. |
| `/graph`, `/graph/{address}` | Address graph landing/result or an explicitly equivalent graph tool. |
| `/investigate`, `/investigate/{account}`, `/scam-flow` | Investigator, preserving target/direction/network/bounds/cursor and recognized legacy aliases. |
| `/projects`, `/projects/{slug}` | Project directory/detail, preserving the legacy numeric project identity encoded in the route. |
| `/partners` and `/partners/{wallets,exchanges,ramps,infrastructure,developer-tools,advertising}` | Public partner directory and category destinations. |
| `/partners/admin` | Admin shell continuity, subject to retained service/authentication design. |
| `/getting-started`, `/wallets`, `/learn`, `/news` | Equivalent content/helper destinations. |
| Landing aliases `/account`, `/address`, `/tx`, `/transaction`, `/ledger`, `/contract`, `/asset`, `/liquidity-pool` | Inspect legacy query-based detail dispatch; support recognized query identities or send users to the appropriate search/catalog. Do not blindly assume they are all list pages. |
| `/404` | Preserve an appropriate not-found experience and HTTP semantics. |

- [ ] **R01 · P0 · URL compatibility:** Implement all applicable entity aliases above with direct-load, refresh, back/forward, encoded-identity, invalid-ID and no-redirect-loop coverage. Acceptance: a recorded legacy link corpus reaches the same entity on desktop/mobile without losing its identity.
- [ ] **R02 · P0 · State translation:** Translate legacy asset IDs, tabs, query-based detail URLs, market search, chart controls and investigator state. Acceptance: conflicting/ambiguous IDs are explained, issuers are never guessed, and unknown parameters do not create misleading state.
- [ ] **R03 · P2 · Search interaction:** Preserve the legacy `/` search shortcut and asset shortcuts where useful, alongside local Cmd/Ctrl+K; support keyboard-only opening, escape and focus restoration. Acceptance: typing inside inputs is unaffected.

## 5. Implementation TODO list

Each item is a proposed addition or migration task, **not a claim it was implemented**. Dependencies reference other IDs. Frontend additions should reuse the installed shell/shadcn controls, existing hooks, source adapters and tests. Effort is best estimated per vertical slice after its data contract is agreed; upstream indexing work can dominate a small UI change.

### 5.1 Network and data foundation

Evidence: [network configuration][v4-network], [legacy service client][v4-api-client], [current relay][local-relay], [architecture](../ARCHITECTURE.md).

- [ ] **N01 · P0 · Resolve multi-network scope:** Record how full legacy Mainnet/Testnet/Futurenet parity will be provided: supported local networks or explicit navigation to retained network deployments. Acceptance: this is an explicit compatibility decision; the Mainnet-only invariant is updated only in an implementation task authorizing that expansion. A static Mainnet badge is not a completed network switcher.
- [ ] **N02 · P1 · Network-aware reads and persistence:** After N01, carry network through provider selection, SDK passphrase, caches, SSE/polling, saved entities, URLs and preferences. Acceptance: switching cannot reuse another network's entity/history cache or silently fall back to Mainnet. Failed/unsupported networks remain explicit.
- [ ] **N03 · P1 · Wrong-network and hostname behavior:** After N02, retain intentional `testnet.`/`futurenet.` behavior and entity-not-found recovery. Acceptance: network changes preserve valid investigation context and disclose when an entity is only found elsewhere.
- [ ] **D01 · P0 · Define retained backend ownership:** Map each missing feature to an Orion extension or a narrowly scoped adapter for the retained `v4-api`. Acceptance: API contract, provider owner, freshness, coverage, pagination and rollout are recorded. Do not add an arbitrary proxy or silently change the existing read destination. Public reads and commercial/admin writes remain separate boundaries.
- [ ] **D02 · P1 · Add response/pagination adapters:** After D01, support actual JSON-LD `member`/`totalItems`/`view` and custom response shapes, content negotiation, page/keyset/offset cursors, cancellation, ETags and 429/503 handling. Acceptance: frozen real-shape fixtures cover empty, malformed, partial and unavailable responses; no sample/zero fallback enters live paths.
- [ ] **D03 · P1 · Preserve API consumers and upstream operations:** Reconcile section 7 with existing external API clients and separately operated services. Acceptance: retained endpoints remain supported or have documented migrations, and required indexes/import jobs have observable freshness/backfill ownership. API-only argument-usage functionality is assessed separately from frontend work.
- [ ] **D04 · P0 · Recover legacy upstream health:** Have the backend owner investigate the observed contract 500s and statistics/payment-flow 503s, and correct the contract error/not-found distinction. Acceptance: representative successful/empty/error responses are observed from the real deployment; a frontend retry button alone does not close this item.

### 5.2 Homepage and public identity

- [ ] **H01 · P1 · Restore XLM market summary:** Expose spot/24h change and available market-cap, fiat volume, circulating/total supply and dominance in the appropriate overview context. Reuse Orion CEX fields where equivalent. Acceptance: price source, timestamp, units and missing fields are explicit; DEX/USDC and CEX/USD never share an unlabeled number.
- [ ] **H02 · P1 · Restore network/market facts:** Add missing SDEX/trade/catalog totals, supply/burn/SDF-mandate/fee-pool facts and relevant links. Depends on D01. Acceptance: definitions identify network, 24h window or snapshot, included universe and completeness; no inferred totals from a loaded page or stale global market cap.
- [ ] **H03 · P1 · Restore categorized homepage activity:** Provide direct payment/swap/contract activity filters and corresponding live records, with timestamp/participants/asset amount and drilldown. Acceptance: source evidence determines movements, failed attempts are qualified, and filtering does not confuse operations with transactions. Preserve existing stable previews and pause/hidden-tab behavior.
- [ ] **H04 · P2 · Restore exact-asset quick starts:** Add useful legacy asset shortcuts and discovery links. Acceptance: each shortcut includes the correct native/issuer identity and works on narrow mobile layouts.
- [ ] **A01 · P1 · Build the public account directory:** Add a catalog separate from the rich list, with server-backed label/address search, sorting, pagination and source-backed counts. Depends on D01–D02. Acceptance: accounts outside the loaded/top-ranked subset can be found; “no matches” differs from unavailable indexing.
- [ ] **A02 · P1 · Restore public identity metadata:** Integrate public name, source, verification status and applicable update facts consistently in directory/entity/preview views. Acceptance: user-defined, independently verified, self-declared domain, unknown and personal labels remain distinguishable. Retain current local source labels.
- [ ] **A03 · P0 · Preserve source-backed risk context:** Integrate authoritative scam/hack/malicious/spam flags, visible account/issuer warnings and appropriate outbound-link treatment. Depends on D01/A02. Acceptance: personal labels cannot create public flags, absence of a flag does not imply safety, and no hidden heuristic becomes an account-level verdict. Avoid copying brittle substring matching as the data contract.
- [ ] **A04 · P1 · Add native balance-change summary:** Where coverage permits, expose the legacy 24h native-unit balance change separately from portfolio/USD movement. Acceptance: period bounds, valuation reference and incomplete history are disclosed; price movement alone is not labeled a deposit/withdrawal.
- [ ] **A05 · P0 · Migrate browser research state:** Import legacy `stellarchain_favorites` records into local `stellarchain:investigations:v1` without overwriting current entities/labels/views; handle case queue and network/theme preferences as applicable. Acceptance: idempotence, deduplication, timestamps/labels, corrupt/storage-full cases and concurrent-tab edits are covered. Cross-origin moves need explicit import/export; JavaScript cannot read another origin's localStorage.

### 5.3 Effects, traces, and graph exploration

- [ ] **E01 · P1 · Add global effects browsing:** Add `/effects` with supported type/category/account filters, exact amounts, linked operations/accounts/transactions, refresh and continuation. Acceptance: order/cursors remain strings and loaded-page filters disclose their scope; unavailable data is not an empty chain.
- [ ] **E02 · P1 · Add effect deep links:** Add `/effects/{id}` with decoded fields, parent operation/transaction/account and raw source record. Depends on E01/D01. Acceptance: IDs resolve against the correct parent/index and not-found differs from provider failure.
- [ ] **T01 · P1 · Add decoded Soroban invocation traces:** Extend transaction metadata inspection with nested calls/returns, contract IDs, typed args and return values. Acceptance: decode failures/expired or unavailable diagnostics stay explicit; raw XDR remains accessible and a trace is never synthesized from a function name.
- [ ] **T02 · P1 · Add transaction contract-event/state inspection:** Present supported emitted/diagnostic events and state changes with evidence links and operation context. Acceptance: diagnostic versus committed events, transaction success and available metadata version are distinguished; preserve exact values and existing balance-change/resource panels.
- [ ] **G01 · P1 · Restore wallet transaction-graph workflow:** Add `/graph` and address graph exploration, node/edge details, pan/zoom/selection and linked evidence. Acceptance: bounded requests/nodes/depth and observed scope are visible, duplicate operations are not double counted, asset identities remain separate, and users can inspect a table alternative on mobile/keyboard. Do not copy the legacy graph's addition of different asset amounts into an “XLM” edge total.

### 5.4 Asset markets and liquidity pools

- [ ] **M01 · P1 · Restore complete market-directory fields/sorts:** Add available market price/score/rank/cap/volume/trade-count views and controls without replacing current established/all/watchlist modes. Depends on D01. Acceptance: each sort is server-backed over the declared universe, numeric fields retain definitions, and 24h statistics are not substituted with 30D quality scores.
- [ ] **M02 · P1 · Add asset market summaries and performance:** Add available market cap/FDV/volume, interval changes/high-low and trading facts. Acceptance: price×supply is labeled as a derived estimate with supply scope; missing max/circulating supply or price remains unavailable, not infinity/zero by default.
- [ ] **M03 · P1 · Add per-asset DEX OHLC/volume charts:** Support legacy intraday interval choices and relevant price/volume views alongside current daily history. Acceptance: buckets are actual DEX trade aggregations for exact base/counter identities; XLM CEX candles and daily VWAP are not repurposed as issued-asset intraday OHLC.
- [ ] **M04 · P1 · Add streaming order books:** Show bids/asks, level amounts, prices, spread, pair identity, refresh/reconnect and unavailable states. Acceptance: pair orientation is correct; decimal strings are preserved, crossed/invalid/stale books are qualified, only visible instances stream, and route changes release streams.
- [ ] **M05 · P1 · Add asset trading-pair discovery:** Show observed pairs/venues, exact counter assets, available price/volume/liquidity and drilldowns. Acceptance: discovery is not limited to known hard-coded assets or mislabeled as an asset's historical price page.
- [ ] **M06 · P1 · Add executed-trade history:** Add exact base/counter quantities, price, account/offer/pool context, time, transaction link and pagination. Acceptance: transactions, payments/transfers, offers and actual executed trades remain distinct; routed trades do not imply that one venue executed the entire path.
- [ ] **M07 · P1 · Close holder-coverage dependency:** Reconcile the legacy holders workflow with current Orion holders and contract balances. Acceptance: coverage/as-of/native-versus-issued semantics and precise denominators are established; rejected/incomplete indexes keep a clear unavailable/observed state. A list of sampled payment recipients is not a holder ranking. Extend the existing holders implementation rather than duplicating it.
- [ ] **M08 · P2 · Add read-only USD converter:** Support both input directions and swap/reset behavior. Acceptance: asset identity, reference source, date and approximate conversion are clear; unpriced assets cannot generate a fake result.
- [ ] **M09 · P1 · Restore rich asset metadata:** Add available TOML description, issuer/organization website, anchor/redemption/documentation/reserve links and source timestamp. Acceptance: external URLs are validated; issuer-provided text is attributed and does not create an independently verified badge. Integrate A03 warning behavior.
- [ ] **P01 · P1 · Add pool trades:** Add a pool-specific executed-trades view with exact pair amounts/price, timestamp, evidence links and continuation. Acceptance: results come from the pool trade collection, not all routed path-payment operations mentioning an asset.
- [ ] **P02 · P1 · Add pool effects:** Add deposits/withdrawals/share/account effect detail with continuation. Acceptance: effects retain operation identity and do not count the same trade twice.
- [ ] **P03 · P1 · Add pool transactions:** Add deduplicated parent-transaction history with status, fees and operations. Acceptance: pagination is stable and a transaction with multiple pool operations appears once in the transaction view. Retain local overview/reference charts and Activity.

### 5.5 Soroban parity

- [ ] **S01 · P1 · Restore semantic contract discovery:** Add supported name/symbol search, token/verified/category filters and missing total-transaction/asset-code sorts. Depends on D01/S02. Acceptance: executable type, token identity, semantic category and source verification remain separate facts; filtering is not over just a loaded page.
- [ ] **S02 · P1 · Integrate source and SEP-55 provenance:** Map published source, matched WASM hash, verification status, pinned repo/commit/attestation and applicable checked/error facts into the existing source workspace and directory. Acceptance: absent evidence is unavailable; original source, indexed text, unverified publication, instruction Rust and SDK reconstruction never share a verification claim.
- [ ] **S03 · P1 · Add binary WASM download:** Offer download of the exact locally validated deployed bytes. Acceptance: filename, hash, byte count and MIME type match the inspected artifact; SAC/built-in executable shows an appropriate explanation instead of a fake WASM file.
- [ ] **S04 · P1 · Complete token/SAC presentation:** Add available token identity/decimals/native-asset/issuer facts using the existing contract model. Acceptance: built-in SAC and WASM token implementations are distinct; unknown supply/admin information is not inferred from method names.
- [ ] **S05 · P1 · Add both contract balance directions:** Add token-holder balances and tokens held by a contract, with exact raw/decimal amounts, summary scope and independent pagination. Acceptance: transfer-derived indexed balances are identified as such, asset decimals are validated, and unavailable collection history is not labeled current complete state.
- [ ] **S06 · P1 · Add SAC balance reconciliation:** Compare available token index and market/state facts with explicit as-of/identity/coverage. Depends on S04–S05. Acceptance: a difference in scope is not called an accounting mismatch or proof of missing funds.
- [ ] **S07 · P1 · Reconcile full event payloads:** Compare legacy lazy event details against current decoded topics/data/JSON; add any missing full-payload fetch/display. Acceptance: large events can be inspected without requiring every list row to preload its entire payload, preserving cancellation and pagination.

### 5.6 Historical metric and investigation parity

- [ ] **Q01 · P1 · Implement a legacy metric compatibility map:** Account for all 21 keys in section 3.7 and their route/query contracts. Acceptance: every key reaches an equivalent explicitly defined series, a qualified related view, or a documented retirement notice; none silently maps to a metric with a different unit/population.
- [ ] **Q02 · P1 · Supply missing historical series/granularity:** Add the absent native payment/XLM-side DEX volumes, historical rates/ratios/close times, creation/merge series, fee sums/limits and source-account counts, with 5m/1h/1D where retained. Depends on D01/D04. Acceptance: correct weighting, completed UTC buckets, bounded windows/backfill, exact fee units, coverage and no synthetic history. Data-side work is required where Orion does not supply these series.
- [ ] **Q03 · P1 · Restore scoped metric CSV export:** Add an explicit export matching the displayed page/selection. Acceptance: CSV records network, metric definition, units, UTC window/granularity, exact values and missingness; exported scope is clear and spreadsheet-formula injection is handled. A selected-page export must not claim full history.
- [ ] **I01 · P1 · Add investigator routes/basic mode:** Provide public account-context lookup and advanced entry points, independent of bookmark management. Depends on D01/D04/A02. Acceptance: valid G-addresses resolve to source-backed context or an explicit error; UI wording makes no fraud/safety guarantee.
- [ ] **I02 · P1 · Add advanced filters and pagination:** Support account/transaction targets, direction, allowed operation types, paired ledger/UTC bounds, exact source/destination asset and minimum amount, URL persistence, cursor reset and retry. Acceptance: validation and pagination reproduce one defined query and do not mix cached targets/networks.
- [ ] **I03 · P1 · Add bounded two-hop paths:** Require account target and complete ledger/date bounds. Acceptance: returned paths show time/asset continuity, fan-out/truncation and source evidence; candidate paths are not described as proof of control or funds continuity.
- [ ] **I04 · P1 · Add investigation result views:** Add grouped counterparties/assets, timeline/map, exact evidence table, page summary, directory flags, qualified signals and limits. Acceptance: views reconcile to the same returned page, preserve asset identity and disclose omitted/partial history; legacy score/level is not presented as an account risk rating.
- [ ] **I05 · P1 · Add investigation exports:** JSON, CSV and printable HTML with filters/network/coverage/as-of and exact evidence. Acceptance: export matches the selected returned scope and escapes chain/label content; printing does not require a server write.
- [ ] **I06 · P1 · Add case-queue import/export:** Preserve legacy network/target/savedAt/watching fields, reopening/removal and concurrent-tab behavior. Acceptance: schema/version/limit validation, merge/deduplication, storage failures and legacy import are covered; no implied background alerts or cloud sync.

### 5.7 Content, commercial workflows, and operations

These are real product gaps. Implementing chain writes, payment/order mutations, reporting/admin writes or new upstream destinations requires a future task authorizing that work under the repository's current boundaries. The audit does not perform those actions. A supported link to a retained legacy service can satisfy a workflow if that is the documented migration decision.

- [ ] **C01 · P1 · Restore project directory/detail:** Integrate categories, search/order/pagination, project content/images, SCF rounds, awards, team/grant facts and official links. Acceptance: the data source and footnotes are preserved; unavailable awards do not become zero. Include old detail URLs.
- [ ] **C02 · P1 · Restore public partner directory:** Add all six category pages and listings with relationship/availability/region/network notes and validated external destinations. Acceptance: no implied endorsement and category deep links/direct loads work.
- [ ] **C03 · P1 · Add optional-service consent lifecycle:** If restoring ads/click tracking, preserve accepted/declined/unset, preference reopening, persistence/migration and failure feedback. Acceptance: declining does not prevent exploration; ads and optional aggregate partner-click writes only run after the applicable consent and stop on withdrawal.
- [ ] **C04 · P2 · Restore guides and wallet companion:** Add getting-started/learn content and address-to-explorer helper with real supported routes/networks. Acceptance: read-only wording is accurate, mobile navigation works, and there is no fake wallet connection/signing functionality.
- [ ] **C05 · P2 · Restore news browsing:** Add equivalent article list/category/detail/external-link behavior. Acceptance: articles have attribution/dates and the editorial update mechanism is stated; the legacy static list must not be described as a live feed.
- [ ] **C06 · P2 · Restore release/discovery content:** Provide release/changelog browsing and connect all supported ecosystem destinations in navigation/footer. Acceptance: release history is real and sourced; no invented releases or placeholder links.
- [ ] **C07 · P2 · Restore donation entry:** Add the authorized address/QR/copy/external-checkout presentation or supported retained-service link. Acceptance: destination and network are confirmed configuration, external navigation is clear, and ordinary explorer browsing stays read-only.
- [ ] **C08 · P2 · Restore current advertising placements:** After C03, integrate supported Sevio homepage/asset/guide placements and desktop/mobile sizing. Acceptance: one loader, visible placement registration, navigation cleanup, narrow-screen omission and load-failure hiding; no automatic revival of obsolete Coinzilla slots.
- [ ] **B01 · P1 · Restore public-label submission:** Retain user-defined versus organization verification options, account/label/email validation, order handoff and service explanation. Depends on D01/A02. Acceptance: an order is created only by explicit user action in an authorized implementation; a browser personal label is not published metadata.
- [ ] **B02 · P1 · Restore order-status continuity:** Support existing order URLs, server state, expiry, payment-monitor identity, resume/reconnect and status refresh. Acceptance: all states are sourced from the server, active network is correct and historic links remain usable; do not create a production order as an audit/test fixture.
- [ ] **B03 · P1 · Retain server payment/order processing:** Coordinate payment-event validation, amount/memo/account rules actually used by the retained service, idempotence, label publication, organization review and email/support notifications. Acceptance: tests use controlled non-production fixtures and no client-only payment flag can publish a public label. Do not assume a payment QR/memo schema the current API does not return.
- [ ] **B04 · P2 · Restore partner administration:** Retain token unlock/sign-out, validated add/edit/remove/order/visibility/relationship fields, revision conflicts, unsaved-change protection and date-bounded click CSV. Acceptance: server authorization/revision handling is preserved, credentials stay out of bundles/storage/logs and unauthenticated public directory access is separate.
- [ ] **B05 · P2 · Preserve authorized report-management compatibility:** Decide where the API's authenticated scam-report/form/signed-link workflows remain hosted. Acceptance: existing authorized administrative consumers have continuity and auditable server changes; no generic public report button is invented from an API-only mutation.
- [ ] **O01 · P2 · Restore installability safely:** Add manifest, icons and registration/update behavior if retaining the legacy PWA capability. Acceptance: install/upgrade works; offline shell clearly marks data unavailable/stale, and active chain/API responses are not represented as current offline evidence.
- [ ] **O02 · P1 · Restore discoverability metadata:** Add robots/sitemap/canonical metadata for the final supported routes and redirects, preserving current per-entity browser titles. Acceptance: actual XML/text responses and destination URLs validate; do not copy the legacy broad robots policy onto private admin surfaces without review.
- [ ] **O03 · P2 · Reconcile production diagnostics:** Decide whether to retain optional Sentry/runtime error reporting and add source-availability/freshness observability for critical backend jobs. Acceptance: configuration is optional, public UI errors remain useful without telemetry, and production ingestion is verified separately from a configuration file's existence.

## 6. Local capabilities to preserve

These are already implemented in this checkout and should not be mistaken for tasks to add. This list is a preservation inventory, **not a fresh full-suite pass**.

| Current capability | Concrete local implementation |
| --- | --- |
| Completed-day overview, daily payment chart, observed rolling live metrics and stable expandable record previews | Overview at the time of review (`src/components/explorer/overview-network.tsx`), [record previews](../../src/components/explorer/overview-records.tsx) |
| Account aggregate activity, calendars/custom bounds, evidence drilldown, removed-account history | [Account](../../src/components/explorer/account-detail.tsx), [history](../../src/components/explorer/account-history.tsx), [activity hook](../../src/hooks/use-account-activity.ts) |
| Dated account USD valuation with priced/unpriced coverage and provisional days | [Value history](../../src/hooks/use-account-value-history.ts), [account valuation](../../src/hooks/use-account-valuation.ts) |
| Sponsorship-aware minimum reserves, available XLM, liabilities, exact balances and issuer identity | [Account domain model](../../src/lib/entity-breakdown.ts), [balances](../../src/lib/account-balances.ts) |
| Offers, issued assets, claims, pool positions, account data, signers and configuration | [Account resources](../../src/components/explorer/account-resources.tsx), [configuration](../../src/components/explorer/account-configuration.tsx) |
| Exact rich-list ranking, burn exclusion, concentration, expandable previews and personal annotations | [Rich list][local-rich], [ranking model](../../src/lib/rich-list.ts) |
| Established-issuer evidence, expiring identity reviews and validated market-quality ranking | [Asset identity](../../src/lib/asset-identity.ts), [ranking][local-asset-ranking] |
| Dedicated native/issued-asset transfer index, exact movement records, supporting operation/transaction links and coverage | [Transfer adapter](../../src/lib/asset-transfers.ts), [transfer UI](../../src/components/explorer/asset-evidence.tsx); concurrent implementation reviewed as source only |
| Claimable-balance directory/detail, predicates and account-scoped claims | [Claims][local-claims], [entity adapters](../../src/lib/stellar.ts) |
| XLM CEX USD/BTC candles/area/history, exact reference arithmetic, dated transaction/fee USD estimates | [CEX model][local-cex], [price chart](../../src/components/explorer/cex-price-chart.tsx), [transaction value](../../src/lib/transaction-value.ts) |
| Analytics completed UTC windows, prior-period comparisons, daily/weekly/monthly/quarterly aggregation, calendar/period tables and URL state | [Analytics][local-analytics], [range/aggregation](../../src/lib/analytics-model.ts), [period breakdown](../../src/components/explorer/analytics-period-breakdown.tsx) |
| Hourly activity, fee histogram validation, chain-history size, transaction-family and exact operation-type research | [Aggregate models][local-aggregates], [aggregate UI](../../src/components/explorer/analytics-aggregate-metric.tsx) |
| Exact transaction fees, fee bump inner/outer/payer facts, signed resource budgets, outcome/operation decoding and raw XDR | [Transaction][local-tx], [metadata model][local-tx-model], [envelope decoding](../../src/lib/envelope-details.ts) |
| Ledger paid-fee reconciliation, outcome counts, classic capacity qualification and lazy secondary tabs | [Ledger][local-ledger], [capacity](../../src/lib/ledger-capacity.ts), [ledger records](../../src/components/explorer/ledger-records.tsx) |
| Contract usage-period leaderboard, calls, events, storage/interface, TTL/code identity and research coverage | [Contract][local-contract], [directory][local-contract-directory], [contract model](../../src/lib/contract-detail.ts) |
| Hash-checked local WASM decompiler, Instruction Rust and SDK Rust, explicit method coverage, progress/stop/rerun, cache, warnings and code navigation | [Decompiler][local-decompiler], [workspace](../../src/components/explorer/contract-decompilation.tsx), [engine manifest](../../public/decompiler/manifest.json) |
| Shared multi-tab streams, rate-limit recovery, cancellation, bounded caches and hidden-tab suspension | [Live worker](../../public/stellar-live-worker.js), [network hook](../../src/hooks/use-stellar-network.ts), [relay][local-relay], [query hook](../../src/hooks/use-explorer-query.ts) |
| Multi-entity watchlists, personal labels, saved filters/views and recent searches | [Persistence][local-personal], [saved-state validation](../../src/lib/investigations.ts), [watchlist](../../src/components/explorer/watchlist-page.tsx) |

The local research archive specified relevant data contracts for account
history (`docs/ALL-HISTORY-API-SCOPE.md`), account value history
(`docs/ACCOUNT-VALUE-HISTORY-API-SCOPE.md`), activity
(`docs/ACTIVITY-API-SCOPE.md`), analytics (`docs/ANALYTICS-API-SCOPE.md`),
asset ranking (`docs/ASSET-RANKING-API-SCOPE.md`), contracts
(`docs/CONTRACTS-API-SCOPE.md`), holder design (`docs/ASSET-HOLDERS-DESIGN.md`),
and known upstream limitations (`docs/UPSTREAM-DEFECTS.md`). The current
[Orion and Preview guides](../README.md#orion-and-preview) track upstream
requirements. The audit excluded historical test results from its fresh evidence.

## 7. Backend/API capability reconciliation

This is an inventory of the inspected backend source, **not** a statement that every endpoint currently succeeds or must be reimplemented here. Keep the separately deployed API if it remains the supported provider. Source paths are pinned in the references.

| API family / methods | Existing purpose | Local relationship and migration dependency |
| --- | --- | --- |
| `GET /` | API/external-service health and RPC status | No equivalent health aggregation in local relay; D03/O03 if retained operationally. |
| `GET /api/coins/stellar` | Cached CoinGecko coin/global data and Stellar dashboard supply facts | Local Orion CEX price API supplies part; H01–H02 need remaining equivalent facts/provenance. |
| `GET /v1/accounts`, `/v1/accounts/{address}` | Public labels/verification, account metrics/state/activity | Local Orion ranking/account state covers part; A01–A04/D02. |
| `GET /v1/accounts/{address}/{transactions,operations,effects}` | Indexed account history with supported pagination | Local Orion scoped collections/history already exist; preserve access/coverage and migrate external callers only where needed. |
| `GET /v1/accounts/{address}/statistics` | Account metric intervals/history | Local daily activity/value APIs are not the identical schema; A04/D03. |
| `GET /v1/assets`, `/v1/assets/{assetKey}`, `/v1/assets/{assetKey}/statistics` | Issuer-specific asset/TOML/market/state/history | Local asset catalog/state and daily price references cover part; M01–M09/D02. Preserve legacy asset-key suffixes where meaningful. |
| `GET /v1/market/assets`, `/v1/market/overview` | Market snapshots, ranks, quotes, volumes and market/network summary | No equivalent full local market-snapshot schema/UI; H02/M01. Use actual current pagination response, not only README examples. |
| `GET /v1/statistics/network`, `/v1/network-metrics` | Overview and windowed metric buckets | Local Orion statistics/aggregate endpoints differ; Q01–Q03. Legacy requests require bounded `windowDays`; snapshot data was unavailable. |
| `GET /v1/payment-flow/investigation` | Page-scoped classic payment-flow evidence, asset filters and bounded two-hop candidates | Missing local workflow/data adapter; I01–I05. Asset-only reads need a separately populated asset-side model and are not proof of complete history. |
| `GET /v1/trace/address/{id}`, `/v1/trace/tx/{hash}` | Compatibility aliases over payment-flow investigation | D03/R02/I01; these are not Soroban execution traces. |
| `GET /v1/contracts`, `/v1/contracts/{contractId}` | Contract catalog/metadata/source-verification facts | Local Orion contract records differ; S01–S02. Sampled production legacy reads returned 500. |
| `GET /v1/contracts/{id}/transactions` | Indexed contract invocation/transaction records | Local Calls and Transactions already cover related behavior; preserve pagination/full parameters. |
| `GET /v1/contracts/{id}/events`, `/events/{eventId}` | Event summaries and lazy full event payload | Local events cover part; S07 checks full-payload parity. |
| `GET /v1/contracts/{id}/storage`, `/activity` | Contract state and observed activity | Existing local related views; compare exact returned scope, not field labels alone. |
| `GET /v1/contracts/{id}/balances`, `/holder-balances` | Token-holder balances and contract token holdings | S05–S06; distinct collections, raw units, offset/summary scope. |
| `GET /v1/contracts/{id}/argument-usages` | Indexed argument-reference occurrences and matched paths | API-only confirmed source capability; D03. Active UI consumer not located. |
| `GET /v1/contracts/{id}/wasm` | Deployed binary download | Local code read validates bytes; S03 exposes download. |
| `POST /v1/contracts/{id}/decompile` | Server decompile trigger | Local worker reconstruction is already a better-fit read-only equivalent. Keep API compatibility only if external clients depend on it; no POST was invoked. |
| `GET /v1/projects`, `/v1/projects/{id}`, `/v1/projects/categories` | Search/filter/order/content for SCF projects | C01; network-independent catalog in frontend client. |
| `GET /v1/partners` | Public active category/listing catalog | C02; returned 200 in the audit. |
| `POST /v1/partner-clicks` | Consent-gated aggregate click counter | C03; requires optional-service write boundary, not Orion chain relay. |
| `GET/PUT /v1/admin/partners`, `GET /v1/admin/partner-clicks.csv` | Authorized catalog replacement with revision checks and click export | B04; do not expose admin credentials through generic client configuration. |
| `POST /v1/orders`, `GET/PATCH /v1/orders/{id}` | Label-order creation/status/server payment confirmation | B01–B03; preserve expiry, idempotence and server validation; no production order was created/read by guessed ID. |
| `POST /v1/scam-reports`, `GET /v1/scam-reports/link`, `GET/POST /v1/scam-reports/form` | Authorized report/label management, signed links and form | B05; the signed-link GET can mutate labels after authorization. **Do not probe it as a supposedly harmless read.** No report endpoint was exercised. |

Backend data/operations that must remain owned somewhere include known-account/metric imports, public-directory enrichment, project/image imports, CoinGecko cache warming, market snapshots/TOML enrichment, contract ledger ingestion and derived transaction/event/storage/balance/argument indexes, executable/SEP-55 metadata refresh, network metrics/account summaries/asset-market history, payment-flow events/asset-side extraction, and order payment monitoring/email. Source has commands for these; their existence does not establish that backfill completed or current jobs are healthy. See [backend commands][api-commands], [order processing][api-orders], [partner API][api-partners], and [report controller][api-reports].

## 8. Delivery sequence and exit criteria

1. **Freeze a reproducible baseline:** record the target source/deployment snapshots, supported networks, external-service ownership and route/input corpus. Resolve D01/N01 before dependent adapters. Preserve existing browser state and old links with R01/R02/A05.
2. **Restore core read workflows:** global effects/traces/graph, public directory/risk context, trading tools, pool collections and contract metadata/balance views. Build vertical slices against real or frozen provider contracts; unavailable production services remain visible dependencies.
3. **Reconcile analytics and investigations:** implement the metric-by-metric map and exact investigator behavior, then verify successful production-like evidence after D04. Do not use chart counts or bookmark components as proof of functional parity.
4. **Restore the broader product:** projects/partners/guides/news/release/donation surfaces and authorized commercial/admin workflows, then consent-dependent integrations, metadata and PWA/diagnostic behavior.
5. **Run migration acceptance on the same final snapshot:** update this checklist with evidence or specific retirement decisions. Keep current enhancements in section 6 as regression requirements.

- [ ] **V01 · P0 · Create an evidence-linked parity acceptance matrix:** Every inventory gap maps to a TODO, retained service, or explicit retirement; every implemented TODO records changed files, provider contract, tests and observed limitations. No completion percentage without a fixed disclosed denominator.
- [ ] **V02 · P1 · Add deterministic behavior regressions as implementation lands:** Cover route/query translation, exact IDs/amounts, public-versus-personal labels, old storage import, API shapes/pagination, missing coverage, two-hop/export limits, and service failures. Fixtures stay in tests.
- [ ] **V03 · P1 · Verify desktop/mobile and keyboard journeys:** Check direct legacy deep links, search, navigation, filters, continuation, charts, inspectors, focus restoration, error/retry and saved state across widths. Newly restored tools must not overflow or hide essential identity/coverage on mobile.
- [ ] **V04 · P1 · Run the required final application gates:** `npm run lint`, `npm test`, `npm run typecheck`, `npm run build`, and relevant `npm run test:e2e` against a known running build. Inspect actual output and record exact source/build and environment. Add locked Rust/roundtrip/artifact checks only if decompiler code/artifacts change.
- [ ] **V05 · P1 · Verify real provider evidence separately:** Sample successful, empty, partial, unavailable and paginated production-like responses; reconcile representative counts/fees and record as-of coverage. Passing mocked/browser fixtures does not establish index completeness or operational health.
- [ ] **V06 · P0 · Protect the migration boundary:** Verify no production chain writes, unintended public-label/order/admin mutations, arbitrary upstream proxying, credential exposure, silent sample fallback, or loss of preexisting saved state. Commercial/admin tests need a controlled authorized environment.

Full parity is achieved when every applicable legacy capability is reachable with equivalent behavior/data semantics, every accepted legacy link/input is handled, personal data survives, production dependencies have evidence-backed availability, and the current capabilities in section 6 still work. A deliberate retirement must be named and accepted as a product change; it is not silently counted as parity.

## 9. Capabilities not established as working legacy requirements

Do not expand the checklist based solely on suggestive files, component names, README promises, or null-filled specialist panels:

- Active contract loaders supply `accessControl`, `nftInfo`, `vaultInfo` and some metadata as `null`; specialist helpers/cards are dormant on the inspected path. NFT galleries, vault dashboards and generalized admin/paused detection are not verified deployed features.
- The legacy graph uses bounded BFS, but labels aggregated edge amounts as XLM while iterating generic payment amounts. Preserve graph exploration, not that unsafe aggregation.
- The news page contains an authored static list; an automatic news ingestion service was not found.
- Coinzilla source remains, but current documented homepage/asset integration is Sevio. Do not count both as required current providers.
- Case watching/favorites are browser-local. Email/push alerts, cloud account sync and continuous background investigation are not working legacy features.
- Wallet companion is a helper; wallet signing, swaps, deployment and payment submission are not inferred requirements.
- A source repository link, matching WASM hash, public account name, TOML file, type/category or decompiler output alone does not establish verified ownership, reproducible source, complete indexing or execution equivalence.
- Disabled metric catalog keys, asset-only investigator API possibilities and argument-usage resources are recorded as API scope; they are not all confirmed active frontend controls.
- No complete production deployment provenance, Testnet/Futurenet operational parity, authenticated partner administration, paid-label completion, signed reporting, offline/PWA lifecycle, or complete contract-source verification was established by this audit.

## 10. Audit verification and maintenance record

This audit was prepared with material AI assistance (Codex). It inspected the actual local/remote source and performed representative browser and public HTTP reads. The report is a review artifact for a contributor to assess; it is not independent human approval.

Observed environment: macOS 26.5.2 arm64, Node `v26.7.0`, npm `11.19.0`, Chrome through Playwright, `en-GB`/UTC browser context, desktop 1440×1000 and mobile viewport 390×844. The project's prescribed application runtime is Node 24; this task did not certify the application on Node 26.

Audit actions:

- Inspected initial/final git status, HEAD/logs, relevant dirty-source boundaries, architecture/contribution guidance and existing research contracts. Only this report was added by this task.
- Cloned both public repositories outside the checkout and pinned the inspected SHAs. Inventoried 68 legacy page entries and 24 local page entries; inspected shared feature/data implementations and API route/resource declarations.
- Captured 82 browser observations across two passes (63 initial and 19 focused), including duplicate/alias/mobile checks. These are **observations, not 82 passing automated tests**. The initial mechanically selected `/ledger/0` sample was invalid; the focused pass used valid ledger `65482606` for both products. The invalid sample is not used to assess ledger parity.
- Sampled legacy API reads with the actual required Accept header; recorded 200/500/503 outcomes and observed `/statistics` Orion catalog data. No authenticated, order/report/payment, decompile-trigger or chain-write flow was run.
- Checked this document's links, task references, route inventory and whitespace, and ran `npm run test:workflow`; final results are recorded in the validation note below.

Full application lint/unit/typecheck/build/e2e, PHP/Cargo suites, decompiler roundtrip/conformance, live cross-network, authenticated mutation and PWA/offline tests were **not run for this documentation-only task**. Historical reports in this repository are useful context, not fresh evidence for this inspected snapshot.

Changelog exemption: documentation-only feature inventory and implementation backlog; no product/runtime behavior changed. Existing unrelated modifications and commits were left intact.

### Validation note

On 14 November 2026 UTC, `npm run test:workflow` passed **15/15 tests**, exit 0, on Node `v26.7.0`/npm `11.19.0`. The report-only link/reference/table validator passed: 68 local link targets, 49 pinned upstream source targets, unique task IDs and no unresolved task references. `git diff --check` passed, exit 0; the new report was also checked directly for trailing whitespace. No application scripts or runtime files were changed by this task.

## Source references

Repository links below pin the audited upstream versions. Local links refer to the inspected working tree and will evolve with future implementation. Live URLs are point-in-time observations, not immutable evidence.

[v4-navbar]: https://github.com/stellarchain/v4/blob/f80deac9736ed6c4dfba7d7fcd13bc490ae6a6bf/src/components/desktop/DesktopNavbar.tsx
[v4-network]: https://github.com/stellarchain/v4/blob/f80deac9736ed6c4dfba7d7fcd13bc490ae6a6bf/src/lib/network/config.ts
[v4-search]: https://github.com/stellarchain/v4/blob/f80deac9736ed6c4dfba7d7fcd13bc490ae6a6bf/src/lib/searchRouting.ts
[v4-home]: https://github.com/stellarchain/v4/blob/f80deac9736ed6c4dfba7d7fcd13bc490ae6a6bf/src/components/desktop/DesktopHomePage.tsx
[v4-api-client]: https://github.com/stellarchain/v4/blob/f80deac9736ed6c4dfba7d7fcd13bc490ae6a6bf/src/services/api.js
[v4-tx]: https://github.com/stellarchain/v4/blob/f80deac9736ed6c4dfba7d7fcd13bc490ae6a6bf/src/components/desktop/TransactionDesktopView.tsx
[v4-xdr]: https://github.com/stellarchain/v4/blob/f80deac9736ed6c4dfba7d7fcd13bc490ae6a6bf/src/lib/shared/xdr.ts
[v4-ledger]: https://github.com/stellarchain/v4/blob/f80deac9736ed6c4dfba7d7fcd13bc490ae6a6bf/src/components/desktop/LedgerDesktopView.tsx
[v4-effect]: https://github.com/stellarchain/v4/blob/f80deac9736ed6c4dfba7d7fcd13bc490ae6a6bf/src/app/effects/%5Bid%5D/client-page.tsx
[v4-account]: https://github.com/stellarchain/v4/blob/f80deac9736ed6c4dfba7d7fcd13bc490ae6a6bf/src/components/desktop/AccountDesktopView.tsx
[v4-account-loader]: https://github.com/stellarchain/v4/blob/f80deac9736ed6c4dfba7d7fcd13bc490ae6a6bf/src/app/account/%5Bid%5D/client-page.tsx
[v4-known]: https://github.com/stellarchain/v4/blob/f80deac9736ed6c4dfba7d7fcd13bc490ae6a6bf/src/app/known-accounts/KnownAccountsClient.tsx
[v4-favorites]: https://github.com/stellarchain/v4/blob/f80deac9736ed6c4dfba7d7fcd13bc490ae6a6bf/src/contexts/FavoritesContext.tsx
[v4-add-label]: https://github.com/stellarchain/v4/blob/f80deac9736ed6c4dfba7d7fcd13bc490ae6a6bf/src/app/add-label/page.tsx
[v4-order-ui]: https://github.com/stellarchain/v4/blob/f80deac9736ed6c4dfba7d7fcd13bc490ae6a6bf/src/app/accounts/directory/order/%5Border_id%5D/OrderStatusClient.tsx
[v4-risk]: https://github.com/stellarchain/v4/blob/f80deac9736ed6c4dfba7d7fcd13bc490ae6a6bf/src/components/RiskWarningRow.tsx
[v4-markets]: https://github.com/stellarchain/v4/blob/f80deac9736ed6c4dfba7d7fcd13bc490ae6a6bf/src/components/desktop/MarketsDesktopView.tsx
[v4-asset]: https://github.com/stellarchain/v4/blob/f80deac9736ed6c4dfba7d7fcd13bc490ae6a6bf/src/components/desktop/AssetDesktopView.tsx
[v4-candles]: https://github.com/stellarchain/v4/blob/f80deac9736ed6c4dfba7d7fcd13bc490ae6a6bf/src/components/AssetCandlestickChart.tsx
[v4-orderbook]: https://github.com/stellarchain/v4/blob/f80deac9736ed6c4dfba7d7fcd13bc490ae6a6bf/src/components/AssetOrderBook.tsx
[v4-pool]: https://github.com/stellarchain/v4/blob/f80deac9736ed6c4dfba7d7fcd13bc490ae6a6bf/src/components/desktop/LiquidityPoolDesktopView.tsx
[v4-contract-loader]: https://github.com/stellarchain/v4/blob/f80deac9736ed6c4dfba7d7fcd13bc490ae6a6bf/src/app/contract/%5Bid%5D/client-page.tsx
[v4-contract]: https://github.com/stellarchain/v4/blob/f80deac9736ed6c4dfba7d7fcd13bc490ae6a6bf/src/components/desktop/ContractDesktopView.tsx
[v4-source]: https://github.com/stellarchain/v4/blob/f80deac9736ed6c4dfba7d7fcd13bc490ae6a6bf/src/components/contract/ContractSourcePanel.tsx
[v4-wasm]: https://github.com/stellarchain/v4/blob/f80deac9736ed6c4dfba7d7fcd13bc490ae6a6bf/src/components/contract/ContractWasmPanel.tsx
[v4-chart-catalog]: https://github.com/stellarchain/v4/blob/f80deac9736ed6c4dfba7d7fcd13bc490ae6a6bf/src/lib/shared/chartCatalog.ts
[v4-chart]: https://github.com/stellarchain/v4/blob/f80deac9736ed6c4dfba7d7fcd13bc490ae6a6bf/src/app/chart/%5Bslug%5D/ChartMetricClient.tsx
[v4-investigator]: https://github.com/stellarchain/v4/blob/f80deac9736ed6c4dfba7d7fcd13bc490ae6a6bf/src/app/investigate/InvestigateClient.tsx
[v4-flow-view]: https://github.com/stellarchain/v4/blob/f80deac9736ed6c4dfba7d7fcd13bc490ae6a6bf/src/components/scam-flow/PaymentFlowInvestigationView.tsx
[v4-flow-export]: https://github.com/stellarchain/v4/blob/f80deac9736ed6c4dfba7d7fcd13bc490ae6a6bf/src/lib/shared/investigationExport.js
[v4-case-queue]: https://github.com/stellarchain/v4/blob/f80deac9736ed6c4dfba7d7fcd13bc490ae6a6bf/src/components/scam-flow/InvestigationCaseQueue.tsx
[v4-projects]: https://github.com/stellarchain/v4/blob/f80deac9736ed6c4dfba7d7fcd13bc490ae6a6bf/src/app/projects/page.tsx
[v4-project]: https://github.com/stellarchain/v4/blob/f80deac9736ed6c4dfba7d7fcd13bc490ae6a6bf/src/app/projects/%5Bslug%5D/client-page.tsx
[v4-partners]: https://github.com/stellarchain/v4/blob/f80deac9736ed6c4dfba7d7fcd13bc490ae6a6bf/src/components/partners/PartnerDirectory.tsx
[v4-partner-admin]: https://github.com/stellarchain/v4/blob/f80deac9736ed6c4dfba7d7fcd13bc490ae6a6bf/src/components/partners/PartnerAdmin.tsx
[v4-guides]: https://github.com/stellarchain/v4/blob/f80deac9736ed6c4dfba7d7fcd13bc490ae6a6bf/src/app/getting-started/page.tsx
[v4-news]: https://github.com/stellarchain/v4/blob/f80deac9736ed6c4dfba7d7fcd13bc490ae6a6bf/src/app/news/page.tsx
[v4-consent]: https://github.com/stellarchain/v4/blob/f80deac9736ed6c4dfba7d7fcd13bc490ae6a6bf/src/lib/privacy/cookieConsent.ts
[v4-ads]: https://github.com/stellarchain/v4/blob/f80deac9736ed6c4dfba7d7fcd13bc490ae6a6bf/src/lib/ads/sevio.ts
[v4-sw]: https://github.com/stellarchain/v4/blob/f80deac9736ed6c4dfba7d7fcd13bc490ae6a6bf/public/sw.js
[v4-sitemap]: https://github.com/stellarchain/v4/blob/f80deac9736ed6c4dfba7d7fcd13bc490ae6a6bf/src/app/sitemap.ts
[api-asset]: https://github.com/stellarchain/v4-api/blob/064ccd2e5c49d4b5188ecf3cd421256d5d72b7f6/src/Entity/Asset.php
[api-contract]: https://github.com/stellarchain/v4-api/blob/064ccd2e5c49d4b5188ecf3cd421256d5d72b7f6/src/Entity/Contract.php
[api-metric-catalog]: https://github.com/stellarchain/v4-api/blob/064ccd2e5c49d4b5188ecf3cd421256d5d72b7f6/src/Service/Statistics/NetworkMetricCatalog.php
[api-flow]: https://github.com/stellarchain/v4-api/blob/064ccd2e5c49d4b5188ecf3cd421256d5d72b7f6/src/Controller/PaymentFlowInvestigationController.php
[api-orders]: https://github.com/stellarchain/v4-api/blob/064ccd2e5c49d4b5188ecf3cd421256d5d72b7f6/src/Controller/OrderController.php
[api-partners]: https://github.com/stellarchain/v4-api/blob/064ccd2e5c49d4b5188ecf3cd421256d5d72b7f6/src/Controller/PartnerController.php
[api-reports]: https://github.com/stellarchain/v4-api/blob/064ccd2e5c49d4b5188ecf3cd421256d5d72b7f6/src/Controller/ScamReportController.php
[api-commands]: https://github.com/stellarchain/v4-api/tree/064ccd2e5c49d4b5188ecf3cd421256d5d72b7f6/src/Command
[local-shell]: ../../src/components/application-shell32.tsx
[local-search]: ../../src/components/explorer/global-search.tsx
[local-overview]: ../../src/components/explorer/pages.tsx
[local-tx]: ../../src/components/explorer/transaction-detail.tsx
[local-tx-model]: ../../src/lib/transaction-detail-model.ts
[local-ledger]: ../../src/components/explorer/ledger-detail.tsx
[local-operation]: ../../src/components/explorer/operation-detail.tsx
[local-account]: ../../src/components/explorer/account-detail.tsx
[local-rich]: ../../src/components/explorer/rich-list-page.tsx
[local-personal]: ../../src/hooks/use-investigations.ts
[local-assets]: ../../src/components/explorer/asset-directory.tsx
[local-asset-ranking]: ../../src/lib/asset-ranking.ts
[local-asset]: ../../src/components/explorer/asset-detail.tsx
[local-asset-evidence]: ../../src/components/explorer/asset-evidence.tsx
[local-cex]: ../../src/lib/cex-prices.ts
[local-pools]: ../../src/components/explorer/pools-page.tsx
[local-pool]: ../../src/components/explorer/pool-detail.tsx
[local-pool-activity]: ../../src/components/explorer/pool-activity.tsx
[local-claims]: ../../src/components/explorer/claims-page.tsx
[local-contract]: ../../src/components/explorer/contract-detail.tsx
[local-contract-directory]: ../../src/lib/contract-directory.ts
[local-code]: ../../src/components/explorer/contract-code.tsx
[local-decompiler]: ../CONTRACT-DECOMPILATION.md
[local-analytics]: ../../src/components/explorer/analytics-workspace.tsx
[local-series]: ../../src/lib/analytics-series.ts
[local-aggregates]: ../../src/lib/analytics-aggregates.ts
[local-relay]: ../../src/lib/orion-relay.ts
