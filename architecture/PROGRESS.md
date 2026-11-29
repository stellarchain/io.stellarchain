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

## Round 2 · in verification

- Relay response syntax is validated once within the bounded single-flight
  call. Invalid JSON no longer sticks in the immutable cache. Two red to
  green regression cases and independent 409/concurrency probes cover
  exact text, recoverability and rate-limit status.
- Transaction result XDR is decoded once for the outer result and the inner
  operation results. Independent comparison against the replaced decoders
  matched 170 cases. A browser regression checks fee-bump and technical raw
  and decoded evidence on the updated production candidate.
- Visibility now has one subscription and a shared cancellable wait. A
  browser characterization found a hidden Watchlist listener surviving
  unmount. Abort, independent waiters and visible/suspended scenarios have
  focused coverage. Candidate checks exercise actual market and watch routes.
- Required activity-row journeys are being moved to deterministic fixtures.
  The live Orion journeys keep their original evidence as an opt-in gate.

Independent reviewers investigated the import checker, contract chart, route
policy, native runner, guides, and transaction and relay changes. No external
provider configuration, deployment or chain write was used. Scope-matched
Playwright and candidate type/build verification are tracked for each batch.
