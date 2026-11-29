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

## Round 3 · in verification

- Exact signed operation TOIDs, native asset route ownership and fixture-scoped
  browser activity journeys are being validated on their own contracts.
- A deterministic generated-token check covers missing and drifted output
  without writing to the asset. Checks compare the exact committed CSS bytes.
- Current browser defaults preserve all original row UI assertions. The
  tagged Orion variant retains the nine live journeys across both viewports.
  Fixture strictness and the final candidate checks are in progress.
- Broader convergence remains open. Check the task pool before editing another
  feature or changing an external compatibility boundary.
