# Architecture governance progress

## Baseline · 2026-11-29

The isolated `refactor/architecture-governance` worktree starts from `0bf7f08`.
The current product work was incorporated into that commit on `main` before the
baseline was taken. Main and its running application were left in place.
`npm ci --offline` installed the lock on macOS ARM64 with Node 24.22.2 and npm
11.19.1. The baseline 807 unit and 15 workflow tests passed. Playwright listed
614 project cases from 48 browser files. The graph reports no runtime cycle,
two type-only cycles and two reverse library edges. The audit covered
application routes/presentation, domain models, data/transport, browser state,
Rust artifact verification, toolchain/configuration, and access boundaries.

This is the first round. [The map](MAP.md) records ownership and the source
of graph evidence. [Decisions](DECISIONS.md) explain chosen boundaries.
[The task pool](TASKS.md) retains alternatives, compatibility constraints and
independent slices. The open acceptance criteria include a comprehensive
business-rule ownership audit, removal of redundant runtime implementations,
clean-checkout documentation, explicit exceptions/decisions, and complete
verification of each migrated contract. The first round does not establish
convergence across the codebase.

## Round 1 · closed

| Commit | Migration and enforcement | Verification |
| --- | --- | --- |
| `580bded` | Two type cycles and two reverse library edges removed. The source gate protects import direction, API route/server relay boundaries, precise graph edges and the reference Ant Design runtime. | Baseline rejected with four source violations. Candidate graph 671 modules, 3,661 local dependencies and zero violations. 19 workflow checks, 808 units, type checking and production build passed. The chart ran on desktop and mobile with loading, mixed, empty and error evidence. The asset contract move produced identical JS for all three files under both compiler and transpiler. |
| `2c9b107` | Page rendering and network demand now read one activity route selector. | Five focused units, 14,425 query combinations compared to the old rule, desktop/mobile operation feed demand and four Overview defaults. The two runtime batches passed 12 scoped Chrome checks on production build `KUdyFCNEwQ4tLfBWovsp5`. |
| `0c5dcb4` | Four evidence commands select the executable reported by their own locked Cargo build. The workflow gate covers stale paths, missing or duplicate evidence, invalid format and launch failures. | 11 native CLI regressions on macOS and Linux ARM64, 30 workflow checks. Cargo 1.97.1 smoke with default and relocated targets, including fresh reports. Shipped engine and fixture hash checks passed. Full host replay was outside this runner path. |
| `cb3e791` | Design, layout and preview rules are available in a fresh worktree. Historical research stays local. | Independent clean archive and ignore checks, including 16 relative links and anchors and actual source references. Workflow checks passed. |

## Round 2 · closed runtime and documentation batches

| Commit | Migration and enforcement | Verification |
| --- | --- | --- |
| `4bf64a7` | Validate syntax once in the relay's bounded single-flight path. Rejected payloads leave the archive cache able to recover. Valid text preserves exact bytes of numeric tokens. | Red malformed immutable and malformed 429 tests, then 18 targeted and 813 integrated Node checks. Independent exact integer, 409 and concurrent validation probes. Local ledger and transaction pages returned valid JSON and exact cache-hit text on production candidate `4cUfVlZ_k30cWHgisv_RY`. |
| `48eebb9` | One memoized XDR decode owns the outer transaction outcome and its ordered inner operation results. Deleted both old entry points. | 22 focused rules passed on old and new, 170 differential inputs matched and an instrumented fee bump invoked the SDK decoder once. Two Chrome viewport journeys covered both recorded execution and technical raw/decoded data on the updated production candidate. |
| `f75b378` | The network hook reuses the visibility subscription. Watchlist and market history share a cancellable foreground wait. The shared cached request is independent of the leaving listener. | Old browser build stranded one listener. Current candidate passed 14 desktop/mobile Chrome checks on actual hidden, pause, paging, watch budget and cooldown scenarios. 52 focused units covered independent and already-aborted waiters. |
| `9548630` | Removed the unused Leaderboard1 template and corrected its README reference. | Zero incoming static/type/lazy edges and zero computed imports in the baseline source graph. Architecture and whitespace checks passed after deletion. |
| `df505ea` | Clean worktrees now have the decompiler build runbook and pinned validation recipes. The manifest supplies active engine identity. | Archive paths, shell syntax, offline Cargo metadata and active engine and fixture hashes checked. Focused Playwright list returned 18 cases. Full engine rebuild/host replay is a separate boundary. |

The combined round two runtime snapshot passed lint, typecheck and production
build. The isolated relay benchmark used seeded chunked data and a controlled
process, with no network. Median cold CPU overhead was 0.06 ms for 42 KiB ledgers
and 0.40 ms for 863 KiB transactions. The synthetic 14.9 MiB uncached response
added 10.2 ms of median CPU and 16.7 MiB of immediate V8 heap delta. The heap
sample does not measure peak or retained memory. Real upstream latency and
integration throughput were outside that benchmark.

## Round 3 · closed runtime and tooling batches

| Commit | Migration and enforcement | Verification |
| --- | --- | --- |
| `ff0a863` | Removed two unreferenced application presentation helpers. | No source, test or tooling callers. The graph had no incoming or computed edges for the removed modules. |
| `3e695bb` | Required shared activity-row journeys use declared fixtures, fixed input identities and request fences. The original nine live scenarios are preserved under `@live`. | 18 strict Chrome desktop/mobile fixture cases passed with zero undeclared reads. Eight fixture sensitivity checks proved that an unmodeled path reaches the blocking recorder. Four selected read-only live cases passed. Playwright discovery confirmed all 18 opt-in cases. |
| `e6a8771` | The existing workflow gate now compares static theme CSS to the source generator. A drift fixture proves check mode leaves files intact. | Exact byte check and scratch regeneration passed on macOS and Linux ARM64. Linux used lock-verified JS packages and locked native esbuild. The full isolated Linux install exceeded its time limit. |
| `2d2558e` | The app, exports and native scripts share the fixed Orion public origin. The architecture test catches duplicate source literals. | 89 focused cases before and after, 39 independent contract tests, build and architecture checks, plus four live collection probes checked current settings. |
| `0beeab9` | One capability decodes signed operation IDs. Payment, effects and display each retain their original input and formatting policy. | 58 focused tests, 6,154 independent differential inputs and 30 focused Chrome desktop/mobile results. Statement synthetic boundaries were outside this migration. |
| `34f8f56` | The current row width is allocated by CSS. The observer continues to choose which sections remain visible and owns the existing focus handoff. | The prior 320px WebKit overflow reproduced on both earlier builds. Four iPhone 13 WebKit repeats, 10 Chrome checks and four tab units passed after the change. |
| `3e12ef8` | The icon generator uses the installed Chrome channel. The regenerated 512px PNG matches the source SVG's bottom edge. | An empty Playwright cache reproduced the old launch failure. Scratch generation matched both smaller icons byte-for-byte and changed only 416 edge pixels in the 512px icon. |

The round three app candidate `dyxIBEexbFL2S669QbAc6` passed lint, typecheck
and the production build. The integrated unit run passed 821 tests on its
current runtime sources. The workflow gate passed 32 tests and verified exact
CSS. Browser evidence covers the changed routes. Full browser suite and
provider coverage remain separate from those scoped results.

## Round 4 · verified runtime and fixture migrations

| Commit | Migration and enforcement | Verification |
| --- | --- | --- |
| `19b6942` | A common catalog owns public route paths and primary labels. Shell groups, selection, contextual breadcrumbs and crawler policy stay with their consumers. | 24 focused tests before and after. Replayed exact sidebar groups and icons, 4 mobile and 14 footer links, 61 active routes and 22 sitemap entries. Chrome desktop/mobile shell journeys passed. |
| `153b048` | Effects and transactions share strict issuer and pool-share identities. Contradictory fields stay readable as recorded evidence and carry no inferred asset link. | 56 focused units, 18 Chrome Effects checks and independent runtime proof for conflicting legacy pool witnesses. An earlier live sample included 65 balance effects with admissible identities. That sample does not establish provider-wide coverage. |
| `44bdce4` | Native aliases and issued assets share one detail resolver. The retired renderer and its private component were removed. Existing top-level XLM alias watch, label and page-link controls retain their decoded alias keys. | Existing stored keys and clipboard link worked on the original build, failed under the first removal, and passed after migration. All 30 Chrome desktop/mobile asset, issuer search and holder cases passed. |
| `646c96c` | Tools journeys use shared shell fixtures with their narrower ledger and account handlers. Unmodeled browser data requests are blocked and reported. | Old fixture setup exposed four unfenced paths. All 20 Chrome desktop/mobile cases passed with zero fallthrough. Existing live ledger journeys remain discoverable under the opt-in. |

Production candidate `0GfdEDJsfWOG9WVvCjup8` passed type checking and build.
The final Node 24 run passed 833 units and verified fixture hashes. Runtime
source matched the candidate digest after the independent commits. The import
scan reported 670 modules, 3,662 local edges, zero local cycles and zero
computed module names. The 33-case workflow gate exercises both alias and relative paths from
application source into `tests/` (`08c287b`).

## Convergence audit

| Goal property | Evidence |
| --- | --- |
| Authoritative sources | Route identity and demand, signed TOIDs, asset witness construction, Orion origin and failure metadata, browser storage transport, theme prerequisites and generated artifacts each have a named owner. Feature-specific state, display and error policy stay with their consumers. |
| Canonical implementation and deletion | Known callers migrated before removal of the generic detail renderer, unused presentation helpers and duplicate route, cursor, decoder and notification paths. Active alias links, browser data keys and immutable engines retain their compatibility contracts. |
| Module direction and locality | CI checks library direction, resolved imports and cycles, relay entry points, fixture isolation and generated tokens. Native executable identity follows Cargo, and browser engine verification covers the locked build and deployed bytes. |
| Behavior and data compatibility | Exact-value tests, working-browser regressions, differential checks and artifact attestations cover the migrated boundaries. The normal-network baseline and the full outage suite with corrected fixture reruns are recorded in round six. |

The [task pool](TASKS.md) records product decisions on membership migration,
retention and external integrations. The [Orion handoff](../upstream/ORION-SOTA-REQUIREMENTS.md)
records the provider work and its acceptance checks.

## Round 5 · closed appearance and focus policies

| Commit | Migration and enforcement | Verification |
| --- | --- | --- |
| `1cf0b90` | The installed Dialog trigger owns PersonalLabel focus. The same action labels, entity keys, persisted values and rejected-write handling stay in the shared form. | Both baseline profiles lost focus after Escape. All 30 final Chrome asset and investigations journeys passed, including focus after Escape and successful save. |
| `b61679f` | Appearance has one preference and application policy. Before paint the shell runs its self-contained inline form. Hydration, media and storage changes use the same function. | Four baseline cases exposed different early and hydrated theme states. A compiler transform caused the first serialized factory to fail in isolation. Nine final VM cases cover exact emitted code. Playwright passed 12 Chrome theme cases and 7 WebKit cases, including the narrow tab regression. The two final WebKit keyboard cases were repeated successfully. |

Production `FKRjX-2lfyy9QTVeeyHD3` passed lint, type checking, build, 834 unit
and 33 workflow checks plus exact generated tokens. The actual inline Markets
HTML also passed a standalone VM smoke. Chrome passed four final Markets and
Liquidity Pools checks across desktop and mobile. The final graph reports 671
modules and 3,664 local dependencies without a resolved cycle.

The separate desktop footer Appearance positioning issue reproduced on both
original and governance builds. The keyboard interaction and theme state
contracts passed. The task pool records the pointer geometry follow-up along
with the remaining architecture and full-browser verification work.

## Round 6 · upstream contracts, browser state and release tooling

| Commit | Migration and enforcement | Verification |
| --- | --- | --- |
| `1b1cf40` | The tracked preview catalogue covers all 24 shipped requirements. The workflow guard checks first-party link destinations and matches widget requirement IDs. | Both checks exposed the original gaps, including 29 broken engineering links. The optional research archive stays local. 35 workflow checks and token parity passed. |
| `a3beb89`, `66a6233` | A supplied malformed `SITE_URL` fails with a sanitized diagnostic. A blank setting supports local builds. | Six focused metadata tests and exact module probes passed. A separate Next production build rejected an unsupported setting when collecting `/robots.txt`. The error contained the setting name and accepted format. Production build and server configuration used the same explicit origin in the sitemap, robots and dynamic account metadata. |
| `9dea62c` | Orion upstream diagnostics distinguish read mode and failure reason and report bounded occurrence counts. | 17 relay tests covered single-flight accounting, cache/cooldown, canceled streams, malformed JSON, retry headers and throwing diagnostics. Independent review checked request behavior and privacy. |
| `bf487c8`, `5e3e476` | Five views use one raw storage channel for browser notifications. Membership, investigations, digest and column preferences keep their separate values and policies. | 39 membership/transport and 20 column tests passed. Six watch mutation traces and 336 column traces matched the prior implementations. Chrome desktop/mobile checks toggled both tables, observed the other tab update, checked the stored value and reloaded. |
| `9191556` | Pool widgets and discovery labels use one accessible information tooltip. Four widgets no longer depend on the pool directory workspace. | Nine representative SSR samples matched byte for byte. Scoped lint and the source graph passed. |
| `d9d713a` | A fresh production server, Node API clients and both Chrome viewport profiles can run behind a deny-only loopback proxy. | Six proof and fixture checks passed on baseline `FKRjX-2lfyy9QTVeeyHD3`. The proxy denied the real Orion and Directory calls, direct requests and dedicated and shared workers. Occupied-port and signal cleanup probes passed. |
| `25feb3f` | CI uses the provider outage lane with the existing production build, two Chrome projects and failure artifacts. | Both real-relay and worker proofs passed on the updated build with CI enabled. YAML and Bash validation, 35 workflow checks and token parity passed. |
| `943992d` | Storage requests metadata-only code and verifies the summary hash before using its expiry. Code and Compare request the executable. | Storage’s old full read and conflicting hash were reproduced. 24 focused units passed. Paired Orion reads at reported ledger `65731688` agreed on code hash, expiry `67637792` and update ledger `65564193`; only the executable response carried base64. Independent cached observations differed in TTL. The requirement handoff distinguishes that scope. All 24 Chrome desktop/mobile contract-depth and code cases passed on `vYLcAf9Lj2dZY_2DXec7r`, including metadata/full requests, a mismatched hash, Code download and Compare reconstruction. |
| `122f72c`, `9ffd382` | Native SDK and instruction lifters share lowering preparation. The shipped WASM was rebuilt with the pinned Linux ARM64 builder, and the previous immutable engine remains available. | 144 locked lifter tests, 172 auditor tests and 25 Node artifact checks passed. Twelve native CLI cases and 20 retained WASM fixtures matched the prior outputs. Browser engine ABI, progress events and two invalid inputs matched; new source, byte digest and 78 fixture hashes verified. |
| `62cc82c`, `5d8499c` | The footer Appearance dropdown stays inside the viewport as automatic paging moves its anchor. | The exact 50-to-100 record case passed with Chrome desktop pointer, Chrome mobile tap and WebKit mobile tap. A separate keyboard check verified opening, ArrowDown, Escape and focus restoration after dismissal and selection. |
| `237b03d` | Browser recovery uses Orion wire status and retry evidence after SDK response unwrapping. Optional SDK fees can fail independently. | Native/SDK tests and optional-fee checks passed. The baseline omitted the SDK-only notice after a browser relay 429. The first candidate displayed it. Repeated automatic reads kept the manual Retry unavailable during a sustained 429. |
| `70013e5` | A visible startup or polling cooldown resumes through the existing coordinated Retry action. Passive tab visibility, online and bfcache events preserve the hold. | All eight Chrome rate-limit cases passed on `6gpedPahrReOkMxNNhvE9`. The separate fallback proof confirmed that the finite poll stops on 429, keeps loaded rows and resumes on Retry. Ordinary 503 and optional SDK fee cases passed. |
| `0ef06d2` | Theme tests keep the prepaint check and wait for a client-rendered fixture row before operating the hydrated Appearance control. | The original trace dispatched the SSR button click before the first JavaScript response. Six corrected empty, invalid and unavailable storage cases passed on the same production build under outage. |

The first integrated production candidate `vYLcAf9Lj2dZY_2DXec7r` built
successfully with the new engine and passed 845 unit checks. Its targeted
Chrome run passed 27 investigation, alias, tooltip and liquidity scenarios
with one desktop skip for a touch-only case. An earlier
concurrent unit run caught the source/engine mismatch during its isolated
rebuild. The normal-network baseline `2a107fa` with build `FKRjX-2lfyy9QTVeeyHD3`
finished with 626 passes and 12 configured skips. The first outage run
reproduced the sustained retry defect and was stopped after 327 passes,
one observed failure and eight skips. The updated production build
`6gpedPahrReOkMxNNhvE9` passed lint, type checking, 845 units, the production
build and 742 runtime and configuration file digest comparisons. The current
source graph has 674 modules and 3,677 local dependencies with no resolved
cycle.

The complete six-worker Chrome outage run exercised 648 cases on
`6gpedPahrReOkMxNNhvE9` on macOS ARM64 with Node 24.22.2 and Chrome
158.0.8127.37. It recorded 634 passes, 12 configured skips and two failures
of the unavailable-storage fixture, one in each viewport. Both traces put
its click before the first client ledger read, with the prepaint theme
checks already passing. The corrected fixture passed all six storage cases
on the same application build, and two six-worker repeats passed all 12
cases. Combined coverage is 636 passing cases and 12 configured skips.
The fixture sync was the only change between those browser runs. Both
outage profiles proved real Orion and Directory denial, and the separately
run CI-mode proof passed under the workflow shell. Hosted CI was not run.

## Round 7 · query, evidence, routes and build authority

The merged baseline was `0051909`. The whole source graph was regenerated and
checked from the isolated governance worktree. Independent reviews inspected
client read lifecycles, data interpretation, route assembly, and tooling.

| Commit | Migration and enforcement | Verification |
| --- | --- | --- |
| `89a17ba` | Asset watch policy lives with investigations, the notable-pool read lives with its feature, and the unused asset loader and CEX scope alias are gone. | 37 scoped unit tests, ESLint and source graph passed. The four watch callers retain exact key and mutation behavior. |
| `289f437` | The browser publisher and native launchers share selection of the named Cargo artifact. | Old publication selected a stale WASM and accepted missing evidence. All 16 tooling tests passed. Pinned Linux ARM64 Rust 1.97.1 publication from a Cargo-validated cache produced identical engine bytes, manifest and MIT license. Notices matched the tracked line endings. |
| `44b3620` | One dependency-free model owns exact Stellar amount grammar, atomic scale and fixed decimal formatting. | 103 scoped tests and 10,599 differential comparisons passed. Signed/unsigned policies, magnitude checks and display behavior stay with their consumers. |
| `2624adf`, `476e3b9` | Contract route admission and section presentation share the typed catalog. Markets and Trade history share the encoded pair parser and card metadata. | 18 contract and 54 market unit tests passed. Both routes had desktop and mobile baseline characterization. Static and independent review checks passed. |
| `b9607b3`, `e871a70` | Claim words use the verified predicate. Flow, transaction records and transaction evidence use a shared checked asset witness. | Before the fixes, malformed predicates described a 1970 deadline and conflicting asset fields contributed amounts. All 30 predicate and 77 asset cases passed. The moved asset reader matched 17,496 input combinations. |
| `c4eb93d` | Query settlement distinguishes passive refresh from explicit retry. A limited record head stops its stream. Market history repairs once after a hidden tab returns. | The original Chrome profiles made unsolicited reads and kept a limited stream open. Existing one-attempt market repair characterized on both profiles. All 25 focused and 12 visibility/repair tests passed. |
| `7010927` | Direct Cargo fixture and research builds use the same artifact report selector, with the existing publication and optimizer names. | 18 tooling tests passed. Offline fixtures completed 33,118 V8 comparisons and 439 matching traps. One retained faithful compile-only sample passed. Two constrained SDK controls produced matching reported file digests. The constrained replay reported absent samples and existing raw reconstruction compiler errors. The host suite was outside this run. |
| `f524dac` | One decompiler effect owns startup, worker callbacks, timers and disposal. A startup exception stays in the Code panel. | The previous production app displayed a page error when the browser UUID capability was unavailable. Stop and Start again characterized in both Chrome profiles. The new production build passed the targeted WebKit mobile startup, Stop and contract navigation cases. |

On 2026-11-29, macOS ARM64 with Node 24.22.2 passed lint, type checking,
857 unit tests, 35 workflow tests, generated token verification and the
production build. Build `Nno92OXP9Z9MgeAB880uA` used the runtime, test and
tooling sources at `f524dac`. The source graph has 677 modules, 3,693 local
dependencies and zero resolved cycles. Playwright passed 12 targeted Chrome
desktop/mobile cases on this build and three targeted WebKit mobile cases.

The Chrome desktop/mobile provider-outage suite ran 662 cases on that build.
It passed 648 and recorded 12 configured skips. Both profiles failed the same
coordinated retry case. After the user returned to Account Activity, the
activity summary kept its previous 429 settlement and made no new read.
The desktop case passed on baseline `6gpedPahrReOkMxNNhvE9`. The outage
proxy observed and denied Orion, Directory and dedicated/shared worker traffic.

Commit `1f20f64` releases the 429 hold when the reader changes keys and keeps
the existing paused settlement behavior. Its production build
`szmVsQNQxHFVekykRMDkL` passed lint, type checking, the source graph and all
857 unit tests. The scoped provider-outage run passed all 32 Chrome cases
across desktop and mobile, including both failed cases, the passive refresh
hold, stream recovery, hidden market repair, account history cancellation
and outbound denial. Every runnable case passed across the full run and the
scoped rerun. Hosted CI and a full run on the corrected artifact were outside
this verification.

## Round 8 · read contracts, evidence reconciliation and replay inputs

Round 8 started from merged `1743825`. The isolated worktree moved existing
callers in small batches. A source scan of 646 first-party TypeScript files
found ten cross-file pairs with identical function bodies above its size
threshold. The review also checked provider field projections and Rust tool
and PR-validator inputs. It verified the concrete clients before changing
a contract.

| Commit | Migration and enforcement | Verification |
| --- | --- | --- |
| `76f2367`, `2df031f` | Account windows reuse the existing cancellation boundary. Header extraction and the address tool share an SDK-free StrKey checksum. | 26 history and 27 address checks. Byte comparison matched 2,560 SDK vectors, and a resolver guard confirmed the header decode needs no Stellar SDK import. |
| `e5d6765`, `59e47f7`, `14d0d36`, `a10b991` | Pair labels, effect field rows, interface arguments and short UTC dates have shared presentation owners. | Market model checks and scoped lint passed. Effects matched both layouts across five fixtures and 15 fields. All 21 contract and 44 date checks passed. Date comparison matched 1,056 cases across three time zones. |
| `00ef20c`, `e02310a` | Contract counts share a dependency-free parser. Analytical counts and covered-hour means share exact arithmetic. | All 10 contract and 32 analytics tests passed before and after. Contract comparisons matched 5,194 parses and 7,791 projections. Analytics matched 6,165 sums, 40,960 means and 40 model projections. |
| `e6b7c22`, `52ac5c4`, `e79f9b3`, `37da387` | The live worker keeps its explicit operation count and versions its identity in one place. Ledger surfaces share the adjacent-close rule. The unused model projections were removed. | Worker VM comparison reproduced the missing field. The client test caught the earlier worker identity. All 19 worker/capacity tests and 16 close tests passed. The current projections also passed all 16 model checks after deletion. |
| `e548d87`, `056afa6` | Account Activity derives its request day and visible date together. The ledger boards and fee market share the rolling capacity reading. | Both account failures reproduced on both Chrome profiles. A reset characterization passed on the baseline. Network fixtures exposed missing usage shown as zero and 120% shown as 100%. All 27 fee/capacity checks passed, including measured zero, negative zero and numeric overflow. |
| `803a0fe`, `e708d86` | Complete transaction outcomes agree across periods. Both fee-band views verify exact paid totals and zero-count bands. | Four independent malformed fixtures reached the old result and were rejected after the fix. All 77 analytics and contract-analytics tests passed. |
| `b741d36` | PR validation tracks literal Markdown fences while keeping existing plain commit metadata. | Both false acceptance and rejection reproduced before the fix. The workflow suite verifies headings, breaking markers, fence widths, indentation and fenced evidence. |
| `bb3ce49` | The faithful tool stages each digest-checked original with its rebuild. The full host command receives both roots, and the output slot preflight rejects path and file aliases. | The workflow fixture checks seven samples and the historical full Cargo command. A real retained compile-only reconstruction matched its previous WASM. Ten locked offline host cases passed with historical explicit roots. A missing explicit original failed at its selected path, and the per-file AMM override still worked. |

The scope preserves distinct chart date formats and intentional UTC
input normalization. Separate asset route wrappers render different data
and retain their own Next entry points. The worker's bounded wire projection
and SDK normalization remain separate and are now compared by a contract
test. The source graph intentionally excludes worker entry strings, CSS and
public manifests. The dedicated tests exercise those boundaries.

Application source and browser tests at `a10b991` built as
`1oNiTuvpTJ8NR-nKAXWDX`. Node 24.22.2 on macOS ARM64 passed lint, type
checking, the production build, 865 unit tests, 60 workflow tests and
generated token verification. The build checked the same shipped
5,984,002-byte WASM engine. The source graph has 683 modules, 3,720 local
edges and zero cycles or computed imports. The only unresolved local
specifier is the intentional CSS entry.

All 12 focused Chrome desktop/mobile cases passed, including the two Account
Activity regressions, date reset behavior, unavailable fee usage, reported
zero and the above-limit gauge. All 14 scoped WebKit desktop and iPhone 13
cases passed. They cover the Activity snapshot, Markets motion, Liquidity
Pools clipping, pair identity, contract section links, effect evidence and
per-ledger capacity. The full Chrome provider-outage run passed 662 cases
with 12 configured skips and zero failures in 11.1 minutes.
`PLAYWRIGHT_OUTAGE_PORT=3054 npm run test:e2e:outage -- --workers=6` exercised
both viewport profiles. The proxy confirmed denial of Orion, Directory,
direct requests and dedicated and shared workers. Hosted CI and the opt-in
live-provider lane were outside this run.

The full locked offline host suite also ran with Rust 1.97.1 on a scratch
snapshot of `bb3ce49` and 330 ordinary copies of retained archive fixtures.
Its first run exposed a missing report parent in the scratch setup. With
that parent present, the same command passed all 56 tests in one run,
including the six named comparisons. The copied inputs remained byte-exact.
This host run consumes retained original and rebuilt WASM. The separate
one-sample compile-back run produced fresh output.

## Round 9 · active Activity requests and route evidence

Round 9 used a detached follow-up worktree while the Round 8 production
matrix ran. It applied the reviewed application and test diff to an
independent production checkout before integrating the three batches.

| Commit | Migration and enforcement | Verification |
| --- | --- | --- |
| `ceb9faf` | Activity binds request ownership and a failed page to the active tab. The stream and passive head wait during a cooldown. A successful explicit or automatic staged head uses the same related-query refresh path. | Baseline browser fixtures reproduced the inactive query, the open stream and the wrong cursor on head retry. The existing continuation behavior was characterized on baseline. Chrome covers both viewport profiles, all three paths and retained rows. WebKit covers scoped head recovery and its summary refresh. |
| `0970732` | Routes and request builders share exact classic issued asset parsing. Classic trade history and pool reserves require classic assets. Contract pairs keep their observation routes. | The baseline admitted malformed suffixes and then requested a different order book. ADR 030 records the accepted distinction. All 172 focused tests passed. Chrome and WebKit covered valid pairs, invalid suffixes, contract observation and unavailable classic trade history. |
| `4207c0d` | Typed Watchlist links leave the archived directory and retain their filters. Saved and newest results ignore ranking periods. | The baseline showed three archived rows where two saved WASM records matched. Browser checks verify the visible filtered order, no ranking request and filter reset. Chrome retains both documented archive entry points. |

Production build `KUzqCtX-VZcTjjC6BXDCH` was built and checked from the
30-file runtime and browser-test patch with SHA-256
`4204334ac27f08def28d263702d61f30141e00f349e5924033d2f3fa9b0743b9`.
A clean offline npm install used the committed lock. On macOS ARM64 and
Node 24.22.2, lint, type checking, all 879 unit tests and the production
build passed. The graph reports 683 modules, 3,726 local edges and no
resolved cycle. The targeted Chrome provider-outage run passed 184 cases
with two configured skips in 2.4 minutes. All eight targeted WebKit
desktop and iPhone 13 cases also passed. The complete 674-case matrix
belongs to the Round 8 artifact.

A separate reproducible Chrome probe found that a cached, unchanged 200
head response can discard an announced Activity ID and refresh two
related queries. Six simulated seconds later the newer row still had no
request that could observe it. The task pool records the next correction
and its compatibility checks.

## Round 10 · verified live windows and shared evidence

Round 10 audited the gap between stream announcements, snapshots and the
view currently being inspected. Recorded examples use deterministic Orion
fixtures. They assert both the rendered order and the reads that caused it.

| Commit | Migration | Baseline and focused checks |
| --- | --- | --- |
| `3bdb837` | Contract catalog, summary and ranking decode the same exact count facts through the existing count model. | Blank and hexadecimal strings could become a zero or a false full-coverage result. 66 focused checks and 4,644 valid differential outputs passed. |
| `80a2498` | The operation-family reset retains Records after a legacy family link. | Chrome reproduced a return to Overview and unrelated analytical reads. The regression checks the URL, current section and request fence. |
| `0cb9c58` | The pool directory shares one recovered reference quote with its estimate and reference surfaces. | A fixture returned an initial 503, then the estimate changed while the quote card stayed unavailable. 42 focused checks cover live, stale and loading quote states. |
| `7ffc06b`, `333c2a1` | The worker and network hook keep the newest exact records, admit same-token enrichment and preserve the REST fields a sparse replay omits. | Worker tests exercise monotonic reconnect and bounded replay. Chrome reproduced a missing late ledger and an older operation count after enrichment. |
| `b455dac`, `898e6b5` | Watch digests compare issuer-qualified facts from the verified requested pool. | Legacy collisions, incomplete reserves and a mismatched pool ID could produce spurious changes. 38 watch and pool checks passed after binding facts to their identity. |
| `9c4a3a3`, `514fb1a` | Activity bounds staged retries and requires evidence before accepting or discarding the held head. | The Round 9 build lost announced IDs and could empty the current window. The intermediate build `lfSb8Dg9zy_-xP8SsulQC` shrank 20 rows to one on a short disjoint read. Tests exercise both holding and applying valid replays. |
| `2359e4e`, `1813156` | Finalized live pages retain ordered overlapping evidence and preserve owned continuations. | Chrome reproduced one ledger missing between the refreshed head and loaded continuation. 36 focused checks include invalid cursors, conflicting evidence, and a valid fully forward restart. |
| `6543a5d` | The held Recent Trades window responds to a change in visible trade facts. | A Chrome fixture gained a validated pool link without changing the trade ID. The original window never offered Latest. 46 focused market and architecture checks passed. |

Application and test sources at `514fb1a` (tree
`7ad4079f9070e4c4b9742a15800d20af92d819a6`) built as
`U2pFYkwfoD9xojTvbzWFm` after an offline lockfile install. On macOS ARM64
with Node 24.22.2, `npm run lint`, `npm test` (898 cases), and
`npm run build` and `npm run typecheck` passed. The workflow gate passed
60 checks and generated token parity. The source graph has 683 modules,
3,730 local edges and zero resolved cycles or computed imports. The build verified
the same shipped 5,984,002-byte WASM artifact. The native replay files
have the same contents as in the Round 8 host run. npm reported its
ESLint 9 deprecation and install-script notices for esbuild and fsevents.

All 18 targeted WebKit journeys passed on desktop and iPhone 13 profiles
against this build. They exercise Markets with motion enabled, the pool
directory and quote recovery, held trades, both continuation lifetimes,
the short Activity head, sparse ledger replay and the legacy Records link.
The two targeted Chrome cases also passed for the short Activity head.

The full Chrome outage run passed 692 cases with 12 configured skips and
zero failures in 8.4 minutes. It ran both viewport profiles on the same
build using `PLAYWRIGHT_OUTAGE_PORT=3062 npm run test:e2e:outage -- --workers=6`.
The deny-only proxy observed and blocked Orion, Directory, direct
requests and dedicated and shared worker traffic. Hosted CI and the
opt-in live-provider lane were outside this run.

The [role map](MAP.md) and [decisions](DECISIONS.md) describe the runtime
boundaries. The [Orion requirements](../upstream/ORION-SOTA-REQUIREMENTS.md) remain
the provider handoff for features that need unavailable data. Watch
membership migration remains a separate decision in the [task pool](TASKS.md).

## Round 11 · date, request and evidence ownership

The previous goal turn integrated the verified Round 10 range into local
`main` at `9bd2ade`. Round 11 started from that exact tree in the existing
governance worktree. The new application and tooling batches remain
independently reviewable.

| Commit | Migration | Baseline and focused checks |
| --- | --- | --- |
| `042da51` | The UTC day model owns strict parsing and arithmetic. Analytics callers import it directly, network and contract charts drop impossible observations, and statements share the same rule. | The previous production build lost the Network charts in Chrome on both viewport profiles. A statement check proved silent rollover and a contract check admitted a nonexistent day. All 136 focused cases passed. A comparison across three time zones matched 5,207 valid dates and five offsets per date per zone. |
| `04a8083` | Invocation summaries retain XDR type evidence through the installed SDK. | The old decoder read an XDR string as a typed contract address. 73 focused cases cover the accepted and rejected types and preservation of raw arguments. 1,024 valid cases matched the prior output. |
| `6ffcfec`, `e82fff1` | The current reader owns its poll and the queue retains its original deadline over supported timer slices. | The baseline opened a second request before the stream's coalesced invalidation. Controlled timers proved oversize scheduling and release at the exact observed deadline after the fix. |
| `0708e2f` | Orion cooldown starts at the received headers. Failed stream handshakes release ignored bodies. | Tests reproduced an indefinitely delayed 429, loss of status on body failure, and extra reads before cooldown. Scoped tests verify the shared deadline, subscriber cancellation, native JSON response and direct SSE backpressure. |
| `424e463` | The manifest verifies every input in the frozen corpus. Capture validates all research inputs before writing. | Red CLI tests exposed both the unpinned input and a partial capture. No fixture bytes changed. The read-only check verified all 78 files and 1,455,556 bytes. |
| `5a98a0b` | Asset issuer searches use the same settled query for mode and request. Explicit selection commits the current input with its collection. | Fixed-clock Chrome baselines exposed a premature implicit switch and one unrelated explicit read. The current fixture verifies each first request and the final selected tab. |
| `c6c995d` | The handoff distinguishes documented Orion RPC methods from the app relay. The active preview catalogue states the missing evidence. | Read the official Orion reference, checked the app's mocked relay admission, and verified 24 linked preview requirements. A deterministic custom range retained 4,078 completed days. |

The production build `YZsPHuGhZJdzJSIbDY40g` used `5a98a0b` (tree
`e01eef86a58e663b9e1f7e27edad1a9b507a7a95`) on macOS ARM64 with
Node 24.22.2. Lint, type checking, all 910 unit tests and the production
build passed. The workflow gate passed 62 checks and generated token parity.
The resolved graph has 684 application modules, 3,750 local edges, and no
cycles or computed imports. The build verified the existing 5,984,002-byte
browser WASM. The [task pool](TASKS.md) records a remaining effect alias
compatibility case reproduced on the previous artifact.

The targeted browser run passed eight Chrome cases and 18 WebKit cases on
desktop and mobile profiles. It covers implied and explicit issuer searches,
malformed daily observations, stream cadence and preservation of structured
operation evidence. WebKit also exercised Markets motion, pool directory
layout and paused queries.

The full Chrome outage run also passed on that build, with 700 passing
cases, 12 configured skips and zero failures in 8.2 minutes.
`PLAYWRIGHT_OUTAGE_PORT=3065 npm run test:e2e:outage -- --workers=6` exercised
desktop and mobile. The proxy recorded and blocked Orion, Directory,
direct requests and dedicated and shared worker traffic. Hosted CI and
live-provider checks were outside these runs.

## Round 12 · stable continuation and readable source evidence

These batches ran in a detached copy of `5a98a0b` while the Round 11
production artifact completed its full matrix.

| Commit | Migration | Baseline and focused checks |
| --- | --- | --- |
| `624d46a`, `fd57642` | A compact effect redirect keeps the recognized first Raw JSON selection through canonicalization. | The prior build reached the padded ID and lost the section. Route probes and 16 effects checks cover canonical and invalid IDs. Both repeated query orders run in the browser fixture. |
| `96cf1d2` | A Directory cold error exposes only authored diagnostics. | Two old cases reproduced transport text and a raw JSON excerpt in the response. All 24 focused checks cover safe errors, digest/schema failures and the last verified snapshot. |
| `f1a8de6`, `68a0058` | A shared reported balance-change shape check protects three derived views. Classic transfer summaries apply the existing amount grammar and check the source leg separately. | Five old failures exposed invented Classic amounts or interrupted rendering from a null child. All 93 focused tests passed and 6,144 supported projections matched prior output. The raw record stays intact. |
| `bd7a961` | Finalized live refreshes preserve the logical continuation control when the current window survives. | Chrome reproduced a focused control detaching and five redundant requests after an unchanged head. The fixture verifies the same control remains focused, Enter allows another batch, and a distinct forward window starts a new budget. |

The first production attempt identified two fixture typing problems under
the existing ES2017 target. Commit `584db94` corrected them without changing
the inputs or assertions. Production build `MDpFsnMlmJPNPjDSe7W5r` used
that commit (tree `b1c979a7cd4eea86f54118a02583f7e082e54d72`) after an
offline lockfile install on macOS ARM64 and Node 24.22.2. Lint, type checking,
all 917 unit tests and the production build passed. The graph has 685 application
modules, 3,754 local edges and zero resolved cycles or computed imports.

Four focused Chrome cases and 14 WebKit cases passed across desktop and
mobile. The focused cases verified retained focus and the automatic paging
budget, canonical effect links with repeated query values, continued ledger
history, Directory labels and structured source records.

The scoped Chrome outage matrix passed 167 cases with three configured
mobile statement skips and zero failures in 2.5 minutes. It exercised both
profiles across transaction and operation evidence, Directory, Effects,
account flow, ledgers, mutable holders, query lifecycles and reporting.
Its proxy recorded and denied upstream relay, direct and worker traffic.
The full Chrome matrix recorded above belongs to the Round 11 artifact.

## Round 13 · recorded evidence and completion signals

Round 12 changed the authoritative worktree, closed four verified slices
and recorded two different browser scopes. Round 13 began from its clean
governance commit `60dd8b4`. The frozen Round 12 artifact
`MDpFsnMlmJPNPjDSe7W5r` served as the runtime baseline for the new checks.

| Commit | Migration | Baseline and focused checks |
| --- | --- | --- |
| `6524aba` | One unsigned Stellar amount predicate supplies operation, supply, pool and compact-record validation. The operation card and account sentence distinguish unknown outcomes. | Both Chrome profiles showed the malformed amount and misleading card. Three model cases exposed committed language for unknown payments, invocations and funding. Exact valid spelling and raw fields remain covered. |
| `843862c` | The continuation footer counts accepted pages, including cache hits that settle within one render. | Chrome reached five cold requests, then stalled after reusing the first accepted cached page. The regression checks the five-page warm pause, no duplicate wire requests and manual continuation. |
| `b47d1ce` | Account statements retain a long relative retry deadline and cancel their own timer. | Both baseline profiles attempted a delay outside the supported timer range. Virtual-time checks cover crossing the first slice, cancellation and absence of premature reads. |
| `eabaf06` | Related Markets compares exact pair identities as well as the displayed quote. | The baseline held an obsolete issuer link when a corrected result reused the ID. The test checks focus, explicit acceptance and the resulting href. |
| `60fcc99` | Aggregate range identity is based on exact UTC instants, and chart overlays derive calendar days from actual point instants. | Five selected-range cases failed before the validator fix. A complete overview returned missing points, and both transaction and history size charts omitted the partial-week badge on the baseline. Raw endpoint strings remain available. |
| `e54a7bf` | Account widget links share query serialization and tab resets with the tab controls. | Both old anchors dropped history range, chart type and spam preference. The fixtures exercise real links and clearing section-specific state. |
| `3777013` | The architecture gate checks method exports in public App Router handlers. | Local source fixtures exposed direct and re-exported methods, opaque wildcard exports, private folders and conventional CommonJS syntax. All 10 focused architecture cases passed. |
| `840aaf5` | Watch digests validate every returned wire identity before comparing or adopting facts. | Wrong valid IDs could appear as changes under the requested key. Four identity fixtures reproduced the old behavior and all 43 watch and investigation checks passed. |

The compatibility inventory found 31 published browser engines. Each
filename matches its bytes and the current runtime could use each engine on
one frozen input. The 30 inactive engines occupy 162,972,696 bytes. The
single-input check supports keeping the existing compatibility contract
while deployment history and older-client support are reviewed. No engine
was changed in this round.

The integrated Round 13 app and test snapshot was `840aaf5` (tree
`317509b7fa167a74881c5524c773b90832da5a01`) and production build
`1AZVobkInnaUNLwXEbzr0` on macOS ARM64 and Node 24.22.2. Lint,
type checking, all 934 unit tests and the build passed. The architecture
graph reports 685 modules, 3,754 local dependencies, no cycles or computed
imports, and explicit GET exports on the two public API routes. The
workflow gate passed 66 checks and generated token parity.

Targeted Chrome initially passed 16 cases and hit two statement fixture
failures. WebKit initially passed 21 cases and hit two statement fixture
failures and one Related Markets fixture failure. The statement fixture
now dismisses the blocking rate-limit notice before Cancel. The market
fixture now preserves the distinct active-pair request. Both adjustments
are test-only. Both browser profiles passed the corrected statement on
Chrome and WebKit and the corrected market on WebKit against the exact
same app build.

The full Chrome outage run on `840aaf5` exercised 732 desktop and mobile
cases. It reported 718 passed, 12 configured skips and two failures in
7.5 minutes. Both were the original statement fixture clicking Cancel
under the open rate-limit notice. Both profiles passed when the
corrected fixture was rerun on the identical build. The proxy blocked
direct, relay, dedicated worker and shared worker requests.

## Round 14 · reconnects and bounded reads

The round started from the verified Round 13 application snapshot in a
detached worktree. Two browser fixture corrections run on both versions.

| Commit | Change | Baseline and focused checks |
| --- | --- | --- |
| `ae8555d` | The scoped stream restores its healthy fallback cadence after receiving a record on a recovered connection. | The preceding production build made an extra head request. A real message restores cadence, a greeting leaves it unchanged, and a burst still coalesces. |
| `91aad17`, `d102a61` | A shared Directory refresh cancels the sibling download as soon as either changed list fails verification. The relay and browser use the same list validators. | The old relay left the sibling reading after digest, schema and count failures. All 27 Directory tests passed with new coverage for stalled sibling bodies and the authored diagnostics. |
| `2f532b3`, `d2b6884` | Payment CSVs stop at explicit failure evidence within the selected period and preserve the verified prefix. | The old export called the failed record fully covered. Tests cover both time boundaries, failed parents, omitted outcomes and failed records in Operations exports. |
| `779a543`, `683e1dc` | The long-retry statement fixture dismisses the global rate-limit notice. The related-market fixture changes only the related-list read. | The corrected assertions passed against the same Round 13 production build. |

The Round 14 application and test snapshot was `d102a61` (tree
`a999b607801d0aeb7d8a79e74dea15b6e5e9b032`). On November 29, macOS ARM64
with Node 24.22.2, lint, type checking and all 940 unit tests passed. The
workflow gate passed all 66 checks and generated token parity. Production build
`z-WvRO7fXlt5Wq8hjl_NB` passed and kept the shipped 5,984,002-byte
decompiler. The architecture scan has 685 modules, 3,754 local imports,
no dependency cycles or computed imports, and two explicit public GET
exports.

Focused Playwright WebKit passed all 16 cases over desktop Safari and
iPhone profiles on that same production build. It covered Markets with
motion enabled, the liquidity-pool directory, Related Markets links, live
stream reconnection, both paging cases, Directory labels and the long
statement retry. The app's upstream traffic was blocked by the outage
harness.

The complete Playwright Chrome outage matrix passed 720 cases on desktop
and mobile, with 12 configured skips and no failures in 7.7 minutes.
`PLAYWRIGHT_OUTAGE_PORT=3069 npm run test:e2e:outage -- --workers=10`
ran against the same production build. The corrected long statement
retry and stream reconnect passed in both profiles. The proxy recorded
and blocked Orion, Directory, direct requests and dedicated and shared
worker traffic. Hosted CI and live-provider behavior were outside these
checks.

## Round 15 · stable evidence across navigation and resume

The previous turn fast-forwarded local `main` and the governance branch
to `7af7a09`. Round 15 started there in the isolated governance worktree.
The Round 14 production binary is identical to that commit's app source
and served the baseline cases on loopback.

| Change | Migration | Baseline and focused evidence |
| --- | --- | --- |
| `2d8d833` | The browser build checks retained engine names against their bytes. | A copied valid engine with a different digest passed at an old URL before the check. All six artifact tests passed, and the 31 shipped files verified without writes. |
| `e3b8442`, `ba5336e` | The asset section catalog covers routes, tabs, saved views, breadcrumbs and canonical links. | Three model regressions and both Chrome profiles proved the mismatch. All 22 focused cases passed. Integrated type checking identified the last old saved-view lookup and it moved to the catalog. |
| `02a5784` | Exact claim predicates and transaction preconditions use the shared JSON region. | The existing disclosures opened on the baseline. The named keyboard region and exact copy action were missing. |
| `d95903a` | Pool directory and detail share the exact classic reserve pair rule. | The baseline could price the same asset twice or crash when one reserve child was missing. All 54 focused tests passed, including a rendered malformed row and a valid legacy XLM alias. |
| `fd18b7e` | Asset and pool price readers apply the existing scoped history mechanism. | All eight baseline Chrome cases issued an extra continuation after pause, hide or teardown. All 16 price-history unit cases passed. |
| `1c943c3` | One network window holds confirmed stream and REST records across reconnections. | Old Chrome profiles lost a confirmed ledger and transaction and sent older reconnect cursors. All 34 focused Node checks passed. |
| `4e2bdbc` | Legacy contract Calls tabs resolve to their canonical route. | The old build switched to Overview after Reset filters or All functions in both viewport profiles. All 93 contract unit cases passed. |
| `3a1c328` | Transaction results join the witnessed ledger, parent, position and action. | The old partial page attributed the first outcome to operation two. Four additional regressions caught type conflicts, low-ID inference, padded parent tokens and zero application order. All 40 focused checks passed. |
| `f4bbc38` | The navigation fixture uses a served asset identity and contract section URLs. | The integrated run flagged the old fixture's invalid asset identity. All 25 navigation, metadata and breadcrumb cases passed after the fixture update. |

Production build `ju00dSALAic4ktCqdALcz` used `3a1c328` (tree
`85b7f0d0b06a84152224afec2e56e13148f69f7d`) on macOS ARM64 with Node
24.22.2. The subsequent test-only commit `f4bbc38` keeps the application
bytes unchanged. The production build, ESLint, 66 workflow checks and
generated token parity passed. The source graph has 686 application
modules, 3,769 local imports, no cycles or computed imports, and two
explicit public GET exports.

The corrected Node run passed all 950 unit tests. Type checking passed,
and the changed fixture passed scoped lint. A server-rendered native
alias included the canonical XLM holders URL and XLM share image.

Focused WebKit passed all 26 desktop Safari and iPhone cases on the same
production build. Two additional Chrome cases passed the cold ledger
JavaScript budget in the desktop and mobile profiles.

The scoped Playwright Chrome outage matrix passed all 198 cases in
2.2 minutes across desktop and mobile. It included asset routes and
markets, contracts, pool history, raw detail JSON, transaction outcomes,
the live window, query lifecycles, developer tools and provider outage.
The proxy blocked Orion, Directory, direct requests and dedicated and
shared workers. The complete 720-case matrix above belongs to Round 14.
The Round 15 checks exercised deterministic provider evidence and
outage behavior. Live provider and hosted CI checks remain separate.

## Round 16 · exact asset observations and shared market routes

The round started from the clean Round 15 governance commit `cc22624`.
The frozen Round 15 production application provided the browser baseline
on loopback while the next candidate was built independently.

| Commit | Migration | Baseline and focused evidence |
| --- | --- | --- |
| `6e1da18` | PR metadata checks classify evidence at the canonical changelog destination. | Removal incorrectly satisfied Updated and a rename away incorrectly satisfied an exemption. Both checks reproduced the old behavior. The workflow suite passed all 68 cases. |
| `822bcbf` | Holder concentration agrees with exact amounts at the source precision. | The old parser accepted 25 percent for the whole denominator. All 22 focused tests passed. A Circle USDC observation at ledger 65732351 retained all ten buckets and five exact percentages. |
| `9d92e74` | Scoped streams count only identified records as delivery. | Both Chrome profiles retained an unproved EventSource after control and malformed frames. The three current Orion endpoints each delivered an identified JSON record in a bounded read-only sample. All 27 focused unit checks passed. |
| `3164ccc` | Soroban execution and transaction rows share the exact operation position projection. | Both baseline profiles linked three metadata records to a different transaction. The genuine fee-bump record already linked the correct operations. All 35 focused checks passed. |
| `7141705` | Asset detail, Watch and logos use one exact issuer lookup and discard rejected raw browser cache values. | Old Chrome detail accepted a foreign issuer and Watch called a collection 404 a disappearance. Focused model and request fixtures cover checksum rejection, contradictory lists, and admitted emptiness. |
| `692cbf0` | Market identity, labels and canonical routes moved out of the response-schema module, and all callers migrated. | The old shell used an alias trade ancestor and the old metadata accepted an extra escape layer for a rejected route. All 54 focused cases passed. Independent review exercised the installed legacy redirect matcher. |
| `b4b639e` | Logos use the existing shared queue with consumer release. | Old Chrome cached a 503, malformed 200 or foreign issuer as a missing logo across visits and started queued work after leaving. All 12 focused cache and logo tests passed. |

`b4b639e` (tree `eb38120ed6425d699aa148662b62aedf02f3065b`) produced
build `ZpZK2m-5zSx5_Z_-49o6P` on November 29, macOS ARM64 with Node
24.22.2. Production build, lint, all 958 unit tests, 68 workflow
checks and generated token parity passed. The graph has 687 app
modules, 3,788 local imports, no dependency cycles or computed imports,
and two explicit public GET exports.

Type checking passed on the same source. The cold ledger measurement
was 628,393 encoded JavaScript bytes in 51 chunks, compared with
627,706 bytes and 51 chunks on the Round 15 artifact. Both were below
the existing 650,000-byte browser budget. The loaded chunks contained
neither market nor pool response-schema marker.

Focused WebKit passed 30 cases and reached the expected gone state in
the two Watch cases before an ambiguous button locator failed. The
fixture now scopes its actions to Changes. Both corrected desktop and
mobile profiles passed in Chrome and WebKit against the same production
binary.

The full Chrome outage run exercised 768 desktop and mobile cases.
It reported 753 passed, 12 configured skips and three fixture failures
in 8.4 minutes. The two Watch profiles matched both board and Changes
buttons. A mobile asset-detail fixture assumed a fixed request count
while the visible logo could read the same rejected endpoint before
the detail retry. The corrected fixtures passed in both profiles and
browsers on the same Round 16 binary. Chrome's proxy blocked Orion,
Directory, direct requests and dedicated and shared worker traffic.

## Round 17 · retained Watch facts and issuer previews

This round began in a detached worktree while the Round 16 Chrome
matrix was running. The Watch button-locator correction `5bccff9`
and the asset retry fixture correction `b8a8833` changed tests only.

| Commit | Migration | Baseline and focused evidence |
| --- | --- | --- |
| `1027188` | The hover preview uses the shared exact issuer lookup, retaining native supply and Search behavior. | The old Chrome preview displayed a different issuer from the first returned row. Code-only navigation retained its Search route. All 24 focused preview and lookup checks passed. |
| `7cfab03` | Account Watch compares the latest saved sample to typed current membership and preserves tracked keys on review. | The v1 storage round trip exposed a fabricated addition and removal when nine unchanged balances reversed order. Other regressions cover real removals, out-of-sample exact changes, cross-tab comparison and invalid types. All 45 Watch and eight related storage tests passed. |

An existing v1 pool-share key contains a 12-character prefix. A separate
probe found that different valid pools sharing that prefix can compare
as the same holding. An exact-key upgrade also needs an explicit review
action for the unresolved older baseline.

`7cfab03` (tree `5592d1624aad3388714918b46d1c27e6708dd21d`) produced
build `zLP7LvZdDkpeozqVsXvoE`. The lockfile-matched dependencies ran on
macOS ARM64 with Node 24.22.2. The follow-up `b8a8833` fixes only the
asset retry fixture. Lint, the production build and all 971 unit tests
passed. The source graph has 687 app modules and 3,789 local imports
with no dependency cycles or computed imports and two public GET exports.

Type checking passed. The scoped Chrome outage run passed 127 desktop
and mobile cases with three configured skips and no failures in
1.4 minutes. It exercised asset routes and previews, Watch and
statements, activity rows, transaction outcomes, navigation and outage
handling. All 14 focused WebKit cases passed in desktop Safari and
iPhone profiles. These checks used the Round 17 build and the corrected
fixtures. Live Orion evidence in these rounds was limited to the
specific holder and stream probes above. Hosted CI remained separate.

The integration added the eager-shell dependency regression in
`a82127d`. Direct and transitive market-data imports failed on
disposable source mutations. Type-only and lazy edges remained valid.
The integrated workflow suite passed all 69 checks and generated
token parity. The integrated app and E2E source match the candidate
and its fixture-only follow-up.

## Round 18 · Watch review and exact evidence at read boundaries

The round began at `05050f8`. The previous production build supplied
the Watch browser baseline before the local integration candidate was
built. The cumulative candidate includes Rounds 15 through 18.

| Commit | Migration | Baseline and focused evidence |
| --- | --- | --- |
| `db59775` | The workflow gate counts distinct, named GitHub change records. | Overlapping file-list pages previously met the advertised row count with a path missing. Six focused cases passed. |
| `1fe6d1e` | Asset holder records reconcile all supplied holder and asset identities. | The old parser accepted conflicting aliases. All 14 focused tests passed. A read-only Circle USDC relay probe returned five verified rows and kept its partial coverage. |
| `5ffcbdf` | The statement collector shares the archive rule for explicit gaps. | Provider truncation or missing ranges previously left a statement labelled complete. All 36 focused cases passed. |
| `d010d7d` | Watch projection leaves an exact shared asset response cached when comparison fields are unavailable. | The previous Chrome build requested the same admitted row twice. A foreign issuer still needs a new read. All 62 selected checks passed. |
| `768f614` | Watch persists full pool-share keys and makes unresolved legacy samples reviewable. | The former UI showed no change and disabled review. The tests also reproduce two current pools with a shared prefix displacing a separate saved key at the storage cap. All 69 selected checks passed. |
| `8015fd6` | Account Origin uses the exact amount parser and the transaction model's operation parent check. | A numeric amount, conflicting identifiers and zero transaction order each failed the new checks before the fix. All 62 selected checks passed. |
| `3f4b235` | The Flow browser fixture puts the creation operation inside the first applied transaction. | The initial Chrome and WebKit runs exposed the fixture's zero transaction order. All eight corrected Chrome Flow tests and both focused WebKit profiles passed on the same build. |

`8015fd6` (tree `0b827d889808590ebc37e14d8cd8fd30ec183eea`) produced
build `oqiSxzQfnRGFq6Gzgndub` on November 29 with Node 24.22.2 and the
locked dependencies on macOS ARM64. The production build, ESLint,
all 982 unit tests, standalone type check, all 70 workflow tests and
generated token parity passed. The graph has 687 application modules
and 3,792 local dependencies with no runtime cycles or computed imports.
The build verified the active and retained decompiler assets.

The full Chrome provider-outage matrix ran 776 desktop and mobile
cases in 8.1 minutes. It reported 763 passes, 12 configured skips and
one failure in the original desktop Flow fixture. All eight Flow cases
passed with the corrected fixture on the same production build, giving
passing evidence for all 764 runnable Chrome cases. Both profiles passed
the motion-enabled Markets check and cold ledger JavaScript budget.
The outage proxy blocked Orion, Directory, direct requests and dedicated
and shared worker traffic.

The focused WebKit matrix reported 68 passes, one configured mobile
skip and one failure in the original Flow fixture. The corrected Flow
case passed in the desktop WebKit and iPhone profiles on the same build,
giving passing evidence for all 69 runnable cases. The browser checks
used isolated fixtures and the outage proxy. Live Orion coverage was
limited to the probe recorded above. Hosted CI remained separate.

Follow-up review reproduced false Watch changes when sparse records omit
signers, flags or asset facts. [The task pool](TASKS.md) records the open
comparison and compatibility work.

## Round 19 · sparse observations and comparable evidence

The round began at `11393f6`, the previous local integration. This
round ran in the governance worktree. The Round 18 production build
provided the browser baseline.

| Commit | Migration | Baseline and focused evidence |
| --- | --- | --- |
| `c6d673e` | Both SDK comparison tools use one symmetric admission for frozen corpora. | The old commands returned success for empty or incomplete corpora and changed SDK build coverage. The new command tests passed. Disposable replays of the historical 67-program reports kept the previous comparisons and their exit status. |
| `53542b9` | Live ledger projections preserve known optional capacity and header evidence after a sparse replay. | A null replay erased three previously seen fields in the model and the worker's late-subscriber projection. All 59 focused checks passed. Version 6 keeps the new worker URL and registration name aligned. |
| `817634a` | Account Origin requires an exact sequence and an equal ledger for its match text. | Node accepted a rounded number as a ledger witness. Chrome showed a match between different ledgers. All 28 focused Node checks passed. |
| `b2db2d2` | Watch compares witnessed values and retains their original dates through limited reviews. | Chrome showed false signer, flag and pool-amount changes and overwrote saved values on review. Unit probes also caught partial flag bags, missing issuer domains and lost independent supply. All 66 focused checks passed. |
| `1f78a4d` | A Watch browser test waits for a visible section control after reload. | Playwright WebKit took the desktop overflow fallback before the tabs mounted. The corrected test checked the same application build and kept the original assertions. |

`b2db2d2` (tree `791e843c8d66095ec172d138a3e25269c15f2b6f`) produced
build `d_MDKj3om0Nq4rn_AahHW` on November 29 with Node 24.22.2 and the
locked dependencies on macOS ARM64. The production build, ESLint, all 989 unit
tests, all 70 workflow tests and generated token parity passed. The source
graph has 687 modules and 3,792 local dependencies with no runtime cycles
or computed imports.

The scoped Chrome outcome was 119 passes and three configured mobile
skips in 1.6 minutes. The run covered Watch, exports, asset routing,
Account Flow, ledger capacity, the live worker and outage recovery. After
the fixture changed, standalone type checking passed and the Chrome
Watch and export spec passed all 41 runnable cases with the same three
skips. The initial WebKit run passed 23 of 24 cases. After the locator
fix all 24 passed in desktop and iPhone profiles on the same build.
The browser checks used isolated fixtures and blocked outbound traffic.

## Round 20 · recorded time, retained headers, and legacy evidence

The round began at `15127f9` in the governance worktree. The Round 19
production build supplied the browser baseline on loopback.

| Commit | Migration | Baseline and focused evidence |
| --- | --- | --- |
| `dadd19f` | SDK assessment uses the same fixture manifest as the inventory checker. | The previous command failed in a clean checkout and accepted drift in an ignored archive. Workflow regressions cover both, plus a recapture between verification and the native lifter. All 78 tracked fixtures passed digest verification. |
| `6a6b62d` | The validator window admits unseen late headers before checking for a gap. | Both Chrome profiles showed the new head and left the earlier valid header missing. All 59 focused unit checks passed. |
| `4dd9c5b` | Watch reviews uncertain v1 values and stores a bounded witness marker for complete observations. | Chrome treated old signer and flag summaries as real changes. Unit reproductions also covered invalid legacy amounts and earlier observation dates. All 72 focused checks passed. |
| `9aa27ad` | Account Origin and issuer history share exact recorded operation timing. | Three Chrome fixtures reproduced false chronology and invalid-date rollover. A separate test caught a creation just after the market cutoff. All 58 focused checks passed. |

`9aa27ad` (tree `d21f157aa2e27c4b488341a847992fa61fef06bf`) produced
build `7JmQ10S3Es3y70LNq-Sd7` on November 29 with Node 24.22.2 and
the locked dependencies on macOS ARM64. The production build, ESLint,
standalone type checking, all 998 unit tests, 73 workflow tests and
generated token parity passed. The source graph has 688 modules,
3,795 local dependencies, no runtime cycles, and no computed imports.

The scoped Chrome outage run passed 209 desktop and mobile cases with
three configured statement skips in 2.6 minutes. All 46 focused WebKit
cases passed in 2.0 minutes across desktop and iPhone profiles. Both
runs used the same production build and exercised Watch, account
chronology, live validator headers, markets, and exact issuer reads.
The motion-enabled Markets check passed in both profiles on both engines.
The outage check proved that the proxy blocked the real relays, direct
browser requests and dedicated and shared workers. Browser evidence was
isolated from live Orion data, and the SDK assessment regressions used
controlled Cargo and lifter fixtures.

The [task pool](TASKS.md) records the next independently identified
gaps in saved asset identity, fallback account valuation quotes and
immutable transaction cache admission.

## Round 21 · checked cache admission and demand

The round began at `24b7fdc` in the governance worktree. The Round 20
production artifact supplied the browser baseline on loopback.

| Commit | Migration | Baseline and focused evidence |
| --- | --- | --- |
| `8559176` | Default fixture verification checks the original and reference pins for Stellar examples. | A valid changed WASM passed the previous digest and engine test. The new gate flags that file before the engine tests. Verification covered 78 decompiler files and 14 Stellar-example files. |
| `bec5521` | Account fallback valuation shares exact market window and pair admission. | Browser fixtures reproduced a false total and a redundant USDC/USDC request. All 71 focused unit cases passed. A limited Orion read through the relay admitted a matching exact quote. |
| `14282ca` | The compact terminal requests the selected live panel and retains inspected rows. | Both Chrome baseline profiles made two requests per hidden panel after one interval. All 70 focused unit checks passed. |
| `f6a63f2` | The relay shares transaction detail admission before immutable caching. | Foreign and minimum-shape failures blocked healthy retry on the old relay. All 68 focused tests passed. Two read-only probes through the relay admitted primary and inner hash forms of the same historical fee-bump transaction. |
| `74fa4ea` | The saved asset directory uses exact issuer admission and its visible route lifetime. | Chrome reproduced a foreign issuer, queued work after leaving, and a second group starting after a 429. The projection test reproduced unsafe optional metadata. All 29 focused unit checks passed. |
| `e22c914` | Saved-directory rate limits reach coordinated Retry while unrelated shared reads finish. | Both Chrome profiles reproduced the lost Retry when a sibling lookup was held. The fixture uses a native first entry to distinguish the board's independent logo reads from later directory batches. |
| `4650ff9` | Terminal tests follow the rendered responsive controls at breakpoint changes. | WebKit's 6px scrollbar left 1,018px of layout width in a nominal 1,024px viewport. Both the program's request demand and rendered layout stayed compact. The corrected tests passed on the same artifact. |

The real SDK assessment ran with Rust 1.97.1 and Stellar CLI 27.0.0 in
isolated temporary output directories. All six report input digests
matched the tracked pins. Four generated WASM files validated and matched
their recorded digests. One reconstruction covered its complete reported
interface, three were partial, and two inputs remained unsupported.
The locked native suites passed all 144 lifter and 172 auditor checks,
including one documentation test.

`e22c914` (tree `7fc9ceef887d8305a87301de0a7476795c70f1be`) produced
build `QEqw-H6j0izktaC_fZKF9` on November 29 with Node 24.22.2 and the
locked dependencies on macOS ARM64. The production build, standalone
type check, ESLint, all 1,003 unit tests, all 75 workflow tests and
generated token parity passed. The source graph has 689 modules,
3,805 local dependencies, no runtime cycles and no computed imports.

The scoped Chrome outage matrix passed all 194 desktop and mobile
cases in 2.5 minutes. The focused WebKit matrix initially passed 44
cases and failed the two desktop viewport assumptions. Corrected
fixtures passed both tests on desktop and iPhone, giving passing
evidence for all 46 cases. A repeated Chrome run passed 16 checks of
the corrected fixtures on the same build. Both browsers covered the
saved directory's eight cases, including the held-sibling Retry.
Browser runs used deterministic fixtures and the outage proxy. Live
provider evidence was limited to the direct relay probes above.

[The task pool](TASKS.md) records two separately reproduced gaps in
immutable ledger and operation replies and empty SDK replay evidence.

## Round 22 · exact detail admission and registered defaults

The round began at `d1e1bad` in the isolated governance worktree.
The Round 21 production artifact provided the frozen browser baseline.

| Commit | Migration | Baseline and focused evidence |
| --- | --- | --- |
| `fb224ed` | SDK source replay validates nonempty admitted cases, the finished corpus count, and pinned build evidence before publishing. | Empty and malformed inputs previously claimed unchanged-source reuse. Four focused replay tests passed. Two archival 94-case inputs retained their results in a controlled replay, and the shipped engine reproduced the archived `choose` fixture exactly in a disposable fixture-only run. |
| `8ecc0bf` | Automatic validator repair uses the query's guarded refresh. | A ledger turn issued an extra automatic request during a held 429 in both Chrome profiles. All 65 focused unit checks passed. |
| `1e32bbb` | Ledger and operation detail share exact relay admission. Narrow ledger close and operation parent evidence returns without immutable retention. | Eight browser cases reproduced crashes or foreign record display. Relay tests cover both rejection and partial evidence without cache poisoning. Recorded chain time rejects impossible dates and missing zones. Actual Orion responses for canonical and padded IDs retained the expected raw fields. |
| `4b6f0fe` | Analytics and Account share registered defaults and validate URL selectors and labels. | Both Chrome profiles reproduced four failures each, including a route resolving an inherited category and a breadcrumb disagreeing with a Trades fallback. All 66 focused tests passed. |

`4b6f0fe` (tree `830476dbd5165b5de379bb977048ce331300c18b`) produced
build `Jw7dCJYWD_3gkB1I3YkVi` on November 29 with Node 24.22.2 and
locked dependencies on macOS ARM64. The production build, ESLint,
standalone type checking, all 1,019 unit tests, and 79 workflow checks
with generated token parity passed. The source graph has 691 modules,
3,814 local dependencies and no computed imports or runtime cycles.

The scoped Chrome outage matrix passed 176 desktop and mobile cases
with two configured viewport skips in 1.8 minutes. All 58 focused
WebKit cases passed across desktop and iPhone profiles in 1.4 minutes.
Both Chrome profiles passed the separate cold ledger JavaScript budget
check. The browser runs used deterministic provider fixtures, and the
outage probe blocked unmocked relays, direct requests and browser workers.
The read-only Orion probes and the shipped-engine replay above are
separate product and tooling evidence.

The [task pool](TASKS.md) records the next verified gaps in Rich List
observation consistency and SDK rebuild version reporting.

## Round 23 · ranking ledger and execution order

The round began at `66b2e31`, the latest local integration. Browser
regressions used the existing Round 22 production artifact as the baseline.

| Commit | Migration | Baseline and focused evidence |
| --- | --- | --- |
| `b2d6ff4` | SDK roundtrip uses its exact Cargo pin in the report and retains input SDK provenance separately. | The CLI test reproduced a false 28.0.1 claim against a 28.0.0 manifest. All 38 native-tool workflow checks passed. The disposable offline replay verified five generated artifacts, their digests and resolved Cargo SDK versions with Stellar CLI 27.0.0 and Rust 1.97.1. The other two inputs retained their earlier unsupported result. |
| `37b671e` | Pool trade history proves descending operation and trade-index cursors within and across pages. | Three focused unit tests reproduced nonmonotone pages, a mismatched execution ID and an overlapping continuation. Chrome reproduced the overlap in both viewport profiles. The repaired journey passed on both profiles in Chrome and WebKit and retained the raw cursor of an unavailable execution. |
| `dbf81b4` | Rich List verifies a common ranking ledger and exact supply, holds loaded ranks, and shows partial coverage. | Eight Chrome cases reproduced the false supply share, absent supply recovery, mixed pages and replaced ranking. The relay regression reproduced a rounded numeric total surviving retry. All eight repaired browser cases passed on each engine, including keyboard Retry. A separate Chrome review inspected the 390px and 1,440px layouts. |

`dbf81b4` (tree `42db41be73a83f60ec3dc22ff50e4eec75857b96`) produced
build `Mp_tr6Y5trSPZ10mY3NJr` on November 29 under Node 24.22.2 with
locked dependencies on macOS ARM64. The production build, lint, standalone
type check, 1,030 unit tests, and 80 workflow tests with token parity passed.
The architecture graph has 691 modules and 3,815 local edges with zero
computed imports and no runtime or type cycles.

The Chrome outage run passed 138 cases with two configured viewport skips
in 1.5 minutes. The WebKit matrix passed 57 cases with two configured viewport
skips in 1.2 minutes. One desktop holder test failed after an automatic
continuation increased the loaded address count from 50 to 60 during
filtering. The same case failed on an isolated rerun and in three of four
repetitions on the clean `66b2e31` baseline, build `ua6DLXTzKTrS4E3aBT7G4`.
The outage harness blocked unmocked provider, direct and worker
requests in Chrome. The focused WebKit run used a separate deny-only proxy
and the same app build.

A separate live Orion probe found that following the head's cursor seven
seconds later moved the ranking from ledger 65,734,059 to 65,734,061.
The exact ledger detail path
returned the named sequence, close time and decimal-string total. Reliable
pagination after new closes remains a
[provider requirement](../upstream/ORION-SOTA-REQUIREMENTS.md#9-ledger-pinned-account-balance-rankings).
The [task pool](TASKS.md) records newly reproduced direct Account identity
and fallback-quote cooldown gaps, plus the WebKit holder transition.

## Round 24 · read ownership, recovery and exact execution

The governance round began at `8b96024`. Browser regressions used the
Round 23 production artifact `Mp_tr6Y5trSPZ10mY3NJr` as a frozen baseline.

| Commit | Migration | Baseline and focused evidence |
| --- | --- | --- |
| `437c1f7` | Both native SDK readers receive a private copy of the verified bytes. | A fixture replacement after digest verification changed what the old native process read. Both offline SDK CLIs passed with Rust 1.97.1 and Stellar CLI 27.0.0. All nine rebuilt artifacts and their receipt digests verified. |
| `b105c28` | Market and pool trade records share operation, cursor and exact timestamp admission. | Five focused unit cases and Chrome reproduced contradictory evidence. Three read-only Orion rows retained their raw IDs, timestamps and amounts. Both WebKit profiles passed the new retry journey. |
| `9ed1a7d` | A list footer retires queued automatic paging at layout commit. | Both Chrome profiles reproduced the queued callback. The corrected test passes in both engines and checks explicit paging and retained rows. The original desktop WebKit holder case passed four native repetitions on the integrated build. |
| `21ac74e` | Account fallback pricing stops dispatch on a rate limit and the browser evicts rejected quote samples. | The earlier scheduler launched a sibling during cooldown and skipped the failed quote on explicit Retry. A wrong-pair direct sample stayed cached through another failure. Desktop and mobile Chrome and WebKit passed both recovery scenarios. |
| `385a565` | Contract outcomes reconcile to totals and the count and leadership board use the shared archive gap predicate. | Tests reproduced a false success rate, a hidden head truncation and a missing-range continuation with a Live badge. All 34 focused unit cases and repaired cross-engine browser cases passed. |
| `17400f9` | Account detail, preview and relay share the requested owner and bounded detail admission. | Both Chrome profiles reproduced the foreign workspace and the funded view surviving a confirmed 404. A malformed same-owner response formerly survived mutable caching. Tests cover exact raw partial Watch evidence, muxed links, true 404 and account restoration. Keyboard Retry fit the desktop and phone layouts. |
| `30f7847` | The relay retains only verified one-bucket daily quote responses. | After a one-second cooldown the intermediate relay returned the same wrong pair. The corrected test proves that the next read reaches upstream and that the valid result retains the two-second shared lifetime. Other aggregation routes preserve their cache policy. |
| `10196d0` | Market journeys wait for the terminal's panel selector to attach. | The first full Chrome matrix observed a mobile visibility check before the selector mounted. The same recovery assertions passed twice per Chrome profile and once per WebKit profile on the final source. |

The first integrated source `17400f9` (tree
`29fa4ff93d116e476deb555021bb36ce146383b7`) produced
build `WuHT9k3qmumLh3uN7gZYN` with Node 24.22.2 and locked
dependencies on macOS ARM64. The production build, lint, type check,
1,041 unit tests and 81 workflow tests with token parity passed.
The broad Chrome outage run reported 332 passes, five configured skips
and one failure in the market fixture before its attachment check.

The initial focused WebKit matrix had 45 passes and one mobile Market Chart
warning. The market journey and new trade-link retry then passed in both
WebKit profiles on the same artifact. The byte-identical market journey
on the earlier clean `66b2e31` build `ua6DLXTzKTrS4E3aBT7G4`
reproduced the same warning in one of three WebKit mobile runs. Both traces
place it just after selecting Chart from Trades. The four native holder
repetitions finished separately without provider requests.

`10196d0` (tree `8bf748291b21b404e7e89c8fa3f48d3b21511cb6`) produced
build `2PFYrWzINajzDQ32LQPHA` with the same locked environment.
The production build, lint, standalone type check, 1,043 unit tests and
81 workflow tests with token parity passed. The architecture graph has
693 modules, 3,829 local edges, zero computed imports and zero cycles.
Chrome passed all 56 targeted cases across both profiles and two
repetitions. WebKit passed all 26 targeted cases. Both engines passed
the cold ledger JavaScript budget and the corrected market fixture.
The Chrome outage harness denied unmocked provider, direct and worker reads.

The [task pool](TASKS.md) records the remaining market pair and continuation
checks and the reproducible observer warning.

## Round 25 · trade windows, tooltip lifetime and staged evidence

The round began at `9299485`. Browser counterexamples used the previous
production artifact `2PFYrWzINajzDQ32LQPHA`.

| Commit | Migration | Baseline and focused evidence |
| --- | --- | --- |
| `5054330` | Market and pool readers share pair and venue evidence and numeric cursor ordering. | Seven focused cases exposed contradictory wire fields, venue, or page order. Both market ordering directions reproduced accepted overlap in Chrome. Six read-only Orion pages preserved 18 exact records. All 76 focused unit checks passed. |
| `a29e639` | SDK roundtrip verifies inputs first and stages publication under one writer lock. | Late digest and compiler failures previously changed earlier artifacts while the prior receipt remained. Tests cover final publication rollback, retirement and tentative compiler outputs. Actual offline overwrite with Rust 1.97.1 and Stellar CLI 27.0.0 preserved five compiled and two unsupported outcomes, their verified digests, and separate host evidence. |
| `002c177` | Compact trade panel selection owns the amount tooltip portal's lifetime. | On the exact baseline, selective suppression of the tooltip's resize callback cleared all warnings in eight instrumented switches. Suppressing BentoFill, chart, table, or segmented controls separately left warnings. Both Chrome profiles and mobile WebKit reproduced a portal surviving the hide commit. |
| `bd7d8a7` | Scoped effects, transaction balance fallback, market history and pool history use the shared archive gap rule. | Ten Chrome cases exposed missing partial labels or balance totals from partial effects. The tests retain raw effects and admitted trade rows alongside the gap. |
| `a21a6bf` | Claimable detail, preview, relay and Watch share one ID authority and exact observed field guards. | The baseline rendered a foreign claimant set and could retain it through retry. A later 404 also left the last claim status visible. Tests cover sparse fact projection, amount and claimant bounds, alias identity, and restoration after a transient read failure and confirmed absence. |
| `e2402f0` | Scoped effects decoders share relay admission and check pagination evidence. | Three route fixtures reproduced unverified 200 bytes surviving immediate retry, and malformed `has_more` could appear terminal. All 80 focused checks passed. Valid replies keep their original relay lifetime. |

`e2402f0` (tree `63ff58a16cfaf5f7c6df432fa9f499052bf3efab`) produced
build `KTwEVcDs7eIMOcoFBZBpH` on November 29 with Node 24.22.2 and
locked dependencies on macOS ARM64. The production build, lint, standalone
type check, 1,063 unit tests and 85 workflow tests with token parity passed.
The architecture graph has 694 modules, 3,842 local edges, zero computed
imports and zero cycles.

The WebKit outage matrix passed all 40 focused cases across desktop and
iPhone 13 in 1.1 minutes. The original market journey passed another four
times on iPhone 13 WebKit with the native observer, in 34.7 seconds, with
no page errors. Neither WebKit run contacted the provider. A separate
390px Chrome inspection confirmed the focused amount shows its exact
text, the tooltip portal detaches on Chart and the viewport stays within
its width.

The first Chrome outage run passed 265 cases, skipped three configured
mobile statement cases and failed two mobile market tests. Both traces
show the helper skipping the Order book click after a one-time visibility
check during page initialization. The corrected helper at `c4c6465` uses
the terminal's 64rem breakpoint and waits for the compact radio before
clicking. The build is unchanged. Both affected journeys passed twice per
profile in WebKit, eight passes in 49.3 seconds. A separate Chrome outage
run passed all 94 account, holder, pricing, contract, filter, rate-limit and
Rich List cases across both viewport profiles in 1.7 minutes.
The full Chrome rerun on test tree `22c788fcfc5894842305e31eee3a0ae472a4caf7`
reported 267 passes in 2.7 minutes, with the same three configured skips.
Both failed cases passed in both profiles. The outage proof blocked
unmocked relay, direct and worker traffic. The changed spec lint,
standalone type check and 85 workflow tests with token parity also passed
after the fixture correction.

The [task pool](TASKS.md) records that the market and pool trade
relays still apply their ordinary lease to rejected browser evidence.
Injected reads demonstrated the malformed body returning again after
one second. This is separate from the verified ordered cursor and
pair checks.

## Round 26 · verified reads and stable pool refreshes

The round began at `61d055c`, the latest local `main`. Frozen browser
counterexamples used the previous production build `KTwEVcDs7eIMOcoFBZBpH`.

| Commit | Migration | Baseline and focused evidence |
| --- | --- | --- |
| `0801552` | Latest CEX and exact issuer reads use their browser decoders for relay cache admission. | Wrong-symbol and wrong-issuer replies survived a one-second retry. Both red tests recovered with exact wire bytes after the change. Verified quotes kept the 60-second lease, issued results the 10-second lease. Exact empty issuer results remain valid. |
| `9dbcfb2` | App icon generation checks destinations and captures all three sizes before writing. | A directory in the final output slot previously left two changed PNGs. Three CLI reds covered that target, late capture failure and unknown options. The real Chrome rerun preserved both earlier PNGs on failure. Committed SVG and PNGs are unchanged. Uninterrupted Chrome raster output can vary between runs, and final filesystem write failure can interrupt publication. |
| `0f8ce20` | Immutable transaction admission and the result display share outcome and fee-bump hash proof. | Flipping the reported result on a frozen Mainnet fee bump changed the displayed result and took the immutable lease. Independent review supplied internal fee-bump and foreign alias counterexamples. All 82 scoped checks passed after correction. Cheaper hash and alias users stay outside the result decoder. |
| `698cd6a` | Shared market and pool page decoders gate bounded relay leases, including exact requested cursors. | Four rejected heads and continuations blocked immediate healthy retries. Live pool replies required descending operations and increasing positions per operation. All 115 scoped checks passed, including impossible empty continuation evidence. |
| `b8e03c1` | A single relay adapter preserves valid wire JSON without retention when a scoped decoder rejects it. | Existing scoped cache tests preserve success bytes and lifetimes, and immutable malformed records still use the immutable rejection path. This replaces four repeated policies. |
| `fab3eb4` | Asset transfers preserve explicit gap evidence, combine loaded coverage and use exact ledger amount arithmetic. | Both Chrome profiles reproduced each hidden gap on the old artifact. The corrected WebKit journeys retained exact rows and both coverage surfaces. Invalid optional bounds leave rows available, and inverted first-page bounds are omitted. |
| `b45bb6b` | Major pairs reconcile each exact member with the last settled read. | Both Chrome profiles reproduced losing a focused row and changing the estimate from $384 to $303 on a single transient error. A partial 429 also escaped settled query recovery. The corrected run retained rows, focus and layout, allowed explicit recovery and removed a later confirmed 404. A 120-second cooldown paused the batch until shared Retry. |

The combined source `b45bb6b` (tree
`e38783ae9fef692d3baf71ddb38efac34dd1b3d5`) produced build
`RtusNM8tr_Xu7kC_9WV0Y` on November 29 with Node 24.22.2 and locked
dependencies on macOS ARM64. The production build, lint, standalone type
check, 1,080 unit tests and 88 workflow tests with token parity passed. The
source graph has 695 modules, 3,854 local edges, zero computed imports and
zero cycles.

Live Orion market heads and continuations admitted 12 exact rows. The
sampled pool admitted the raw 25-row head and 25-row continuation and
withheld 36 source rows whose reserve pair or ratio evidence did
not validate. Cached responses returned the same source bytes. A separate
one-row versus four-row live probe proved an operation boundary can skip
still-unseen positions. Exact pool continuation and reserve evidence are
recorded in the [Orion handoff](../upstream/ORION-SOTA-REQUIREMENTS.md#10-exact-liquidity-pool-execution-continuations).
A live asset transfer head and continuation each held three exact USDC
rows. Their reported through-ledgers differed, consistent with labelling
retention bounds from the first page only.

The broad Chrome outage run passed all 242 cases across both profiles in
2.0 minutes, including the relay, browser and worker denial proof. The
focused WebKit outage run passed 22 asset, pool, transaction and cold ledger
checks in 40.1 seconds. Independent Major pairs runs passed all six Chrome
cases in 1.2 minutes and all ten WebKit cases in 28.6 seconds across desktop
and phone profiles. Chrome inspection at 1,440 and 390 pixels confirmed the
partial coverage notice, focus-visible bound link and the exact transfer
amount in the DOM, with no overflow or page errors. Both WebKit lanes made
no outbound requests.

The [task pool](TASKS.md) records a replayed foreign-asset transfer response
at both the native head and a scoped continuation. Browser validation
evicts those bytes locally. The generic relay still holds its ordinary
lease, so immediate retry of these responses remains open.

## Round 27 · exact price requests and retained pool windows

The round began at `7f86415`. The frozen Chrome counterexamples used
production build `RtusNM8tr_Xu7kC_9WV0Y`.

| Commit | Migration | Baseline and focused evidence |
| --- | --- | --- |
| `e84a37a` | Asset transfers share the existing decoder at the relay and browser cache boundaries. | Four native and issued head and continuation regressions failed at one-second Retry. The corrected 65-case transfer and relay scope passed. Four live Orion pages admitted 200 movements, with exact response bytes and cache hits. |
| `1cb0c4c` | The PR metadata gate collects files between two matching GitHub revisions. | A mixed 101-file list finished at the original count and escaped the changelog gate. Tests also cover moved head, count, missing revision, metadata-only edits and a failed confirmation read. All 92 workflow checks passed using local read-only stubs. |
| `e8479d0` | Watch uses the same explicit instance observation rule as contract detail. | Two red tests reproduced false archive and expiry changes and a falsely readable placeholder-only reply. Mark Seen keeps verified values and dates while independent activity updates. All 82 focused checks passed. Two live contract replies confirmed the wire flag, both for observed state. |
| `dea13e7` | Market aggregation self links verify the requested origin, pair and reported window. | An on-grid hourly row passed as daily data and could occupy the quote lease. Both Chrome profiles showed $228.00 and four priced assets. The repaired fixture shows $28.00 and three priced assets with the verified bridge request. The 96-case model and relay scope passed. |
| `fa82ab6` | CEX history and the relay share requested dates, cursor and next-link evidence for one page. | Seven bad responses reproduced retry blockage, including a wrong day under the same quote and interval. The corrected 86-case scope preserves original bytes, valid open pages and their 60-second leases. Live chart, account and transaction requests admitted 195 candles. |
| `adb7b2b` | The one-day transaction tooltip decodes before accepting its local cached price response. | Both Chrome profiles showed the unavailable historical value after reopening, with one network request across both opens. The corrected tooltip made a second read and rendered $2.00 historical with the same $4.00 current estimate. The bounded opener semantics remain available. |
| `9a3c6bc` | All pools holds incompatible paged heads and accepts a new window on Latest. | Both Chrome profiles reproduced the displaced focused pool and incorrect order label. Existing ordered members now accept passive reserve or metadata refreshes. Explicit adoption moves focus to the directory and retires old continuation responses. An unpaged head still refreshes automatically. |
| `59fd7fa` | The pool browser fixtures scroll to the observer marker. | Two mobile WebKit cases initially scrolled beyond the marker. The corrected fixtures passed both Chrome profiles and both WebKit profiles on the same runtime. |

The combined runtime at `9a3c6bc` (tree
`6852844099cf5d57170d84bd26b274c5c4f7d95b`) produced build
`aCS2FgCFC10ohu0WSVLbG` on November 29 under Node 24.22.2 and locked
dependencies on macOS ARM64. Production build, lint, standalone type
check, 1,097 unit tests and 92 workflow tests with token parity passed.
The architecture graph has 695 modules, 3,859 local edges, zero computed
imports and zero cycles.

Live market aggregation requests admitted 24 five-minute observations and
four daily observations. The tested self links reported the exact window.
Orion included moving bounds in next links, which still describe another
request. The live All pools head and continuation used the exact ID as
their cursor across six disjoint descending records. The modification
ledgers had a different order, and neither page supplied a retained
revision. The [Orion handoff](../upstream/ORION-SOTA-REQUIREMENTS.md#11-snapshot-identity-for-the-mutable-pool-directory)
records the separate provider contract needed to prove a snapshot.

A separate visual Chrome run passed the held-window keyboard journey at
1,440 and 390 pixels. Both captures show the focused original row and
Latest together. Pressing Enter adopts the new rows and focuses the stable
directory panel. The first WebKit matrix's mobile setup jumped past the
paging marker and never requested the first continuation. Its trace
shows the site footer in view and only head requests. The fixture now
scrolls the paging marker itself.

The broad Chrome outage run passed 237 cases in 2.4 minutes with three
configured mobile account-statement skips. After the fixture correction,
the 14 scoped Chrome directory cases passed in 47.1 seconds and the full
focused 34-case WebKit rerun passed in 51.5 seconds. The corrected fixture
tree is `d1a19afa0ecb52dd0fc81f3da73c9de43387f51b`, with the production
runtime unchanged. The outage lanes blocked unmocked provider traffic.

The [task pool](TASKS.md) records two further transfer continuation
counterexamples on this runtime. A native next link in an issued response
could supply its cursor to the issued route, and an empty page declaring
more rows could appear terminal. Four live pages returned a next link
matching their exact requested asset and raw tail.

## Round 28 · transfer, history and operation evidence

The round started at `d282f76`. The first regression runs used production
build `aCS2FgCFC10ohu0WSVLbG` on macOS ARM64 with Node 24.22.2.

| Commit | Migration and evidence |
| --- | --- |
| `8a12af6` | Browser and relay check asset transfer continuations against the scoped route, optional filters and admitted tail. Both baseline Chrome profiles failed to offer Retry. Four real native and USDC pages preserved 200 exact rows and byte-identical repeat responses. |
| `cdd4252` | Payment and effect feed decoders prevent four known head and continuation failures from taking the relay lease. Verified reads preserve bytes and lease durations. Four live pages admitted another 200 exact rows and cached repeats. |
| `abc46d2` | Market and open-ended DEX charts share lexical price and source evidence. Both Chrome profiles previously accepted foreign-pair pool prices and a hexadecimal asset average. Real pool and issued-asset reads preserved their current provisional bucket and 30- and 90-bucket windows. |
| `fb44f12` | The decompiler artifact gate checks exact upstream license bytes and the release's generated third-party notice digest. Both placeholder mutations failed the repaired check. The compiler-report fixture verifies generated metadata and the local release passes the artifact check. The bootstrap field is SHA-256 over the tracked notice file, and the production generator writes it from the rendered notice byte sequence. Binary, worker, license and notice bytes stayed unchanged. |
| `5cfaf51` | Standalone Operation admits the claimed parent and checks its ledger, ordinal and outcome. Prior Chrome runs rendered two kinds of disputed evidence, and three live parent samples matched their exact operation ordinal after the fix. The original operation remains inspectable. |
| `0e162f6` | Market history joins the same unsettled window through pause and follows the shared hidden and teardown scope. Chrome reproduced a third request while paused on the baseline. A separate intermediate runtime stopped the request but missed an elapsed UTC boundary in both Chrome profiles. The corrected read catches up when its settled window ends before the latest completed bucket. |
| `3d6b3f4` | Market history joins only a live attempt for the active selection. The same-window pause and UTC rollover journeys passed in both Chrome profiles under `next dev` after canceled attempts became replaceable. |

The offline Cargo metadata replay observed the same 124 package headings
in the same order as the tracked notice bundle. The rendered local notice
text differed from that release. The new gate verifies the tracked bundle
against its digest, and a rebuild records the digest of the bundle it
actually generates. No Rust or WebAssembly source changed in this round.

Independent review confirmed the decoder matches the current transfer request
shape. It also reproduced an older open case in which opaque tokens can cycle
through two pages without repeating the immediate request cursor. This remains
in the [task pool](TASKS.md).

The first integrated production run passed 216 frozen Chrome cases and 24
focused WebKit cases. A later production build from `0e162f6` passed 26
focused cases in each browser. Both runs used desktop and mobile profiles
with outbound provider traffic blocked. In a separate `next dev` run, the
same pause journey on `0e162f6` exposed a canceled history read on initial
mount. Strict Mode effect replay had reattached to the torn-down scope
before the promise settled. The follow-up gives the selected market window
ownership of its pending attempt and replaces it immediately after abort.
Independent review checked that an older attempt cannot clear its replacement.
The intermediate build `LTFItri9OhnO8wbWi4Lr4` passed 28 frozen cases in each
browser. ESLint required storing the pending attempt in a React ref. The
final development run passed all four pause cases after that change. The
blocked network forced Next.js to substitute fallback fonts in development.

The final runtime was `3d6b3f4`, production build `6HBghP9EwYcc3tTOriYdl`.
On 2026-11-29, macOS ARM64 and Node 24.22.2, `npm run lint`,
`npm run typecheck`, `npm run build`, `npm test` (1,111 checks) and
`npm run test:workflow` (92 checks and token parity) each exited zero.
Final Playwright runs against that build passed 12 Chrome and 12 WebKit
cases without skips. Both covered desktop and mobile with frozen data
and outbound provider traffic blocked. The browser selection covered
market details, daily rollover, All and custom paging, pause within and
across a UTC bucket, and retry after an incomplete window. Mobile trace
review on the prior build also confirmed the disputed-operation details
and that rejected transfer continuations leave the list and Retry visible.

## Round 29 · pagination, pool absence and operation preview

The isolated worktree started at `287e011`, which was also the local `main`
tip. Baseline production build `6HBghP9EwYcc3tTOriYdl` and the browser runs
used macOS ARM64 and Node 24.22.2 on 2026-11-29.

| Commit | Migration and evidence |
| --- | --- |
| `409e872` | The shared reader rejects opaque cursor cycles before accepting rows. Frozen Chrome reproduced Asset Transfers returning to an earlier cursor or the pinned start, and Markets admitting the looping page, on both profiles. The integrated build also reproduced a stale completion marker on Payments after changing to another cursor and returning. Scope changes now retire that attempt. A continuation starts outside the browser cache. |
| `d034b2c` | Both baseline Chrome profiles kept the reserve board after an exact 404. The repaired Pool Detail treats 404 as absence, retains observations on transient errors, and proves reappearance through Retry. Integrated production passed 24 pool cases in Chrome and six focused cases in WebKit across desktop and mobile. |
| `fcf217a` | Both baseline Chrome profiles displayed a foreign operation in preview and labelled a reported outcome as Status. One metadata validator now serves detail and preview. The original preview unit cases still distinguish missing and non-boolean status from explicit failure. A mock relay kept partial outcome bytes uncached and immediately admitted the corrected boolean result. |

Injected relay fixtures held loop-producing market and asset transfer pages
through an immediate retry on the baseline. Finished opaque cursor reads
now have no relay lease. Exact live reads for native transfers, issued
transfers and Markets each admitted 50 head rows, 50 continuation rows and
50 rows from a subsequent read of that cursor. Two concurrent reads shared
one upstream response per endpoint, and the subsequent read reached Orion.
The live probe made GET requests through the current Orion relay code.

Integrated production build `woB3dKlTuqacr_9q-Dxqo` passed 210 frozen
Chrome cases and 40 focused WebKit cases. The final runtime `fcf217a`,
build `Xxs2STUuBywScyf17-Gqp`, passed 36 Chrome and 30 WebKit cases,
with desktop and mobile profiles under the deny-only proxy. Both browsers
confirmed keyboard recovery after the Payments path change, cycle rejection
and retry, confirmed pool absence, and operation preview evidence. The
Market trace showed the two admitted rows and Retry before the corrected
page was loaded. A separate Chrome smoke held a continuation while switching
from All Pools to Major pairs. Returning to All Pools requested the same
cursor again and displayed the new row. `npm run lint`, `npm run typecheck`,
`npm run build`, `npm test` (1,113 tests), `npm run test:workflow` (92 tests
and token parity), and `node scripts/check-architecture.mjs` exited zero on
the final runtime. The graph has 696 modules and 3,869 local dependencies.

Independent review reproduced two further [open tasks](TASKS.md). The pool
relay can replay wrong-ID or malformed reserve bytes for 10 seconds, even
when the browser rejects them. Operations route selection recognizes an
unknown family and an outcome filter that Records does not consume.

## Round 30 · pool admission, Operations routing and history coverage

The worktree started at `d94e08e`. Baseline production build
`Xxs2STUuBywScyf17-Gqp` and the candidate checks ran on 2026-11-29,
macOS ARM64 and Node 24.22.2.

| Commit | Migration and evidence |
| --- | --- |
| `edfd931` | Tests reproduced a foreign cached pool reply and preview reading a foreign or malformed snapshot. Exact pool reads now share identity and reserve admission. Matching partial replies retain their original bytes without a lease. Complete replies keep the ten-second mutable lease, the existing cooldown and shared in-flight reads. The preview no longer formats an absent fee as `NaN%`. |
| `8352ad6` | Both baseline Chrome profiles opened Records for an unsupported family or outcome shorthand and showed no selected family for an explicit invalid Records link. One catalogue now drives view selection, feed demand and the table. Valid family links and the legacy clearing journey remain supported. |
| `7504409` | The baseline row and catalog models showed 90% success despite a gap. Four baseline Chrome cases also showed an unsupported rolling success rate or a zero new-caller cohort. Explicit truncation and missing ranges now take precedence wherever these contract views require complete coverage. Observed counts and returning cohorts stay available. |
| `d8daf15` | The two origin decoders now use shared coverage admission before narrowing a history range. Four model regressions reproduced the faulty origin. The three-change production build still started Account history at `2022-01-01` and Market history at `2025-11-01` in the two failing Chrome profiles. The tests verify the network fallback and the existing complete-origin path. |

Four read-only Orion requests for the exact Major pairs returned all eight
reserve rows. Two concurrent reads per ID and one later cached read each
received byte-identical responses. The injected relay checks additionally
verify a fresh request after partial or foreign evidence and retain 404,
429 and query compatibility.

Both the Account All-history start and the issuer origin used by asset and
Market history adopted `2025-11-01` in a fixture that claimed completeness
while declaring truncation or missing ranges. The repaired readers use the
shared complete-coverage predicate before narrowing the window. All 41
focused tests passed, including the existing complete-origin results.

Production build `gJws5VmWQ8zm-dS1ftxKv` passed 108 Chrome cases and 38
focused WebKit cases before adding the origin repair. Final runtime
`d8daf15`, build `6pwffoLKhWPt9LAe_IWSe`, passed 26 Chrome and 26 WebKit
cases on desktop and mobile with outbound provider traffic denied. The
final browser runs include both Account chart requests and the exact
Market pair's issuer requests. They preserve complete-origin and custom
range tests and confirmed pool absence recovery. A separate two-profile
WebKit smoke cleared the Operations family with the keyboard while keeping
Records open. The Chrome summary trace shows 100 calls, 30 distinct callers,
10 observed failures and an unavailable success rate.

`npm run lint`, `npm run typecheck`, `npm run build`, `npm test` (1,124
tests), `npm run test:workflow` (92 tests and token parity) and
`node scripts/check-architecture.mjs` exited zero on the final runtime.
The first concurrent workflow run hit the drift fixture's 30-second
subprocess timeout. The isolated rerun passed without changing the test.
The dependency gate reports 696 source modules and 3,882 local edges.

The Account caller inventory found a test-only row-derived chart projection
and its helper. Production charts read checked aggregates, and the row hook's
`sourceComplete` field has no presentation caller. The [task pool](TASKS.md)
records the deletion work while keeping current range and row-merging owners.

## Round 31 · Account simplification, saved reads and release recovery

The worktree started at `c407a80`. Frozen production build
`6pwffoLKhWPt9LAe_IWSe` supplied baseline evidence on 2026-11-29,
macOS ARM64 and Node 24.22.2.

| Commit | Migration and evidence |
| --- | --- |
| `c1ac1f1` | Deleted the retired row-derived Account chart, its inactive provisional branches and two unconsumed row-state fields. A second caller review identified the oldest-operation timestamp as active evidence for Transactions spam filtering and preserved it. Ten baseline Chrome cases and the active aggregate and row merge tests characterize the behavior. |
| `adf66de` | Both baseline Chrome profiles displayed a malformed Ledger hash or lost an otherwise valid close when the unrendered transaction list failed. The preview shares the exact close and hash evidence rules and makes one read. An injected partial reply and a read-only Mainnet check confirmed the available close projection. |
| `e991025` | A scratch final-manifest rename failure left a different notice bundle in the previous release. A second fixture detected a competing writer. The generator now stages backups, serializes publication and rolls back caught write errors. The actual checked-in engine passed artifact verification, and neither Rust source nor generated bytes changed. |
| `0a91a5c` | The two saved-contract views share exact admission and cancellation. A frozen request counter showed both old routes start IDs 5–9 after navigation, and the 429 fixture reproduced a lost shared retry. The reader resumes through the shared retry and accepts a matching legacy alias while rejecting a foreign ID. |

A read-only Orion check found the latest ledger's sequence and hash, then
loaded exactly that record through the revised Ledger preview. The hash
matched ledger `65735431`; the preview recorded one exact GET.

Production build `Y_Kpc0OUYNxeL8hSmTNhk` from runtime `0a91a5c` passed 36
Chrome and 28 WebKit cases across desktop and mobile with external provider
traffic denied. The two WebKit runs cover the Ledger and Account journeys
and both saved-contract routes. Fixture commit `886dc39` accepts the Chrome
and WebKit date separators while asserting the same complete UTC close.
The corrected 16-case WebKit run passed on the same build. `npm run lint`,
`npm run typecheck`, `npm run build`, `npm test` (1,124 tests),
`npm run test:workflow` (92 tests and token parity) and
`node scripts/check-architecture.mjs` exited zero. The graph reports 697
source modules and 3,889 local dependencies. The confirmed publish failure
and retry kept the existing engine bytes and release evidence intact.
A separate Chrome desktop run against `next dev` verified that leaving
Watchlist stopped queued reads and returning loaded all nine saved IDs.

The local integration check ran another 24 desktop and mobile Chrome cases
on the same production build with outbound traffic denied. It covered
Markets with motion enabled, pool absence recovery, cursor retries,
Operations routing and preview evidence, and incomplete contract history.
The workflow suite also passed again with the documentation updates present.

Independent review found a separate transaction preview issue. A checked
transaction with numeric `ledger: 65361580` lost that value when its HAL
ledger link was omitted. An injected SDK and relay probe reproduced the
missing display and internal `undefined` link. The [task pool](TASKS.md)
records the raw transaction reader migration and its bundle constraint.

## Round 32 · exact previews, bounded live windows and worker inputs

The worktree started at `03f2c75`, the local `main` tip. The frozen
production baseline was `Y_Kpc0OUYNxeL8hSmTNhk`. Tests ran on 2026-11-29,
macOS ARM64 and Node 24.22.2.

| Commit | Migration and evidence |
| --- | --- |
| `ca3d529` | Three actual-worker cases reproduced reporting a pinned artifact after consuming changed valid WASM bytes. Both research workers now verify their input and engine buffers. Six real-worker tests and four replay controls passed. The public engine bytes and Rust source stayed intact. |
| `b581553` | Frozen Chrome desktop and mobile both showed the correct outer transaction hash and an unavailable ledger for a valid reply without a HAL ledger link. The exact transaction reader now supplies the preview's three visible fields. Six fixture cases cover numeric evidence, the alias, optional fields and foreign records. An import graph test protects on-demand loading. |
| `02060cc` | Removed the unused asset, contract and transaction tables and combined directory reader. The issuer-aware asset directory, current and archived contract directories, global Transactions records and shared operation rows have live callers. Fourteen baseline browser controls passed. |
| `5c2fb8e` | A frozen 200-record replay became 600 open entries. Both Chrome profiles reproduced the duplicate count, navigation starting a queued request and pause starting another sample. The checked cursor reader rejects repeated balances. The active walk follows the mounted Overview, and the previous verified sample stays visible during recovery. |
| `c1e9034` | Six Chrome cursor and viewport cases reproduced an overlapping live head dropping an older focused call. A disjoint-head test also reproduced a retired request changing the new reveal count. Finalized operation IDs now prove continuity while the HTTP reader retains the provider token. Reveal and footer state follow the accepted continuation. |

Read-only Mainnet checks admitted 600 distinct claimable balances with
nonempty verified sponsors in three requests. A separate three-row contract
call sample returned the operation ID as the paging token and a next link
matching the tail. Synthetic fixtures cover omitted and opaque transport
tokens, mixed representations and an unrelated replay.

Production build `6UbVgYSOnZ6U8IIfWa_NC` from `c1e9034` passed
`npm run build`, `npm run lint`, `npm run typecheck`, `npm test` (1,142
tests) and `npm run test:workflow` (92 tests and token parity).
`node scripts/check-architecture.mjs` passed with 698 source modules and
3,897 local dependencies. The manifest verified the existing
5,984,002-byte decompiler engine.

The production browser journeys passed 82 Chrome and 36 WebKit cases across
desktop and mobile with outbound access denied. They cover account and
global record controls, the active asset and contract directories, Markets
with motion enabled, claimable retry and suspension, live Calls focus, and
exact transaction navigation. Desktop and mobile Chrome traces show the
focused fee-bump link and the checked ledger number in the preview.
Fixture commit `bb2333a` updates a stale cached-continuation expectation to
match the fresh-read rule established in `409e872`. The revised check
asserts the exact repeated cursors and the manual keyboard paging cap.
Both profiles passed in both engines on the same production build.

An injected Account preview read returned an exact native balance of
`5.0000001` XLM. Failure of its second request for transaction history hid the
preview even though it displays no transactions. The [task pool](TASKS.md)
records the next caller migration.

## Round 33 · on-demand previews, shared history and checked receipts

The worktree started at `0f3a1a2`. The frozen production artifact was
`6UbVgYSOnZ6U8IIfWa_NC`. Verification ran on 2026-11-29, macOS ARM64
and Node 24.22.2.

| Commit | Migration and evidence |
| --- | --- |
| `1bac762` | Three scratch CLI checks reproduced a replaced original, modified earlier source or a partially replaced batch after a late compiler failure. The SDK regression runner verifies private inputs and staged artifacts, then uses the shared publisher. All four new cases and ten neighboring replay and roundtrip cases passed. |
| `03f1bd9` | The caller inventory found 16 sites for six kinds. The apparent Account preview fault was in an unmounted branch. The on-demand reader drops it and returns only the three displayed facts. Four frozen transfer and pool keyboard controls passed. Four unit cases and two frozen Chrome cases reproduced missing or unverified native supply before the ledger admission fix. |
| `4cc5e56` | Both frozen Chrome profiles repeated a transiently failed saved issuer lookup during pause while a later lookup was still held. The existing history scope now owns the one active walk used by four features. Thirty-eight scoped Node checks passed. |
| `fb07c70` | Frozen Chrome desktop and mobile displayed 99 reported bucket members beside a certified one-holder population. Exact-count, range, top-population and minimum-positive-balance checks now run at browser and relay admission. Partial observations keep a coverage label. Seventy-two final scoped model and relay checks passed. |

Read-only Orion checks returned `105443902087.3472865` XLM through the
native preview and separate USDC issuer checkpoints with 728,109 and
zero positive holders. Each holder checkpoint was admitted, and its
repeated exact read returned the same bytes from the relay cache.

Production build `CL0jD4jI2sl5fDm25o2Hu` from `fb07c70` passed
`npm run build`, `npm run lint`, `npm run typecheck`, `npm test` (1,154 tests),
`npm run test:workflow` (92 tests and token parity) and
`node scripts/check-architecture.mjs` (699 modules and 3,904 local edges).
The artifact check verified the shipped 5,984,002-byte decompiler engine.
The same production build passed 58 Chrome and 40 WebKit cases across
desktop and mobile with outbound traffic denied. Visually inspected traces
showed the native card's unavailable supply next to its asset facts and the
partial holder bucket's coverage and exact count. Keyboard tests covered
opening records and retrying rejected observations.
A warmed desktop Chrome check against `next dev` passed the Saved Contracts
teardown and return. The trace showed one browser document and one successful
request for each of nine distinct contracts, alongside Next's Fast Refresh
notifications during on-demand compilation.
The isolated SDK runner exited zero with Rust `1.97.1` and Stellar CLI
`27.0.0`. Its locked native suite passed 55 tests, and the CLI rebuilt all
seven default fixtures. A separate check matched the published input,
source and rebuilt digests to the receipt and verified source equality,
optimized byte equality and WASM admission.

Independent review reproduced a separate top-rank gap. The distribution
can admit a claimed largest holder of 100 atomic units alongside occupied
buckets containing balances of 100 and 300. Live USDC, AQUA, yXLM and EURC
snapshots at ledger `65732351` all fit the necessary upper-bucket bounds.
The [task pool](TASKS.md) records the remaining relation between the largest
holder and the buckets.

## Round 34 · verified holder rank, history recovery and fixture publication

The isolated worktree started at `e956076` with frozen production build
`CL0jD4jI2sl5fDm25o2Hu`. Browser and application verification ran on
2026-11-29, macOS ARM64 and Node 24.22.2.

| Commit | Migration and evidence |
| --- | --- |
| `03f557e` | Both frozen Chrome profiles showed a 25% largest-holder claim for the lower of two occupied buckets. The decoder now verifies exact feasible bounds and projects the percentage to the widget. It also rejects conflicting complete numerators. Three new unit cases were red before the fix and the 22 focused cases passed after it. |
| `743f919` | A scratch manifest write failure left replacements under old pins, and a competing capture ignored a held lock. The runner now stages bytes and backups, serializes publishers and rolls back caught publication failures. Focused and full workflow checks preserved the checked-in corpus and browser engine. |
| `d9d07bb` | Frozen desktop Chrome showed a partial chart after a yearly 429, then sent all three requests during cooldown and missed the shared retry. Overview and Insights now use one scoped reader. A held sibling cannot delay a typed 429, and explicit retry reads each chunk. Thirty-one focused analytics tests passed. |
| `4bb0ce3` | Both frozen Chrome profiles displayed a foreign deposit after paging and lost scoped recovery on a null record. One decoder now guards each Pool Activity page in the browser and relay. A rejected extension keeps the loaded window. The 68 focused tests and two read-only 10-record Orion pages passed. |

Read-only Orion checks admitted USDC, AQUA, yXLM and EURC at the exact holder
checkpoint `65732351`. Four GETs returned four certified largest-holder
percentages, and the next exact read for each reused its byte-identical
relay response.

Production build `Bfp98Xz4rZzVIz3liaz6U` from `4bb0ce3` passed
`npm run build`, `npm run lint`, `npm run typecheck`, `npm test` (1,161 tests)
and `npm run test:workflow` (94 tests and generated token parity).
`node scripts/check-architecture.mjs` passed with 700 source modules and
3,912 local dependencies. The build verified the existing 5,984,002-byte
decompiler engine.

The same production build passed 114 distinct Chrome and 36 WebKit journey
cases across desktop and mobile with outbound access denied. They cover
Markets motion, Claimable Overview, preview identity, retained Calls and
pool rows, and holder evidence. Chrome traces showed the corrected 75%
holder share and the retained Pool Activity row with its scoped retry.
The first contract history fixture advanced time beyond the held request's
fetch timeout. Test commit `6797376` separates the 120-second passive
cooldown from the short cooldown with warm cache entries. Both cases
passed in both profiles and engines on the same production build. The
changed test passed lint and type checking.

A separate injected daily transfer aggregate used a foreign issuer. Two
exact relay reads returned the same rejected payload from one upstream GET.
Another fixture showed the daily decoder discarding explicit range gaps
while preserving the upstream completeness flag. The [task pool](TASKS.md)
records the next admission and coverage migration.

## Round 35 · exact daily evidence and recipient windows

The isolated worktree started from merged `6b13dce` with production build
`Bfp98Xz4rZzVIz3liaz6U`. Verification ran on 2026-11-29, macOS ARM64 and
Node 24.22.2. The governance branch holds the new commits.

| Commit | Migration and evidence |
| --- | --- |
| `7395a12` | An empty SDK getter plan replaced a valid case plan, and an unrelated full digest sharing a prefix gained two reviewed cases. The generator validates nonempty, distinct full digests and keys the exception by the exact archived program. The two CLI regressions passed. The archived 47 cases across 20 programs reproduced byte-for-byte. |
| `aaa05b9`, `0cfb1fe` | Frozen Chrome desktop and mobile labelled an explicitly gapped transfer window `Orion`. A wrong issuer also occupied the relay lease. The retry regression covers conflicting issuer and date witnesses. Both caches now share the exact native or issuer-qualified decoder and keep the per-day evidence separate from overall coverage. A follow-up regression rejects inverted retention bounds. |
| `2d94383` | Frozen Insights accepted duplicate and out-of-range call dates and an out-of-range fee day. Overview also counted a day before its requested interval. The daily chunk decoder checks unique in-range dates and optional owner and period witnesses for both browser and relay. The neighboring sparse data and 429 paths use the same reader. |
| `9a616b9` | Both frozen Chrome profiles showed two upcoming deadline rows where only one balance stopped being available. The balance-level calculation evaluates admitted recipient predicates together and preserves the exact individual and sponsor windows. Three model regressions cover overlapping, simultaneous and disjoint transitions. |
| `8adb63f` | Both frozen Chrome profiles let a future date labelled complete displace verified capacity and fee observations. The shared day reader uses the query observation time to admit completed dates. The two widgets keep valid days, gap slots and exact fee strings. |
| `b70f174` | Independent review showed that a boundary one microsecond after UTC midnight could pass and occupy the transfer cache. Exact equality now shares the existing submillisecond comparator with contract history. Fractional zero still matches midnight. The 105 focused model and relay cases passed. |

Final read-only Mainnet samples of the canonical 30-day transfer window
admitted 15 covered XLM days, 13 Circle USDC days, 14 Circle EURC days and
zero NEXORA days. All four replies reported partial coverage. Earlier
samples of the same window gave 10, 13, eight and zero respectively.
Each exact repeat reused byte-identical relay data. Four separate contract
statistics and fee samples admitted seven or 366 unique days with canonical
half-open UTC bounds and the same byte-preserving cache behavior. The live
Network replies showed 28 November as complete and 29 November as open.
The fee response reported partial archive coverage alongside a valid
completed day.

Production build `cZ6XR4xinhpquTNfyPPFc` from `b70f174` passed
`npm run build`, `npm run lint`, `npm run typecheck`, `npm test` (1,173 cases),
`npm run test:workflow` (96 cases and token parity), and
`node scripts/check-architecture.mjs` (700 modules and 3,916 local edges).
The build verified the shipped 5,984,002-byte decompiler engine. The corpus
verifier checked 78 frozen files and 14 Stellar examples.

The same artifact passed 70 Chrome and 32 WebKit Playwright cases across
desktop and mobile profiles with outbound access denied. The journeys
checked the exact Transfer and Contract evidence, the Claimable Overview
deadline, completed Network days, Markets with motion enabled and a
pool-directory layout control. Chrome and WebKit traces showed the
partial Transfer coverage label together with the exact counts and the
keyboard-selected zero day.

An injected Network reply with two conflicting complete rows for one day
still selects the later record. Reversing the rows changes the capacity
from 99% to 12% and the fee from 900 to 100 stroops. Desktop Chrome
on the production build reproduced a change after client navigation
from Network to Transactions Overview across midnight. It moved the fee window from 26 to 27 November
and the median from 300 to 9,999 stroops using a single pre-midnight
request. Live fees carried a top-level snapshot time. The live ledger
collection had no envelope timestamp, and its open day reported its
own observation time. The [task pool](TASKS.md) records the duplicate
and cache observation work.

## Round 36 · stable observations and exact eligibility

The isolated worktree started at `2e2deff` with production build
`cZ6XR4xinhpquTNfyPPFc`. Verification ran on 2026-11-29, macOS ARM64
and Node 24.22.2.

| Commit | Migration and evidence |
| --- | --- |
| `abdc5ad`, `66f6720` | Opposite row orders selected different capacity and fee values. Equivalent normalized points now collapse and conflicts stay as gaps, including at the newest completed date. A separate red case confirmed that a row marked both complete and provisional could displace older evidence. The final Network model suite passed all 18 checks. |
| `aeb1a0b` | Frozen desktop and mobile Chrome showed 27 November after a cached response was read again across midnight. Both profiles also reproduced this when the first browser request received an older relay capture time. The browser and relay retain read start with the original JSON. The relay regression also covers a request spanning midnight and a provider-supplied lookalike header. |
| `6d185c0` | Altered artifacts could replace frozen SDK comparisons, including identical non-WASM replacements and a changed custom section that disagreed with the producer's receipt. Both callers now verify exact selected inputs before comparing. Four focused cases passed. The two retained comparisons reproduced their reports and diagnostics apart from report timestamps, including the existing nonidentical outcomes in the 51 successful builds. |
| `642db9a` | Frozen Contract Storage continued to show the same WASM as expired after a live fixture extended its lifetime. The metadata now refreshes with Storage. A verified row remains visible while loading, and a failed refresh labels the retained result. Two Mainnet metadata reads confirmed the deployed hash and observed lifetime fields. |
| `80d6a02` | Frozen desktop and mobile Claimable Overview, Records and Detail retained pre-deadline status after a precise cutoff. The mounted views now use one local transition timer each and catch up when they become visible. The scoped suite passed 45 tests. |
| `5db65e4` | Chrome exported the same Account Flow movements twice around midnight with different head timestamps and one actual payments request. The download now uses the admitted head's captured request time. Existing movement and continuation evidence keeps its own scope. |

Read-only Mainnet Network samples admitted 30-day capacity and fee windows
ending on 28 November. Two exact repeat reads matched the original JSON
and retained the same capture timestamps. The two paths used two upstream
GETs in total.

Production build `D6UblewrCQowdwp-mYemd` from `5db65e4` passed
`npm run build`, `npm run lint`, `npm run typecheck`, `npm test` (1,181 cases),
`npm run test:workflow` (96 cases and token parity), and
`node scripts/check-architecture.mjs` (701 modules and 3,918 local edges).
The build verified the shipped 5,984,002-byte decompiler engine. The unit
gate verified the 78 frozen files and 14 Stellar examples.

The artifact passed 58 Chrome and 34 WebKit Playwright cases across
desktop and mobile with outbound access denied. The journeys covered
all four browser changes, query pause and recovery, continuation focus,
Markets with motion enabled, and the pool-directory layout. A separate
Chrome probe loaded an older payment with its own later capture time.
Both downloads retained the original head timestamp. The desktop
Network trace showed a gap and the neighboring verified capacity bar.

A separate current-source fixture still admits 80% mean capacity alongside
20% peak and median fees of 900 stroops alongside a 90th percentile of 300.
The [task pool](TASKS.md) records the next reconciliation work.

## Round 37 · reconciled Network metrics and verified artifacts

The isolated worktree started at `107a3bf` with production build
`D6UblewrCQowdwp-mYemd`. Verification ran on 2026-11-29, macOS ARM64
and Node 24.22.2.

| Commit | Migration and evidence |
| --- | --- |
| `ca8203d` | The original decoder accepted an inverted capacity pair, including two distinct strings that round to the same number. It also accepted reversed exact fee ranks. The shared decoder keeps independent measures and strips contradictory ones before display. Both frozen Chrome profiles reproduced the wrong chart. The focused suite passed 81 cases, and 5,000 decimal comparisons matched exact integer scaling. |
| `57d173d`, `279b584` | A 100-stroop rolling median could be labelled equal to the latest 200-stroop base fee. The comparison reports both values and uses the configured TypeScript target's BigInt constructor. Capacity's accessible label includes days with a single usable observation. The fee and Network model suite passed 37 cases. |
| `84bbd05` | A failed core check could leave new fixture bytes under the old report. A second fixture reproduced the missing rollback at the final receipt write. The builder stages and verifies all five lanes, then uses the recoverable publisher. All 52 focused checks passed. A scratch replay with retained bytes and deterministic Cargo output reproduced five archived digest rows, 33,118 core comparisons and 439 matching traps. |
| `f9ff8e7` | Frozen Compare still showed identical code after the contract's summary exposed a different hash. A second regression left a bad digest in the browser cache after explicit Retry. Compare shares Code's active-hash conflict check and forwards retry to the affected artifact path. Twelve focused model checks passed. |
| `de90603`, `7b0295c` | Frozen Chrome on desktop and mobile displayed a USD value of $60 from an unrelated issuer. The shared aggregation decoder now verifies the exact pair and bounded period, and values require completion at the captured time. The follow-up verifies reported resolution, alignment and offset. The focused suites covered cache retry, price grammar, duplicate and provisional rows and both optional and conflicting witnesses. |

Read-only Orion requests admitted all 30 sampled recent capacity days
and all 42 sampled fee days. Four of the first 12 capacity days supplied
a positive mean and zero peak. The explorer keeps those dates as gaps.
The source requirement for reporting unavailable capacity is recorded
with the other provider requirements.
[Orion requirements](../upstream/ORION-SOTA-REQUIREMENTS.md#12-consistent-daily-capacity-measurements)

A read-only Circle USDC/XLM request reported a 900,000 ms UTC grid,
zero offset, and a partial latest bucket. The final decoder admitted 63
completed buckets and selected the 15:15 UTC start. The repeat relay read
returned the same bytes with one upstream GET.

Production build `Dq6wHSITendeeBTZMQ37H` from `7b0295c` passed
`npm run build`, `npm run lint`, `npm run typecheck`, `npm test` (1,191 cases),
`npm run test:workflow` (96 cases and token parity), and
`node scripts/check-architecture.mjs` (702 modules and 3,926 local edges).
The build verified the shipped 5,984,002-byte decompiler engine. The unit
gate verified 78 frozen files and 14 Stellar examples.

The artifact passed 46 Chrome and 32 WebKit Playwright cases across
desktop and mobile with outbound access denied. The journeys covered
contradictory Network observations, market summaries and motion, account
price fallback, transaction quote recovery, and Code and Compare identity.
The desktop Network trace showed the capacity gap, the separate peak-only
day and the supported 99th percentile.

The current Contract daily reader still accepts fractional invocation
and failure counts and hexadecimal caller and instruction values in an
otherwise valid day. The transaction DEX path can also omit the second
eligible previous-day bucket near midnight. The task pool records the
next scoped work.
[Task pool](TASKS.md)

## Round 38 · verified analytics, ranking snapshots and faithful replay

The governance worktree started at `5178146` with production build
`Dq6wHSITendeeBTZMQ37H`. Local `main` advanced to that committed
baseline before this round resumed. Checks ran on 2026-11-29 with
Node 24.22.2 on macOS ARM64.

| Commit | Migration and evidence |
| --- | --- |
| `67c1060` | Frozen desktop and mobile Chrome left both transaction value legs unavailable when the eligible 23:30 UTC DEX bucket fell outside the midnight request. The existing daily request now covers both eligible overlap buckets. A read-only Orion request admitted all 98 buckets in its widened window. |
| `7353887` | Frozen desktop and mobile Chrome displayed 20.5 calls and a 10% cohort return from invalid counts. Exact daily counts share the Contract count parser with cohort returns and rankings. Independent measurements stay visible, and 5,000 seeded fee sums kept their exact previous values. Live samples included complete integer observations, measured idle zeros, and an open day with explicit nulls. |
| `07b3f2b`, `750cb26` | Established Assets could show a new ranking head with earlier rows. The normalized snapshot now owns the head and continuation. The browser journey checks same-snapshot keyboard retry, retirement of a pending older continuation and loading the new continuation. The fixture advances from browser time to expire the existing lease reliably. |
| `5199eb1` | An optimizer retry replaced the original under an earlier successful receipt. A separate two-process probe produced mismatched original and rebuilt bytes through a shared Cargo target. The staged run now preserves the earlier batch on failure and the lock rejects a competing replay before Cargo. |

The native scratch replay matched six archived contract digest sets and
five fixture pairs. V8 executed 33,118 core comparisons with 439 matching
traps. Cargo, Stellar and the Soroban host used deterministic test
executables for the replay. Abrupt termination can leave the local lock
and staging directory for recovery.

Production build `RENvwDKzHUGMjFuNhjvIF` passed `npm run build` and
matched the final runtime sources. `npm run lint`, `npm run typecheck`,
`npm test` (1,199 cases), `npm run test:workflow` (102 cases and token
parity), and `node scripts/check-architecture.mjs` (702 modules and
3,928 local edges) passed. The build verified the shipped 5,984,002-byte
engine. The unit gate checked 78 frozen files and 14 Stellar examples.
The token generator logged its existing Portal SSR notice.

The same build passed 36 Chrome and 34 WebKit Playwright cases across
desktop and mobile with outbound access denied. The initial desktop
ranking journeys both stopped before refreshing due to their clock
offset. The corrected journey passed twice per profile per browser and
again in both final suites. Desktop Chrome traces showed only the
new ranking's two rows, and the Contract chart showed the valid days
next to the gap and unavailable total. The Markets motion, standalone
pool layout and Overview default controls passed in both browsers.

A separate Chrome probe opened a Ledger transaction preview and
displayed a foreign transaction's 765.4321 XLM payment under the
selected row. A relay probe returned that foreign page twice from one
upstream request. A cohort probe also found that reversing conflicting
returns changed the reported week. Both are open in the task pool.
[Task pool](TASKS.md)

## Round 39 · transaction membership and consistent observations

The isolated worktree started at `cab1ae3` with build
`RENvwDKzHUGMjFuNhjvIF`. Checks ran on 2026-11-29 with Node 24.22.2 on
macOS ARM64.

| Commit | Migration and evidence |
| --- | --- |
| `c1c81b8`, `cc6f375`, `2eef91b`, `3878f67` | Frozen Chrome showed a foreign operation and accepted mismatched preview metadata. The first corrected build still displayed position two for a one-operation transaction. Preview and full detail share one decoder that checks independently witnessed TOIDs and their positions. The exact operations endpoint retains in-flight sharing and leaves the response lease to browser parent validation. |
| `2e6d4ea`, `e0dc3e8`, `da8b0cc` | Conflicting cohort starts and returns produced repeated or order-dependent rows. The decoder reconciles each cohort and week once. A verified shared denominator retains valid sparse return counts. Unmeasured placeholders cannot change an observed week's completion. The browser fixture preserves its observed shape across both response orders. |
| `167f4e2`, `9ac87db` | Frozen Established Assets retried a rejected ranking page without a new request. A relay probe also retained the first response. The exact ranking cursor now forwards Retry past both caches and compares the new page with the mounted snapshot. |
| `9d36d5d` | Frozen desktop and mobile Chrome showed 30% for a top holder while the table's largest balance held 70%. The table, concentration and cumulative share now use one exact balance order. An atomic-unit regression verifies order beyond JavaScript's safe integer range. |
| `b7292d6` | Direct and aliased output directories overwrote archived input evidence. The CLI now checks physical overlap of the corpus directory, receipt and pinned source paths before running Cargo. The tests include an actual macOS alternate-volume path and a valid sibling symlink. |

Two read-only Mainnet transaction samples at ledger 65,736,285, one
classic and one fee-bump, both passed exact operation admission. Each
reported a single operation with the primary hash. The differing-hash
alias case was exercised by deterministic browser fixtures. A separate
USDC holder read reported a partial leaderboard and exact balances.

The native scratch replay matched all six original, source and rebuilt
digest sets. V8 ran 33,118 core comparisons with 439 matching traps.
Cargo, Stellar and Soroban host commands used deterministic test
executables against the archived bytes.

Production build `aVeg0VmB64nhR8lECWY5i` from `3878f67` passed
`npm run build`, `npm run lint`, `npm run typecheck`, `npm test`
(1,207 cases), `npm run test:workflow` (108 cases and token parity),
and `node scripts/check-architecture.mjs` (703 modules and 3,938 local
edges). The engine check verified the shipped 5,984,002-byte binary.
The unit gate verified 78 frozen files and 14 Stellar examples.
The first build caught an inferred type in the cohort fixture. The
fixture now reverses the reply without reassigning the typed observations.
The token generator logged its existing Portal SSR notice.

The final build passed 58 Chrome and 56 WebKit Playwright cases across
desktop and mobile with outbound access denied. They checked rejection
and recovery for three operation inconsistencies, verified fee-bump
aliases, supplied account rows, partial operation results, cohort row
order, both holder sort directions, Established snapshot retry, Markets
motion, pool layout and Overview defaults. The Chrome trace showed
the 70% concentration tier after the table switched to ascending.

A separate probe on the final build showed an Included Transactions
row from ledger 65,361,579 on ledger 65,361,580. The fee collector used
900 stroops from that row in a 1,000-stroop total labeled Reconciled.
The [task pool](TASKS.md) records shared ledger collection admission
as the next priority.

## Round 40 · scoped ledger and Contract evidence

The isolated worktree started at `6b260ab` with build
`aVeg0VmB64nhR8lECWY5i`. Verification ran on 2026-11-29 with
Node 24.22.2 on macOS ARM64.

| Commit | Migration and evidence |
| --- | --- |
| `3cfa6eb`, `2f2faeb` | Frozen Ledger views displayed a foreign transaction and counted its fee. Independent review also reproduced duplicate application tokens after an opaque cursor. The list and fee walk now share sequence, identity, order and continuation checks. Exact live pages of 50 + 50 and 200 + 106 records passed, including 17 failed transactions in the larger walk. |
| `2353dfc`, `a4fd0d8` | Frozen Chrome opened a Contract call with two different ledgers in its inspection links, and the relay retained the wrong page. Activity and Overview now share exact scope and known-position checks. Live Orion supplied 64 admitted observations with partial retention and two verified failed observations for the filtered read. |
| `d8f28c3` | Both frozen Chrome profiles requested 2 November for an earliest event on 1 November UTC. The All history origin now uses the validated timestamp's UTC day. The partial archive fallback remains in place. |
| `6ff2e24`, `13bc49f` | A shared history probe produced 3 or 9 USD according to reply order. Frozen Chrome displayed 4.50 USD from a conflicting day. Uniquely witnessed dates now survive and duplicate UTC days leave gaps. Nine current Orion daily rows from markets, payments and Contract statistics matched the exact midnight rule. |
| `2121884` | A changed source or invalid WASM could count as successfully recompiled. The offline runner checks the source and module before counting sample and control builds. The copied six-contract archive replay used the shipped worker and stub build commands. Four archived controls were admitted. None of the twelve stub-generated failures counted as a rebuild. |

Production build `VJ7gr2EEMATIZJr5E_oOq` from `a4fd0d8` passed
`npm run build`, `npm run lint`, `npm run typecheck`, `npm test`
(1,225 cases), `npm run test:workflow` (108 cases and token parity),
and `node scripts/check-architecture.mjs` (704 modules and 3,958 local
edges). The build verified the 5,984,002-byte browser engine.
The unit gate checked 78 frozen files and 14 Stellar examples.
The token generator logged its existing Portal SSR notice.

The same build passed 78 Chrome and 76 WebKit Playwright cases on
desktop and mobile with outbound access denied. The Ledger journey
retained the verified failed transaction and its 900 stroops with
one of two rows admitted and Partial visible. Contract Calls preserved
focus across cursor variants and retried the rejected response.
Account charts kept the verified neighboring valuation and omitted
the disputed day. Markets, pools and Overview controls also passed.

A separate probe on the final build showed that an Account Payments
cutoff of 2 November admitted a payment on 1 November UTC and hid a
payment on 2 November UTC. An offline runner probe also reproduced a
stale receipt when a later sample changed a valid earlier artifact
after admission. Both remain in the [task pool](TASKS.md).

## Round 41 · recorded dates, scoped rows and verified publication

The isolated worktree started at `c821b64` with build
`VJ7gr2EEMATIZJr5E_oOq`. Verification ran on 2026-11-29 with
Node 24.22.2 on macOS ARM64.

| Commit | Migration and evidence |
| --- | --- |
| `f3ee2af` | Both frozen Chrome profiles filtered payments by the timestamp's date prefix. An offset pair crossed the UTC boundary in opposite directions. The cutoff and chart now share the UTC day of the recorded instant. |
| `d22120e` | Frozen Chrome counted a foreign transaction's effect in the selected transaction's net value. Compact and padded aliases also repeated a movement across pages. The shared Effects reader checks the parent, position and canonical effect identities. Older inspectable rows without lineage leave balance coverage partial. |
| `1c08826`, `9431799` | Frozen Chrome listed and exported a foreign ledger operation, and the relay reused a rejected head. The table and CSV now share one admitted read window. Two live Orion pages admitted and continued 50 + 50 exact records. |
| `5ab5350` | A later build could change an earlier artifact without invalidating the receipt. The offline runner now locks and stages the whole batch and publishes only after final verification. Regression tests cover rollback, concurrent writers, redirected saved input and a safe separate hardlink. |

An independent review rechecked three Transaction Effects edge cases on
`d22120e`. A foreign link alone leaves lineage unsupported, a witnessed
operation position must fit the recorded count, and padded aliases cannot
repeat an admitted movement. A read-only Orion sample also reported five
effect identities with compact paging tokens and padded record IDs.

A copied archive replay used the shipped browser engine and deterministic
build executables. All six original and reconstructed digests matched, four
recorded controls were admitted, and twelve stub failures stayed uncounted.
The six saved Orion records retained their original bytes and file identities.

Production build `grM8dF8x2Nps9wtnj7jXz` from `5ab5350` passed
`npm run build`, `npm run lint`, `npm run typecheck`, `npm test` (1,242 cases),
`npm run test:workflow` (108 cases and token parity), and
`node scripts/check-architecture.mjs` (705 modules and 3,976 local edges).
The build verified the shipped 5,984,002-byte engine. The unit gate
checked 78 frozen files and 14 Stellar examples. Token generation logged
its existing Portal SSR notice.

The same production build passed all 136 Chrome Playwright cases across
desktop and mobile with outbound access denied. The payment, effects and
ledger export regressions passed alongside the Markets motion, standalone
pool layout and Overview default checks.

WebKit ran 134 cases with the same outbound policy and passed 133. The
existing Account section placement case measured the tabs at `y=640px`
in a 390×664 iPhone 13 viewport against the `y<584px` requirement.
The frozen Round 40 build measured
the same `y=640px`. With the 390×844 viewport used by Chrome, the
candidate passed this case twice in WebKit with the same assertions.
The [task pool](TASKS.md) records the short-viewport issue.

## Round 42 · mobile layout, held snapshots and scoped payment evidence

The isolated worktree started at `db621a7` with build
`grM8dF8x2Nps9wtnj7jXz`. Checks ran on 2026-11-29 with Node 24.22.2
on macOS ARM64.

| Commit | Migration and evidence |
| --- | --- |
| `44b606b` | After loading an earlier page, frozen Chrome replaced all 50 held transaction rows on a passive head poll while still showing the snapshot label. The shared query pause now applies while paging. A separate held-response probe also exercised settlement after snapshot entry. |
| `6c67541` | Three offline reruns left an earlier generated rebuild, control or analysis beside a new partial receipt. The runner preserves the prior publication when a claimed file has no staged replacement and retains the failed report separately. |
| `37440db` | Frozen Chrome showed an unrelated 765.4321 XLM payment in Account Payments records and summaries. The classic decoder checks the requested account before rendering or caching and keeps sponsored rows inspectable without counting false counterparties. |
| `e300d06` | The Account board and shell use the same bottom bar inset. The compact board reuses widget body and Account figure spacing so the four cards keep complete metadata lines. The one-column board uses ordinary scroll clearance for focus. |

The copied offline archive replay used the shipped worker with stub build
commands. Six checked originals and reconstructions, four saved controls,
and twelve deliberately failed builds exercised the legacy partial receipt.
The six saved Orion records retained their bytes. An unmodified live Orion
payment page admitted 45 rows, with 27 classic records and 18 Soroban
records available to continuation without classic role attribution.

On the original browser build, the Account section row ended at 672px
against a footer starting at 601.7px in WebKit and 607px in Chrome.
Both engines also focused a tab while its hit point stayed behind the bar
in the 320px fixture. A first layout candidate cleared the footer but
clipped individual metadata line boxes. The compact snapshot now shares
spacing across its four widgets. Independent probes kept full 18px
metadata lines at 390×664 and 360×640 while leaving the bar unobstructed.

A follow-up Chrome probe on the baseline reproduced a foreign classic
payment in both 200-row reads. Flow kept the correct movement total but
used the unrelated timestamp in its loaded range. The exported statement
marked that payment as `other` and claimed complete coverage. Exact
relay probes also showed both read modes retaining the foreign reply.
The shared membership migration for those modes remains in the
[task pool](TASKS.md).

Production build `1Gk6RG0FdCOp3UuxlAkVB` matched the final runtime
inputs. `npm run build`, `npm run lint`, `npm run typecheck`, and
`node scripts/check-architecture.mjs` passed. The graph covers 706 modules
and 3,983 local edges. The build verified the 5,984,002-byte shipped engine.
`npm test` passed 1,250 unit cases and verified 78 corpus files and 14
Stellar examples. The full unit run used the same model and tooling
inputs before the final widget spacing adjustment.
`npm run test:workflow` passed 108 cases and generated token parity. Token
generation emitted its existing Portal SSR notice.

The final build passed all 108 selected Chrome cases and 106 selected WebKit
cases on desktop and mobile with outbound access denied. The short Account
journey checked full metadata line boxes and footer clearance after a resize,
then confirmed focus on the selected tab at a tall height. The one-column journey
checked that the focused tab's hit point clears the footer. The earlier
parallel runs encountered an Activity stream reconnect during navigation in
WebKit and a sparse Payments test deadline in Chrome. The original Activity
case passed in isolation, and both cases passed in the final runs with the
same fixtures. The suite also covered Markets motion, pools, Overview
defaults, held transaction snapshots and exact Payments retries.

## Round 43 · shared payment admission and worker source custody

The isolated worktree started at `6b1ea12` with build
`1Gk6RG0FdCOp3UuxlAkVB`. Verification ran on 2026-11-29 with
Node 24.22.2 on macOS ARM64.

| Commit | Migration and evidence |
| --- | --- |
| `787052e` | Exact Flow and joined statement requests previously received a retained foreign response. The relay shares the same request and role model as the three payment readers and leaves joined and continuation admission to their consumers. |
| `f907407` | Both frozen Chrome profiles reported a complete payment statement with a foreign row. The collector checks membership before accumulating time, cursor or coverage. A partial CSV retains verified rows and uses normalized transfer direction with the recorded endpoints. |
| `485d84a` | Frozen Chrome accepted a foreign timestamp in both Flow pages and profiles. The Flow workspace now admits a related page before counting or timing it. A failed continuation keeps the accepted head and permits the same cursor to be retried. |
| `d7c953d`, `6113bd0`, `694262e` | A foreign next link suppressed an otherwise available older row, and the relay leased the contradictory head. List and Flow now check their supplied links against their account, mode and tail. The browser verifies exact opaque cursor retry. The first production typecheck required retaining the shared row type through the projection. |
| `9421da5` | The top-100 runner counted changed generated source as compiled. The actual source replay consumer rejected that receipt. The runner now pins each build to the worker's digest and can keep the unaffected lane. |

Live Orion and SDF Horizon reads for two public accounts supplied 50 list,
200 Flow and 200 joined statement rows per provider and account. The
classic roles and joined hashes agreed in the sampled rows. All sampled
next links used the exact tail token. A Horizon head self link included
an empty cursor. [Horizon participant model](https://github.com/stellar/stellar-horizon/blob/main/internal/ingest/processors/operations_processor.go#L983)

A Mainnet ledger 3 control found an explicit degraded archive for one
participant. The direct creation and the funder's ascending page returned
the same operation. The destination's bounded descending page was empty
and reported partial coverage. The [Orion handoff](../upstream/ORION-SOTA-REQUIREMENTS.md#archived-account-payment-membership-and-seeks)
records the required cursor and membership acceptance case.

The focused top-100 replay used the shipped worker with synthetic ranking
IDs, one pinned original, and deterministic Cargo and Stellar executables.
Drift and missing-source cases withheld the affected lane. The clean run
reported both lanes compiled, and the actual consumer confirmed identical
source bytes.

An independent witness also found two remaining statement provenance gaps.
Replacing a joined record's explicit hash and memo could attribute that
memo to an unchanged payment row. A live Soroban operation reported three
movements, one entirely between addresses other than the requested account,
and the current CSV included that unrelated movement. The [task pool](TASKS.md)
records both follow-ups.

Production build `E7nPvU8yuyIj9SRq_ukzr` matched the final runtime inputs.
`npm run build`, `npm run typecheck`, lint, and the architecture gate passed.
The graph covered 706 modules and 3,985 local edges. `npm test` passed
1,262 cases, including the four focused top-100 scenarios, and verified
78 corpus files and 14 Stellar examples. The build verified the shipped
5,984,002-byte engine. `npm run test:workflow` passed 108 cases and token
parity with the existing Portal SSR notice.

The same artifact passed 64 Chrome and 62 WebKit Playwright cases across
desktop and mobile with outbound access denied. Each browser retained two
existing mobile skips for desktop Watchlist controls. All four profiles
passed Flow head and continuation recovery, the exact opaque-link retry,
and the partial then recovered statement download. The suite also checked
the 5,000-row cap, retry and cancel, sparse archive coverage, Markets motion,
pool layout and Overview defaults.

## Round 44 · joined records, archive evidence and worker imports

The isolated worktree started at `0994e62` with build
`E7nPvU8yuyIj9SRq_ukzr`. Verification ran on 2026-11-29 with
Node 24.22.2 on macOS ARM64.

| Commit | Migration and evidence |
| --- | --- |
| `9d95919` | Both frozen Chrome profiles missed coverage reported in the Flow head or continuation. The board and downloadable evidence now use the same shared archive interpretation and keep the admitted movements and observed head time. |
| `3a71200` | Both frozen Chrome profiles used a foreign joined outcome or memo and included an unrelated Soroban payment movement. Both CSV modes reconcile explicit joined hashes. Payment movements require an endpoint of the selected account, and the complete admitted operation window still contributes to coverage. |
| `afc4d68`, `e7f15ae`, `de01cb6` | Frozen Chrome rendered a foreign operation from the exact joined query, and the relay leased the response. An independent replay also replaced an older window with an entirely newer page of distinct rows. The shared decoder now verifies parent positions, row cursors, active next links and strict order from the requested cursor. Direct transaction operation reads share the parent position check. |
| `e8cd984` | The release check and publication accepted a disposable WASM copy with an unhosted import. The real worker failed to link it. Active release admission now checks imports against the worker host. The publication probe used a stub Cargo command and disposable output. Shipped engine bytes were used unchanged in the final build. |

An Orion head and its exact continuation each admitted 200 joined
operations. Together they contained 123 failed operations and left one
parent incomplete at a page edge. A more recent captured Orion head was
rejected at that continuation cursor. Supported opaque parent cursors
remain readable. Canonical parent cursors also prove application positions.
[Stellar SDK TOID model](https://github.com/stellar/go-stellar-sdk/blob/main/toid/main.go)

An independent replay preserved 163 correctly joined text memos in both
statement formats and withheld each when its explicit join hash was changed.
Separate fee-bump controls kept their canonical outer memo evidence. Three
live Soroban records retained the selected account's transfers, mint credits
and burn debits. Their scoped row counts were 2 of 3, 12 of 12 and 1 of 25.
Absent legacy join hashes retain their prior interpretation.

An independent probe of ordinary Account Activity on the frozen baseline
found that an unrelated classic payment could set Last activity. A foreign
older operation also prevented Transactions from fetching the related row
needed to classify an older spam transaction. The valid control fetched the
exact older page and hid that transaction. A foreign stream event triggered
a head read without directly inserting its row. The [task pool](TASKS.md)
records the shared admission follow-up.

Production build `ca5VegQrT5h9WZ74PV1rm` matched the final source input
inventory with SHA-256
`bf52d5fe84cdd6b8d7fbb7bc8a9cd002a6bc2418c5b90674a169bdfad4fee5a2`.
Build, lint, typecheck and the architecture gate passed. The graph covered
706 modules and 3,996 local dependencies. `npm test` passed 1,272 cases
and verified 78 corpus files and 14 Stellar examples. The build verified
the shipped 5,984,002-byte engine. `npm run test:workflow` passed 108 cases
and token parity, with the existing Portal SSR notice.

Native macOS browser launches began aborting in the first integrated run.
The final artifact passed 76 Playwright cases in the local Linux image for
Playwright 1.64.1, with 19 in each Chromium and WebKit desktop and mobile
profile. The outage fixture independently verified denial for relay,
direct and worker requests. The four profiles covered Flow coverage and
its evidence export, both statement formats, joined Records and exact
continuation retry, Markets motion, pool layout, and Overview defaults.
Both Chromium profiles reproduced the invalid continuation on the
preceding artifact `uvF1Yxnov_r7YJ84wp8BB` by displaying the newer row.
The native macOS matrix remains incomplete.

## Round 45 · Account Activity admission and fresh compilation artifacts

The isolated worktree started at `1bd7c5c` with build
`ca5VegQrT5h9WZ74PV1rm`. Checks ran on 2026-11-29 with Node 24.22.2 on
macOS ARM64 and Playwright 1.64.1 in the local Linux image.

| Commit | Migration and evidence |
| --- | --- |
| `7ccf568` | Frozen desktop and mobile Chromium showed the foreign head or continuation and issued an extra read for the unrelated SDK event. The relay replayed the foreign head in a focused test. Activity now verifies membership before admitting any page or staging a refresh. Its shared bounds feed Last activity and the Transactions spam filter. |
| `cdd4bac` | After the membership change, both Chromium profiles reproduced the missing Activity retry and the unchecked row on interim build `3P1BUDxJ3x1MLmb_yRWHx`. Transactions keeps unchecked evidence pending and retries from the exact held cursor. The Self filter can still show a genuinely empty state. |
| `b9e8aed` | Both frozen Chromium profiles exported a nonsponsored foreign ManageData record with complete coverage and a definite outcome from contradictory same-parent flags. The statement now keeps the verified prefix, admits the related sponsored row, and withholds the disputed outcome. |
| `df89864` | Both offline replay lanes accepted an earlier optimized module when no new file was emitted. Each compiler invocation now has private output and copies the same admitted bytes into the two established paths. |

Two unfiltered Orion Activity heads and one dated head each admitted 200
rows, with 13, 11 and 13 failed operations respectively. A separate 200-row
joined Operations capture agreed on the parent hash and status for all
rows, including 13 failures. Horizon records the source and any sponsor
for ManageData, and its join checks the outcome against the parent.
[Horizon participants](https://github.com/stellar/stellar-horizon/blob/main/internal/ingest/processors/operations_processor.go#L930) · [Horizon join check](https://github.com/stellar/stellar-horizon/blob/main/internal/db2/history/operation.go#L330-L359)

The Top Contracts replay exercised the shipped worker, Rust 1.97.1 and
Stellar CLI 27.0.0 on one tracked program mapped to 100 synthetic ranks.
Both lanes emitted new local WASM with the expected interface. Focused
tests separately exercised a zero exit code with no fresh output in each
lane, and verified both successful saved copies against the receipt.

An independent response replay found that Activity could borrow a foreign
page's cursor, display a record beyond its snapshot ledger, and filter the
same UTC instant differently when its offset spelling changed. The
[task pool](TASKS.md) records the exact continuation and dated-read work.

Production build `E9LJK7c406nfc8eMWlBhc` matched the final source input
inventory with SHA-256
`c232eb1332cfe4f38d0546efbcdd9e1a0f43fb69bb9818f124a8da937e8ee696`.
Build, lint, typecheck and the architecture gate passed. The graph covered
707 modules and 4,005 local dependencies. `npm test` passed 1,281 cases and
verified 78 corpus files and 14 Stellar examples. The build verified the
shipped 5,984,002-byte engine. `npm run test:workflow` passed 108 cases and
token parity with the existing Portal SSR notice.

The final artifact passed 136 selected Playwright cases with outbound
provider access denied. Chromium and WebKit each passed 34 desktop and
34 mobile cases in the Linux image. The journeys include Activity membership,
paused and hidden streams, both statement formats, Transactions recovery,
Markets motion, pool layout and Overview defaults. A separate Chromium
check passed keyboard Retry on desktop and verified mobile visibility,
touch and viewport fit at 390 × 844. The native macOS browser launcher
remained unavailable.

## Round 46 · Activity scope and archived original custody

The isolated worktree started at `6121fb9` with build
`E9LJK7c406nfc8eMWlBhc`. Checks ran on 2026-11-29 with Node 24.22.2 on
macOS ARM64 and Playwright 1.64.1 in the local Linux image.

| Commit | Migration and evidence |
| --- | --- |
| `7e5f764` | A captured foreign link moved the cursor across 12,118 ledgers. Frozen desktop and mobile Chromium also hid equivalent offset times and admitted rows outside the requested UTC day and ledger. Activity now binds scope and links before caching or rendering. A mounted window rejects repeated operations, earlier cursors and newer positions while keeping its held request retryable. |
| `126bc33` | Both frozen Chromium profiles reported complete statements after a mismatched row token skipped an eligible operation. Payments and Operations use the same decimal identity check and retain the verified prefix on rejection. A captured 300-row Orion sample had agreeing explicit IDs and paging tokens. |
| `72a927a` | An offline two-program replay changed the first archived original during the later SDK build and counted all 100 synthetic ranking addresses. The original is pinned for both lane comparisons and rechecked after the subprocesses. The final count excludes the affected 50 addresses. The frozen comparison and source replay reject an explicit original error even if the original file is later restored. |

The final Activity decoder admitted all four real 200-row Orion captures,
including pinned and unpinned dated requests, and reproduced every tail
cursor. Unpinned replies can report an agreeing ceiling in the top-level
and embedded metadata and still use unpinned links. A conflicting copy is
rejected before admission. The returned scope applies to that page.

The first interim build `1dxPfLs_bxxr-MHAp6pJh` showed newer, distinct
operations after an opaque continuation. Build `3ivzk_FHq9KN64BV5lyg2`
still showed a newer row when a staged head had just added the first
witnessed position to a legacy window. Both cases reproduced in Chromium
desktop and mobile. The accepted position bound now covers both paths.

The healthy offline tooling replay exercised one tracked program across
100 synthetic ranks with the shipped worker, Rust 1.97.1 and Stellar CLI
27.0.0. Both saved builds retained verified bytes and the expected
interface. Separate deterministic cases exercised the producer and all
three consumer commands with rejected original evidence.

Production build `sYRf6RPdeUBOP2yqvw4Yt` matched the final source inventory
with SHA-256
`ea99cbd3c6588a3fa9809908daf0f72717bff44b54e45c7b7c5847bcdfe57289`.
Build, lint, typecheck and the architecture gate passed. The graph covered
707 source modules and 4,010 local dependencies. `npm test` passed 1,289
cases and checked 78 corpus files and 14 Stellar examples. The production
build verified the shipped 5,984,002-byte worker engine. `npm run test:workflow`
passed 109 cases and token parity with the existing Portal SSR notice.

The final artifact passed 176 Playwright cases with outbound provider
access denied. Each Chromium and WebKit desktop and mobile profile passed
44 cases. The browser matrix covered scope rejection, same-cursor recovery,
staged announcements, statement exports, Markets motion, pool layout and
Overview defaults. A separate Chromium check confirmed that keyboard
Retry sends the exact dated request and that the mobile alert and touch
target fit the viewport. The native macOS browser launcher was unavailable.

Independent replay also found that Global Transaction Records treats a
contradictory child outcome as missing boundary operations and can accept
a foreign explicit parent ID. Desktop and mobile visual checks found two
Retry controls for one Activity error. Both are recorded in the
[task pool](TASKS.md).

## Round 47 · Joined evidence, Activity recovery and frozen comparisons

The isolated worktree started at `1de01c1` with build
`sYRf6RPdeUBOP2yqvw4Yt`. Checks ran on 2026-11-29 with Node 24.22.2 on
macOS ARM64 and Playwright 1.64.1 in the local Linux image.

| Commit | Migration and evidence |
| --- | --- |
| `347c761` | The relay retained four distinct parent or outcome contradictions in isolated cases. Frozen Chromium desktop and mobile also reproduced false incomplete status and a visible row with a foreign parent ID. Records now checks parent identity, outcome and bounded ledger. Statements reuse the same outer hash rule. |
| `32d7c13` | The interim build `nj8oClarlYerARGjxolg` accepted two rows that disagreed on their parent even though each row agreed with its own joined outcome. Both Chromium profiles reproduced the missing continuation Retry. The relay also retained the disputed head in a focused case. Page and held-window admission now reuse the parent comparison and valid split groups still complete. |
| `2092ddd` | Six Chromium cases on the frozen build reproduced duplicate Retry and focus loss. The failed request owns one control and a successful retry can restore focus to Recent activity. On the interim build, a retry with a visible row still paused paging after four empty pages and an error. The recovery now preserves the pending control and the pager's loading state. |
| `a8d5352` | Both WebKit profiles on `cQ73zj7gV_278UWtY8TEC` accepted an empty-filter continuation and stalled with the footer still visible. The pager now advances from admitted continuation count and resets its scope when the request or filters change. |
| `b40d8b8` | Both frozen SDK comparisons counted results after the prior original file changed. The shared reader now checks both archives and passes the verified current bytes to error-name inspection. Failure leaves the previous comparison receipts byte-identical. |

The final joined decoder and continuation validation admitted a captured
200-row head and its actual 200-row Orion continuation, with 123 failed
operations among the 400. The projection produced 272 complete transaction
rows. The shared outer hash rule also accepts the captured canonical fee-bump
parents while leaving the inner hash tied to its own envelope.

A separate healthy offline replay used the shipped worker, Stellar CLI
27.0.0 and Rust 1.97.1 to produce both frozen archives for one tracked
program. Both comparison commands admitted the matching originals and
rebuild. Replacing only the prior original with other valid WASM caused
both commands to reject the new comparison and retain the prior receipts.

On the frozen build, both Chromium profiles showed a new incoming dust
payment under Hide spam through four transaction polls. The associated
Activity stream delivered the operation, but the view still used only
its previously loaded Activity head. A reload read the fresh evidence
and hid the dust. The [task pool](TASKS.md) records the live follow-up.

Production build `MTFNVoTcgpl9CmNo2VnOq` matched the final source inventory
with SHA-256
`31aaa997f0f2adca1c85d9e4981e7444ec978d173dde73e70e560a6acfa7f792`.
Build, lint, typecheck and the architecture gate passed. The graph covered
707 modules and 4,012 local dependencies. `npm test` passed 1,298 cases and
checked 78 corpus files and 14 Stellar examples. The build verified the
shipped 5,984,002-byte engine. `npm run test:workflow` passed 109 cases and
token parity with the existing Portal SSR notice.

The final production artifact passed all 204 targeted Playwright cases
with outbound provider access denied. Each Chromium and WebKit desktop
and mobile profile passed 51 cases, including shared-parent rejection
and retry, Activity focus and paging recovery, statement exports,
Markets motion, pool layout, and Overview defaults. A separate Chromium
layout check on the preceding candidate showed the retry alert and
control fit a 390 × 844 viewport. The native macOS browser launcher was
unavailable, so the browser matrix ran in Linux.

## Round 48 · Transaction spam evidence and archived getter plans

The isolated worktree started at `82886b3` with production build
`MTFNVoTcgpl9CmNo2VnOq`. Checks ran on 2026-11-29 with Node 24.22.2 on macOS
ARM64 and Playwright 1.64.1 in the local Linux image.

| Commit | Migration and evidence |
| --- | --- |
| `bbecf9e` | The getter tool accepted a modified storage key and preserved all 47 case counts. The shared frozen build reader now verifies receipt, source and executable before deriving cases. An offline replay of the real 20-program archive reproduced its 47-case plan byte for byte. Mutating one captured getter key rejected the new plan and preserved the previous bytes. |
| `cf5e08e` | The frozen build exposed new dust under Hide spam on both Chromium profiles. An intermediate build still exposed a same-ledger transaction when the provider reported complete coverage through that ledger, and it stalled finite older paging during Live pause. The admitted Activity range and exact parent order now govern classification while retained verdicts remain stable. Both browser and focused model regressions cover the additional cases. |

Three live Orion pairs provided 600 admitted account operations and 75
transaction rows. One account had 25 fee-payer-only transactions with no
matching operations in the Activity head. Its Transactions response reported
ledger 65,737,170 while its Activity response reported 65,737,169. The model
preserved the 25 fee-payer rows and admitted the other 50 rows. The scoped
Activity range is enough for this change, including when the two reads settle
independently.

The independent next-round audit reproduced a repeated operation identity in
Chromium desktop and WebKit mobile on standalone Operations. The relay replayed
the same malformed response without another provider read. A foreign next
link could also replace the requested cursor. The [task pool](TASKS.md) records
the shared Records, archive and relay follow-up.

Production build `tGYsg2-9CnLXRctkjaH_B` matched the final source inventory
with SHA-256
`2c8d7495ba4e7bdcbf57aec34cef04cb719154ccfb52aebfcdc9dc3882500c2a`.
Build, lint, typecheck and the architecture gate passed. The graph covered
709 modules and 4,027 local dependencies. `npm test` passed 1,306 cases and
checked 78 corpus files and 14 Stellar examples. The production build
verified the shipped 5,984,002-byte worker engine. `npm run test:workflow`
passed 111 cases and token parity with the existing Portal SSR notice.

Separate Playwright checks passed all eight cases across desktop and mobile
Chromium and WebKit on the same build. In each keyboard case, six unchanged
transaction polls made no further Activity requests after the two automatic
retries. Enter issued one request to the same Activity head, held focus
through the response and restored it to Transactions on recovery. A disjoint
200-operation refresh also preserved the rows already judged.

The final artifact passed 224 targeted Playwright cases with outbound
provider access denied. Each desktop and mobile Chromium and WebKit profile
passed 56 cases. The matrix includes both delivery orders, same-ledger
coverage, silent stream polling, visibility and pause behavior, earlier
pinned evidence, statement exports, Markets, pools and Overview defaults.
Chromium mobile captures showed the single focused recheck, its pending
state and recovered focus in the Transactions section. The native macOS
browser launcher was unavailable, so the browser matrix ran in Linux.

## Round 49 · Standalone Operations and named-error host evidence

The isolated worktree started at `bd0c74c` with production build
`tGYsg2-9CnLXRctkjaH_B`. Checks ran on 2026-11-29 with Node 24.22.2 on
macOS ARM64, Rust 1.97.1 and Playwright 1.64.1 in the local Linux image.

| Commit | Migration and evidence |
| --- | --- |
| `155e3ff` | The native named-error comparison reported success after its rebuilt WASM changed. The host now verifies both files through a unique receipt before registering them. Both offline locked cases passed. The real five-case report was byte-identical. Changed original and rebuild bytes and a duplicate receipt each failed and preserved the report. |
| `d3c49b0` | The frozen application reproduced duplicate rendered identities, a duplicate SDK fetch, invalid continuation and CSV rows on both Chromium profiles. The relay retained contradictory 200 bodies for both page modes. The first candidate passed 92 compatibility cases and still reproduced a live parent substitution and a disjoint poll dropping Retry. The final shared decoder, loaded window and recovery control address those cases. |

The decoder admitted six captured 50-row pages and one empty terminal page.
These included the exact Records and archive heads with their actual
continuations and both explicit empty-head cursor spellings. All raw page
objects and original active cursors were preserved. A fractional close time
newer than the held tail also reproduced in the early model and now fails
continuation admission. Opaque cursors retain their exact transport spelling.

Separate focused Playwright runs on the final artifact passed all 24 new
cases across desktop and mobile Chromium and WebKit. A mobile Chromium
capture showed Show latest and the two retained rows while the same keyboard
Retry remained focused through the pending request. The table kept its
matching parent link, and the CSV contained only accepted rows and coverage.

Independent native replay also found that the ownership comparison can use
an unverified replacement rebuild while preserving its 15-invocation report.
The [task pool](TASKS.md) records the remaining native custody work.

Production build `l__vNxIug_LGP2dyjkCp4` matched the final source inventory with SHA-256
`670dd23fe33bbfffe667a87ac3d749834132c368483efe64edcde7e005d80ddd`. Build, lint, typecheck and the architecture gate passed.
The graph covered 712 modules and 4,048 local dependencies. The focused model
and relay suite passed 79 cases. The application suite passed 1,314 cases and
checked 78 corpus files and 14 Stellar examples. The production build verified
the shipped 5,984,002-byte worker engine. The workflow suite passed 111 cases
and token parity with the existing Portal SSR notice.

The final production browser matrix passed all 292 targeted Playwright
cases with outbound provider access denied. Each desktop and mobile
Chromium and WebKit profile passed 73 cases. The matrix included older-page
recovery, scoped and pinned CSV, parent evidence, raw operation decoding,
Overview defaults and visibility, Markets motion and the pool directory.
The native macOS browser launcher remained unavailable, so Playwright ran
in the local Linux image.

## Round 50 · Native SDK custody and order-book admission

The isolated worktree started at `6590ffa` with production build
`l__vNxIug_LGP2dyjkCp4`. Checks ran on 2026-11-29 with Node 24.22.2 and Rust 1.97.1
on macOS ARM64 and Playwright 1.64.1 in the local Linux image.

| Commit | Migration and evidence |
| --- | --- |
| `0a6a3cd` | The frozen native source accepted a substituted rebuild for ownership, production admin and address guards, with byte-identical reports. The old getter host also accepted a substituted rebuild. The shared input reader now verifies an exact selected pair before host execution. Authorization, named-error and getter runs keep those checked buffers across scenarios. |
| `08114d1` | All four frozen Playwright profiles reproduced a contradictory bid on an idle refresh. The prior relay replayed both contradicted and oversized books. The same decoder now checks the requested pair and limit, and matches each decimal to the exact ratio at Horizon precision or higher. The view retains the last valid book and retries the exact request. |

The locked offline native build passed all eight scoped executions, including
both real 567-scenario getter archives. The getter reports, all three
authorization reports and the named-error report were byte-identical to
baseline evidence. Substituted modules and a duplicate selected receipt
failed before report output. The synthetic wrong-key control preserved its
expected behavioral failure with its own staged fixture receipt.

Live read-only captures from Orion and Horizon returned 1,000 order-book
levels across the normal 50- and 200-level requests. All passed the new
decoder. Exact midpoint, spread and depth behavior remains tied to admitted
levels. The final 12 focused Playwright executions passed across desktop and
mobile Chromium and WebKit. Mobile captures showed the retained bid,
midpoint and depth after rejection and the corrected rounded price after
Retry. [Horizon price and level rules](https://github.com/stellar/stellar-horizon/blob/main/internal/db2/history/orderbook.go#L66-L141)

A separate native probe replaced the metadata test's rebuild with the original
and reproduced the same 105-case report. The [task pool](TASKS.md) records the
remaining input migration.

Production build `qVmUm1wjwgYg0Ii17cncI` matched the final source inventory with SHA-256
`9f03e1fa95e048abbbd451850a0912551852ea382639ad497bc3734792434efe`. Build, lint, typecheck, and the architecture gate passed.
The graph covered 712 modules and 4,049 local dependencies. The focused
market and relay suite passed 122 cases. The application suite passed 1,318
cases and checked 78 corpus files and 14 Stellar examples. The build verified
the shipped 5,984,002-byte engine. The workflow suite passed 111 cases and
checked token parity with the existing Portal SSR notice.

The broader Linux Playwright matrix ran 492 cases with outbound provider
access denied. The initial run passed 488. The other four were the same
Asset Overview navigation case in each profile. The container initially
omitted the environment base URL used in that test's origin assertion, so
three profiles counted same-origin requests as external. All four cases
passed on the exact release artifact when the test origin matched the
configured host. Every case in the matrix had a passing execution.

Desktop WebKit also intermittently left the navigator on Asset Overview
after clicking View all markets. It timed out in one of three desktop repeats
on the final build with the corrected origin and three of six desktop repeats
on the preceding frozen build. The corrected release run and all three
mobile repeats passed. A separate input trace on the prior build showed
pointer-down on the link, page movement and pointer-up on another element
with no route request in three of five attempts. The [task pool](TASKS.md)
records the pre-existing navigation issue. The native macOS browser launcher
remained unavailable.

## Round 51 · Asset startup and native metadata input custody

The isolated worktree started at `be40457` with frozen production build
`qVmUm1wjwgYg0Ii17cncI`. Checks ran on 2026-11-29 with Node 24.22.2 and Rust
1.97.1 on macOS ARM64 and Playwright 1.64.1 in the local Linux image.

| Commit | Migration and evidence |
| --- | --- |
| `99d21d0` | Native metadata now selects three exact programs through the common build receipt reader and verifies both WASM inputs before any scenario. It reuses those bytes through all 105 case pairs. The existing report retained its schema, short labels and SHA-256 `66911917a0920548f1f73aa6d95a4aea737bd0443d08f7e13eb4b1f4c0eff8bf`. |
| `e84a21a` | The Asset Overview trace showed the rendered board briefly replaced by the generic record skeleton. The resulting scroll change moved View all markets between pointer-down and pointer-up. The route now mounts the same asset view as its subroutes, removes its extra dispatcher fallback and keeps the route parameter boundary and legacy alias. |
| `708ba0c` | A broader check found that automatic Explore shortcut prefetch pulled the direct asset route into the desktop homepage startup download. The shared Explore tile now uses the established hover and focus intent link. The browser test detects any idle XLM request and retains the existing size and payment-plot checks. |

The locked offline native build and shared verifier regression passed. On
scratch copies, the previous host accepted a stale original, a substituted
rebuild, a prefix-only program directory and a duplicate receipt. The final
host rejected all four and kept the existing reports byte-identical. An
independent review matched the three pairs and saved source witnesses.

In the frozen app, each browser profile detected one generic record placeholder
in streamed Asset Overview with the real board and link present. The candidate
removed that placeholder. The issued-asset lookup tests held its response until
after pointer-down or keyboard focus and checked the same link through activation.
An independent review checked route keys, legacy aliases and all seven surviving
entity dispatcher callers.

The original cold desktop Chromium trace measured 664,992 encoded JavaScript
bytes before interaction. The intermediate `AaLfoRNI0Skd-dnHnAlzl` build reached
758,092 bytes because idle `/assets/XLM` prefetch loaded 11 additional chunks.
The final Chromium desktop and mobile traces measured 576,934 bytes each.
Both Chromium profiles and both WebKit profiles passed the existing budget and
keyboard checks with the new no-prefetch assertion. The shared intent link's
homepage and not-found callers were independently reviewed.

With motion enabled, desktop WebKit and mobile Chromium registered pointer-down,
pointer-up and click on the same market link before startup settled. Both entered
the market list. The same profiles opened the native asset with Enter after
keyboard focus triggered prefetch. The animation wrapper added a preceding Tab
stop on the final and frozen builds. The [task pool](TASKS.md) records it.

Final build `T3JMliCNuwIlBwa_VPaq3` matched the source inventory with SHA-256
`24cee52893cff55954df9aa071ccc12ac747e457fd99e16a70d6bed949da0535`. Build,
lint, typecheck and the architecture gate passed. The graph covered 712 modules
and 4,049 local dependencies. The application suite passed 1,318 checks and the
workflow suite passed 111. The build verified the 5,984,002-byte engine and the
workflow checked token parity with the existing Portal SSR notice.

The broader final Playwright run used a deny proxy for external services and
finished with 435 passed, seven failed and ten desktop skips for touch-only
cases. All 12 new Asset Overview cases and all four homepage budget cases
passed in the matrix. The original asset market navigation passed 12 further
desktop WebKit repetitions on the same final build. Four mobile account checks
failed on both builds due to their fixture omitting `last_modified_ledger`.
The ledger chart's Chromium mobile touch case also failed on both artifacts.
The saved-asset retry and compact terminal cases each failed once in the
parallel matrix. They passed six Chromium mobile and four WebKit mobile
focused reruns respectively on both the starting and final builds. The native
macOS browser launcher remained unavailable.

Separate scratch replays exposed two map and struct input paths that still
accepted substituted modules. An immutable transaction replay leased an
impossible ledger value and a separate Contract Overview replay retained a
foreign response through immediate retry. The [task pool](TASKS.md) records
these cases.

## Round 52 · Transaction ledger evidence and verified archive inputs

The isolated worktree started at `73241cf` with production build
`T3JMliCNuwIlBwa_VPaq3`. Checks ran on 2026-11-29 with Node 24.22.2 and Rust
1.97.1 on macOS ARM64 and Playwright 1.64.1 in the local Linux image.

| Commit | Migration and evidence |
| --- | --- |
| `7f60069` | Direct map and struct tests now preflight four named regression pairs and two full-digest production pairs with the shared native receipt reader. The lookup aliases keep their report names and reuse the checked lookup pair. |
| `96dbe95` | One model owns the positive uint32 ledger sequence. One TOID decoder provides the normalized transaction application ID and ledger. The immutable reader rejects an impossible or contradictory ledger before the relay can lease it or the client can display it. |
| `e4d0721` | The Explore tile's navigation anchor is its only Tab stop and handles visible focus, intent prefetch and motion-aware press feedback. Overview and the not-found board share the change. |

The previous native host accepted eight altered archive inputs. The fresh
locked offline host rejected all eight before rewriting prior reports.
The genuine archive produced six map and struct reports across 20 paired
scenarios and two production reports across 14 scenarios and 42 paired
method calls. All eight reports matched the earlier bytes. The shared
verifier regression passed. Independent review confirmed the six exact
pairs, aliases and report preservation. The producer receipts remain
required for archived replay.

Four model and relay tests reproduced the transaction failures before the
change. The relay returned 502 with no cache lease after the change and
read the corrected record on the next request, preserving its source
bytes. Twelve exact browser checks reproduced the issue on the starting
build and passed on the final build across desktop and mobile Chromium
and WebKit. They covered range and token conflicts, immediate retry and
recovery through the transaction preview's full record link.

The compatibility replay admitted 177 read-only Orion records, including
two direct 2015 archive reads at ledgers 3 and 7,841. The repository
fee-bump fixture and 55 inner-alias checks also passed. Missing and
opaque tokens, padded decimal route aliases, raw byte preservation and
the established search syntax retain their previous contracts.
The independent compatibility check also matched the prior behavior on 38
ledger inputs, 1,444 archive-range pairs and 384 transaction token inputs.
[Stellar XDR](https://github.com/stellar/stellar-xdr/blob/main/Stellar-ledger.x#L93-L102) · [Horizon ingestion](https://github.com/stellar/stellar-horizon/blob/main/internal/db2/history/transaction_batch_insert_builder.go#L170-L196)

The frozen Chromium mobile and WebKit desktop keyboard checks focused
the wrapper on the first Tab. The final check passed in all four browser
profiles, with visible focus, XLM prefetch on focus and Enter navigation.
In both desktop engines, pointer press reached 95% scale with motion
enabled and stayed at full size with reduced motion. Active color and
navigation worked in both preferences. Local branded Chrome could not
launch, so browser evidence came from the isolated Linux runner.

Production build `2qk0Zs61CzLHwY_rxN-Dq` matched its final source inventory,
SHA-256 `5f4b159cb88378208b35e0bcd4cfe737c1cf0ed075e6c90bf17380dd0244830b`.
Build, lint, typecheck and the architecture gate passed. The graph covered
713 modules and 4,062 local dependencies. The application suite passed
1,322 tests, including all 303 focused model and relay tests. The build
verified the existing 5,984,002-byte decompiler engine.
The workflow suite passed all 111 checks and confirmed token parity with
the existing Portal SSR notice. The 336-case Playwright matrix passed with
provider access denied. It covered detail admission, operation joins, account
statements and spam checks, claimable records, ranked and asset collections,
navigation and the existing Overview startup budget across the four profiles.

A separate scratch historical replay replaced the archived `touch` rebuild
with its original and reproduced 38 reports byte for byte. The [task pool](TASKS.md)
records the remaining shared archive migration.

## Round 53 · Historical replay, summary retry and ledger touch

The isolated worktree started at `57440bc` with production build
`2qk0Zs61CzLHwY_rxN-Dq`. Checks ran on 2026-11-29 with Node 24.22.2 and
Rust 1.97.1 on macOS ARM64 and Playwright 1.64.1 in the local Linux image.

| Commit | Migration and evidence |
| --- | --- |
| `2b3d832` | Historical replay holds one receipt snapshot per selected group and verifies each original and rebuild before executing the first case. The Maps and Numeric batches include the last decode-error case in their 24 admitted pairs. |
| `9a6c0f5` | One contract summary reader owns canonical address, optional row identity, recognized cursor and view evidence. The relay rejects foreign identity and leases only display-ready canonical records. Overview and preview decode within cache reads. Saved and preview retain the ID-only alias. Watch retains its narrower facts. |
| `1fb71cc` | The latest ledger chart clears hover on mouse departure and retains a touch-selected bar. The mobile tests now tap the named ledger bar and supply the required Account ledger fixture field. |

The fresh locked offline hosts reproduced the paths and bytes of all 153
healthy historical reports across five copied archives. The earliest mode
still generated none. The old host accepted substitutions for the persisted
`touch` and final production `registry` rebuilds, and the last decode case's
original and rebuild. The candidate rejected each at its digest check and
preserved all 39 existing reports, including bytes, inodes and timestamps.
Numeric and randomized explicit rebuild overrides still ran, including 1,024
randomized executions. Independent review checked all selected receipts, alias
and output compatibility, and the exact compiled source.

In a frozen full-stack browser run, two local requests received the foreign
body while the same-address Retry consumed only one upstream response. The final
production relay sent 502 for the foreign response and immediately fetched
the corrected summary from the same canonical source on Retry. A separate
frozen client test reproduced cached rejection on visibility refresh and
foreign facts in the inline preview. All 12 candidate contract cases passed.
The relay tests verified the ten-second lease for valid canonical records,
uncached legacy and view-invalid responses, byte preservation, and upstream
404 propagation. All six checked Orion records still admit, covering native
and issued asset contracts, live and archived WASM, and unknown archive state.

Trusted mobile Chromium inputs first selected ledger 65,361,551 and then
lost that readout after a compatibility mouseout. The actual release held
the selected readout through a second trusted tap in both mobile engines.
The focused ten-case input run also checked desktop mouse departure and the
mobile Account tooltip, 24px target and overflow behavior. Browser evidence
uses Linux Chromium and WebKit profiles. The selected readout was visually
reviewed in both mobile profiles.

Production build `i4wzP5zb9xNK7Y1SPmAy1` matched the final source inventory
SHA-256 `f4217a258c9693413e5fa928f0d6c4cc18cfcf8ff326b42acd51e550af8eeecc`.
Build, lint, typecheck and architecture checks passed. The graph covered
714 modules and 4,069 local dependencies. Application checks passed 1,327
tests, including all 214 focused contract and relay tests. The release build
checked the existing 5,984,002-byte browser engine.
The workflow suite passed 111 checks with the existing Portal SSR notice.
The production Playwright matrix passed 246 cases with provider access denied.
The ten desktop entries for the touch-only suite were skipped by its existing
mobile guard. Every mobile support case passed in both mobile engines. The
matrix also covered contract code, history, Saved, retry, Overview startup
budget and shell interaction.

The exact new host also exposed separate direct default Numeric and
Randomized case paths that still accept substituted archived rebuilds.
An isolated check confirmed all three intentional randomized override modes
still run without producer receipts. The [task pool](TASKS.md) records the
remaining default admission work.

## Round 54 · Default SDK inputs, saved logos and compact market selection

The isolated worktree started at `a2f25ee` with production build
`i4wzP5zb9xNK7Y1SPmAy1`. Checks ran on 2026-11-29 with Node 24.22.2 and
Rust 1.97.1 on macOS ARM64 and Playwright 1.64.1 in the local Linux image.

| Commit | Migration and evidence |
| --- | --- |
| `649475a` | Numeric and Randomized default cases verify their archived byte pairs or known original before execution. The five official SDK examples verify both modules against the selected producer receipt and checked-in fixture provenance. |
| `b303077` | Compact market controls follow stable pair identity and precede variable quote, venue and recovery content. The desktop pair, chart and order book retain their layout. |
| `1dc68bb` | The active saved directory supplies Watchlist logos from its admitted rows. The icon retains a prior verified image while the directory is pending and loads new images near the viewport. |
| `7f6402e` | The icon remembers its most recent admitted result across a change to saved membership. Both sources of logo evidence use the same asset-bound state. |

The old locked native host accepted an altered original or rebuild in all
eight default Numeric and Randomized input cases. The candidate rejected them
before writing any affected report and retained their bytes, inodes and
timestamps. The healthy Numeric comparison ran 60 production cases, four
boundary fixture groups and eight admin reports. Randomized replay ran 1,024
host executions. Its seed reports matched byte for byte and its summary
matched after normalizing scratch archive paths. The four explicit rebuild
and program modes still ran without receipts. The known original-only probe
ran without a rebuild or receipt and rejected a substituted original.

The five SDK examples reproduced all 16 healthy reports with the default,
alternate authorization and modern receipt roots. Retained receipts from
15 archives account for 75 original and rebuild pairs and legitimately omit
`inputSdk`. Eight negative archive tests rejected stale, missing, ambiguous
or contradictory evidence and kept their affected prior reports. Independent
reviews reconciled inputs and outputs and confirmed the checked Rust sources
matched the locked hosts.

Real Playwright pointer input reproduced the compact terminal failure in
Chromium and WebKit mobile when a released quote changed the button hit
target. The candidate kept the compact target fixed in a 320px viewport.
A separate Chromium touchscreen probe passed the same held-response case.
The visual and keyboard checks covered compact pressed and selected state,
desktop side-by-side layout and focus retention for the chart period control.

The saved asset baseline started a second exact issuer lookup from the
Watchlist logo after a 429. All four profiles failed the held-sibling test
against that baseline. A separate Chromium mobile run through the real
Watchlist overflow also reproduced the brief loss of a warm logo in the
first candidate. The final implementation keeps validated metadata with
the active saved directory, retains a known logo during the pending lookup
and keeps image loading tied to viewport proximity.
All 36 focused Playwright checks passed in three repetitions across both
engines and viewport profiles. The shortened test cooldown keeps the held
sibling within the transport timeout without changing the Retry assertions.

Chromium also reproduced a missing logo when a saved-membership update
restarted a directory that had supplied the icon. The same icon now remembers
its last accepted result for that identity, including an accepted empty logo.
All 68 focused asset route cases passed on the final build in the four
Chromium and WebKit profiles. A final three-repeat matrix passed 96 cases
covering Watchlist transitions, shared Retry, ordinary icon recovery and
the delayed-quote selector regression.

Production build `6bMFdtEZEvYxWg0666nvY` matched the final tracked source
inventory SHA-256
`142b798901c684e81e5c070c62baea13ba2683ddbe05e9a3d7462d252de8381f`.
Build, lint, typecheck and architecture passed. The build checked the existing
5,984,002-byte browser engine. Application tests passed 1,327 cases and the
graph covered 714 modules and 4,070 local dependencies. The workflow suite
passed 111 checks with the existing Portal SSR notice. Captured files,
receipts and test browser writes stayed in scratch directories.

The earlier production snapshot `-1NWU5KgsKDocm5ffGGBd` passed 369 browser
checks with ten existing desktop skips for touch-only tests. One WebKit
mobile case failed after resizing to a wide layout. All compact hide and
selection assertions in that case had passed. Holding the desktop media
notification then reproduced the tooltip failure on both the original and
final builds. The amount trigger received and retained focus while the CSS
panel was visible, and the tooltip stayed closed after its JavaScript
eligibility changed. Refocusing opened it. The [task pool](TASKS.md) records
that separate transition. Three of eight unmodified WebKit mobile tests also
failed at the same assertion on the frozen baseline.

The next native replay gap was reproduced on copied faithful evidence.
Swapping the Harvest rebuild, host-memory rebuild or reserved-export
rebuild with its original still passed ten tests and rewrote 25 reports.
The latter two variants reproduced the old report bytes. The [task
pool](TASKS.md) records this input gap. The standalone explicit AMM probe
retains its separate input contract and the documented SDK Yeet assessment
also ran from its existing receipt format.

Chromium reproduced a full-page All pools failure after the second scheduled
head response contained a null row. The local relay test reused that malformed
response on Retry. In a separate browser case, one pool with different paging
tokens appeared twice and doubled the trustline total from 18 to 36. The
[task pool](TASKS.md) records shared collection admission for that route.

## Round 55 · Pool page admission, retained focus and faithful replay

The isolated worktree started at `7f1dc00` with production build
`6bMFdtEZEvYxWg0666nvY`. Checks ran on 2026-11-29 with Node 24.22.2,
Rust 1.97.1 and Stellar CLI 27.0.0 on macOS ARM64. The browser runs used
Playwright 1.64.1 in the Linux test image.

| Commit | Migration and evidence |
| --- | --- |
| `6f86c6d` | The faithful producer stages its build receipt before Cargo and rechecks its receipt and nested fixture files before publication. The native reader executes the verified original and rebuild in each selected comparison. |
| `d7d809b` | A fresh trade amount focus can survive the CSS and JavaScript breakpoint transition. Blur cancels pending activation and hiding the panel retires its tooltip portal. |
| `44eb58c` | Expanded operation rows and detail share the source-field presence rule. Manage Data names and values keep exact literal rendering and copy, including address-shaped strings and explicit empty or null data. |
| `0a2ae89` | The browser and relay share pool page admission. Failed reads keep accepted rows and pagination, and head Retry transfers keyboard focus to the directory without scrolling. |

The real faithful command ran on clean copies of the same retained six
contracts with the locked offline toolchain. The baseline passed 58 host
tests and the candidate passed 59. All 25 behavior and resource reports,
all six sampled originals, sources and rebuilds, and all five records in
the generated fixture receipt matched. Independent inputs exercised split and staged
originals, partial SDK Yeet and AMM, and explicit rebuild overrides. Fourteen
prior admitted substitutions or receipt conflicts now fail before updating
the affected reports. The producer workflow checks also reject post-Cargo
changes to staged fixture files or receipts and retain earlier publication.

The frozen app reproduced a full-page error after an idle null pool row,
rendered a foreign asset on a scoped continuation and staged an invalid
head as Latest for a paged window. Each new regression failed on both
Chromium profiles. The first candidate passed the 40-case pool matrix
across all four profiles. A further keyboard probe reproduced focus dropping
to the body after successful Retry and established a stable directory focus
target. In the final Chromium desktop and mobile probes, native Shift+Tab
reached Retry and Enter produced one read while the accepted row and scroll
position stayed in place. The focused directory remained mounted through
recovery, with no page errors.

The shared pool reader and the actual relay independently replayed 500
rows from six Orion responses. These included both directory page sizes and
native, issued and unfiltered requests. Real filtered head self links
reported an empty cursor. Exact provider bytes stayed intact through the
relay. A substituted continuation row was rejected in all three scopes,
and immediate Retry admitted the healthy response. On local Node, 500
warm samples per page gave median decode times of 0.035 and 0.038 ms for
the 100-row directory pages and 0.341 ms for the stricter 50-row Markets
page. These timings exclude network and rendering.

The held-breakpoint tooltip regression failed after real fresh focus on
both previous mobile engines. The corrected production run passed eight
tracked cases across the four profiles and eight repeated WebKit mobile
cases. Visual and blur probes confirmed exact focus retention, cancellation
after blur and portal retirement when narrowing.

The frozen operation views turned a valid 56-byte key and a 42-byte base64
value into account links. The candidate passed 32 tracked operation JSON
and operation-kind cases and two mobile keyboard and visual probes. The
revised fixture has one valid transaction parent and exact operation
positions. Eight further Chromium and WebKit checks passed with it.
Playwright verified the full copied string, visible keyboard focus,
24px targets and exact empty JSON on mobile.

Production build `gsWQ2SkRJAwJeHLZRR6XV` passed 334 broad browser checks
with ten existing desktop skips for touch-only journeys. The final source
changed only the pool directory Retry focus since that build. Production
build `4LBSo4L-vygY7kFVTX7Cz` matched source inventory SHA-256
`add1a820a4182d56bc77939a14c51186116ab1aefb79e5fe36c1070373bcb72e`.
Build, lint, typecheck and all 1,332 application tests passed. The
architecture graph covered 715 modules and 4,079 local dependencies.
The final Playwright build passed all 80 focused cases across Chromium and
WebKit desktop and mobile. The 115 workflow tests and token parity passed
with the existing Portal SSR notice. The production build checked the
existing 5,984,002-byte browser engine. The installed
macOS Chrome executable ended at launch with SIGABRT during the baseline
probe. The Chromium and WebKit assertions ran in the Linux test image.

The next audit item is global Transaction History. Chromium displayed and
exported ledger 65,737,174 after changing only the ledger number in an
otherwise valid Orion record. Its recognized cursor names ledger 65,737,175.
The local relay leased the rejected evidence through a second read.
Transaction detail rejected it. The [task pool](TASKS.md) records the
shared collection boundary and retained opaque cursor behavior.

## Round 56 · Transaction identity, decoded operation evidence and core WASM

The isolated worktree started at `898d6c8` with production build
`4LBSo4L-vygY7kFVTX7Cz`. Checks ran on 2026-11-29 with Node 24.22.2,
Rust 1.97.1 and Playwright 1.64.1.

| Commit | Migration and evidence |
| --- | --- |
| `745aa59` | The V8 core verifier checks both buffers against the same receipt that the fixture builder stages before verification. |
| `0f5e3c2` | Blank searches keep Overview selected in both record workspaces. Nonempty and explicit Records links retain their selection. |
| `9f97587` | Decoded ScString text renders distinctly from raw undecodable UTF-8 bytes. |
| `aac142f` | The derived muxed destination follows the reconciled outcome and Raw JSON keeps the recorded changes. |
| `fb989bb` | Transaction collection pages share one admission rule, and the pager reconciles simultaneously delivered head and continuation responses. |
| `53e6e26` | Transaction Records browser tests wait for the streamed UI to render before pausing time. |

The prior global relay leased a page whose recorded ledger disagreed with
its recognized cursor and a page with an out-of-range ledger. The browser
also admitted an opaque-cursor replay, replaced a focused account when its
known cursor changed hash, and accepted a bad refresh after older pages
had loaded. The shared transaction decoder now admits exact global and
ledger requests. The browser cross-checks the accepted window before
replacing rows, preserves legacy opaque cursors, and keeps previously
admitted records and focus through recovery.
A separate gated continuation was requested before a compatible live refresh
committed a newer transaction. Both Chromium profiles reproduced the old
pager skipping the repeated hash and admitting part of the contradictory
page. An intermediate commit-time check passed 72 browser cases but still
admitted part of the contradictory page in six simultaneous-release probes.
The shared pager stages the returned page and validates it during window
assembly after the current head is reconciled. A refreshed short head that
grew beyond all known rows also kept its old cursor and rejected even valid
continuations on every Retry. Both Chromium profiles reproduced the stale
cursor. The pager adopts the refreshed boundary when it cannot prove the
older continuation still starts at the tail.

Four real Orion reads returned 350 page records across the global head,
global continuation, ledger head and full ledger fee-query page. The
shared decoder admitted every row with its original fields and coverage.
The global continuation agreed with the admitted head. The in-memory relay
replay preserved the exact wire responses, leased the admitted global head,
and respected the continuation policy and existing large-body cache limit.
A separate saved replay retained 75 account response rows, including 27
fee bumps, with its links adapted to the canonical global request.

The frozen browser selected Records for a blank query on Ledgers and
Claimable Balances in both Chromium profiles. The shared selector now
requires nonempty search content for an implicit Records view.
Explicit Records remains usable and nonempty legacy filters still work.
All eight targeted Chromium and WebKit startup cases passed.

The frozen operation UI rendered valid empty ScString text as a blank
cell, and the SDK projection gave literal `0xff` and undecodable byte
`ff` the same representation. The updated decode model and renderer
retain valid empty, whitespace and hexadecimal-looking text as quoted
literals and label the undecodable bytes separately. A settled opposing
parent outcome also reproduced a derived muxed destination that now
follows the reconciled outcome. Raw source stays inspectable.
All 22 targeted Playwright cases passed on the first integrated build,
including two mobile visual checks. The 36 focused operation context and
evidence unit tests passed.

The exact old V8 command accepted substituted original and rebuilt WASM,
duplicate or missing receipt rows, and a missing receipt. The new command
rejected all five and kept the saved report bytes, inode and modification
time. Genuine default and explicit-directory controls retained all 33,118
comparisons and 439 matching traps. A real locked offline rebuild matched
all 15 digests across five fixture rows. The real full faithful runner
also passed all 59 native host tests, matched all 25 host reports byte for
byte and reproduced the V8 report except for its check time.

The idle Markets audit exercised `localhost:3001` and the isolated
production build in four Chromium and WebKit profiles with motion enabled.
Nine held polling intervals included two server failures and recovery.
All 50 loaded rows, sampled geometry, DOM identity and the document stayed
stable. A separate Chromium probe used the actual served SharedWorker with
seven ledger notifications, a stream disconnect and reconnect, and 713
sampled animation frames. It kept the same browser document and geometry.
The installed macOS Chrome and headless Chromium exited before opening a
page. Native Chrome compositing in the user's profile remains unverified.

The first integrated build `ynUpuNXGXsdNuA1rD92kU` passed 310 broad browser
checks with six configured mobile account-statement skips. Intermediate
build `N6WZJs2UWHrrMt9nMaIH8` passed the 72-case focused suite. It still
reproduced the two timing cases above. The final source changes affect
only the shared pager and its pure page assembly module.
The final production build `JS6VO4VAZCM11tajANCxB` matches source inventory
SHA-256 `0ddcd9c1f97f7d04eade4274f233e449ad9124ca12c37e26203beee8ccdd209c`.
Build, lint and typecheck passed. All 1,342 application tests and 115
workflow checks passed. The graph covered 716 modules and 4,087 local
dependencies. The build verified the 5,984,002-byte WASM engine. The
token check reported its existing Portal SSR notice.

The final build passed 80 focused browser cases across desktop and mobile
Chromium and WebKit, including simultaneous delivery and a widened short
head. It also passed 36 route checks. A separate Chromium run exposed a
startup test that could freeze the page clock before hydration. After the
clock pause moved behind the initial UI assertion, the affected case passed
five times in each browser and viewport profile. The follow-up outage run
also passed all 180 selected Chromium cases and all 12 WebKit transaction
snapshot cases.

The next audit item is the shared global Ledger collection. A controlled
relay response at both supported parameter orders cached ledger
4,294,967,296 and the History CSV exported it. Detail rejected the same
record. A null row reached both directory selectors and threw. The generic
pager also accepted the cursor from a foreign collection link. The [task
pool](TASKS.md) records these localized admission defects.

## Round 57 · Ledger collection admission

The isolated checkout started from `7fc86e6`. A controlled relay test
reproduced the lease of an out-of-range ledger, a null row and a foreign
continuation. The 50-row cursor request also reused a response before the
browser could check the loaded window. Four relay regressions failed on the
baseline. The 1-, 60- and 200-row lease characterization passed.

Records and History now share one request path and reader with the relay.
The immutable detail reader and collection share close and count evidence.
Rows can omit the base reserve, and the collection protects exact sum inputs
and overlapping close times. Ledger sequence orders and identifies the
window. The original token remains the cursor, including when one page mixes
the simple decimal and shifted encodings. A cursor bookmark may be opaque.
Rejected refreshes keep rows and focus, and rejected continuations keep the
accepted CSV bytes and retry the held request.

A read-only check through the existing local Orion relay admitted 50 rows
from the current head, 50 from its continuation, 50 from an explicit blank
cursor head, and 48 historical rows from ledger 50 through ledger 3. The
historical response was terminal with no next link. The tool preserved the
source's absence of earlier rows without inferring completeness.

On 2026-11-29, Node 24.22.2 passed lint, route type generation and TypeScript,
and all 1,352 application tests. The isolated Linux index passed all 114
workflow checks and token parity, with the existing Portal SSR notice.
The Linux arm64 production build
`HNqfZtMi-KuH_Bcuf9ejq` checked the shipped 5,984,002-byte engine. All 104
selected Playwright 1.64.1 Chromium cases passed with outbound provider reads
denied in desktop and mobile profiles. The import graph passed all source
ownership checks and recorded 718 modules, 4,098 local dependencies, and no
runtime or type cycles.

## Round 58 · Retained SDK assessment artifact custody

The baseline accepted a successful compiler exit with no new optimized
module and reused an old rebuild. A controlled compiler also changed
generated source while the assessment still published a successful row.
Additional regressions reproduced unowned staged files replacing sibling
evidence, contradictory completeness in the lifter's report, and an
assessment retirement deleting a rebuild owned by a co-located faithful
receipt.

The assessment now stages each sample, verifies current output and
declares the exact generated paths it can publish. The shared publisher
keeps the previous receipt on a failed rerun. Under the faithful publisher's
lock, it skips identical shared writes and leaves shared files available
through assessment retirement. Conflicting writes fail before publication.
The existing native reader still accepts complete and partial rows.

On 2026-11-29, all 80 native-lifter tests and targeted lint passed under
Node 24.22.2. Repeated offline builds with Stellar CLI 27.0.0 and Rust
1.97.1 produced six matching receipt rows and the same 31 output paths.
One sample compiled, three compiled partially, and two remained unsupported.
All six original digests and the four generated source and WASM sets
matched their receipts.

## Round 59 · Outage harness connection teardown

Two Linux runs stopped when a denied CONNECT socket emitted an unhandled
`ECONNRESET`. Independent review reproduced the disconnect after Node
handed the socket from its HTTP parser to the listener. The proxy now closes
the individual socket on error. The forced reset left denial counts and
teardown intact, and an ordinary CONNECT retained its exact 503 reply.
The production browser run completed all 154 selected desktop and mobile
cases with the harness enabled, including real relay and worker denial.

## Round 60 · Claimable balance collection admission

Injected relay responses reproduced cached null rows, a foreign account
claimant and a foreign issuer behind the same asset code. A pinned cursor
page was also reusable without a loaded-window check. Four regressions
failed on the baseline, and the legacy-scope characterization passed.

Records and Account Claims now share the sample's request and page
evidence. The same decoder checks the active collection, filters and
continuation links at relay and browser boundaries. Browsing preserves raw
conditions and optional source facts. Overview requires observed sponsor,
time and valid predicates for its summaries and retains the 600-row cap.
The old query fragment and Account Claims row type were removed.

A read-only check through the existing Orion relay admitted 200 Overview
rows, 100 unfiltered Records rows, 100 exact asset rows and 12 rows for an
observed claimant. A measured 100-row continuation also agreed with the
retained Records head. These reads establish representative wire
compatibility for the observed pages.

On 2026-11-29, Node 24.22.2 passed lint, typecheck, all 1,363 application
tests and 136 workflow checks. The production build
`RbDNRDkuGy0gF1_Pgpsl5` served the 154 passing Playwright Chromium outage
cases on desktop and mobile. The Account Claims test now installs its
account detail fixture before verifying the foreign-row rejection and
exact bookmark retry. The source gate covered 720 modules and 4,113 local
dependencies with no runtime or type cycles.

## Round 61 · Issued asset collection admission

The baseline leased foreign codes and issuers in Search and Account Issued.
It also leased contradictory directory rows and the Established reviewed
fallback used crowded limit-one replies. Five relay regressions and eight
desktop/mobile browser regressions failed on the baseline. The browser
failures included the missing Back to latest control in Account Claims.

Search, Account Issued and All Assets now use one request and page decoder.
It binds row identity and active links to exact filters, checks the retained
window on continuation and keeps sparse statistics unavailable. Directory
sort and free-text matching remain provider-owned. Established reuses the
exact lookup with its existing cache lifetime. Account Issued, Offers and
Claims use the existing Back to latest footer for a held window.

Representative read-only Orion responses passed admission for both directory
sorts, exact and free-text searches, issuer filters and continuations. The
checks included a distinct empty result for a lowercase exact code. The
production Chromium outage checks use controlled fixtures and fenced
outbound connections.

On 2026-11-29, Node 24.22.2 passed lint, typecheck, 1,376 application tests,
135 workflow tests and the generated-token check. Production build
`6ZHGjdebprWViW7l2wveg` passed all 272 selected desktop and mobile cases.
Independent review confirmed the existing lease duration and exact lookup
behavior. The source graph had 722 modules and 4,129 local dependencies
with no runtime or type cycles.

## Round 62 · Provider JSON text integrity

Four regressions failed on the baseline. Orion retained malformed text and
read an invalid rate-limit body to completion. Directory admitted malformed
labels whose raw bytes matched the digest and replaced a good snapshot with
a corrupt publication. A truncated terminal sequence was already rejected
and remains covered.

Both relay admission boundaries now require valid UTF-8. Orion reports an
invalid payload, cancels immediately and can retry an invalid success. A
429 still starts the shared cooldown from its headers. Directory retains
the last verified snapshot through a malformed refresh. Byte-split Unicode,
literal replacement characters, whitespace and large JSON integers remain
covered, including byte-exact healthy Orion replay.

On 2026-11-29, Node 24.22.2 passed lint, typecheck, 1,381 application tests,
136 workflow tests and the generated-token check. Production build
`UoqNP5eHqXaHec-r9Rb0l` passed both Chromium outage profiles. Independent
review also probed malformed pending streams,
end-of-stream errors and leading and embedded BOM handling.

## Round 63 · Persistent directory column preferences

Baseline Chromium reproduced lost saved choices on compact edits and when
a stored write preceded its notification in the active table. A separate
baseline check found no Reset action when all optional columns were visible
because of stored choices.

Asset Markets and Contract Directory now update through one writer. It
applies changed optional keys to the latest storage value and leaves
unrelated overrides available across viewport changes. Reset clears those
overrides and remains available with every column visible. The persisted
keys, values and viewport defaults remain compatible.

On 2026-11-29, Linux ARM64 Node 24.22.2 passed lint, typecheck, 1,385
application tests, 135 workflow tests and the generated-token check.
Production build `1oOYlY4MeVUAOemoXaiby` passed 12 Chromium outage cases
and all 20 selected Chromium and WebKit desktop and mobile cases.
Keyboard selection and visual checks covered the two menus. Independent
review confirmed that only the two persistent tables opt into the new
Reset condition. The source graph has 723 modules and 4,132 local
dependencies with no runtime or type cycles.

## Round 64 · Retained Top Contracts build evidence

A later compiler replaced retained source and WASM after their lane had
succeeded. The baseline final receipt still counted all 100 represented
instruction roundtrips. Four tests failed on changed source or missing or
changed WASM. Replacing an original with a directory also left the receipt
without a final summary.

The runner now verifies the retained source and both artifact copies for
each admitted lane after all subprocesses. Unreadable or changed bytes
fail the relevant evidence check. Independent lanes and the worker's
complete or partial recovery observations retain their own result.

On 2026-11-29, Node 24.22.2 passed all 12 producer tests, scoped lint,
typecheck and 1,390 application tests. A separate workflow run on the
producer overlay passed 136 tests and the generated-token check. An
offline archive-derived run on Rust 1.97.1 and Stellar CLI 27.0.0 rebuilt
two unchanged production WASMs in both lanes and matched the source and
both retained WASM digests for all four builds. The fixture uses a
synthetic ranking over those two programs. Independent review verified
the existing consumers reject failed lane evidence.

## Round 65 · Market Terminal observation provenance

A two-venue fixture put Soroswap first and Stellar DEX second. On the
baseline, both Chromium profiles showed the Stellar DEX price and time
in the headline, while Market details linked the Soroswap ledger and
showed its earlier observation time. The first-row fallback without
Stellar DEX passed on the baseline.

The terminal now supplies the selected observation and one ordered venue
list to its headline and details. The details keeps the page coverage and
activity window alongside the selected row's time and ledger.

On 2026-11-29, Node 24.22.2 passed lint, typecheck and 1,390 application
tests on the cumulative candidate. Production build `TnnZ6vI8k5P0dNFdwXMvc`
from the market overlay passed all 10 selected Chromium outage cases on
desktop and mobile. Independent review confirmed exact pair admission,
the first-row fallback, stable venue order and page coverage.

## Round 66 · Shared Retry-After admission

The baseline accepted malformed numeric values as delays. A supplied
exponent left an unrelated Orion route rate-limited one day later in a
controlled clock. Four regressions failed, including UTC handling for a
legacy date and the rolling year for a two-digit date.

The shared parser now admits decimal seconds and UTC HTTP-date evidence,
checks calendar fields and falls back in five seconds when the input is
invalid or its deadline is unrepresentable. Existing long deadlines,
timer slices and the relay and browser recovery boundaries stay covered.

On 2026-11-29, Node 24.22.2 passed lint, typecheck, 1,394 application
tests, 136 workflow tests and the generated-token check. All 116 focused
retry and transport tests passed in the America/Los_Angeles timezone.
Production build `NCCcOfMgoY4d-VPrNONPa` passed 14 Chromium outage cases
on desktop and mobile, including long statement retry and cancellation.
Independent review checked exact numeric and calendar behavior.

## Round 67 · Transaction valuation operation evidence

The frozen baseline showed a foreign transfer in Detail and scoped row
valuation on both Chromium profiles. The operation echoed the requested
transaction hash and supplied a contradictory application position. The
Detail Operations section had already rejected the same response. Review
also reproduced how loose scoped fields could supply embedded operations
or a foreign inner hash.

Detail valuation now reuses its Operations state, including Retry and
incomplete coverage. Records reuses admitted joined operations and known
amounts. The scoped tooltip uses the shared exact read on demand with
the current parent witness. A source amount, operation list or alias on
an unjoined wire row cannot substitute for that read.

On 2026-11-29, Node 24.22.2 passed lint, typecheck, 1,394 application
tests, 136 workflow tests and the generated-token check on the cumulative
candidate. Production build `meh9XTURtpzbEAlLyXufT`
passed 74 selected Chromium cases and then both focused cases with the
extended alias fixture. Its outer hash was corrected before checking the
unproved inner alias. Independent review validated witness changes,
partial known transfers, fees and zero extra reads for joined records.
The graph had 724 modules and 4,139 local dependencies with no runtime
or type cycles.

## Round 68 · Directory label verification

The baseline treated prototype property names as verified when admitted
Directory rows reported those values. Three regression cases reproduced
incorrect trust and non-text display labels. An ordinary unfamiliar value
already used the expected fallback and remains covered.

One exact-key verification registry now owns label, basis and trust.
Directory table and identity card use the same description. Existing
search ordering, counts, source filters and warning labels keep their
separate roles. Browser account fixtures now reuse the admitted shared
record so the label tests reach their original assertions.

On 2026-11-29, Node 24.22.2 passed 39 focused tests, lint, typecheck
and 1,398 application tests on the Directory overlay. Cumulative build
`qsGjA2uUpx3NyrJr_aCN_` passed all 24 selected Directory journeys on
Chromium desktop and mobile. Independent review confirmed that the
verification consumers use the same exact trust decision.

## Round 69 · Transaction History ledger scope

On the baseline, both Chromium profiles sent a scoped transaction request
for ledger 4,294,967,296 before the page rejected it. Its breadcrumb had
already accepted that value while Search and collection admission rejected
it. The shared query parser now controls the view, breadcrumb and Search.

Tests cover the ordinary and maximum sequences, overflow and padded
queries. Supported padded direct paths and the shifted paging-token
interpretation retain their existing contracts.

On 2026-11-29, Node 24.22.2 passed lint, typecheck, 46 focused tests,
1,399 application tests, 136 workflow tests and the generated-token check.
Cumulative production
build `qsGjA2uUpx3NyrJr_aCN_` passed 38 selected Chromium journeys,
including all 14 transaction collection cases on desktop and mobile.
The architecture gate reported 724 modules and 4,141 local dependencies
with no runtime or type cycles.

## Round 70 · Entity header fixture admission

The cumulative browser run found that entity header tests overrode the
shared Account fixture with a record missing its last modified ledger.
The admitted reader returned its unavailable state before the layout and
identity assertions could execute.

The tests now reuse the checked Account fixture and its IDs. Assertions
still cover all four kinds of headers, the label marks and their help,
and responsive identifier text. The same production build
`qsGjA2uUpx3NyrJr_aCN_` passed all 12 corrected Chromium desktop and
mobile cases. Scoped lint and diff validation also passed.

## Round 71 · Soroban operation recovery fixture

The cumulative matrix exposed an old assertion expecting a foreign
application position to render under Operations. A frozen pre-valuation
decoder admitted the matching offset and rejected the foreign position
with the same consistency error shown by the cumulative build.

The browser regression keeps the three metadata labels and verifies they
stay unlinked while Operations rejects the foreign row. It then retries
the exact request and checks all three links against the admitted row.
All four selected desktop and mobile Chromium checks passed on both the
earlier build and cumulative build `qsGjA2uUpx3NyrJr_aCN_`. Scoped lint
and whitespace checks passed.

## Cumulative verification · 2026-11-29

The committed application, worker, dependency and Rust sources match the
tested production snapshot `qsGjA2uUpx3NyrJr_aCN_`. Node 24.22.2 passed
lint, typecheck, 1,399 application tests, 136 workflow tests and the
generated-token check. The locked offline Rust 1.97.1 suites passed 172
auditor tests and 144 lifter tests. The build verified the pinned WASM.

The Chromium provider-outage matrix discovered 1,244 desktop and mobile
cases. It passed 1,218 and reported 12 configured profile skips. All 14
failed cases passed on the same build after the two test-only corrections
in Rounds 70 and 71. The case names and profiles match between the initial
run and the reruns, for 1,232 distinct passing cases. The persistent
column preference round also passed 20 dedicated Chromium and WebKit
desktop and mobile journeys.

A separate cold live Directory read from the Linux environment returned
1,723 addresses and 93 assets, with both collection digests verified and
a current snapshot. Round 61 records the representative read-only Orion
checks separately from the fenced browser tests.

The [architecture map](MAP.md) records 724 source modules, 4,141 local
dependencies and no runtime or type cycles. The CI gates cover the
documented import and route restrictions, exact protocol evidence,
generated assets, locked native tests and application behavior. The
independent closure audit found no further reproducible local priority
items within the verified scope. The [task pool](TASKS.md) records four
provider dependencies and two decisions on saved Watch data and runtime
compatibility.

## Resumed governance · 2026-11-30

The isolated `codex/architecture-governance` checkout starts from
`dc5108a`. The current Main checkout includes later Preview migrations,
the requirements handoff and account valuation changes. Its unstaged and
untracked inputs were captured in alternate-index tree
`4874ba79c6d0554c245a67b985caa70513a9bd2f` without changing its index.
It matches the existing local server's source tree. Its import and route
checks passed with 737 source modules and 4,244 local dependencies. The
full resolved graph was generated for that exact input.

The new worktree takes independent batches from the committed checkpoint.
Changes that require the pending Preview or valuation sources are tracked
against the Main working snapshot. The production app and its working
checkout retain their existing state while the new batches are verified.

## Round 72 · Retained browser engine custody

Commit `dfd2391` makes the existing release gate verify the exact retained
engine set and every full SHA-256. A scratch archive previously passed after
the prior active engine was removed. Older browser bundles still fetch
that hash-addressed URL.

The publisher records the outgoing active engine under the same lock and
restores the inventory on publication failure. All 31 existing public
engines and the active manifest retained their bytes. Sixteen focused
artifact tests passed. The independent Node 24.22.2 candidate passed lint,
typecheck, 1,402 application tests, 135 workflow tests, token generation
validation and production build. Build `Xfa2vsAIBXXO7riBznxK4` served the
same current and previous engine digests. A pinned ARM64 rebuild preserved
the active engine and the retained inventory. It separately exposed
platform-dependent notice line endings, now queued in the task pool.

## Rounds 73–77 · Pause, release serialization and shared presentation

| Commit | Migration and enforcement | Verification |
| --- | --- | --- |
| `a59bff5` | The settled Watchlist halt owns all reads from the current digest queue. Cross-tab additions stay pending until Resume. | The baseline sent extra requests while paused. Sixteen production Chromium and WebKit desktop and mobile checks passed on `Pnk51XmFUIUqM6iEdyxGC`. Independent review ran 73 focused Watch, rate-limit and storage tests. |
| `3713e05` | The publisher serializes third-party notices with LF before hashing and writing. The existing gate still checks exact published bytes. | A fresh pinned ARM64 build matched all 38 published files and the original notice and manifest Git blobs. A mixed-line-ending fixture failed before the change. Seventeen focused tests, 136 workflow tests and token validation passed. |
| `cba55db` | Account Activity and Value use one UTC tick and label policy. Both inline copies were removed. | Original outputs matched at each threshold. Eight focused tests include a non-UTC host, sparse and empty series, and 30/90/730-day transitions. |
| `7a57c9f` | The strict browser fixture responds to the later Pool Overview's exact bounded statistics request. The deny fence still rejects unsupported requests. | The same deployed Main build reproduced the missing fixture on both profiles. Eight cases passed with the corrected fixture, six passed on the older production build, and an independent probe rejected 14 invalid requests. |
| `1e147a9` | Live success reuses the shared half gauge and the ledger window's existing total. | Identical desktop and mobile checks passed on the original and production candidate. The checks cover 99.0%, the fill fraction, the observed counts and the keyboard link. |

Presentation build `3hy-Y0hCts6Lkrqx2wP5S` passed lint, typecheck,
1,407 application tests and 135 workflow tests. Seventy-eight scoped
Chromium cases passed with two configured skips. The two gauge cases
also passed on the same artifact once their locator matched the displayed
NumberFlow accessibility text. No production source changed for that rerun.

## Round 78 · Prior engine paths in review

Commit `f56341d` detects removal or rename of a published engine through
the existing status-aware PR check. A scratch Git archive reproduced
the gap when both an engine and its inventory entry were removed. The
review gate and archive build retain separate responsibilities.

Deletion and both rename scenarios reproduced before the check. New
engine files and supported path-only manual reports still work. The
independent adapter review, all 138 workflow tests, generated-token check,
lint and pristine archive build check passed.

## Round 79 · Operation parent evidence and recovery

Commit `b3a68d2` shares the parent reader for expanded rows and Operation
detail. A same-hash foreign application position previously displayed
a fee and its ledger in the row. Both Chrome profiles reproduced it.
Independent testing also reproduced a corrected upstream record hidden
behind the ordinary five-minute immutable lease.

The relay recognizes the narrow parent-read selector and removes it
before contacting Orion. It shares concurrent parent reads and leaves
their contextual admission to the operation reader. Normal transaction
reads keep their existing lease. A controlled relay clock verified
immediate corrected Retry, exact upstream path, malformed-scope
rejection, and retained ordinary cache. Legacy aliases and independently
admitted fee and ledger facts remain available. Focused verification
passed 111 unit tests, 11 architecture checks, lint and typecheck.

The frozen production build passed 98 of 100 scoped Chromium cases on
the first run. The two remaining cases passed on the same build after the
test fixture was corrected to distinguish the ordinary hover request
from the scoped full Operation request.

For combined testing, all eight independent commits were composed with
the exact Main working snapshot. A single file, `src/lib/orion-relay.ts`,
needed a textual merge. The temporary verification tree
`7c03a36a2733989dedb922ff986fd13ec0f154aa` retains both the pending Network
decoders and the scoped parent policy. Neither actual checkout received
this merge.

The combined production build `hQ04QEQfQ3bX6IQBpu50D` passed lint, typecheck,
1,463 application tests, 138 workflow tests and generated-token validation.
All 134 selected Chromium cases passed on both viewport profiles. That
tree contained 739 source modules and 4,251 resolved local dependencies,
with no architecture gate violations.

## Round 80 · Network settings fixture follows evidence

Commit `86774f6` reads the exact active `R-NET-5` row in the preview
catalogue. A retired requirement mentioned only in prose has no effect.
The browser proof waits for hydration, verifies no settings requests
while Preview is active, and checks the one queryless GET and explicit
unavailability in the live state. All 38 Chromium cases passed on both
the Preview production build `2fTe6r5tKd4-6AAWrSJJo` and the later live
build `sxQ7Fc274iTb60kx_9gnV`. Independent review and lint passed.

## Round 81 · Record identity for crawlers and aliases

Commit `422825a` gives crawler metadata and share cards the same checked
record path. Malformed ledger, account and transaction routes reproduced
the indexable titles on the old build. Pool and claimable details reuse
the normalized lookup for supported hex and StrKey spellings. The
original URL and query stay visible. Malformed aliases use the local
404 before opening a record reader.

Linux ARM64 Node 24.22.2 production build `zIxR-0bPSvmFDMPtS3QGK` passed
20 selected Chromium cases across desktop and mobile. The 12 new alias
cases failed on the baseline. Forty focused units, typecheck, scoped
lint, architecture checks and independent review passed. The same tests
cover demand for exact backend IDs and zero malformed-ID requests.

## Private integration baseline · 2026-11-30

The local account release is built from tree
`016155bf12f551a0490355e841bacd2f09f3bf40`, build `sxQ7Fc274iTb60kx_9gnV`.
The exact tree was imported as baseline `b1afaf7` into a separate private
Git repository at `/private/tmp/stellarchain-governance-integration.C0ZjeK`.
The governance branch holds changes that can be reviewed independently.
The private worktree can verify the already-mounted pending features
against their exact source. The Main checkout and local server kept
their original state throughout this governance work.

Private commit `b0692d5` keeps a simulation cooldown in the simulation
form. The actual four-slot relay returned 429 on a fifth simulation while
a separate Orion GET returned 200. Six desktop and mobile browser cases
reproduced the global notice. The candidate built and passed all 58
contract and notice journeys, 101 focused transport tests, scoped lint
and independent review. No live upstream mutations were performed.

## Round 82 · Close-value attribution follows the embedded ledger

Commit `5cf2c1c` retires extraction of a signer from an unchecked header
prefix. Ledger detail uses the same record projection as Validators and
Network. The parser reads the exact sequence after the bounded signature
and two ledger hashes, validates opaque padding and requires a primitive
base64 string.

Both Chromium profiles reproduced the wrong attribution with a genuine
neighboring header. On build `hqfGM7RDjj-gTUvc2r6PX`, all 66 Validator and
Network cases passed. Twenty-nine focused units, 137 workflow tests,
token validation and an independent SDK comparison passed. The comparison
accepted all 200 matching headers and rejected each adjacent substitution.

## Round 83 · Classic path evidence has one authority

Commit `cda129e` reconciles exact reported amounts and applicable limits
once for Operation descriptions, transaction evidence, payment Records,
account Flow, statements and dust checks. A contradictory leg is withheld
independently. The two direct Operation regressions verify how admitted
parent outcomes inform path amounts while preserving actual wire records.

The initial independent review reproduced four additional consumer gaps.
The expanded change passed 144 focused tests, typecheck, scoped lint and
independent checks. Production build `AQGCraBwey5lZ8Iz8TMmQ` passed
21 scoped Chromium cases with one configured profile skip. The exact
product valuation adoption in private commit `52800fc` passed all 14
valuation tests against the composed release.

## Round 84 · Asset holder scope before caching

Commit `52852a2` gives the classic Asset holders view and relay one
request and page reader. It checks the issuer, bounded descending query,
supplied self and active next links before advancing. A mismatched
continuation leaves the visible rows and exact cursor available for
Retry. Rejected heads and contextual continuations can be requested
again without replaying a relay lease.

The baseline admitted a foreign cursor and served a foreign body on
immediate Retry. An independent live probe verified two genuine Orion
pages with 50 records each and next links bound to the reported tails.
The portable production candidate passed lint, typecheck, 1,418
application tests, 137 workflow tests and 16 Chromium outage cases.
The same artifact, `-tVGmHR_HLIqQ69GqL2dz`, passed 28 further Chromium
and WebKit desktop and mobile journeys. Private Stellar Asset Contract
adoption retains that surface's required asset-identity witness.

## Round 85 · Claimable evidence across sparse and late observations

Private commit `0849ebc` retires active controls when exact history
proves a newer removal. The mounted view retains verified rows and
partial coverage through a stale detail, a detail 404 or a sparse
archive refresh. A recorded amount and its asset come from the same
admitted holding observation. Creation and exact removal must both
appear in an explicitly complete walk before a prior gap can clear.

Independent review reproduced a held response validated against an
older open snapshot. Production build `pDHlrKWWJ7_SgTz_WNtgJ` passed
all 42 selected desktop and mobile Chromium cases, including that
race and the sparse archive transition. The earlier integrated
Claimable and Simulation build passed 98 browser cases, 1,459
application tests and 136 workflow tests. The final Claimable
batch independently passed 148 focused tests, typecheck and lint.

## Round 86 · Account payment continuation and live head

Commit `00faaf3` gives Activity and Payments one known-position rule.
Payments and Flow check each new page against the held identities,
positions and exact raw tokens. Legacy opaque requests continue
through their provider cursors. Payments opts into matching the first
effective continuation when an unchanged live head revises its links.
The Statement collector retains its accepted-prefix policy.

The old app failed all four desktop and mobile Payments and Flow
regressions. Production build `xzDNlsaM4G8X3d1C3DUzY` passed those four
and 67 other scoped cases. One mobile Activity clock setup failed before
the behavior assertion and passed on the same build when rerun.
Independent review passed 205 focused units. The final scoped gate
passed 215 units, typecheck, lint and architecture checks.

## Round 87 · Directory last-good recovery

Commit `e610307` separates verified snapshot availability from freshness.
The relay sends stale observations with `no-store`. Browser state
deduplicates pending reads, retains verified rows and exposes manual
recovery. Visible subscribers share the one-minute retry schedule.

The baseline reproduced two HTTP freshness failures and four browser
recovery failures. All 32 focused units and 38 desktop and mobile
Chromium cases passed on production build `fECFbgqQhJDjBsPpDQrfb`.
The browser run used a loopback origin for the existing federation
fixture. Typecheck, lint and independent review passed.

## Round 88 · Identity dependencies in compiled share cards

Commit `93f72ac` moves the existing three identity validators to
their chain vocabulary modules, deletes the former definitions and
migrates all portable callers directly. The new eager guard failed on
the original metadata-to-price dependency and passes after the move.

On build `-MF61trVr6NLfPMzceMWX`, Account, Operation and Claimable share
cards load 12 initial JavaScript chunks instead of 17. The three routes
each load 120,561 fewer compiled bytes. Inspection of source maps
confirmed removal of unrelated price, pool, effect and date schema
initialization. The production artifact passed 20 scoped Chromium
cases. The current portable unit run passed all 1,443 tests. Independent
review compared the unchanged validator bodies and their live callers.

## Round 89 · Production browser fixture contracts

Commit `76d8193` replaces Activity's wall-clock-relative pause with a
fixed clock target after the view first presents its evidence. The
original mobile case reproduced a setup failure before making the
behavior assertion. Eighteen cases passed on the same production build
with the revised fixture.

Commit `5c1c5a0` catches both possible request spellings during a
claimable alias retry and requires two lowercase transport reads.
The public uppercase URL remains visible. Both Chromium profiles
passed on the unchanged combined production artifact.

## Round 90 · Exact product integration verification

The private candidate built from tree
`fb059a8e6c90db0c21a5da2749d4be1a3ad2a712` combines the original product
worktree with the verified portable changes, the Simulation and Claimable
batches and the private Asset Contract holder adoption `eef18c7`. The
holder adoption uses the shared issuer and cursor checks with the Asset
Contract's explicit identity requirement. The private Classic path
valuation adoption `52800fc` is part of this candidate.

Production build `4dEwcFd9YQLvKtFDmbhco` passed lint, typecheck, 1,504
application tests and 138 workflow and token checks. Its browser run passed
342 cases on the first pass. The two Claimable alias cases passed with the
corrected fixture from Round 89 on the same build, for 344 distinct cases.

The next private tree `d99ff0b9c6644d2f55cf9e7d616ebf0a6c7e0af8` adds
the finalized Payments, Directory and record-identity batches and the
two product import migrations in `7951593`. Production build
`vQzwoV3nzanIFbp_W0Hvh` passed lint, typecheck, 1,505 application tests,
139 workflow and token checks, and 128 selected desktop and mobile
Chromium cases. A separate run on that build passed 20 Activity and
Claimable case instances with the corrected Round 89 fixtures.

The current source graph has 742 modules and 4,279 local dependencies
across 3,980 runtime, 232 type-only and 67 lazy edges. The source gate
reports zero cycles and zero computed imports. Rust sources and shipped
engine bytes match the previously verified inputs. The build checked the
active and retained browser engine digests. The complete outage matrix
from earlier rounds is evidence for its own build.

## Round 91 · Contract artifact recovery and exact Network identity

Commit `ff6ae37` leaves exact Contract Code, Compare and Storage artifact
reads available for recovery after the active-hash check. Both the WASM
and metadata tests rejected stale evidence before the fix. The exact
staged tree passed 109 focused tests, lint and independent review.
Production `yE16AqaP01WM4OSvBNRJL` passed all 66 selected desktop and
mobile Contract and immutable-detail journeys.

Commit `73d576d` preserves the exact source passphrase behind the Network
identity and Copy action. Both Chromium profiles reproduced the altered
clipboard on the previous production build. Production
`mn2Ujfi8QZg_qkK66QCJ_` passed 40 Network journeys. Thirty-eight Network and
Fee tests, 12 architecture checks, typecheck, lint and independent review
passed.

## Round 92 · Claimable open observation authority

Commit `8d20ee8` moves admission for open state and snapshot ledger bounds
to the Claimable detail reader. The relay rejects contradictions before
leasing. Open collections withhold terminal rows even if those rows
still carry legacy holding fields. Watch treats terminal or contradictory
evidence as unreadable and preserves its last baseline.

The exact staged tree passed 191 focused Claimable, relay and Watch tests.
Product adoption `556b244` removes the lifecycle reader's duplicated open
check and preserves its scoped history route and verified terminal proof.
Independent review applied the actual adoption patch and verified both
the raw terminal path and the Watch and history behavior.

## Round 93 · Classic pool reserve identity

Commit `aaf5067` shares the SDK pool commitment across detail, listings,
relay, Watch and preview. Missing immutable fields remain compatible.
Reported contradictions fail admission, and only a matched pair supplies
candidate reserve amounts and liquidity. Product adoption `7893286` also
migrates operation valuation and removes its private hash implementation.

Scoped verification passed all 238 tests. An independent reviewer passed
213 focused tests and 12 architecture checks. The read-only provider sample
covered 204 records across unfiltered, asset-scoped and exact pool reads.
Their complete pairs matched the SDK identifiers. The exact operation
valuation adoption passed all 14 tests against both available product inputs.

Commit `053dc2d` checks Account chart endpoint labels with fixed UTC
dates and the existing en-GB month and year format. The former literal
failed on ICU 79.1 because its punctuation differed from ICU 78.3.
The runtime mapping predates this test change. All eight assertions
passed on both ICU versions under the same non-UTC host timezone.

## Round 94 · Historical Effects reserve evidence

Commit `faef413` applies the Classic pool witness to embedded historical
Effects reserves. Structured and legacy asset forms keep their shared
admission. A rejected pair leaves its named pool link, independent bought
and sold movements and raw record intact. An individual quantity outside
the signed ledger field remains unavailable.

The baseline showed two false reserve links in both Chromium profiles.
Production `FXx-DAjd8zggoKkK9_BBp` passed 32 Effects cases, with matching
source checks, typecheck and scoped lint. All 48 focused units, 12
architecture checks and independent verification passed.

## Round 95 · Shared Classic ledger amount bounds

Commit `5a5c234` uses exact signed-int64 admission for reported raw pool
quantities. The prior relay leased a reserve one stroop above the bound.
The independent review also reproduced a numeric LP share amount reaching
a string-only renderer and an eight-decimal reserve field entering Asset
Pools. Exact detail rejects contradictory values, and relevant malformed
collection responses remain readable by their callers without a lease.
Sparse compatible rows and the independently valid side remain available
where the list permits incomplete records.

All 228 focused tests passed. Independent review exercised correction and
caching on valid exact, 100-row and 50-row reads. Valid maximum values
retain their strings. Generic market aggregates and the computed amount
represented by a share can exceed an individual protocol amount.

Commit `40ecf18` removes duplicate bounds from path payments, Claimable
facts and ledger supply. The baseline passed 252 focused tests. The
changed readers passed 294 scoped tests and independent review reran 112.
The product-only lifecycle and valuation callers use the same parser in
private candidate `4d5d0d9`. A 464-case differential verified the original
valuation amount rule, including the boundary and leading-zero forms.

## Round 96 · Final combined verification and fixture contracts

The combined tree `77b365633faddc053df3f64698dc400a160a1d03` built as
`5ayvHWTIQQ55wE8IYESKV`. Lint, typecheck, 1,526 application tests and
139 workflow and token checks passed. Its 286-case desktop and mobile
outage run passed 281 cases initially. The five remaining cases passed
with fixture changes on the same immutable artifact.

Commit `3be71c7` corrects the issuer in the shared Pool Activity fixture
so its reserve pair derives the real test pool ID. Two Pool Activity
cases per profile previously stopped before the operations read. Ten
same-build cases passed with the original recovery assertions.

Commit `3f424cf` checks the rendered ledger at the currency header's
460-pixel breakpoint and keeps the narrow layout and motion assertions.
The original mobile case reproduced its visibility failure on the same
artifact. Both revised profiles passed. Commit `a9165d3` checks the
exact populated ledger link independently of the header breakpoint.
Four original mobile read-scope waits reproduced the same visibility
issue. The revised full spec passed all 24 cases on the unchanged build.

The exact runtime tree `a7ddab54def923c7b310d436b29f87ffff2d46b6` built as
`75h4STaLigEyfl1ZGGZvk` and passed lint, typecheck, 1,533 application tests,
and 139 workflow and token checks. The architecture graph has 742 modules,
with 3,985 runtime, 232 type-only, and 68 lazy local dependencies for a
total of 4,285. The graph has zero cycles and zero computed imports.
The production artifact passed all 150 selected desktop and mobile
Chromium cases. A separate run passed all 14 corrected Pool Activity,
Markets and read-scope cases on that same artifact. Native tools, shipped
engines, lockfile and CI inputs retain their previously verified bytes.
The production build checked the active and retained engine digests.

The [task pool](TASKS.md) retains work that depends on Orion data and
explicit product decisions about persistence and compatibility. The
existing local release still serves the Account display-currency feature.
The verified integration and corrected browser fixtures are available
under the local Git ref `refs/architecture/verified-product`.
