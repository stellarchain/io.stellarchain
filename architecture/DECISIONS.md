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

## 005 Validate relay JSON within the shared read

**Accepted 2026-11-29.** The response's media type and byte budget admit it
for a syntax check. One parse on the shared cache-miss path establishes
well-formed JSON. Retain the original serialized values. Endpoint adapters
still validate the semantics and exact record identity. SSE remains a stream.

Parsing only after client receipt permits a malformed success to stick in the
shared cache. Reserializing the parsed object can round exact integer tokens.
The bounded relay check is the point with access to response status, the
serialized body and cache authority. Tests cover malformed response recovery,
round-trip precision and upstream cooldown. Measure large cold responses if the
relay's resource limits change.

## 006 Visibility waits are cancellable per consumer

**Accepted 2026-11-29.** The visibility hook owns the browser snapshot and
subscription. The shared foreground wait uses the same subscription and an
abort signal for the waiting consumer. The network, market and watch callers
retain their scope rules. A consumer request can already share underlying
work with another reader. Listener cleanup leaves that shared work intact.

Two hook-local waits would keep separate definitions of the same browser
condition and continue exposing subtle teardown differences. Consolidating
watch pacing, market pauses and cache cancellation would merge different
policies. Unit listener-count checks and actual hidden-route unmount cover
this boundary.

## 007 CSS owns the tab row's immediate width

**Accepted 2026-11-29.** The tab list and trailing More control negotiate the
current row through flex layout. The measured overflow model chooses the
visible items and the focus handoff. At 320px a browser can lay out the current
row before the JavaScript observer delivers its next measurement. A measured
inline width made those two stages disagree for a frame.

Changing observer scheduling would not remove the outdated measurement at the
layout boundary. Hiding the entire row would lose the active control and focus.
The shared link and Radix tab width rules take effect during layout. Verify the
first narrow frame and the settled keyboard transition independently.

## 008 Generated design artifacts keep their own source

**Accepted 2026-11-29.** The theme CSS is an exact transformation of the kit
configuration and has a read-only drift gate. App icons start from the tracked
SVG, and regeneration uses the browser provisioned for Playwright. Engine
WASM maintains its separate immutable manifest and pinned build recipe.

A single generic asset generator would merge different determinism and host
requirements. Small artifact-specific commands expose the check, generation
inputs and publication behavior while retaining existing published paths.

## 009 Share route identity and retain surface policy

**Accepted 2026-11-29.** The route catalog defines paths and primary labels.
Sidebar and footer groups, longest-prefix matching, entity link encoding,
contextual breadcrumbs and sitemap and robots policy stay in their owners.
Exact lookup consults the catalog without inferring a route from a partial key.

A single universal route policy would merge choices whose order and labels
serve different uses. Retaining the old literal path lists would require
synchronized edits. Test both exact route output and each consumer's behavior.

## 010 Preserve exact asset witnesses

**Accepted 2026-11-29.** Classic issued identity requires a checked code and
issuer. The dedicated pool share shape requires `pool:` and a 64-hex pool ID.
The effect and transaction adapters retain their wire scopes around those
shared checks. Flat, nested and legacy effect fields can supply missing
identity only when the available fields agree. Raw fields and decimal amounts
remain readable when a derived identity is unavailable.

A precedence list between flat, nested and legacy fields can pick a false
identity and hide evidence. The checked constructor plus boundary-specific
agreement keeps exact data and provides a stable failure behavior. Check
conflicting witnesses, standalone aliases, exact identifiers, and distinction
between issued `pool` and pool-share records.

## 011 Retain reachable alias controls during renderer migration

**Accepted 2026-11-29.** One asset resolver selects the native or issued model.
The native model uses XLM for its chain identity. A formerly working
noncanonical top-level alias carries its decoded ID only to its existing watch,
label and page-copy actions. This preserves browser keys and the copied URL
without an implicit storage migration. Nested and canonical routes retain
their existing action scopes.

Keeping an old page for its three controls would preserve duplicate rendering.
Moving the controls with their exact reference retains existing data and
allows one detail implementation. Revisit legacy storage convergence as its
own migration. Verify seeded older keys and the exact copy link in a browser.

## 012 One document theme policy runs before and after hydration

**Accepted 2026-11-29.** A self-contained factory owns preference parsing,
its persisted key, system media query and document appearance. The inline
bootstrap embeds that factory with the existing trusted colors. The shell
subscribes to media and storage events and uses the same implementation to
apply the preference. Missing, malformed or unreadable preferences use
System. Unavailable system detection falls back to Light. A rejected write
keeps the current preference.

An external bootstrap would make first paint depend on another request.
Separate inline and live rules allowed preferences to diverge. The exact
serialized code is evaluated in an isolated VM to catch compiler-introduced
references. Browser fixtures hold hydration and check classes, color scheme
and metadata before and after release.

## 013 Dialog triggers own PersonalLabel focus

**Accepted 2026-11-29.** The shared label action is the installed dialog's
trigger within the controlled form. The dialog primitives own dismissal and
focus restoration. The existing form retains persisted entity keys and
rejected-write handling.

An imperative focus ref in the caller would duplicate the installed dialog's
lifecycle. The shared trigger transfers the behavior to every existing
consumer. Regressions cover Escape, save, legacy labels and denied writes.
