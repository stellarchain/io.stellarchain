# Architecture and ownership map

This map records the governing boundaries for StellarChain. The baseline is
`0bf7f08` (`3620f5742c618be7f1298fe520ac6ae14154c338` tree). The read-only
Mainnet explorer must retain exact identities, cursor ordering, archive scope,
URL contracts, browser-local data compatibility and reconstruction provenance.
[Architecture](../ARCHITECTURE.md), [contribution rules](../CONTRIBUTING.md) and
the [Orion requirements](../ORION-SOTA-REQUIREMENTS.md) define those contracts.

## Dependencies and capabilities

```mermaid
flowchart TD
  Routes[Next routes and layout] --> Explorer[Explorer shell and feature views]
  Explorer --> Widgets[Panora widgets and record sheets]
  Widgets --> Primitives[Shared controls and widget shell]
  Explorer --> Primitives
  Explorer --> Hooks[Query and lifecycle hooks]
  Widgets --> Hooks
  Explorer --> Models[Domain rules and wire adapters]
  Widgets --> Models
  Hooks --> Models
  Hooks --> Transport[Browser Orion transport]
  Transport --> Relay[Restricted Next API relay]
  Relay --> Orion[Orion Mainnet read API]
  Hooks --> Stream[Shared ledger and transaction worker]
  Stream --> Relay
  Hooks --> Directory[Directory relay and verified snapshot]
  Directory --> DirectoryUpstream[Directory manifests and lists]
  Hooks --> Decompiler[Versioned decompiler worker]
  Decompiler --> Engine[Shipped auditor WASM]
  Tools[Locked Rust build and conformance] --> Engine
```

The diagram shows capability direction. Widgets reuse the explorer
capabilities `Address`, `NavigationLink` and `useStellar` for chain identity,
navigation intent and live network state. The shared [contract signature](../src/components/explorer/contract-signature.tsx)
uses only the contract type and renders arguments for both interface views. The shared
[InfoTooltip](../src/components/ui/info-tooltip.tsx) owns the common
information control used by discovery views and pool widgets. Generate the concrete import graph from source:

```sh
node scripts/check-architecture.mjs --graph > /tmp/stellarchain-source-graph.json
node scripts/check-architecture.mjs
```

The graph uses the checked-in TypeScript resolution options and reports source
imports, re-exports, literal lazy imports, `require` and type edges with file
and line. The baseline has 670 `src` modules, 3,661 resolved edges (3,437
runtime, 197 type-only and 27 lazy), zero runtime cycles and two type-only
cyclic groups. CSS, worker entry strings and executable manifests are examined
as the separate boundaries below. This graph does not resolve dependencies
outside `src`, arbitrary runtime module names or deployment topology. The gate
reports nonliteral application imports because it cannot resolve their targets.
Cargo's `metadata --offline --locked --no-deps` confirms the in-repository
crate edges `soroban-auditor` → `stellar-wasm-lifter` → `wasm2rs`. The
conformance crate owns no in-tree build dependency and obtains its input bytes
through the separate artifact workflow.

| Capability | Authority and public interface | Inputs and callers |
| --- | --- | --- |
| Route assembly | [App layout](../src/app/layout.tsx), [entity dispatch](../src/components/explorer/entity-page.tsx), and [application shell](../src/components/application-shell32.tsx) choose the workspace, navigation and chrome. The [public route catalog](../src/lib/explorer-routes.ts) owns primary routes, the [contract section catalog](../src/lib/contract-sections.ts) owns nested contract tabs, and the [market identity model](../src/lib/market-identity.ts) owns pair admission, canonical paths and labels | Next App Router, dynamic entity and chart imports, contextual labels and crawl selection in their callers. Market response schemas stay outside shell admission |
| Design system | [Global CSS](../src/app/globals.css), [widget shell](../src/motion/widget.tsx), [shared widget parts](../src/widgets/stellar/_parts.tsx), [controls](../src/components/ui) and the pure [board filler](../src/lib/bento-fill.ts) | Panora generated tokens, Radix/shadcn, browser layout, reference Ant Design registry and offline token generator. [App icon generation](../scripts/generate-app-icons.mjs) renders the committed SVG for the three installed sizes. [UTC day labels](../src/lib/date-format.ts) supply the common short date display |
| Exact chain vocabulary | [Stellar model](../src/lib/stellar-model.ts) owns entity references, links, exact Classic issued IDs and the limit-one issuer lookup. [Discovery](../src/lib/explorer-discovery.ts) normalizes asset aliases. [Stellar amounts](../src/lib/stellar-amount.ts) converts exact decimal units. [Operation asset evidence](../src/lib/operation-asset.ts) checks reported asset fields before a feature derives amounts or labels. [StrKey checksum](../src/lib/strkey-checksum.ts) supplies the SDK-free address check | Detail, logos, the saved asset directory, and Watch use one checked lookup. Feature adapters retain issuer identity and distinguish input precision from display rounding |
| UTC calendar dates | [UTC day model](../src/lib/utc-day.ts) parses exact day keys, provides their midnight timestamps and advances whole UTC days | Network, analytics, contracts, accounts and statement readers share the grammar. Each retains its period bounds, coverage and unfinished-day policies |
| Data contracts | [Global records](../src/lib/global-transfer-records.ts), [transaction detail](../src/lib/transaction-detail-model.ts), [asset aggregates](../src/lib/asset-aggregates.ts), [pool trades](../src/lib/pool-trades.ts) and [coverage](../src/lib/archive-coverage.ts) validate provider evidence at its semantic boundary. [Contract counts](../src/lib/contract-count.ts) preserve exact catalog and history quantities | Orion JSON, stable cursor and exact IDs, provider archive bounds, and distinct archive, period and bucket evidence |
| Scoped effects | [Effects model](../src/lib/effects.ts) checks scoped rows and pagination evidence for browser readers and lazy relay admission | An admitted page can report partial coverage. An unverified reply keeps its original bytes without a relay lease, and net balances wait for the full observed effect window |
| Global transfers | [Global payment and effect pages](../src/lib/global-transfer-records.ts) own exact descending cursor admission for browser and relay | Valid pages retain the normal lease. Rejected ordering, repeated cursor or incompatible evidence stays retryable |
| Contract activity coverage | [Archive coverage](../src/lib/archive-coverage.ts) owns the precedence of explicit gaps. [Contract rows](../src/lib/contract-directory.ts), [catalog totals](../src/lib/contract-directory-summary.ts) and [caller cohorts](../src/components/explorer/contract-analytics.tsx) use it to interpret rolling results | A truncation or missing range can contradict a complete flag. Observed counts and returns remain visible under partial coverage |
| All-history origins | [Account windows](../src/lib/account-history-window.ts) and [issued asset origins](../src/lib/asset-history-origin.ts) share the positive archive-completeness check before narrowing history | A valid date alone does not prove an origin when the source reports a gap. Account, asset and Market retain a broader request when no verified bound is available |
| Network evidence | [Ledger measurements](../src/lib/ledger-capacity.ts) own per-ledger capacity and valid elapsed intervals. [Fee-market evidence](../src/lib/fee-market.ts) validates the rolling fee capacity sample. [Ledger close extraction](../src/lib/ledger-close-value.ts) decodes a constrained header without SDK. [Analytics aggregates](../src/lib/analytics-aggregates.ts) and [observed views](../src/lib/analytics-observed.ts) reconcile covered counts and exact paid fees through shared [arithmetic](../src/lib/analytics-arithmetic.ts) and [fee band checks](../src/lib/analytics-fee-band.ts) | Per-ledger outcomes, rolling fee observations, covered-only totals and complete-period totals carry separate scopes |
| Trade execution identity | [Trade evidence](../src/lib/trade-evidence.ts) owns exact trade and cursor identity, operation links, recorded time, assets and venue. [Market detail](../src/lib/market-detail.ts) and [pool trades](../src/lib/pool-trades.ts) own requested windows for the browser and relay | Market order applies to the full tuple. Pool history follows descending operations and increasing positions, and can page past a source row whose execution is unavailable |
| Chain transport | [Browser transport](../src/lib/stellar.ts) owns Horizon SDK and native JSON reads. [Orion relay](../src/lib/orion-relay.ts) owns the fixed host, request policy, cache and upstream cooldown | Public GET to the fixed Orion Mainnet upstream. [Transaction detail reads](../src/lib/transaction-detail-read.ts), [ledger reads](../src/lib/ledger-detail-read.ts) and [operation reads](../src/lib/operation-detail-read.ts) own immutable admission. Scoped quote, issuer and history decoders can preserve rejected wire bytes without a relay lease |
| Market observations | [Market detail model](../src/lib/market-detail.ts) owns issuer-qualified observations and their aggregation window. [Account fallback quotes](../src/hooks/use-visible-asset-quotes.ts) and the relay use its bounded quote admission | Pair terminal and account valuation share wire and UTC window rules. A source self link can confirm the request. Account fallback pricing owns the two-slot scheduler and shared Retry |
| CEX candle evidence | [CEX model](../src/lib/cex-prices.ts) verifies quote, interval and request-bound page evidence for the browser and relay | The history loader owns cross-page coverage, duplicate tracking, and the final reconciled count. Single-page readers can use the same admission without walking the archive |
| Public names | [Directory relay](../src/lib/directory-relay.ts) verifies manifest, digests, lengths and schema. [Directory model](../src/lib/directory.ts) indexes and distinguishes verification basis | Fixed Directory endpoint, last verified process snapshot and browser-session index |
| Transaction evidence | [Transaction evidence](../src/lib/transaction-evidence.ts) decodes typed invocation and result XDR. [Transaction identity](../src/lib/transaction-identity.ts) owns hash and alias grammar. The [transaction reader](../src/lib/transaction-detail-read.ts) verifies detail and preview records. The [transaction model](../src/lib/transaction-detail-model.ts) reconciles operation parents, and [Soroban execution](../src/lib/soroban-execution.ts) admits recorded metadata | Raw optional XDR stays inspectable. A disputed operation parent or outcome cannot supply committed movements. [TOIDs](../src/lib/operation-toid.ts) provide exact application-order and position witnesses |
| Asset transfers | [Asset transfer adapter](../src/lib/asset-transfers.ts) binds the native or issuer-qualified read to movements, continuation and archive evidence. The [transfer workspace](../src/components/explorer/asset-evidence.tsx) scopes counts, largest transfer and coverage to loaded pages | Amounts use shared ledger units. Explicit gaps reach both the board and records, and a next link agrees with the admitted tail before advancing |
| Daily asset transfer aggregates | [Asset aggregates](../src/lib/asset-aggregates.ts) verify the native or issuer-qualified UTC window, optional source link and snapshot retention bounds | The browser and relay share the decoder. A complete label requires every selected day and uninterrupted reported coverage |
| Account and issuer creation | [Account lineage](../src/lib/account-lineage.ts) verifies recorded creation, preserves the exact starting amount, and compares sequence and creation ledgers. [Issuer history](../src/lib/asset-history-origin.ts) establishes origin bounds for issued assets | The oldest scoped operation supplies the creator and time. [Operation TOIDs](../src/lib/operation-toid.ts) own ledger identity, and [recorded chain times](../src/lib/recorded-chain-time.ts) own timestamp admission and exact ordering |
| Account Activity | [Activity aggregates](../src/lib/account-activity.ts) supply the chart and [Account Activity](../src/hooks/use-account-activity.ts) owns the admitted row window | The chart distinguishes verified zeroes, open days and unindexed gaps. The oldest loaded operation lets Transactions judge when more spam evidence is needed |
| Ledger preview | [Ledger evidence](../src/lib/ledger-detail-read.ts) owns the requested close and valid optional hash | Hover reads one ledger. Full detail and ledger supply retain their specific requirements |
| Account identity | [Account detail admission](../src/lib/account-detail-read.ts) normalizes reachable muxed aliases and verifies the response owner | Account detail and the relay check one owner. Same-owner partial facts can serve Watch and leave mutable detail retryable. The [Address link](../src/components/explorer/address.tsx) owns address labels and navigation |
| Record previews | The [preview reader](../src/lib/entity-preview.ts) projects three displayed facts for assets, claimable balances, ledgers, operations, pools and transactions | Hover loads the reader on demand. The link keeps the original identity. Native supply uses checked ledger evidence |
| Holder distribution | [Asset aggregates](../src/lib/asset-aggregates.ts) own exact bucket range, count, supply and coverage checks | The decoder checks the largest-holder share against the highest occupied bucket. The widget labels partial buckets. The exact unfiltered relay path leases admitted replies |
| Claimable balance identity | [Claimable detail admission](../src/lib/claimable-detail-read.ts) verifies balance identity and shares exact field guards with Watch | Detail and preview need usable records. The relay preserves the short mutable lifetime. Watch can retain earlier values beside newer verified fields |
| Claimable Overview sample | The [sample reader](../src/lib/claimable-sample.ts) checks descending ledger and ID cursors, exact balance evidence and collection uniqueness | The board keeps the last verified sample during a failed refresh. A suspended view stops queued pages. Heads are eligible for a relay lease and continuations share in-flight work |
| Claimable windows | [Claimable insights](../src/lib/claimable-insights.ts) evaluate exact transition times for one predicate or the selected set of recipients | The Overview deadline uses the first transition when every recipient becomes ineligible. Individual and sponsor windows keep their own scope |
| Ranked account observations | [Rich List model](../src/lib/rich-list.ts) owns page identity, ordered ranks, coverage and burn subtraction. [Ledger reads](../src/lib/ledger-detail-read.ts) admit exact total coins for the ranking ledger | The ranked accounts workspace holds the snapshot while paging. The reported count can describe partial coverage. Missing supply leaves exact balances available |
| Code provenance | [Contract detail model](../src/lib/contract-detail.ts) owns code request modes, executable identity and source evidence. [Expiry model](../src/lib/contract-expiry.ts) binds a reported code lifetime to the active summary hash. [Browser decompiler](../src/hooks/use-contract-decompiler.ts) sends bytes to the [worker](../public/decompiler/worker.js) | Orion code/source reads, versioned [manifest](../public/decompiler/manifest.json) and worker ABI. Source assertion, byte identity and reconstructed Rust are independent claims |
| Reconstruction | [Auditor browser adapter](../tools/soroban-auditor/src/browser.rs) wraps [lifter](../tools/stellar-wasm-lifter/src/lib.rs) and vendored [wasm2rs](../tools/wasm2rs). [SDK roundtrip](../scripts/check-sdk-roundtrip.mjs) and [SDK regressions](../scripts/check-sdk-regressions.mjs) use [staged publication](../scripts/sdk-roundtrip-output.mjs). [Host conformance](../tools/stellar-lifter-conformance) verifies execution evidence separately | Locked Cargo dependencies, [reported build artifacts](../scripts/cargo-artifact.mjs), [verified research worker inputs](../scripts/decompiler-worker-inputs.mjs), verified replay originals, and immutable public engines for cached clients |
| Verification | [Quality, browser and Rust CI](../.github/workflows/ci.yml), [source and route check](../scripts/check-architecture.mjs), [Playwright projects](../playwright.config.ts), [package scripts](../package.json), [fixture manifest validation](../scripts/decompiler-fixture-manifest.mjs) and [review validator](../scripts/check-change.mjs) | Next and Node 24, npm lock, explicit public route methods, a digest inventory shared by the fixture verifier and SDK assessment, GitHub review metadata and documented host replays |

## State, data and failure ownership

| Scope | Write authority | Persistence and behavior |
| --- | --- | --- |
| Route and filters | Next owns navigation. [Account query](../src/components/explorer/account-query.ts) serializes changes for current routes and anchor hrefs. It also owns the Account Activity UTC day fallback and the two reset patches. The account workspace applies its tab-change policy to both controls and widgets | URL state is shareable. Some navigation uses history/transition semantics. [Developer tool fragments](../src/components/explorer/tools-parts.tsx) keep inputs away from server paths |
| Operations view and family | [Activity routes](../src/lib/activity-route.ts) decode supported Operations families for the workspace, selector and feed demand | Explicit view links take precedence. A supported legacy family can select Records, and the default is Overview |
| Network snapshot and clock | [Network hook](../src/hooks/use-stellar-network.ts) and [provider](../src/components/explorer/stellar-provider.tsx) own state and route demand. [Live status](../src/lib/live-status.ts) interprets transitions for display | Pause and visibility are respected. A provider-owned bounded window merges worker and REST evidence and seeds reconnect cursors. Only advancing ledger cursors affect arrival counts |
| Daily Network statistics | [Network facts](../src/lib/network-facts.ts) own the cutoff for completed fee and capacity days | Both widgets use the query's observation time. Unreported slots remain gaps inside the admitted 30-day window |
| Global streams | [Shared worker](../public/stellar-live-worker.js) owns two streams, monotonic resume tokens and subscriber visibility. [Browser bridge](../src/lib/stellar-live.ts) attaches client ports, and the [ledger projection](../src/lib/stellar.ts) handles optional closed-ledger evidence | The versioned worker keeps a bounded projection of newest wire records. Sparse replays can enrich a ledger and keep known optional values when they are unreported. The browser bridge versions its URL and name together. Scoped streams and finite polling have independent lifecycles |
| Automatic paging | [Infinite scroll](../src/components/explorer/infinite-scroll.tsx) owns observation for the committed list footer | Retired callbacks cannot launch queued work after a filter transition. Manual paging and settled windows retain the shared read contracts |
| Validator leaders | [Validator leader window](../src/hooks/use-leader-window.ts) owns catch-up and repair. [Validator evidence](../src/lib/validators.ts) owns leader admission and bounded chronological merge | A REST read bootstraps the window. Live headers fill gaps before guarded automatic repair, and the shared Retry action recovers the rate-limited window |
| Query state | [Explorer query](../src/hooks/use-explorer-query.ts) owns per-hook state, cadence and per-renderer bounded cache. [Infinite read](../src/hooks/use-infinite-explorer-read.ts) owns accepted heads, continuation windows and consumed cursors. [History scope](../src/hooks/use-history-scope.ts) cancels each history consumer. [Account Activity](../src/hooks/use-account-activity.ts) owns staged IDs and failed pages for its current activation | Finalized live lists retain bounded [proved cursor overlap](../src/lib/infinite-records.ts) and the paging control while their window holds. Earlier opaque cursors fail before admitting rows. Activity acknowledges exact returned IDs and respects the [relay cache window](../src/lib/request-control.ts). Passive reads respect cooldown, pause and visibility |
| DEX history | [Aggregation evidence](../src/lib/trade-aggregation-evidence.ts) owns the optional source witness and lexical price checks. [Market history scope](../src/hooks/use-market-history.ts) holds the active walk across pause and resumes newer completed intervals | Bounded market and open-ended reference series retain their own coverage, bucket ranges and projections |
| Public labels | [Directory hook](../src/hooks/use-directory.ts) owns the session view. The [Directory relay](../src/lib/directory-relay.ts) owns the shared refresh, process snapshot and authored public diagnostics. Each changed list is validated before publication using the [Directory model](../src/lib/directory.ts) | Personal labels take precedence only in that browser. Directory failure cancels any remaining download and retains the last verified snapshot marked stale |
| Background row reads | The [shared queue](../src/lib/read-queue.ts) owns concurrency, cooldown and queued consumer release. [Asset logos](../src/lib/asset-icons.ts) own logo selection and reuse the shared issuer lookup and transport | Valid derived values and proved logo absence are cacheable. A rejecting decoder evicts only its exact raw response. A shared request already started can finish |
| Pair terminal panels | The [Market Terminal](../src/components/explorer/market-detail.tsx) applies responsive selection to live query keys and [trade amount tooltips](../src/components/explorer/market-trades-table.tsx) | Desktop can request each panel. Compact behavior follows the visible selection. The stable collection retains its rows while hidden tooltips retire |
| Major pool observations | The [pool directory](../src/components/explorer/pools-page.tsx) reconciles the fixed selected IDs against the last settled read | Verified absence removes one ID. Transient members can keep prior rows. A rate limit settles the shared query failure and registers coordinated Retry |
| Pool detail observation | [Pool detail](../src/components/explorer/pool-detail.tsx) owns the last admitted reserve snapshot. [Pool evidence](../src/lib/pool-detail.ts) supplies exact identity and reserve admission to detail, relay, preview and Watch | An exact HTTP 404 retires the snapshot and its scoped views. Transient errors keep the last admitted observation available. A matching partial reply can serve Major pairs without a relay lease |
| All pools pagination | The [pool directory](../src/components/explorer/pools-page.tsx) supplies exact head compatibility to the [infinite reader](../src/hooks/use-infinite-explorer-read.ts) | The loaded window stays intact on an incompatible head. Latest adopts the new head and retires the old continuation together. A provider revision is required to prove an immutable multi-page snapshot |
| Contract Calls pagination | The [Calls workspace](../src/components/explorer/contract-call-workspace.tsx) supplies exact operation order to the [infinite reader](../src/hooks/use-infinite-explorer-read.ts) | A live overlap keeps loaded and focused rows. An opaque transport token stays a transport token |
| Investigations | [Investigations](../src/hooks/use-investigations.ts) owns personal labels, typed entity membership, recent items and saved views. The same hook module owns the separate asset-only membership format. [Watch digest](../src/hooks/use-watch-digest.ts) owns seen baselines and review eligibility. Its [model](../src/lib/watch-digest.ts) compares exact current facts to the saved sample | A shared [browser storage channel](../src/lib/browser-storage-channel.ts) handles raw snapshots and notifications. Missing values preserve their dates. Legacy summaries and shortened pool-share identities require current evidence and explicit review |
| Saved contracts | [Saved contracts](../src/hooks/use-saved-contracts.ts) owns exact identity admission and both saved-list read lifecycles | Four-record batches stop with the active view or suspension. A typed 429 joins the shared recovery flow |
| Scoped history walks | [History scope](../src/hooks/use-history-scope.ts) owns active walks, visibility, pause, and teardown for mounted queries | Composite loaders join the current walk for the same key. Cached transport requests can finish independently |
| Contract daily series | The [daily reader](../src/hooks/use-contract-pulse.ts) owns Overview and Insights chunk lifecycles. The [analytics decoder](../src/lib/contract-analytics.ts) verifies each daily request and its matching records | Browser and relay share admission. A typed 429 keeps the previously loaded chart and joins shared retry. An ordinary partial response can still supply its accepted years |
| Pool Activity paging | The [activity decoder](../src/lib/pool-activity.ts) verifies the pool, rows and continuation before normal cache retention | Direct reserve changes carry exact pool identity. Routed observations use the endpoint scope. A rejected extension keeps the mounted window |
| Presentation preferences | [Document theme](../src/lib/document-theme.ts) owns preference and appearance policy. Layout applies it before paint and the shell subscribes after hydration. Asset and contract tables own their column defaults and values, with shared browser storage notifications. [Section tabs](../src/components/explorer/section-tabs.tsx) owns responsive measurement and focus | Preserve first paint, system preference, local storage compatibility, and measured tab behavior |
| Decompilation run | The browser hook owns per-attempt startup, timers and finalization. The worker owns executable verification, result caching and progress | Reconstruction stays local. Data incomplete or unsupported is explicit. No transaction execution or submission |
| Retry and diagnostics | [Request control](../src/lib/request-control.ts) parses retry timing and names the supported timer bound. The relay owns the process cooldown from response headers. [Orion failures](../src/lib/orion-error.ts) retain wire status and retry evidence. [Rate-limit notice](../src/lib/rate-limit-notice.ts) owns browser incidents and coordinated retries | Network issues and unavailable data remain distinct from measured zero. The relay emits bounded upstream failure counts by mode and reason. Raw evidence, queries and personal state stay out of logs |
| Config and permissions | [Site URL](../src/lib/site.ts) owns public metadata. [Registry CLI config](../components.json) owns its installation credential. Relay routes own public read access | No application accounts, backend session, wallet writes or runtime registry credentials. Deployment-only strict configuration or added upstreams require their own decision |

## Invariants and exceptions

- The architecture gate protects library ownership, acyclic source dependencies,
  server-only relay imports, fixture separation, the fixed Orion origin and
  runtime exclusion of Ant Design.
- Preserve chain values, SDK wire precision, legacy URLs with callers, labeled
  previews, code/source provenance, immutable engines, bounded stores, and all
  supported file/URL data. Related interfaces with different semantics stay
  distinct until behavioral equivalence is demonstrated.
- The [design system](../docs/DESIGN-SYSTEM.md) and [layout rules](../docs/LAYOUT-SYSTEM.md)
  are tracked. The local research checkout retains historical reports,
  screenshots and replay data outside Git. The archive is optional for normal
  application build and validation. Pending product, retention and provider decisions are recorded in the task pool.
- Local deterministic gates prove their current artifact and scenario only.
  Evidence for an actual Orion contract and production/host conformance has its
  own source and coverage. Keyboard/accessibility and responsive checks are
  required for visible UI changes.

[Optimization task pool](TASKS.md) · [Decision records](DECISIONS.md) ·
[Progress and evidence](PROGRESS.md)
