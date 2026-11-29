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

## Round 4 · in progress

- Asset overview and nested routes share one resolver. The candidate passed
  28 desktop/mobile search, holder and route cases. Review identified original
  XLM alias watch, personal label and page link actions as required
  compatibility. Preserve their old storage identity while deleting the old
  renderer. Verify those interactions on the next candidate before committing.
- The route catalog owns primary public identities, with contextual labels,
  ordering, active matching and crawl policy retained by each caller. Baseline
  parity and the application candidate are separate gates.
- Exact asset field construction and contradictory effect evidence are being
  characterized. A novel interpretation must retain exact strings and expose
  conflicting source evidence without a derived asset claim.
- Broader convergence remains open. The task pool tracks unfinished slices,
  explicit compatibility contracts and decisions that need confirmation.
