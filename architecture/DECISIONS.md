# Architecture decisions

## 001 Source import and runtime boundaries

**Accepted 2026-11-29.** The checked-in TypeScript resolver defines the application
source graph. The check runs through the existing workflow test command and
reports exact source edges. Libraries own pure and infrastructure contracts
without importing view or hook modules. Module cycles are disallowed, including
type-only cycles. The Ant Design runtime stays in the reference registry. Server
relay modules are loaded by API routes.

ESLint path restrictions could cover individual imports but would need separate
resolution/cycle tooling. A published dependency graph would become stale and
add generated diffs. A source check provides both the graph and the constraint
with the installed compiler and existing CI entry point. Existing React
co-location and widget-to-explorer reuse stay governed by their actual callers.

The migration moves the two asset ranking types and connection-status type to
their capability owners. The contract activity widget receives the observed
counts, timeline and availability it consumes. It has no dependency on the
workspace query result. These changes remove both type cycles found at baseline.
If the checker ever needs an exception, document the named edge, its behavior,
and an exit condition and make the exception reviewable in code. Roll back a
batch by reverting its single commit.

## 002 One activity route policy

**Accepted 2026-11-29.** Page rendering and the provider activation gate use
`activityView` in `src/lib/activity-route.ts`. History and ledger selection have
higher precedence at their existing boundaries. Inferred Records uses presence
of a result/family parameter and explicit Overview overrides those parameters.

A page-owned selector would require the global provider to depend on a feature
component. Putting it in the aggregates model would pull schemas into the shell.
A zero-import route policy is the shared authority for these two callers. Replay
the behavior matrix and the provider demand browser test on changes.

## 003 Cargo owns executable identity

**Accepted 2026-11-29.** Each native reconstruction evidence script uses the
named executable from its own locked Cargo build’s artifact messages. The
helper consumes Cargo’s targeted manifest/bin evidence, forwards build
diagnostics, and fails before publishing a reconstruction if executable
identity is absent, ambiguous or missing from disk.

A shared hard-coded path centralizes the mistake. Computing a default path from
Cargo metadata still duplicates profile, cross-target and executable suffix
selection. Artifact messages handle both prior fresh outputs and a modified
target directory. The browser build and the engine manifest own a separate
WASM artifact contract. The native runner can be reverted without an ABI or
public artifact change.

## 004 Governing guides are checkout inputs

**Accepted 2026-11-29.** Track current layout and design rules at the paths
already used by authors. The widget authoring guide stays as reference material
with explicit explorer precedence. The `docs/` ignore policy names these
published guide paths and continues to exclude generated and historical data.

Tracking all of `docs/` would include a large replay corpus and historical
screenshots. Moving the guides would churn existing references and leave
multiple treated-as-current paths. Exact exceptions provide a reviewable
publication point. Verify links in a fresh checkout. Update the existing
canonical guides and make additional normative paths explicit as needed.
