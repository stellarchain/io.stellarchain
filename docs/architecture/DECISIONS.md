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
public artifact change. The publisher and direct Cargo research builds now
share the [artifact message reader](../../scripts/cargo-artifact.mjs). Each
selects its expected manifest and target form. Fixture, replay and optimizer
publication names remain product contracts.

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

## 014 Browser storage owns notification delivery

**Accepted 2026-11-29.** The shared browser storage channel subscribes to
browser storage events and the existing same-tab event for each feature.
It publishes only after a successful storage write. It exposes an exact raw
read for callers that must stop on a rejected read and a safe snapshot for
React's subscription. Asset watches, investigations and digest baselines
retain their own keys, serialized shapes, fallbacks and mutation policy.

A single profile document would couple independent size limits and failure
modes. Membership migration would also change legacy ordering, dates and
native alias behavior. Preserve those contracts until a migration policy is
chosen. The transport is characterized with closed listener and failed-write
checks and the existing application journeys.

## 015 Code expiry follows the active executable witness

**Accepted 2026-11-29.** Storage requests the current contract code metadata.
It displays a code expiry only when the record's contract address, executable
type and exact WASM hash agree with the summary, and the expiry is a positive
uint32 ledger. An absent or conflicting witness leaves code expiry unavailable
while the other storage facts remain usable. Code and Compare request and
validate the executable artifact when bytes are needed.

Reusing the full response allowed the default Storage view to download WASM
for a ledger number. Trusting only the address could attach a stale executable
expiry to the currently shown hash. There is no executable fallback for a
metadata failure. The Orion handoff records the remaining observation
contract for a ledger-consistent historical executable lookup.

## 016 Site origin distinguishes missing and invalid configuration

**Accepted 2026-11-29.** `SITE_URL` accepts an HTTP or HTTPS URL and normalizes
it to its origin. Missing or whitespace-only values use the documented local
default. An explicit invalid URL raises a fixed configuration error that does
not include the supplied value. Site metadata, share cards, sitemap and robots
continue to use the same authority.

A production build with a supplied invalid value could previously appear
successful while emitting localhost links. Some production-mode builds are
used for local previews and CI, so an omitted value still has a local default.
Deployment-specific hostname and HTTPS requirements need their own rollout
policy.

## 017 Count failures at the upstream attempt boundary

**Accepted 2026-11-29.** The relay classifies bounded JSON and SSE diagnostics
before response propagation, once per actual network attempt. It reports
transport failure, incompatible successful payload, rate limit and upstream
server status in separate mode/reason buckets. Each bucket logs its first
failure and at most one notice per minute during sustained failures. The next
notice includes the number of occurrences since the previous notice. The
payload contains the last numeric HTTP status when known, and no addresses,
URLs, headers, payloads or exception text.

Cache hits, local validation, shared cooldown responses and disconnected SSE
subscribers do not count as upstream failures. SSE diagnostics cover the
HTTP handshake. A failing diagnostics sink cannot change the read outcome.
The warning stream is useful for deploy diagnostics and deliberately exposes
no public counter API or outbound telemetry dependency.

## 018 Retry policy follows wire status

**Accepted 2026-11-29.** The browser's native transport projects HTTP failures
through a shared type. The SDK transport records status and retry timing before
Horizon turns its response into a problem body. Application readers use this
metadata for coordinated recovery and keep their existing message conventions.
An optional SDK sample does not open a notice unless a reader surfaces its
failure. A surfaced SDK failure publishes at most once.

The alternative of classifying by visible error text failed when Orion used a
plain problem response or the SDK discarded response headers. After a visible snapshot or fallback poll surfaces a 429, the network waits
for the coordinated Retry action. Connectivity, visibility and bfcache events
keep that hold. Unsurfaced failures keep their absolute deadline, and ordinary
network failures keep timed recovery. Text compatibility is still used by
legacy presentation-only consumers, outside retry classification.

## 019 Browser fixtures can prove provider isolation

**Accepted 2026-11-29.** An alternate Playwright lane starts a fresh production
server with a scoped deny-only HTTP proxy. Browser contexts, browser workers,
Playwright's API clients and the Node server see the same provider outage.
Loopback fixture traffic remains available. The lane has no upstream forwarding
and cannot combine with opt-in live checks.

A browser route mock cannot intercept server relay calls or Playwright's direct
API client. Pointing the application at a fake provider would change its normal
allowlist and runtime path. The proof checks the real relay endpoints, direct
requests and both worker types. The proxy covers configured HTTP(S) clients.


## 020 Keep the footer menu inside the visible viewport

**Accepted 2026-11-29.** The footer Appearance menu uses the existing dropdown
primitive with a horizontal placement and sticky alignment. The viewport
padding keeps the menu selectable when automatic paging inserts records above
its trigger. The shared primitive still owns modal focus and dismissal.

A held ledger continuation reproduced the anchor moving below the viewport
while the menu was open. Sticky alignment on a vertical placement did not
adjust that movement. A shared portal or modal policy would affect unrelated
overlays. The footer regression releases the continuation with the menu open
and verifies that a pointer or tap can apply Dark after the trigger moves.

## 021 Query settlement owns automatic refresh eligibility

**Accepted 2026-11-29.** An explorer query records whether its current result
settled on HTTP 429. Timer, visibility and stream invalidation respect that
settlement while the same key stays active. A visible, active scoped reader
can resume through an explicit retry. Leaving a section releases its
cooldown while retaining the settled snapshot for the existing pause
behavior. A successful read reopens its stream. An incomplete market-history
sample keeps its one repair while hidden and counts only an accepted refresh.

Using the retry method for both user and background actions renewed the
notice during sustained provider limits. A global hold would couple queries
with different keys and unrelated failures. Scoped browser tests cover the
existing data path, polling, tab visibility, pause, stream and recovery.

## 022 Ledger precision has one conversion owner

**Accepted 2026-11-29.** The seven-decimal grammar, exact integer scale and
fixed-decimal formatting live in a dependency-free module. Consumers choose
signed or unsigned parsing and retain their own bounds and projections.
Supply aggregation keeps its established provider input behavior.

Operation amount displays, spam filters, pool arithmetic and balance totals
previously repeated the same scale and splitting. Sharing the primitive
removes cross-feature imports and preserves limits specific to each model.

## 023 Views use checked ledger evidence

**Accepted 2026-11-29.** Flow and transaction amounts use the same operation
asset interpretation as transaction evidence. The projection can still
select native display spelling, eligibility and fields. Claim detail derives
condition text from the same validated predicate and exact deadline used to
compute the claim state. Invalid or conflicting evidence remains available in
the original record.

Feature-local shortcuts independently accepted conflicting asset fields or
preferred one side of a contradictory date. Reusing interpretation protects
amount attribution and prevents readable labels from contradicting an
unverified state.

## 024 Route admission and metadata share entity identity

**Accepted 2026-11-29.** Contract page admission, tab order and section labels
use the same typed catalog. Breadcrumbs and metadata use the labels required
by their surfaces. Market pair and trade routes and their shared card decode
the same issuer-qualified identity and retain per-view metadata.

Concurrent section lists allowed a route to be admitted without a matching
selection or label. Market route validation repeated encoded ID handling. The
catalog and pair parser keep existing routes and move shared facts to one owner.

## 025 One decompiler attempt owns worker cleanup

**Accepted 2026-11-29.** A browser effect owns worker startup, its timers,
handlers and one idempotent cleanup path. Startup exceptions use the Code
view's existing local failure state. Cancelled or superseded attempts can no
longer deliver state. The worker envelope, engine identity, timeout and forced
retry remain the same.

Previously, worker errors and cleanup could terminate and clear the active
reference separately, and an exception before worker construction escaped the
Code panel. The browser regression verifies unavailable startup and continued
access to the checked bytes. A separate journey exercises Stop and Start again.

## 026 Ledger observations have explicit scopes

**Accepted 2026-11-29.** Detail, overview and pulse label an interval only
when adjacent ledgers report valid, increasing close times. Interval lists can
use the measurements on either side of a gap. The overview throughput summary
requires continuity across the selected window. The individual ledger's
protocol-aware capacity and fee stats' rolling usage each retain their own
scope. Fee usage validates the reported ratio once. Only the display track
caps it.

The former projections allowed sequence gaps and invalid elapsed time into
some summaries. Multiple parsers for the same rolling fee field also coerced
absent readings to zero or truncated valid values above 100%.

## 027 Live worker releases preserve the shared wire contract

**Accepted 2026-11-29.** The static worker forwards the bounded ledger wire
fields, including transaction-set operation count. The browser adapter owns
SDK normalization. A VM test runs the worker and checks its ledger
projection against REST, including zero and absent counts.

The browser bridge derives the worker script query and name from one version.
An earlier worker can stay alive while its original tabs are open. One
version is shared by its matching tabs. During a rollout, older tabs can
temporarily keep their worker alongside the new worker.
[HTML Standard](https://html.spec.whatwg.org/multipage/workers.html#dom-sharedworker-dev)

## 028 Analytical outcomes reconcile at the source boundary

**Accepted 2026-11-29.** Complete transaction analytics verify total, success
and failure counts across reported periods, both overall and for every type.
Complete and observed-only fee analytics use one exact calculation for the
paid range. An empty band can contribute only zero paid fees. Partial
observations retain their original coverage and labels.

Checking totals alone allowed internally valid summaries to contradict
their own daily outcomes. An unbounded upper fee range also allowed
positive fees with zero transactions.

## 029 Faithful replay binds each host comparison to the checked original

**Accepted 2026-11-29.** The faithful command saves its digest-checked inputs
alongside the rebuilt artifacts and passes that originals root to host
conformance. The six named host cases bind to those exact paths. The command
requires nonempty corpora and distinct safe output labels. Additional
samples retain their compile-back checks. The full host command and its SDK
fixture requirements remain part of the existing invocation. Standalone
host tools keep their archival defaults and AMM rebuilt-file override.

Previously, an explicit corpus could compile one original while the host
picked an original from the default archive. Copying the verified bytes
also removes the corpus directory layout from the host interface.

## 030 Classic asset identities use one exact grammar

**Accepted 2026-11-29.** A classic issued asset has exactly one separator,
an admissible code and a valid issuer. The route, market, effect, claimable
search and classic pricing adapters use the same parser where they need that
identity. Native aliases remain with caller normalization. Contract IDs remain
eligible for market observations. Classic trade history and pool reserve
endpoints require classic assets.

Old request builders could strip a suffix that another adapter retained,
leaving the same URL bound to different assets. The shared contract makes
impossible requests fail at admission. Recorded values and the distinctions
among unavailable history, no matches and malformed search remain explicit.

## 031 Account Activity retries belong to the current activation

**Accepted 2026-11-29.** Activity keeps loaded records by account query.
Each activation owns in-flight requests and its failed page. A 429 closes
the scoped stream and holds passive reads. A coordinated retry uses the
failed head or continuation. Applying a staged head refreshes the related
account and aggregate through their guarded refresh methods. Switching tabs
retires that activation's callback.

The bare existence of loaded rows formerly made retry assume a continuation.
An earlier activation could also register a recovery while a different
section was open. Keeping existing record data independent of request
ownership preserves the inspected window during a cooldown.

## 032 Scoped Activity acknowledges the head response

**Accepted 2026-11-29.** A scoped stream announces exact operation IDs.
The current Activity activation acknowledges an ID when a validated head
response contains it. Related reads refresh when the acknowledgement
applies. The unresolved set keeps the newest 201 IDs, with at most two
automatic head attempts per ID in one activation. Arrivals during a read
retain their own budget. Automatic attempts wait through the relay's shared
live-head cache window and respect pause, visibility and coordinated cooldown.

An overlapping response must agree with the inspected window before Activity
keeps the older cursor. The retained live window is capped at 400 rows.
Empty, regressive, contradictory and short disjoint responses preserve the
last proved window during passive updates. A full forward window may start
a new continuation. Explicit user recovery may accept a short, ordered,
forward window.

## 033 Finalized live lists prove their continuation across head movement

**Accepted 2026-11-29.** Finalized newest-first lists with exact decimal
tokens can opt into continuity. The read hook owns the accepted head and
cursor request. The collection model proves ordered overlap and keeps up
to 200 rolled-off records with the evidence from their original pages.
Malformed and conflicting responses preserve the last proved window.
An entirely forward disjoint head, or a valid head beyond the bridge
limit, starts a new window and retires the old continuation. Fixed
snapshots and mutable rankings follow their existing policies.

## 034 Shared and tab-local live windows preserve exact cursor evidence

**Accepted 2026-11-29.** The versioned worker keeps monotonic resume
positions and the newest bounded wire records. A same-token replay can
enrich the record, preserving omitted fields. The browser merges eligible
late records within the visible window and applies same-token evidence
against the REST snapshot. Ledger counters and dependent background
reads advance only when the newest ledger advances.

## 035 Watch reserve changes require verified pool identity

**Accepted 2026-11-29.** The watch digest derives reserve facts through the
pool detail validator for the requested ID. Valid reserves use exact asset
codes and issuers, with native XLM kept distinct. A legacy code-only
baseline can advance when the pool identifies exactly one matching
issued reserve. An ambiguous legacy comparison or an unreadable pool leaves
that evidence unknown. Other observed changes remain available, and
existing stored membership and seen keys remain readable.

## 036 Calendar days have a dependency-free authority

**Accepted 2026-11-29.** The UTC day model parses strict calendar dates,
exposes midnight in milliseconds and advances a known UTC day. The
Analytics, Network, contract, overview and account adapters consume this
policy directly. Feature-specific calendar ranges and recovery language stay
with their owners. Presentation uses the existing short UTC formatter.

A shape-only check could admit a nonexistent day as the newest
observation or turn an invalid statement date into a different date.
Alternatives were to fix those individual paths or extend the analytics
helper. Moving the shared rule into its own dependency-free module lets
the general adapters use it without depending on analytics behavior.

## 037 Cadence changes reschedule the current reader

**Accepted 2026-11-29.** A key, loader, visibility or retry event uses the
read lifecycle's respective policy. A cadence change only re-arms its
timer. A settled read owns the next timeout, and a rate-limited generation
still waits for recovery. Long delays use the supported timer bound while
retaining the original deadline in each owning reader.

Recreating the read effect on cadence changes duplicated an explicit
stream invalidation. Introducing another scheduler would let two
timers own the same cadence; the shared callback keeps one.

## 038 Relay cooldown starts at response headers

**Accepted 2026-11-29.** An observed upstream 429 starts a shared cooldown
from the received headers, and later observations can extend its deadline.
The relay returns the remaining retry delay. Valid JSON requests keep the
provider's bounded error body. Failed stream handshakes carry the observed
status and approved headers, and dispose of their ignored body asynchronously.
A successful stream still hands its body directly to the subscriber.

Waiting for failed stream diagnostics can hide a known rate limit forever,
and the installed EventSource reads the status before body consumption. The
boundaries preserve exact successful evidence and keep error ownership at
the relay.

## 039 Frozen fixtures and digest inventory cover each other

**Accepted 2026-11-29.** The fixture checker compares its declared manifest
against all WASM, Rust and JSON inputs in the frozen corpus, excluding the
root manifest. In check mode each entry must exist and match its digest and
length. Capture reads, transforms and hashes its declared source inputs
before the first write. The tracked fixtures and normal check use no local
research archive or Git discovery.

Verifying only the manifest permitted a live fixture to lose its digest
coverage silently. Capture preflight preserves the frozen corpus if a
research source is missing or malformed before publication begins.

## 040 A finalized live window owns its continuation control

**Accepted 2026-11-29.** The accepted finalized head owns the continuation
revision. An unchanged, retained or proved overlapping head preserves
the mounted paging control. A rebase, scope change or deliberate reset
renews its revision. Passive refreshes use the same continuity proof as
stream-triggered reads. Mutable and fixed snapshots retain their policies.

A response timestamp previously remounted a focused control and renewed
its five-page automatic budget even when the older cursor had stayed
continuous. Keying to the proved window keeps user focus and paging
intent with the data it controls.

## 041 Reported movement shape is shared before value interpretation

**Accepted 2026-11-29.** Transaction detail, compact records and Account
Flow use the same structural balance-change check. Each projection
continues to define its own event eligibility, amount scale and dust
policy. The Classic summary accepts the existing exact seven-decimal
grammar and validates a path's source amount independently. The
transaction inspector retains raw operation and event records.

Directly trusting an element of a provider array caused a malformed
child to interrupt each projection. Normalizing the entire raw array
would remove evidence. A shared admission check isolates the malformed
child while allowing each view to interpret the remaining evidence.

## 042 Public Directory errors are explicitly authored

**Accepted 2026-11-29.** The Directory validators and relay write specific
public errors for known validation failures. A transport or stream
exception uses a fixed availability message. Invalid JSON has a fixed
diagnostic without the parser's upstream excerpt. Last verified snapshots
keep their existing staleness and retry behavior.

## 043 Accepted continuation pages drive automatic progress

**Accepted 2026-11-29.** The infinite reader exposes the number of accepted
continuation pages separately from retained bridge evidence. Its footer
counts a page toward the automatic paging budget when an acceptance is
observable, including cache hits that settle without a committed loading
render. A true restart owns a fresh budget. Controls with a manually owned
reveal sequence retain their loading transition.

Counting loading renders omitted a cached page. Counting rendered records
also omitted pages after the current filter excluded every new record. The
accepted-page count keeps progress tied to the cursor it advances.

## 044 Analytical period identity uses exact UTC instants

**Accepted 2026-11-29.** The aggregate adapter compares the selected
inclusive dates against the provider's exact start and exclusive end
instants. Equivalent zone encodings retain their raw strings. Overview
series and chart annotations derive UTC calendar keys from those instants.
Partial observations retain their existing coverage semantics.

A date-prefix comparison admitted shifted intervals and rejected
equivalent ones. Using that same prefix again in projections also
separated a complete total from its daily value. The source records and
the derived day keys now retain their distinct roles.

## 045 Account section links share their query policy

**Accepted 2026-11-29.** Account tabs and the account workspace's widget
anchors apply the same tab-change patch. A shared serializer serves real
links and same-page history replacement. Section-scoped cursors and
filters clear, and account-level chart, period and spam preferences carry
forward. Widget anchors retain normal browser copy and new-tab actions.

## 046 Public route handlers declare their HTTP methods explicitly

**Accepted 2026-11-29.** The architecture check inspects public App Router
route entries for method exports and conventional CommonJS export
assignments. It accepts explicit read and preflight methods, including
named ES module re-exports, and requires wildcard exports to be expanded.
Next private folders stay outside this route contract. A deliberately
approved read-only RPC method may receive its own reviewed policy. The
source check complements runtime relay allowlists and fixture gates.

## 047 Watch observations verify the requested identity

**Accepted 2026-11-29.** Before deriving digest facts, each reader checks
the identity on the returned record. Account and contract IDs match
exactly. Issued assets match the validated code and issuer. Claimable
balance IDs use their hex casing equivalence. Pool facts retain their
existing validated pool requirement. A response scoped to another record
is unreadable. The stored baseline and its adoption rules stay local.

## 048 A recovered scoped stream must deliver a record

**Accepted 2026-11-29.** A scoped stream remembers whether it has ever
delivered a record and whether its current connection is delivering.
A failure on an unproved stream leaves polling in charge and closes the
connection. A previously proved stream may reconnect. The first real
record restores the healthy fallback cadence, while a greeting preserves
the current state. Existing burst coalescing still owns invalidation.

## 049 A verified Directory refresh owns both collection downloads

**Accepted 2026-11-29.** A refresh publishes its changed collections
together. A shared refresh signal cancels the remaining collection when
a required one fails. Each changed collection verifies its byte count,
digest, JSON, record schema, uniqueness and record count inside its own
request. The snapshot parser uses the same record validators. A matching
manifest entry can reuse the corresponding verified list. Each request
retains its own timeout. A departing subscriber does not own the shared
refresh. The first failure supplies the authored diagnostic and the last
verified snapshot keeps its policy.

## 050 Payment statements require consistent outcome evidence

**Accepted 2026-11-29.** The payment statement stops on an explicit failed
record or failed joined parent inside its selected period. It keeps verified
earlier records and reports the resulting coverage and error. Records beyond
that period still contribute to ordering and pagination evidence. Legacy
payment records can omit outcome under the existing collection contract.
Operations exports keep their explicit outcome field and failed-record
behavior.

The payment CSV describes successful movements and has no failure
column. Silently dropping a failed observation could make a page appear
covered. Keeping the partial result preserves both its rows and its scope.

## 051 Asset section and native URL authority

**Accepted 2026-11-29.** The asset route model owns section admission,
section labels and native identity. Detail tabs, saved view names,
metadata and breadcrumbs use that catalog. The canonical native URL and
card use `XLM`. Existing native alias URLs still render their detail and
retain their saved preference keys. An issued detail retains the exact
validated code and issuer. Sections belong to their own record family.

## 052 Confirmed live records survive connection revisions

**Accepted 2026-11-29.** One provider-owned window combines startup REST,
fallback REST and shared-worker records. Each input uses the same bounded
merge with exact cursor evidence. Resume uses the retained highest cursor
for each stream. The connection effect owns its timers, subscriptions and
record-arrival accumulator. Snapshot fee evidence remains scoped to the
REST snapshot.

## 053 Historical price chart consumers use the existing history scope

**Accepted 2026-11-29.** Asset and liquidity-pool DEX price charts scope
their page loaders to the selected view and range. The shared cache may
complete an existing read. A hidden or paused consumer waits before
continuing, and a detached or replaced consumer cancels. Pair admission,
observed coverage, and exact chart inputs remain in the price model.

## 054 Retained browser engine URLs are also content-addressed

**Accepted 2026-11-29.** The browser build checks the filename digest of
each retained engine in addition to the active manifest's full digest and
interface checks. Cached clients may still request those immutable URLs.
The check is read-only. Retention windows and removal are separate
product decisions recorded in the task pool.

## 055 Legacy Calls queries resolve to the Calls route

**Accepted 2026-11-29.** A supported root contract query selects the
canonical Calls route while retaining the original query values.
The route then owns section selection. Clearing filters stays in Calls,
and the explicit Overview link and browser Back keep ordinary navigation
behavior.

## 056 Operation results require a witnessed position and compatible action

**Accepted 2026-11-29.** A transaction operation uses its exact recorded
parent token, ledger, nonzero transaction order and operation position to
join a complete decoded result vector. A generic operation failure needs
the position. A concrete action must also match the record's action,
including documented historical aliases. Short or conflicting IDs retain
their original rows and JSON. A matching position remains visible when
the action disagrees, and the conflicting outcome is withheld.

The position validation follows [Stellar SEP-35](https://github.com/stellar/stellar-protocol/blob/master/ecosystem/sep-0035.md).
The source action aliases follow the [Horizon changelog](https://github.com/stellar/go/blob/horizon-v0.24.0/services/horizon/CHANGELOG.md).

## 057 One market identity owns admission and canonical paths

**Accepted 2026-11-29.** The market identity model owns decoded pair
validation, native alias handling, Classic trade admission, labels and
canonical hrefs. Browser paths and Next page props decode their escaped
segments. Metadata and image handlers validate the already-decoded
parameters. The breadcrumb follows the admitted route and retains the
issuer-qualified source title. The shell imports identity only, outside
the response models and market readers.

## 058 Exact issuer lookups distinguish absence from unreadable data

**Accepted 2026-11-29.** Detail, Watch and logo reads share one checked
code-and-issuer path and the same limit-one response admission. A
matching record or a complete empty response is evidence. An invalid
shape, contradictory record or over-limit response is unreadable. A
collection 404 preserves the Watch baseline. Record-level 404s keep
their previous contract. A decoder may evict the exact rejected raw
cache value while the transport still shares in-flight work and valid
results among readers.

## 059 Asset logos use the shared background queue

**Accepted 2026-11-29.** Logos use the queue that already owns market
row work, including its concurrency limit and rate-limit delay.
Visible rows acquire the result and release queued work on hide or
teardown. Started shared reads can finish. The scope retains the
existing completed logo cache bound and only stores a missing logo
after an admitted result. The local native SVG is independent of Orion.

## 060 Scoped stream health requires a record identity

**Accepted 2026-11-29.** A scoped record stream interprets a JSON
object containing a nonempty string ID as evidence of delivery. A
greeting, control object or malformed frame leaves its cadence and
pending invalidation unchanged. Polling remains the fallback until a
record proves delivery.

## 061 Holder percentages reconcile at the recorded precision

**Accepted 2026-11-29.** A reported concentration percentage must agree
with its balance numerator and the positive-balance denominator from
the same snapshot. Exact integer arithmetic accepts truncation and
nearest rounding at the reported precision. A compatible reported
value retains its exact spelling. Missing percent remains missing.

## 062 Soroban metadata links share the transaction position witness

**Accepted 2026-11-29.** Transaction rows and the Execution sheet share
one projection of exact witnessed operation positions. The Execution
sheet uses that witness for links. It independently checks metadata
cardinality and retains the reported operation label and source
evidence when an exact operation link is unavailable.

## 063 Asset hover previews use the exact issuer lookup

**Accepted 2026-11-29.** Asset hover previews use the same code, issuer
and limit-one response validator as the detail page. Preview output
contains the three fields it displays. Native XLM retains its ledger
supply source. Code-only asset navigation belongs to Search and keeps
its paginated issuer discovery.

## 064 Account Watch compares saved balances to current membership

**Accepted 2026-11-29.** Account Watch keeps eight persisted balance
facts and the existing v1 format. Each visit retains a transient
validated map of the current account balances. Comparison uses the
latest stored keys, even when a known balance is outside the current
sample. An addition requires proof that the earlier snapshot covered
the relevant membership. Marking as seen prioritizes surviving saved
keys. Invalid balance types, conflicting identity fields or unreadable
amounts preserve the stored baseline. The older pool-share prefix
remains a separate compatibility task.

## 065 Watch reviews shortened identities explicitly

**Accepted 2026-11-29.** Account Watch saves full pool-share IDs in the
existing v1 store. A legacy shortened key can prove removal when its
prefix is absent from the verified current membership. A matching
prefix cannot establish continuity or an exact replacement. That
reading asks for review and keeps any independently proved changes.
The board and Changes panel share one review eligibility rule. Explicit
review writes the current complete keys within the existing sample
bound and gives each previously sampled prefix one slot before filling
spare slots. Ambiguous legacy pool reserve issuers use the same action.

## 066 Cache admission and Watch projection have separate scopes

**Accepted 2026-11-29.** The shared browser cache admits an issued
collection through its checked limit-one identity and shape rule.
Watch then projects the fields it needs. Missing digest-only fields
leave an unreadable Watch observation and preserve the prior baseline.
The admitted raw row remains available to asset detail and logos.
Rejected issuer evidence still evicts the exact rejected raw value.

## 067 Holder records reconcile all supplied identity witnesses

**Accepted 2026-11-29.** A holder row resolves to one checksum-valid
account or contract address. When the source supplies more than one
holder identity field, those fields must agree. Each supplied envelope
asset field agrees with the requested asset. Older responses may omit
the optional witnesses. Exact amounts, cursor rules and coverage keep
their own validation.

## 068 Explicit archive gaps take precedence over complete flags

**Accepted 2026-11-29.** The archive label and statement collector use
one partial-marker rule for explicit incompleteness, truncation or
missing ranges. Valid returned rows remain exportable with partial
coverage. A contradictory complete flag cannot certify an interval.

## 069 Account creation ledgers require an operation in a transaction

**Accepted 2026-11-29.** Account Origin uses the exact Stellar amount
parser for the starting balance. Its ledger requires a signed operation
TOID with a positive transaction order. Both supplied identifiers must
agree after decimal normalization. A single valid identifier remains
usable for older records. Failure to establish the operation ledger
leaves the independently reported creator, date and amount available.

## 070 Watch reviews only observed values

**Accepted 2026-11-29.** Validated balance and reserve collections can
prove membership changes. Other facts require a value in both readings.
Watch prompts review for a newly observed optional fact on a tracked
record and reports missing saved values as a limited comparison.
Marking as seen saves the values just read and carries older values with
their original dates. The existing v1 keys and bounds still apply. The
optional date map records only facts that predate the latest review. Flags require
all four Horizon booleans, and returned signer and threshold groups
must be complete to compare. A domain omitted by the account contract
is empty. An omitted issuer domain supplies no new evidence. The
[Horizon schema](https://github.com/stellar/go-stellar-sdk/blob/v0.9.0/protocols/horizon/main.go)
defines the compatible account fields.

## 071 A null optional ledger field supplies no new observation

**Accepted 2026-11-29.** For the closed ledger's transaction-set operation
count, maximum set size, and ledger header XDR, null and omission leave any
same-ledger observation already known intact. Zero remains a value.
REST and SharedWorker deliveries reach the same browser ledger projection.
The worker applies the same rule within its bounded history so newly
attached clients keep earlier evidence. Both worker identifiers version
together when its wire projection changes.

## 072 Account Origin separates creation from sequence evidence

**Accepted 2026-11-29.** Interpret only exact decimal sequence strings
in the signed 64-bit range. A known creation ledger matches the sequence
only on equality. An earlier sequence leaves the recorded creation
ledger available without the match label.

## 073 Frozen SDK comparisons require paired corpus coverage

**Accepted 2026-11-29.** The authorization and error-name checks share
one pairing authority. Both frozen reports must list the same unique
programs, address lists, recovered functions, and sets of successful
builds. Strict comparison requires at least one comparable SDK rebuild.
Each tool retains its own artifact checks and result report.

## 074 SDK assessment uses the checked-in fixture authority

**Accepted 2026-11-29.** The fixture inventory and native SDK assessment
share the manifest parser and digest check. The six original contracts
are checked before invoking Cargo. The lifter receives those verified
bytes through a private temporary file so a concurrent recapture cannot
change the input behind the recorded digest.

## 075 Live headers can fill a validator window gap

**Accepted 2026-11-29.** The REST window supplies the initial validator
header evidence. The shared live network can then add unseen sequences
that fit the retained window, including late headers. Check gap and
catch-up conditions after merging that evidence. Known and aged-out
sequences bypass repeat decoding.

## 076 Ambiguous legacy Watch values need a new observation

**Accepted 2026-11-29.** The v1 reader keeps the older values and their
dates. A supplied current value can start comparison for an older
signer fingerprint, flag summary, blank domain, incomplete threshold,
or malformed asset quantity that did not establish the prior fact.
Review acknowledges those values without declaring a change. For values
whose old and new spellings can be identical, the existing store carries
a bounded list of complete observations. A partial review certifies
only the fields it read. Independently established values keep their
normal comparisons.

## 077 Recorded operation times have one admission and ordering rule

**Accepted 2026-11-29.** Account and issuer origin reads share the same
offset-aware timestamp grammar. Display and raw evidence keep the
recorded spelling. Ordering and cutoffs compare UTC instants at the
precision provided, including fractional differences below a
millisecond. An invalid account creation date leaves the existing
sequence-ledger fallback available.

## 078 Example fixtures use their existing provenance pins

**Accepted 2026-11-29.** The default digest check verifies the original
WASM and reference source for every checked-in Stellar example. The
provenance file owns those digests. Unlisted or missing files fail the
check. The separate decompiler research capture retains its inputs and
output scope.

## 079 Account valuation shares market observation admission

**Accepted 2026-11-29.** The fallback uses the canonical issuer-qualified
pair and seven-day UTC request with a one-record limit. It validates
price grammar, row boundaries and reported pair witnesses through the
market history model. It preserves the direct and bridged quote order
and skips pairs with identical assets. Primary market snapshots and
the native CEX reference keep their existing roles.

## 080 Compact Market Terminal demand follows the selected panel

**Accepted 2026-11-29.** The responsive terminal keeps the accepted and
inspected panels mounted. Below its wide breakpoint, the selected
order book, trades or related-market panel owns its request and polling
key. The desktop layout can request all three. Shared price history
continues to serve the chart and market summaries.

## 081 Immutable transaction admission shares the detail contract

**Accepted 2026-11-29.** The relay checks a successful transaction detail
reply before retention. The lightweight [transaction identity model](../../src/lib/transaction-identity.ts)
enforces the same minimum fields as the browser detail and recognizes
the primary, inner and fee-bump hashes. Rejected replies use the existing
retryable invalid-payload response. Admitted JSON keeps its original bytes.

## 082 Saved asset rows share exact issuer and request ownership

**Accepted 2026-11-29.** The asset directory uses the checked limit-one
issuer query and shared cache decoder for saved issued assets. Native
aliases share the existing XLM row and require no issued lookup. The
directory checks its route and visibility before opening each bounded
group, and passes rate limits to the coordinated retry. Optional display
metadata is admitted independently from identity and quantity evidence.

## 083 SDK replay requires admitted evidence before publishing

**Accepted 2026-11-29.** A successful source replay requires at least one
corpus or regression case with checked identity, original bytes, source,
and rebuilt artifacts. A nonempty corpus must match the finished report's
program count. Validate required WASM builds before starting workers.
An unsupported SDK result can still retain verified instruction evidence.
Publish the replay report only after every requested source matches.

## 084 Validator catch-up uses guarded refresh

**Accepted 2026-11-29.** A new ledger turn can request automatic repair
using the same guard as other query refreshes. After a 429, only the
registered Retry action bypasses the held query. Confirmed leader rows
remain visible while repair waits for recovery.

## 085 Immutable records distinguish detail from verified partial evidence

**Accepted 2026-11-29.** The relay and detail pages share required field,
identity, cursor and time checks for exact ledger and operation records.
Complete replies retain their existing immutable cache lifetime. An exact
ledger close or operation parent reply can serve a narrow reader without
immutable retention. Rejected evidence stays retryable. Accepted bytes
retain their original serialized values. Ledger cursors support packed
and established plain sequence formats. Operation IDs remain exact
decimal strings, and an omitted outcome remains unknown.

## 086 Analytics and Account selectors use registered values

**Accepted 2026-11-29.** The Analytics workspace, breadcrumbs, and fixed
routes share their registered categories and section defaults. Unsupported
section and range strings use the existing fallback before arithmetic or
rendering. Well-formed metric identifiers keep their existing dynamic
behavior within the admitted route. Account selects registered tabs
and keeps its Activity fallback.

## 087 SDK rebuild reports use the compiler input pin

**Accepted 2026-11-29.** The [SDK roundtrip tool](../../scripts/check-sdk-roundtrip.mjs)
uses its exact rebuild pin as the authority for the generated Cargo dependency
and the reported SDK version. Preserve the independently pinned fixture
version as `inputSdk` alongside the fixture repository and commit. Host
conformance still reads the generated WASM at the existing sample paths.

## 088 Rich List shares use the ranking ledger

**Accepted 2026-11-29.** [Rich List](../../src/lib/rich-list.ts) admits ordered
ranks, exact balances and compatible coverage on each page of one ledger.
Use [ledger total admission](../../src/lib/ledger-detail-read.ts) for an exact
stroop denominator, with the burn-account balance from the approved ranks.
The ledger header defines the total as signed 64-bit stroops. [Stellar ledger XDR](https://github.com/stellar/stellar-xdr/blob/main/Stellar-ledger.x)
Supply without a valid observation stays unavailable. The relay keeps usable
partial ledger bytes out of the immutable cache so a corrected total can be
retried. A paged view holds the admitted snapshot until explicit refresh.
The current cursor is unpinned, so cross-ledger pagination is tracked in the
[Orion requirements](../upstream/ORION-SOTA-REQUIREMENTS.md#9-ledger-pinned-account-balance-rankings).

## 089 Pool trade cursor order bounds execution history

**Accepted 2026-11-29.** [Pool trades](../../src/lib/pool-trades.ts) compares
operation ID and trade index as exact integers. Rows descend within a page,
and continuations start strictly below the loaded tail. A valid cursor can
advance over an unverified execution, including when the execution ID and
cursor disagree. The displayed execution list retains its existing coverage
and retry behavior.

## 090 SDK readers pass owned verified input to the lifter

**Accepted 2026-11-29.** Both SDK rebuild commands pass their admitted fixture
bytes through a [shared private snapshot](../../scripts/native-lifter.mjs).
The source file can change between verification and native process launch.
The snapshot preserves the admitted input and is removed after the process
settles. Each caller continues to own its fixture manifest and output format.

## 091 Trade records share execution identity and recorded time

**Accepted 2026-11-29.** [Trade evidence](../../src/lib/trade-evidence.ts) owns
the raw identity, paging token, supporting Orion operation and exact recorded
time. Market recent trades and history reject contradictory pages before they
publish. Pool history can retain the pagination cursor of an unverified
execution. Exact source amounts, index aliases and legitimate relative
operation links remain available.

## 092 Automatic paging is owned by the committed footer

**Accepted 2026-11-29.** [Infinite scroll](../../src/components/explorer/infinite-scroll.tsx)
retires the preceding observer during the layout commit and ignores any
notifications it already queued. The new list state chooses whether to
arm another observer. Manual paging and already dispatched requests
keep their existing read ownership.

## 093 Account fallback prices share coordinated retry

**Accepted 2026-11-29.** The [account quote scheduler](../../src/hooks/use-visible-asset-quotes.ts)
holds new work immediately when a quote returns HTTP 429, keeps valid sibling
prices and resumes eligible assets through the shared Retry action. The failed
quote remains eligible and the scheduler keeps its two-request limit.
The browser and relay share the market history parser for the one-bucket quote.
An unverified relay reply keeps its original body without a cache lease.

## 094 Account detail verifies ownership at the read boundary

**Accepted 2026-11-29.** [Account detail admission](../../src/lib/account-detail-read.ts)
binds the response and its supplied aliases to the requested ledger account.
A muxed route keeps its incoming URL while its reads use the decoded base account.
The address encoding follows [SEP-23](https://github.com/stellar/stellar-protocol/blob/master/ecosystem/sep-0023.md).
Valid partial raw evidence can still serve Watch without occupying the mutable
detail cache. A confirmed HTTP 404 replaces the funded observation and allows
archived merge lookup until a valid account read restores the funded view.

## 095 Contract outcomes and coverage follow reported evidence

**Accepted 2026-11-29.** [Ranking metrics](../../src/lib/contract-rankings.ts)
admit outcome counts only when reported successes and failures reconcile to
the invocation total. Valid independent metrics remain available. The
shared archive coverage predicate marks both the count and the leadership
board partial when the collection head or an admitted continuation reports
a gap.

## 096 Trade pages verify the requested pair, venue and order

**Accepted 2026-11-29.** [Trade evidence](../../src/lib/trade-evidence.ts) owns
the reported pair and pool identity. A liquidity pool execution can omit
the pool ID. A trade's numeric operation and position establish strict
order within and across the requested market page. Both directions use
the same cursor comparison as pool history. The trade board's newest
reading uses the admitted order when execution timestamps tie.

## 097 Archive gaps propagate across effects and trade continuations

**Accepted 2026-11-29.** The [archive coverage predicate](../../src/lib/archive-coverage.ts)
gives explicit truncation and missing ranges precedence over a complete
flag. Transaction balance fallback withholds net totals when an effects
page reports a gap and keeps its raw rows inspectable. Scoped effects and
trade views report gaps on admitted continuation pages, including when
an independent archive summary is complete.
The current scoped effects readers share their page decoder with lazy relay
admission. Unverified pages keep their original JSON without occupying the
retry lease. The pagination flag has to be an actual boolean when reported.

## 098 Claimable identity and observed facts use one read contract

**Accepted 2026-11-29.** [Claimable balance admission](../../src/lib/claimable-detail-read.ts)
binds detail, previews, the relay and Watch to the requested hex identity,
including the established case alias. The paging token remains an opaque
cursor. The relay retains complete details for the existing mutable
lifetime and allows exact-ID sparse facts to return uncached. Watch
projects verified facts independently and keeps earlier observations
when a field is missing or malformed.
Detail replaces its prior observation after a confirmed HTTP 404. A
transient failure keeps the last verified observation available.
Amounts obey the signed 64-bit stroop bound and claimant lists are limited to
ten account destinations. [Stellar claimable balance XDR](https://github.com/stellar/stellar-xdr/blob/main/Stellar-ledger-entries.x)

## 099 SDK roundtrip publishes verified artifacts and their report together

**Accepted 2026-11-29.** The [roundtrip command](../../scripts/check-sdk-roundtrip.mjs)
verifies every pinned input before building. [Publication](../../scripts/sdk-roundtrip-output.mjs)
stages new files on the output filesystem, serializes publishers and
installs the receipt after its artifacts. Recoverable failures leave the
prior report and files in place. A newly unsupported sample retires only
the old binaries identified by recorded digests. Abrupt host termination
during publication can leave the lock and backup stage for manual recovery.

## 100 Compact market panels own the lifetime of amount tooltips

**Accepted 2026-11-29.** [Market trade amounts](../../src/components/explorer/market-trades-table.tsx)
retire their tooltip contents when the compact panel hides. Keep the
row, trigger and exact accessible description available across a panel
change. When Trades becomes active again, a new pointer or focus
interaction can open the tooltip. Desktop panels keep their existing
behavior.

## 101 Scoped trade history controls its relay lease

**Accepted 2026-11-29.** [Market trade requests](../../src/lib/market-detail.ts)
provide enough pair, venue and pagination evidence for the relay to use the
browser decoder. [Pool trade requests](../../src/lib/pool-trades.ts) establish
source pagination. The pool detail owns reserve and execution projection
because its window alone lacks the reserve snapshot. Pool pages follow
descending operations and increasing positions within one operation.
Rejected scoped pages preserve their raw response without a cache lease.
Complete traversal at a split operation needs [Orion continuation support](../upstream/ORION-SOTA-REQUIREMENTS.md#10-exact-liquidity-pool-execution-continuations).

## 102 Canonical current quote and issuer lookup checks run before caching

**Accepted 2026-11-29.** [Latest CEX prices](../../src/lib/cex-prices.ts) and
[exact issuer lookups](../../src/lib/stellar-model.ts) share their existing
decoders with the [relay](../../src/lib/orion-relay.ts). This applies to the
queryless latest price and the exact three-field limit-one asset request.
Verified bytes keep their previous lifetime. Rejected evidence keeps its
wire bytes and leaves Retry available. The same relay policy covers
checked mutable collection replies for effects and trade history.

## 103 Immutable transaction detail proves reported result consistency

**Accepted 2026-11-29.** [Transaction detail admission](../../src/lib/transaction-detail-read.ts)
shares decoded result evidence with the [transaction explanation](../../src/lib/transaction-evidence.ts).
An observed outcome must agree with the result code. A fee-bump result's
outer and inner codes must agree, and a supplied inner alias must agree
with the decoded inner hash when both carry exact hashes. Declared legacy
aliases and optional undecodable XDR retain their wire representation.
Operation and share-card hash readers use the [SDK-free identity module](../../src/lib/transaction-identity.ts).

## 104 Asset transfer coverage follows the whole loaded window

**Accepted 2026-11-29.** The [asset transfer adapter](../../src/lib/asset-transfers.ts)
preserves coverage extensions. Each admitted page participates in the
workspace's coverage display. Explicit provider gaps override complete
flags. Valid retained bounds label the first page's observation. Invalid
optional ledger bounds leave the movement rows available, and an inverted
range supplies no bound. The board uses the same exact seven-decimal
ledger units as its row admission.

## 105 Major pools keep verified rows through partial refresh failures

**Accepted 2026-11-29.** The [pool directory](../../src/components/explorer/pools-page.tsx)
reconciles the fixed IDs against the last settled read. Each admitted read
can replace a row and a confirmed 404 removes its row. A temporary failure
keeps that row available and marks coverage below the loaded sheet. A 429
uses the query's existing coordinated cooldown. Manual Retry forces reads
for all selected IDs so cache hits cannot prevent recovery.

## 106 App icon capture completes before output writes

**Accepted 2026-11-29.** The [icon generator](../../scripts/generate-app-icons.mjs)
checks its three fixed destinations before starting Chrome and again
before writing. It holds the three captures until rendering completes and
closes Chrome after a capture failure. An abrupt process or filesystem
failure during final writes can still interrupt publication. The command
and paths stay usable with the committed SVG and existing Chrome lane.

## 107 Asset transfer admission binds the requested asset exactly

**Accepted 2026-11-29.** The [asset transfer adapter](../../src/lib/asset-transfers.ts)
recognizes the explorer's native and issuer-qualified descending requests
and continues with their opaque cursors. The relay uses the same movement
decoder before retaining bytes. Rejected responses preserve their original
wire bytes and leave Retry available. Neighboring query shapes keep their
existing relay policy.

## 108 A returned market self link is evidence of the requested window

**Accepted 2026-11-29.** [Market history](../../src/lib/market-detail.ts) checks
the source and pair in an optional self link. It compares any reported
interval, bounds, order and limit with the request. Missing links and
legacy pair-only witnesses remain compatible. A next link represents
a different window and does not prove the current page's identity.

## 109 CEX candle pages use one request-bound decoder

**Accepted 2026-11-29.** The [CEX candle model](../../src/lib/cex-prices.ts)
checks a bounded page against its quoted currency, resolution, date window,
cursor and next link. The browser history loader and relay share this
boundary. Only the loader compares coverage, duplicate identities and
reported index totals across pages. Verified open and partial pages keep
their existing lease. Rejected pages retain their original wire bytes
without blocking Retry. The [transaction value tooltip](../../src/components/explorer/transaction-value.tsx)
uses the structural candle decoder for its one-day containing opener.
Closing and reopening can retry when that decoder rejects the response.

## 110 Watch follows the contract instance observation boundary

**Accepted 2026-11-29.** [Contract detail](../../src/lib/contract-detail.ts)
and [Watch](../../src/lib/watch-digest.ts) treat explicit `state_observed:false`
as a gap for archive status and instance expiry. Independent executable
and activity evidence remains available. Existing replies without the flag
and previously verified values remain compatible. Mark Seen keeps the
original observation dates for fields missing from the latest read.

## 111 All pools holds incompatible heads while paging

**Accepted 2026-11-29.** The [pool directory](../../src/components/explorer/pools-page.tsx)
proves compatible heads by their ordered exact IDs and continuation
boundary. The [infinite reader](../../src/hooks/use-infinite-explorer-read.ts)
can refresh a compatible head while keeping loaded pages. During a paged
window, an incompatible head stays pending until Latest adopts it. Adoption
retires the old continuation in the same action. Unpaged reads still update
passively. A retained provider revision is needed to prove a single
observation across all pages. [Orion requirement](../upstream/ORION-SOTA-REQUIREMENTS.md#11-snapshot-identity-for-the-mutable-pool-directory)

## 112 GitHub review checks bracket file pages with revision evidence

**Accepted 2026-11-29.** The [PR validator](../../scripts/check-change.mjs)
requires the same requested number, head, base and file count immediately
before and after paginated file collection. It validates the latest title
and body for the stable revision. Observed changes fail the check and
request a rerun. The local PR-file interface remains available.
[GitHub REST API description](https://github.com/github/rest-api-description/blob/main/descriptions/api.github.com/api.github.com.json)

## 113 Asset transfer continuations are scoped to the admitted tail

**Accepted 2026-11-29.** The [transfer decoder](../../src/lib/asset-transfers.ts)
compares a supplied next link with the requested Orion route, filters and
last returned cursor. The browser and relay pass the actual request. An
empty continuing page or a repeated request boundary fails the read. Older
replies can omit the link and use their admitted tail. Opaque cursor order
remains provider evidence.

## 114 Global payments and effects share relay admission

**Accepted 2026-11-29.** The [global feed model](../../src/lib/global-transfer-records.ts)
checks the exact cursor and descending page before the browser renders it or
the relay retains it. The rule applies to the explorer's canonical requests.
The relay returns rejected wire bytes without keeping a lease.

## 115 DEX price histories share aggregation evidence

**Accepted 2026-11-29.** [Aggregation evidence](../../src/lib/trade-aggregation-evidence.ts)
owns the timestamp, decimal average and optional source witness used by
bounded Markets and open-ended pool and asset price charts. Features keep
their own bucket ranges. Provisional averages that are absent remain
unavailable.

## 116 Market window walks follow shared history scope

**Accepted 2026-11-29.** The [market history hook](../../src/hooks/use-market-history.ts)
uses the shared pause, visibility and teardown contract for its bounded
workers. An unsettled read belongs to its selected window across pause and
resume while its scope is live. Effect replay starts a fresh read if teardown
canceled the prior one. If the settled window ends before the current
completed UTC bucket, the chart asks for the newer period. Custom ranges
retain their exact end.

## 117 Operation detail reconciles its reported parent

**Accepted 2026-11-29.** [Transaction detail](../../src/lib/transaction-detail-model.ts)
checks the parent hash and uses the ledger, application order and operation
index for ordinal proof. Conflicting modern evidence cannot supply a parent
position or a committed movement. Legacy opaque parent tokens preserve
hash-linked details without proving an ordinal. Both raw records retain
their source form. [Stellar operation IDs](https://github.com/stellar/stellar-protocol/blob/master/ecosystem/sep-0035.md)

## 118 Decompiled browser release binds its license evidence

**Accepted 2026-11-29.** The [artifact tool](../../scripts/build-decompiler.mjs)
checks the shipped license against the auditor source and records the
generated third-party notice digest in the active manifest. The public
engine's hash-named URL, worker version and artifact bytes stay compatible.
The digest detects drift relative to the tracked release manifest.

## 119 Loaded record windows reject earlier cursors

**Accepted 2026-11-29.** The [infinite reader](../../src/hooks/use-infinite-explorer-read.ts)
checks a continuation against the exact cursors already consumed by the
current window, including an explicit starting cursor. A repeated cursor
rejects the candidate page before its rows enter the list. Retry reads the
same boundary while preserving accepted rows. Individual decoders retain
their request and response checks. The [relay](../../src/lib/orion-relay.ts)
shares concurrent opaque Markets and asset transfer cursor reads while
leaving each completed cursor response eligible for a new upstream read.

A change of request path retires pending continuations even when the hook
stays mounted. A distinct selected path drops the old tail, and temporary
suspension can keep its accepted pages under the existing window rules.
A continuation bypasses the browser response cache, which can still hold
bytes from a retired attempt. Simultaneous reads continue to share a flight.

## 120 Confirmed pool absence supersedes cached detail

**Accepted 2026-11-29.** [Pool detail](../../src/components/explorer/pool-detail.tsx)
checks the exact pool before retaining it in the browser query cache. A
confirmed HTTP 404 settles the detail as absent and retires its chart and
activity scope. Transient failures retain the last admitted pool. Retry uses
the same pool identity, including after a confirmed absence.

## 121 Operation preview uses recorded evidence

**Accepted 2026-11-29.** The [operation reader](../../src/lib/operation-detail-read.ts)
owns the operation identity and metadata tests for detail and hover preview.
Preview shows a labelled reported outcome when the wire field is boolean
and otherwise shows it as unavailable. The detail route owns the parent
reconciliation. Opening a preview uses one operation read.

## 122 Mutable pool detail uses shared identity and reserve admission

**Accepted 2026-11-29.** The [pool evidence reader](../../src/lib/pool-detail.ts)
owns canonical pool identities and exact reserve validation. The [relay](../../src/lib/orion-relay.ts)
applies those checks to query-free exact detail requests. A foreign identity
fails the read. A matching partial reply can still serve Major pairs as an
unpriced row, without a relay lease. Verified reserve replies retain the
normal mutable lease and exact wire bytes. Detail, Watch and preview use
the same reserve admission. The preview keeps unreported ancillary facts
unavailable.

## 123 Operations route and records share their family vocabulary

**Accepted 2026-11-29.** The [activity route selector](../../src/lib/activity-route.ts)
owns the supported Operations family values and labels. A supported legacy
family link can select Records. An unsupported shorthand leaves Overview
selected. An explicit Records link keeps Records open and falls back to
All operations for an unknown family. The network provider uses the same
selector to decide whether the raw operation feed is needed. Transactions
retain their existing shorthand interpretation.

## 124 Explicit gaps override contract activity completeness

**Accepted 2026-11-29.** The [archive coverage model](../../src/lib/archive-coverage.ts)
requires an affirmative completeness flag and no explicit gap for complete
coverage. Rolling contract rows and catalog totals preserve observed counts
while withholding a full-period success rate under partial coverage.
Caller cohorts retain observed positive results and treat an unindexed zero
as unknown when the collection reports a gap. The chosen policy preserves
the distinction between a catalog total, a recorded cohort and an estimate.

## 125 All history narrows only on a verified origin

**Accepted 2026-11-29.** The [account window reader](../../src/lib/account-history-window.ts)
and the [issuer origin reader](../../src/lib/asset-history-origin.ts) require the
shared complete-coverage predicate before using an earliest record as a
lower bound. The issuer schema keeps reported truncation and missing ranges.
Unverified origins use the existing broad fallback. Explicit Account ranges
skip origin discovery. A verified issuer date can still bound the reads
for a Market range.

## 126 Account charts use verified aggregate buckets

**Accepted 2026-11-29.** The [Account activity model](../../src/lib/account-activity.ts)
owns the verified aggregate and its UTC range. The mounted chart has no row-based
fallback. The [row reader](../../src/hooks/use-account-activity.ts) keeps the exact
cursor, admitted records and oldest timestamp used for Transactions spam
filtering. The unused chart projection and coverage bookkeeping are retired.

## 127 Ledger preview uses exact close evidence

**Accepted 2026-11-29.** The [ledger reader](../../src/lib/ledger-detail-read.ts)
verifies the requested sequence, close time and any supplied paging token.
Preview shares full detail's hash grammar and displays an unavailable hash
when the close is valid but the hash is absent or malformed. The
[browser preview loader](../../src/lib/stellar.ts) makes one ledger read.

## 128 Decompiler publication can restore the previous release

**Accepted 2026-11-29.** The [artifact generator](../../scripts/build-decompiler.mjs)
serializes publication and stages replacements and backups in the output
directory. It publishes the manifest last and reverses applied writes on a
caught failure. Previously published engine files stay available. Failed
rollback preserves recovery files. Abrupt process termination remains a
manual recovery case.

## 129 Saved contracts share one scoped reader

**Accepted 2026-11-29.** The [saved-contract hook](../../src/hooks/use-saved-contracts.ts)
serves the current and archived routes. Its four-record batches follow the
active view, browser visibility and pause scope. Started shared requests can
finish while the former consumer stops starting more work. A typed 429
enters the shared retry flow immediately. Returned rows must match the
saved address, including any supplied legacy alias.

## 130 Research workers verify the bytes they consume

**Accepted 2026-11-29.** Both [research worker input reads](../../scripts/decompiler-worker-inputs.mjs)
check the contract buffer against the recorded contract hash and the engine
buffer against the release manifest digest. They run the verified buffers
directly. The owning runners retain their existing artifact, timeout and
output contracts.

## 131 Transaction records share one admission reader

**Accepted 2026-11-29.** The [transaction reader](../../src/lib/transaction-detail-read.ts)
owns detail admission for the relay, Transaction and Operation pages, and
the hover preview. The preview displays the checked numeric ledger and links
to the requested hash or fee-bump alias. Its import stays behind preview access
to keep transaction evidence out of the shared shell's eager imports.

## 132 Contract Calls bridge live heads by operation ID

**Accepted 2026-11-29.** The [infinite reader](../../src/hooks/use-infinite-explorer-read.ts)
can compare finalized order independently from the transport cursor. The
[Calls workspace](../../src/components/explorer/contract-call-workspace.tsx)
uses its exact decimal operation IDs for overlap checks. HTTP continuations
keep the supplied cursor or the existing ID fallback. A proved overlap keeps
the current window and its rolled-off rows available.

## 133 Claimable Overview verifies every page in its sample

**Accepted 2026-11-29.** The [sample reader](../../src/lib/claimable-sample.ts)
admits at most 600 records. Each descending compound cursor binds the row's
last modified ledger and balance ID. The next link has to match that page's
tail and request scope. Repeated IDs or unverifiable pages fail the sample
and leave the last admitted board available for retry. The relay caches
verified heads and shares uncached continuation reads. The view owns one
active walk and suspends queued pages during pause, hiding or navigation.

## 134 Record previews return only the displayed facts

**Accepted 2026-11-29.** The [preview reader](../../src/lib/entity-preview.ts)
serves six mounted record kinds and returns a title and three facts. The
hover control imports it on demand. Account and Contract addresses use the
[Address link](../../src/components/explorer/address.tsx) for labels and navigation.
The native preview uses the checked [ledger supply](../../src/lib/ledger-detail-read.ts)
and presents the admitted decimal string.

## 135 One active history walk belongs to each mounted query

**Accepted 2026-11-29.** [History scope](../../src/hooks/use-history-scope.ts)
owns the abort-aware loader for Assets Watchlist, Saved Contracts,
Claimable Overview and Market history. Pause and resume attach to the
same walk. Retiring a scope aborts its queued work, and reattachment can
start a fresh walk after cleanup. Each feature still supplies its own
query key, cache policy and validation.

## 136 Holder Distribution checks populations and atomic amounts

**Accepted 2026-11-29.** The [distribution decoder](../../src/lib/asset-aggregates.ts)
admits balance ranges and totals with exact arithmetic. Complete snapshots
reconcile positive bucket counts and amounts to the certified population.
Complete top rows must fit that population and leave at least one atomic
unit for each other positive holder. Explicit gaps permit admitted bucket
observations with a partial coverage label. The exact relay path uses the
same decoder before retaining a response.

## 137 SDK regression receipts follow verified staged evidence

**Accepted 2026-11-29.** The [SDK regression runner](../../scripts/check-sdk-regressions.mjs)
snapshots generated inputs for the native lifter, builds a private batch,
and rechecks retained artifacts before the shared publisher installs them.
The serialized publisher switches the receipt last and preserves earlier
evidence when compilation or verification fails.

## 138 The largest-holder share requires compatible bucket evidence

**Accepted 2026-11-29.** The [holder decoder](../../src/lib/asset-aggregates.ts)
admits a complete Top 1 claim only within the highest occupied positive
bucket's possible range. The lower bound rounds the bucket average up to an
atomic unit. The upper bound fits its explicit maximum and leaves every
other member at least the bucket minimum. Conflicting complete claims fail
admission. The widget uses the admitted percentage from the decoder.

## 139 Fixture capture publishes the digest manifest last

**Accepted 2026-11-29.** The [fixture capture runner](../../scripts/check-decompiler-fixtures.mjs)
reads and transforms all source bytes before publication. An exclusive lock
serializes publishers. Staged backups and replacement bytes share the corpus
filesystem. The manifest switches last, and a caught write failure restores
previous files. Extensionless staging files stay outside fixture discovery.
The capture maintains its own publication because the engine's Docker
mount contract and the SDK publisher's retirement rules differ.

## 140 Contract daily charts share the scoped series reader

**Accepted 2026-11-29.** The [daily reader](../../src/hooks/use-contract-pulse.ts)
serves both Overview and Insights in the existing yearly chunks. A typed
429 settles the composite refresh through shared recovery while other
transport reads finish. The chart retains the previous accepted observation.
Coordinated retry bypasses the settled cache for each exact chunk and keeps
existing in-flight reads shared. Ordinary partial success keeps admitted
periods with the existing partial-period notice.

## 141 Pool Activity verifies each page at read and cache admission

**Accepted 2026-11-29.** The [pool activity decoder](../../src/lib/pool-activity.ts)
checks the exact pool, descending operation IDs, paging boundaries and
reported links. A direct deposit or withdrawal needs a matching pool ID.
Routed activity can use the pool-scoped endpoint as provenance when an
individual row lacks a single-pool witness. The browser and relay share the
decoder. Rejected extensions leave accepted rows available for retry.

## 142 Daily asset transfer leases require a verified window

**Accepted 2026-11-29.** [Asset aggregates](../../src/lib/asset-aggregates.ts)
own the native or issuer-qualified request and the daily decoder. Orion's
inclusive query end corresponds to the exclusive UTC response boundary.
The shared [recorded time comparison](../../src/lib/recorded-chain-time.ts)
checks midnight without losing submillisecond precision. When supplied,
the self link and exact retention bounds agree with the
request and snapshot. The browser and relay share admission. The complete
window label requires all selected days and no reported archive gaps.
Verified daily observations stay available in a partial window.

## 143 Recipient deadlines follow the union of eligible conditions

**Accepted 2026-11-29.** [Claimable insights](../../src/lib/claimable-insights.ts)
check the selected recipient predicates at the same exact transition time.
Claimable Overview reports the next transition when all those recipients
become ineligible. Individual and sponsor windows use the same boundary
evaluation on their own predicates.

## 144 Contract charts admit exact daily chunks

**Accepted 2026-11-29.** The [contract analytics decoder](../../src/lib/contract-analytics.ts)
checks unique dates within each requested chunk and reconciles optional
contract, interval and UTC boundary witnesses. The scoped reader uses it
before browser cache retention and the relay uses it before its own lease.
Overview and Insights retain their existing sparse series and recovery
behavior for admitted chunks.

## 145 SDK getter case plans require full program identities

**Accepted 2026-11-29.** The [getter case generator](../../scripts/build-sdk-getter-cases.mjs)
validates the nonempty list of distinct program digests before reading or
publishing cases. Its explicit setter comparison applies to the exact
reviewed archived program. The locked host suite consumes the generated
case plan.

## 146 Network statistics observe completed UTC days

**Accepted 2026-11-29.** The [Network facts decoder](../../src/lib/network-facts.ts)
compares each provider-confirmed day with the UTC day containing the query
observation time. Capacity and fees share the rule. The newest admitted
observation anchors the chart, and unreported dates appear as gaps.

## 147 Orion JSON keeps its original capture time through cache hits

**Accepted 2026-11-29.** The relay stores the time it starts the upstream
request alongside the original JSON body. The browser stores both in
its existing cache entry. A reader without a relay timestamp uses the
original browser request start. Query settlement time remains separate
for refresh and interface bookkeeping. The shared cache decoder supplies
capture time to the daily Network charts and the Account Flow head.
The charts admit completed dates before that UTC day, ignore provisional
rows and leave date-anchored gaps on contradictory normalized points.
[Orion relay](../../src/lib/orion-relay.ts) · [Explorer query](../../src/hooks/use-explorer-query.ts) · [Network facts](../../src/lib/network-facts.ts)

## 148 Claimable eligibility advances at exact local boundaries

**Accepted 2026-11-29.** The Claimable views index unique predicate
transition times for the loaded balances. One local timer wakes at the
next transition or minute and resumes from the current time when the
tab becomes visible. Chain pause still controls I/O. Record ages and
chain freshness retain their existing clocks.
[Claimable model](../../src/lib/claimable-insights.ts) · [Local observation hook](../../src/hooks/use-claim-observation.ts)

## 149 Contract Storage refreshes hash-bound code lifetime

**Accepted 2026-11-29.** Code lifetime can change while a contract keeps
the same deployed WASM hash. The Storage workspace refreshes that
lifetime on its visible cadence. Admission requires current executable
identity. A failed refresh keeps the last verified observation and
shows its status while retry follows the existing query controls.
[Contract expiry reader](../../src/hooks/use-contract-expiry.ts)

## 150 Frozen SDK comparisons require producer-pinned inputs

**Accepted 2026-11-29.** A saved case pairs the two expected contract
identities with their producer receipts. Both comparison tools check
the source and rebuilt bytes they consume and validate the rebuilt
module before a report can replace the prior one. Authorization checks
whole binaries and the error-name report compares executable sections.
[Frozen rebuild checks](../../scripts/frozen-rebuild-comparison.mjs)

## 151 Daily metrics reconcile their observations at exact precision

**Accepted 2026-11-29.** Capacity compares the reported decimal strings
before projecting a visual value. An inverted mean and peak leave a gap.
Daily and recent fees share one ordered-rank reader. Daily charts display
the reported ranks outside any inversion. Recent fee suggestions require
a complete, ordered ladder. A lower rolling median has its own comparison
with the latest ledger base fee.
[Network facts](../../src/lib/network-facts.ts) · [Fee market](../../src/lib/fee-market.ts) · [Unsigned decimal arithmetic](../../src/lib/unsigned-decimal.ts)

## 152 Transaction DEX valuations use admitted completed observations

**Accepted 2026-11-29.** Transaction reference prices share the same bounded
market aggregation evidence reader. Pair, time grid, source witnesses and
plain numeric grammar establish eligible buckets. A read's original capture
and the provider's provisional marker constrain the selected completion.
The relay applies admission to the explorer's exact transaction query.
The day request covers the same two preceding buckets the selector can use
at midnight. Exact admission still covers the previous request for open tabs.
[Aggregation evidence](../../src/lib/trade-aggregation-evidence.ts) · [Transaction valuation](../../src/lib/transaction-value.ts)

## 153 Compare respects the active contract executable

**Accepted 2026-11-29.** Code and Compare use the same active-hash conflict
check across the verified summary and admitted artifact. Compare stays
unavailable until the observed hashes agree. Explicit Retry refreshes the
affected artifact through its normal cache boundary.
[Contract identity](../../src/lib/contract-detail.ts) · [Compare workspace](../../src/components/explorer/contract-compare.tsx)

## 154 Lifter fixture publication follows verification of the staged lanes

**Accepted 2026-11-29.** The fixture builder stages the five generated lanes
and verifies the core comparison before publishing. The recoverable
publisher replaces the receipt last and restores prior files on caught
publication failures. Target caching and native conformance paths follow
their existing contracts.
[Lifter fixture builder](../../scripts/build-lifter-fixtures.mjs) · [File publisher](../../scripts/sdk-roundtrip-output.mjs)

## 155 Contract analytics distinguishes counts from chart measurements

**Accepted 2026-11-29.** Daily invocation, failure and caller counts and
weekly cohort account counts share the exact Contract count parser with
rankings and directory rows. Unavailable counts stay as gaps. Resource
medians accept finite chart coordinates in plain decimal form. The fee chart
uses the shared exact decimal sum and keeps its existing normalized strings.
[Contract analytics](../../src/lib/contract-analytics.ts) · [Contract count parser](../../src/lib/contract-count.ts)

## 156 Established pagination follows the verified ranking snapshot

**Accepted 2026-11-29.** The normalized ranking envelope identifies the
head, continues its accepted pages and scopes the table's reveal control.
The same envelope admits continuations. A refresh within the snapshot
preserves loaded pages and a focused retry. A new snapshot retires the
previous pages, error and pending result, and begins at its own cursor.
Continuation reads forward Retry and skip the relay's response lease.
The mounted ranking head supplies the snapshot witness for those pages.
[Ranking admission](../../src/lib/asset-ranking.ts) · [Asset directory](../../src/components/explorer/asset-directory.tsx)

## 157 Faithful replay publishes one verified batch

**Accepted 2026-11-29.** The replay stages its input bytes, builds,
fixtures and host checks together. One output lock protects the mutable
Cargo target through artifact admission and publication. The nested
fixture builder shares the lock for its cache directory. Publication
uses the recoverable file publisher and commits the parent receipt after
the nested receipt. Failed attempts keep their diagnostics in the stage.
The output guard compares physical directory identities before building
so an alias cannot replace the retained corpus or its pinned inputs.
[Faithful replay](../../scripts/verify-faithful-roundtrip.mjs) · [File publisher](../../scripts/sdk-roundtrip-output.mjs)

## 158 Transaction operations use admitted parent evidence

**Accepted 2026-11-29.** Expanded rows and full transaction detail use
one operation page decoder. It reconciles hashes, execution outcome and
operation TOIDs against the admitted parent. A witnessed position must fit
the operation count. Older IDs can carry row facts without furnishing a
position. A preview metadata response that
changes the primary hash needs the same verified application token as its
row. The relay shares in-flight reads and leaves the exact operation page
lease to the browser with its parent evidence.
[Transaction operation reader](../../src/lib/transaction-operation-read.ts) · [Row inspector](../../src/components/explorer/transaction-row-inspector.tsx)

## 159 Contract cohorts reconcile each reported week

**Accepted 2026-11-29.** The analytics model reconciles counts by cohort
start and by return week. Agreement preserves one row and conflicting
measurements leave gaps. An unavailable denominator leaves the associated
rates blank. A measured provisional return keeps its status regardless of
arrival order.
[Contract analytics](../../src/lib/contract-analytics.ts)

## 160 Holder concentration follows exact loaded balance order

**Accepted 2026-11-29.** The holder model parses atomic balances once
and orders them for running shares and concentration. The table shares
that order and retains the index's position field. Its sort control
changes the display order without changing the board measurements.
[Holder model](../../src/lib/asset-holders.ts)

## 161 Ledger rows and fees share transaction membership

**Accepted 2026-11-29.** The Ledger transaction decoder checks the requested
sequence, reported transaction ledger, known application tokens and page
links. The table and fee walk reject overlapping hashes and tokens across
the same window. A verified head can enter the relay cache. Continuations
need the previous window's evidence before the browser admits them.
[Shared transaction reader](../../src/lib/transaction-collection-read.ts) · [Ledger workspace](../../src/components/explorer/ledger-detail.tsx)

## 162 Contract call pages reconcile the requested scope

**Accepted 2026-11-29.** Contract Activity and Overview share invocation
admission. It checks the contract, an explicitly requested function or
outcome, and known operation ID witnesses. Opaque cursor tokens keep their
transport role. Relay head caching requires a verified page and a mounted
window owns continuation admission.
[Contract call evidence](../../src/lib/contract-detail.ts) · [Calls workspace](../../src/components/explorer/contract-call-workspace.tsx)

## 163 Account history origins and daily buckets use UTC evidence

**Accepted 2026-11-29.** Both All account history readers use the UTC day
of the earliest verified operation. The analytical history reader admits
calendar dates and timestamps at exact UTC midnight. It normalizes offset
spellings to the same day and leaves repeated observations as gaps while
retaining unique neighboring days.
[Account history windows](../../src/lib/account-history-window.ts) · [Analytical history](../../src/lib/analytics-model.ts)

## 164 Rebuild counts require admitted WASM artifacts

**Accepted 2026-11-29.** The offline contract roundtrip checks Cargo success,
unchanged generated source and valid reported WASM before a positive control
or contract counts as recompiled. Exact byte matches use the same predicate.
A valid rebuild with different bytes still counts separately.
[Offline roundtrip runner](../../scripts/verify-contract-roundtrip.mjs)

## 165 Account payment dates follow the recorded instant

**Accepted 2026-11-29.** The Payments chart and cutoff use one UTC day
per admitted timestamp. Account All-history and the analytical UTC bucket
reader reuse the conversion and keep their feature-specific checks.
[Recorded chain time](../../src/lib/recorded-chain-time.ts) · [Account Payments](../../src/components/explorer/account-secondary-views.tsx)

## 166 Transaction effect totals require parent membership

**Accepted 2026-11-29.** The shared effect reader checks the available
transaction hash, canonical application position, and operation evidence.
Older rows without enough parent evidence remain inspectable and leave the
balance view partial. Continuations reject repeated effect identities even
when the wire spellings differ. The relay shares in-flight transaction
effect reads and defers the response lease to parent-aware admission.
[Effects model](../../src/lib/effects.ts) · [Orion relay](../../src/lib/orion-relay.ts)

## 167 Ledger operation tables and exports share admitted rows

**Accepted 2026-11-29.** The Ledger Operations reader checks ledger
membership, descending order and continuation identity. The table and CSV
consume that same window. The relay uses the same page admission before
leasing an exact head. Rejecting a continuation keeps earlier verified rows
and permits recovery from the same cursor.
[Ledger operation reader](../../src/lib/ledger-operation-read.ts) · [Scoped Operations](../../src/components/explorer/scoped-operations.tsx)

## 168 Offline roundtrip publication binds counts to the whole batch

**Accepted 2026-11-29.** The standalone runner owns a private stage under
its locked output. It rechecks all staged evidence after the last build,
publishes the receipt after its artifacts, and retains the previous
published batch after a custody failure. Replay refuses publication when
a generated file would replace a saved Orion record through its original
path or a symlink.
[Offline roundtrip runner](../../scripts/verify-contract-roundtrip.mjs) · [File publisher](../../scripts/sdk-roundtrip-output.mjs)

## 169 A browsed transaction snapshot owns its passive read pause

**Accepted 2026-11-29.** Transaction Records shares its snapshot state
with the infinite reader. The query's established pause logic retires
pending passive settlements and stops refreshes until Show latest. The
accepted continuation remains usable while the head is held.
[Transaction Records](../../src/components/explorer/transaction-records.tsx) · [Shared query](../../src/hooks/use-explorer-query.ts)

## 170 An incomplete roundtrip preserves claimed publication files

**Accepted 2026-11-29.** The offline runner derives previously claimed
artifacts from recognized receipt entries and stable sample paths. If a
claimed file still exists and its replacement is unavailable, the publisher
retains the previous receipt and its artifact set. The new run leaves its
partial report in the stage. Valid byte mismatches keep their evidence.
[Offline roundtrip runner](../../scripts/verify-contract-roundtrip.mjs) · [File publisher](../../scripts/sdk-roundtrip-output.mjs)

## 171 Mobile controls share one bottom bar inset

**Accepted 2026-11-29.** The shell uses the mobile bar's height and safe
area for workspace padding and root scroll clearance. The Account snapshot
uses that inset to size its two-column board on short phones. The board
keeps its normal card order and restores regular rows at larger heights.
[Layout tokens](../../src/app/globals.css) · [Layout guide](../LAYOUT-SYSTEM.md)

## 172 Classic Account Payments require a recorded account role

**Accepted 2026-11-29.** The Payments browser and relay validate classic
rows against the requested account. Explicit sources, destinations and
sponsors use the existing base-account identity for muxed forms. Sponsored
rows remain inspectable. Counterparties and direction require an actual
sender or recipient role. Other operation families can advance the archive
cursor while the classic view derives summaries from admitted classic rows.
[Account payment reader](../../src/lib/account-payment-read.ts) · [Account Payments](../../src/components/explorer/account-secondary-views.tsx)

## 173 Account payment roles serve all three read modes

**Accepted 2026-11-29.** The account payment reader owns list, Flow, and
joined statement requests. List and Flow admit related pages before
counting rows. The statement collector checks membership before updating
time, cursor, or coverage and keeps its verified prefix on rejection.
The CSV uses the same account roles for direction and preserves recorded
endpoint spellings. The relay defers joined and continuation admission
to the relevant reader. A supplied active next link in list or Flow must
match the exact account, mode, and admitted tail cursor. Statements derive
continuation from their last admitted row.
[Account payment reader](../../src/lib/account-payment-read.ts) · [Statement collector](../../src/lib/account-statement.ts)

## 174 Top-100 compilation uses worker source evidence

**Accepted 2026-11-29.** Each generated source lane enters compilation
only after its bytes match the worker's captured source digest. The same
digest controls the check after compilation. A missing or changed lane
keeps its failed result and the other lane can still compile. The source
replay consumer can verify the receipt against the same recorded bytes.
[Top-100 runner](../../scripts/check-top-contracts.mjs) · [Source replay](../../scripts/replay-sdk-sources.mjs)

## 175 Statements attribute joined metadata and movements to their owners

**Accepted 2026-11-29.** Both statement formats reconcile explicit
transaction hashes before using joined memo or outcome evidence. The
operation retains its independent facts and older joins retain the existing
behavior when a hash is absent. A Soroban payment row requires a typed
movement with a matching account endpoint. A transfer can match either end.
Mint credits and burn or clawback debits require their recorded end. The
admitted operation still contributes to archive coverage when none of its
movements matches the account.
[Statement model](../../src/lib/account-statement.ts)

## 176 Flow reports archive coverage for the admitted payment window

**Accepted 2026-11-29.** Flow uses the shared archive interpreter for its
head and accepted continuation pages. The same coverage appears above the
board and in the evidence scope. Pagination describes whether the response
has ended. Archive coverage describes the history Orion says it could serve.
The evidence keeps the captured head time and available movements.
[Flow workspace](../../src/components/explorer/account-flow-view.tsx) · [Archive coverage](../../src/lib/archive-coverage.ts)

## 177 Joined Transaction Records use witnessed positions and operation cursors

**Accepted 2026-11-29.** The relay and browser share admission for the exact
joined head. Known operation positions must agree with their parent. The
same position check serves direct transaction operation reads. Supplied row
cursors and active next links must agree with the admitted operations. The
same decoder checks every page in strictly descending operation order, with
the requested cursor as the upper bound for a continuation. Distinct
operations of the same transaction can span pages.
[Joined records model](../../src/lib/transaction-records.ts) · [Operation TOIDs](../../src/lib/operation-toid.ts)

## 178 Active decompiler engines declare only hosted imports

**Accepted 2026-11-29.** Build and publication verify the compiled engine's
import descriptors alongside its required exports. The active release can
request the worker's progress function or use no imports. The release
check keeps its existing digest and inventory rules for retained engines.
[Release generator](../../scripts/build-decompiler.mjs) · [Browser worker](../../public/decompiler/worker.js)

## 179 Account operations share recorded participant evidence

**Accepted 2026-11-29.** Activity and Operations statements reuse the
classic payment role check and admit ManageData through its recorded
source or sponsor. The Activity decoder checks a whole page before it can
advance an observed bound. An SDK announcement can trigger a read after the
same role check, and only a REST page can supply rows. The relay leases a
verified Activity head. Continuations and joined statements are admitted
by their consumers. Statements retain the verified prefix when a later
record fails membership. Operations CSV leaves the outcome blank when
explicit booleans for the verified parent disagree. Transactions keeps
rows outside the admitted Activity bounds pending when the evidence read
fails. Its retry resumes the same request, and the pending status respects
the selected origin.
[Account participant evidence](../../src/lib/account-payment-read.ts) · [Activity reader](../../src/lib/account-activity-read.ts) · [Statement model](../../src/lib/account-statement.ts)

## 180 Top Contracts compiles into a private output directory for each lane

**Accepted 2026-11-29.** Each Stellar CLI invocation must produce its
own WASM before it can contribute to the receipt. The runner verifies the
module and the pinned source, then saves the validated byte buffer to both
established output paths. A successful process with no output leaves its
status visible and fails artifact admission. The other lane can still
contribute independent evidence.
[Top Contracts runner](../../scripts/check-top-contracts.mjs)

## 181 Account Activity pages stay in their requested scope

**Accepted 2026-11-29.** The Activity decoder binds active links to the
account, day, optional snapshot and admitted physical tail. It compares
supplied position and time evidence before admitting a page. Dated rows
require a recorded timestamp in the selected UTC day. An unpinned request
can use an agreeing reported ledger ceiling for that page while continuing
with the unpinned query. The mounted reader remembers consumed cursors
and the oldest admitted position, including the first one learned in a
staged refresh. It rejects a replay or a newer continuation before
replacing any bounds. Legacy hour and day filters share recorded UTC
normalization.
[Activity reader](../../src/lib/account-activity-read.ts) · [Mounted window](../../src/hooks/use-account-activity.ts) · [Recorded time](../../src/lib/recorded-chain-time.ts)

## 182 Statement cursors identify the admitted operation

**Accepted 2026-11-29.** Both statement modes reconcile an explicit
decimal paging token with the row's supplied identity before advancing
the scan. The shared identity parser admits normalized equivalence.
Supported omitted fields keep their existing fallback. A mismatch leaves
the verified prefix and reports partial coverage.
[Statement collector](../../src/lib/account-statement.ts) · [Operation identity](../../src/lib/operation-detail-read.ts)

## 183 Top Contracts results require archived original custody

**Accepted 2026-11-29.** Both build lanes compare interfaces against the
same digest-checked original. The runner rechecks archived originals
after all subprocesses and excludes affected programs from final counts.
An explicit input failure also stops source replay and frozen comparison,
including when the file has since been restored. Older admissible reports
retain their existing interpretation.
[Top Contracts runner](../../scripts/check-top-contracts.mjs) · [Comparison admission](../../scripts/frozen-rebuild-comparison.mjs) · [Source replay](../../scripts/replay-sdk-sources.mjs)

## 184 Joined Transaction Records check parent evidence before admission

**Accepted 2026-11-29.** Outer transaction hashes in Records and statements
use the same evidence rule. Records checks the supported ledger range and
explicit operation outcome before the relay can retain a head. Operations
that report the same parent must agree in a page and across the admitted
continuation window. The projector uses the same parent signature. Older
omitted outcomes remain unverified and compatible boundary groups can
complete as their operations arrive.
[Outer transaction evidence](../../src/lib/transaction-identity.ts) · [Joined model](../../src/lib/transaction-records.ts)

## 185 Account Activity gives each failed read one recovery control

**Accepted 2026-11-29.** The hook exposes the failed target. Activity places
the recovery for a head above the table and the recovery for a continuation
at its footer. The same focused button remains available during the request.
Successful recovery restores focus to the activity region if the reader has
kept focus on Retry. Automatic paging suspends through failure and uses the
admitted continuation count to advance, including when a successful page
adds no visible matches.
[Activity workspace](../../src/components/explorer/account-history.tsx) · [Activity reader hook](../../src/hooks/use-account-activity.ts)

## 186 Frozen comparison pins both original archives

**Accepted 2026-11-29.** The shared comparison input check verifies original
WASM by digest in both archives, then reconciles the generated instruction
sources. The error-name comparison inspects the same checked current bytes.
The original requirement also applies when a program has no SDK build. A
rejected input leaves the previous comparison report available.
[Comparison inputs](../../scripts/frozen-rebuild-comparison.mjs)

## 187 Account Transactions classifies rows against admitted Activity

**Accepted 2026-11-29.** The scoped Activity head owns the archive ledger
range. The ordered operation window and complete operation counts establish
whether a parent's evidence is available. At the newest reported ledger,
exact operation evidence or a later watermark can settle the check. Older
pages extend the lower boundary. The view reports known archive gaps,
uncovered parents and contradictory positions as unverified. Account-authored
and account-paid transactions remain eligible. A split parent with only
likely spam stays provisional.

The Transactions hook keeps verdicts for retained rows and can request one
coalesced head refresh plus a bounded replay even if the stream is silent.
Live pause and browser visibility suspend passive head refresh. A reader
can still collect older evidence with Live updates off. The existing Activity
reader owns exact retry and shared head admission. After bounded attempts,
the view offers a same-head recheck and keeps one focused control while it
is pending.
[Evidence model](../../src/lib/account-transaction-spam.ts) · [Synchronization hook](../../src/hooks/use-account-transaction-spam.ts) · [Activity admission](../../src/lib/account-activity-read.ts)

## 188 Getter plans use verified archived SDK builds

**Accepted 2026-11-29.** The getter plan resolves every selected program
through the saved archive inventory. The shared frozen build reader checks
the source and executable digests, and case generation consumes that exact
source. Missing or contradictory receipts leave the previous plan available.
[Getter generator](../../scripts/build-sdk-getter-cases.mjs) · [Frozen build admission](../../scripts/frozen-rebuild-comparison.mjs)

## 189 Standalone Operations admits one scoped observation window

**Accepted 2026-11-29.** The shared decoder checks the two unjoined 50-row
requests and preserves their respective failed-operation filters and raw provider
fields. An active page link must match the requested scope, and the next cursor
comes from the last admitted row. An opaque cursor retains its transport spelling.
The accepted window checks exact identity, order and close times as older pages
arrive. A refresh must agree with the held parent and result evidence when an
operation repeats. CSV coverage describes only the accepted pages.

Records and archive share the browser query. Records uses the network's
accepted ledger observation to request a fresh admitted page and retains the
regular polling fallback. The separate 60-row SDK hint is retired. Readers
can keep a loaded window and its retry while a disjoint live head waits behind
Show latest. The shared recovery focus logic restores the reading position
after an older-page retry.
[Page admission](../../src/lib/operation-records-read.ts) · [Browser window](../../src/hooks/use-operation-records.ts) · [Horizon pagination](https://developers.stellar.org/docs/data/apis/horizon/api-reference/structure/pagination/page-arguments)

## 190 Named-error host evidence uses both verified WASM inputs

**Accepted 2026-11-29.** The native check resolves the named-error sample
through its saved build receipt, verifies both digests and registers the
checked buffers in the host. A rejected receipt or module preserves the
previous report. The existing paired method result stays the authority for
the reported contract codes.
[Named-error host test](../../tools/stellar-lifter-conformance/src/sdk_errors.rs)

## 191 Native SDK host comparisons share verified input pairs

**Accepted 2026-11-29.** Authorization, named errors and typed getters use one
reader for archived original and rebuilt WASM. A selected top-100 program must
have one accepted SDK build whose source witnesses agree. A named regression
uses the producer's unchanged-source receipt. Both paths check the original
and rebuild digests and keep the checked buffers for the whole scenario run.
The getter plan checks all selected pairs before any scenario. Input rejection
leaves the prior host report available.
[Native input reader](../../tools/stellar-lifter-conformance/src/sdk_artifacts.rs) · [Host runbook](../CONTRACT-DECOMPILATION.md#roundtrip-and-host-evidence)

## 192 Market order books reconcile price and depth at admission

**Accepted 2026-11-29.** The pair terminal, market depth reader and relay share
the same order-book decoder. Each side may contain up to its requested number
of levels. Each price decimal must agree with the exact ratio at the Horizon
precision or the higher precision supplied. Shorter exact spellings keep
their source form. Exact integer rounding follows Horizon's positive rational
halfway rule. A rejected update leaves the last book in place and Retry reads
the same pair and limit.
[Order book decoder](../../src/lib/market-detail.ts) · [Market depth reader](../../src/hooks/use-market-depth.ts) · [Horizon order-book implementation](https://github.com/stellar/stellar-horizon/blob/main/internal/db2/history/orderbook.go#L66-L141)

## 193 Native metadata scenarios use verified archived modules

**Accepted 2026-11-29.** Select the three metadata samples by full SHA-256
from the top-100 build receipt. Verify all three original and rebuilt pairs
before executing the first scenario. Every scenario uses those checked bytes.
Keep the report's existing short labels and schema. A failed input check
leaves the previous report available.
[Metadata host comparison](../../tools/stellar-lifter-conformance/src/sdk_records.rs) · [Receipt reader](../../tools/stellar-lifter-conformance/src/sdk_artifacts.rs)

## 194 Asset routes mount the asset board directly

**Accepted 2026-11-29.** Asset Overview and the nested asset sections mount
the same route-local client view. The asset route keeps its parameter
boundary. The view owns its data placeholders and renders the market
preview link with its board. Removing Overview's second loading boundary
prevents hydration from replacing that board with a shorter record skeleton
while the reader is scrolling or activating a link.
[Overview route](../../src/app/assets/[id]/page.tsx) · [Nested sections](../../src/app/assets/[id]/[view]/page.tsx) · [Playwright coverage](../../tests/e2e/asset-overview-startup.spec.ts)

The Explore shortcut tiles use the existing intent-based navigation link.
The desktop homepage previously downloaded the asset route before any input
and exceeded its JavaScript budget with the direct asset view. Prefetch now
starts on hover or keyboard focus. The homepage still defers its below-fold
payment plot until required.
[Explore widget](../../src/widgets/stellar/explore.tsx) · [Overview layout checks](../../tests/e2e/overview-layout.spec.ts)

## 195 Transaction detail checks both ledger witnesses

**Accepted 2026-11-29.** Ledger sequences have one positive uint32 grammar.
URL readers can preserve padded decimal aliases, while user input retains its
locally defined formatting rules. The recognized signed Horizon transaction
TOID supplies one normalized exact ID and its ledger. The immutable detail
decoder reconciles that ledger with the reported sequence before display,
preview use or relay admission. Missing and opaque legacy tokens remain
usable when the other record evidence agrees.
[Ledger grammar](../../src/lib/ledger-sequence.ts) · [Transaction reader](../../src/lib/transaction-detail-read.ts) · [Stellar XDR](https://github.com/stellar/stellar-xdr/blob/main/Stellar-ledger.x#L93-L102) · [Horizon ingestion](https://github.com/stellar/stellar-horizon/blob/main/internal/db2/history/transaction_batch_insert_builder.go#L170-L196)

## 196 Map and struct host suites use verified WASM pairs

**Accepted 2026-11-29.** The direct map and struct regressions preflight four
named module pairs. The production metadata-map scenarios preflight two
full-digest module pairs. Both use the shared archived receipt reader. The
lookup, read and unchanged cases share the verified map lookup input and keep
their report names. A rejected input preserves the previous reports.
[Map and struct suites](../../tools/stellar-lifter-conformance/src/sdk_maps.rs) · [Shared verifier](../../tools/stellar-lifter-conformance/src/sdk_artifacts.rs)

## 197 Explore shortcuts use one interactive element per tile

**Accepted 2026-11-29.** The shared navigation anchor is the grid item, the
only Tab stop and the owner of pointer feedback. CSS supplies the active fill
and applies press scaling only when the motion preference allows it. The
same anchor retains intent prefetch, a visible focus ring and native Enter
navigation on Overview and the not-found page.
[Explore widget](../../src/widgets/stellar/explore.tsx) · [Overview keyboard test](../../tests/e2e/overview-layout.spec.ts)

## 198 Historical native replay admits the full group before running it

**Accepted 2026-11-29.** The historical groups read the named and top-100 build
receipts once per selected group. The replay verifies each original and rebuilt
module and holds those bytes before executing any case. Maps and Numeric include
the final decode-error pair in the same preflight. The earliest archive retains
its original observability mode and writes no reports. Explicit arbitrary
rebuild probes keep their own input and report contracts.
[Historical replay](../../tools/stellar-lifter-conformance/src/sdk_complete.rs) · [Receipt reader](../../tools/stellar-lifter-conformance/src/sdk_artifacts.rs)

## 199 Contract summaries share identity and display admission

**Accepted 2026-11-29.** The canonical mutable summary route rejects foreign
addresses, contradictory row IDs and conflicting recognized contract cursors.
Canonical summaries with valid display structures get the existing ten-second
relay lease. Same-address responses with rejected view fields and matching
legacy ID-only records keep their raw bytes and receive no lease. Overview
and directory preview decode within the browser cache read so rejected entries
are evicted. Saved and directory preview can use the matching alias. Watch
requires canonical identity and derives only its supported facts.
[Contract summary reader](../../src/lib/contract-summary-read.ts) · [Relay](../../src/lib/orion-relay.ts)

## 200 Ledger chart touch and mouse departure use their own input evidence

**Accepted 2026-11-29.** The ledger chart still selects a touched bar before
navigation. A pointer departure clears pointer hover only for a mouse.
Chromium's compatibility mouseout after a touch previously cleared the
selected ledger before the reader could open its readout.
[Ledger chart](../../src/widgets/stellar/ledger-now.tsx) · [Mobile browser coverage](../../tests/e2e/mobile-support.spec.ts)

## 201 Numeric and Randomized use admitted archive bytes

**Accepted 2026-11-29.** Default comparisons read the named or top-100 producer
receipt and use each verified pair for all of its cases. The known original-only
storage case checks the program digest directly. A configured rebuild keeps the
known original pinned. An explicit Randomized program folder supplies its own
experiment inputs and keeps its configured report location.
[Native SDK inputs](../../tools/stellar-lifter-conformance/src/sdk_artifacts.rs) · [Numeric](../../tools/stellar-lifter-conformance/src/sdk_numeric.rs) · [Randomized](../../tools/stellar-lifter-conformance/src/sdk_randomized.rs)

## 202 Official SDK examples verify the selected producer receipt

**Accepted 2026-11-29.** Each sample reconciles the build receipt with the
checked-in fixture provenance and executes both admitted WASM files from
memory. Older receipts that omit `inputSdk` remain supported. A rejected
sample keeps its prior reports. Separate healthy samples can still report.
[SDK example host](../../tools/stellar-lifter-conformance/src/sdk_examples.rs) · [Fixture provenance](../../tests/fixtures/stellar-examples/provenance.json)

## 203 The saved asset directory supplies its widget's logos

**Accepted 2026-11-29.** In Watchlist, the directory owns each exact asset
metadata lookup and the widget selects logos from the admitted rows. The icon
keeps the last admitted same-asset logo while that lookup is pending,
including when saved membership changes. A completed lookup without a logo
updates the icon's fallback. New image loads wait for viewport proximity.
Outside Watchlist, the icon uses the existing visible read queue. This keeps
logo visibility from starting a separate issuer lookup while the directory
is waiting for the shared Retry.
[Asset directory](../../src/components/explorer/asset-directory.tsx) · [Asset icon](../../src/components/explorer/asset-icon.tsx)

## 204 Compact market panel controls precede live quote facts

**Accepted 2026-11-29.** Pair identity and asset links sit before the
compact panel selector. Live prices, venues and Retry follow it. A live
response can wrap those facts without moving the selector during activation.
Desktop retains its side-by-side identity and quote with desktop panel
layout.
[Market terminal](../../src/components/explorer/market-detail.tsx) · [Pointer regression](../../tests/e2e/asset-markets.spec.ts)

## 205 Faithful host replay verifies the producer's inputs

**Accepted 2026-11-29.** The full runner stages its build receipt before
starting Cargo. Each selected host test verifies the original and rebuild
named by that receipt or the nested fixture receipt, then runs those
bytes from memory. The producer rechecks its staged receipt and fixture
tree before publishing the outer receipt last. Shared-directory partial
SDK assessments and split original roots keep their own receipt formats.
A rebuild-only AMM probe pins the stock original using the tracked fixture
manifest. Explicit input and rebuild paths retain the two-module probe.
[Faithful producer](../../scripts/verify-faithful-roundtrip.mjs) · [Host input reader](../../tools/stellar-lifter-conformance/src/faithful_artifacts.rs)

## 206 Pool directories admit one exact descending page contract

**Accepted 2026-11-29.** The shared page reader binds the descending pool IDs
to the requested reserve, limit and exclusive cursor. It checks supplied
links before deriving one continuation from the admitted tail. An empty
head cursor, query-relative links and legacy omitted row cursors stay
compatible. The All pools projection can show unpriced partial records.
The asset Markets table also checks the reserve facts it displays. The
relay leases only admitted results and the browser keeps the last accepted
window through failed refreshes and Retry. Head Retry from All pools gives
focus to the same directory target as Latest without scrolling it.
[Pool page reader](../../src/lib/pool-directory-read.ts) · [Orion snapshot requirement](../upstream/ORION-SOTA-REQUIREMENTS.md#11-snapshot-identity-for-the-mutable-pool-directory)

## 207 Trade tooltips preserve fresh focus through wide layout activation

**Accepted 2026-11-29.** CSS can expose a desktop trade amount while the
terminal still has its compact JavaScript state. The focused trigger keeps
its opening request until it becomes eligible and still owns focus. Blur
clears that request and the hidden panel removes its tooltip portal in the
same render.
[Trade amount trigger](../../src/components/explorer/market-trades-table.tsx) · [Browser regression](../../tests/e2e/market-tooltip-lifecycle.spec.ts)

## 208 Manage Data fields retain their literal meaning

**Accepted 2026-11-29.** Operation detail and expanded rows share the source
field presence rule and renderer. A Manage Data name or value displays
and copies the exact literal even when it can also parse as an address.
Explicit empty and null values retain their JSON spelling. Omitted fields
stay absent and the raw operation viewer retains its source JSON.
[Operation field renderer](../../src/components/explorer/operation-field-value.tsx) · [Browser regression](../../tests/e2e/operation-json.spec.ts)

## 209 V8 core comparisons verify the published fixture pair

**Accepted 2026-11-29.** The fixture builder stages its existing receipt
before the V8 child. The verifier selects one core row and checks the exact
original and rebuild buffers before either is instantiated. The builder
rechecks the receipt and fixture files before publication. A standalone
path uses its sibling receipt and rejects changed evidence before writing
the conformance report.
[Core verifier](../../scripts/verify-lifter-core.mjs) · [Fixture builder](../../scripts/build-lifter-fixtures.mjs)

## 210 Transaction collections share ordered identity admission

**Accepted 2026-11-29.** Global History, Active Accounts and ledger-scoped
reads use the same page and continuation evidence. Each recognized
transaction paging token agrees with its ledger. Supplied outer identity
fields agree on the transaction hash. Opaque legacy tokens remain transport
cursors. The browser reconciles a refreshed global head with the accepted
window, rejecting contradictory assignments between tokens and transaction
hashes. A returned continuation checks the window assembled with the current
head, including when both settle together. When a refresh widens the head
past all known history, the pager uses the refreshed boundary.
Global head Retry keeps the accepted tail and returns keyboard focus to the
results. The relay leases admitted heads and leaves global continuations
to the browser's loaded-window check.
[Transaction page authority](../../src/lib/transaction-collection-read.ts) · [Browser reader](../../src/hooks/transaction-collection-query.ts)

## 211 Blank record searches keep the Overview default

**Accepted 2026-11-29.** Ledgers and Claimable Balances choose their implicit
Records view only for a search with content. An explicit view remains
authoritative, and a nonempty legacy search still opens Records.
[Record-page selector](../../src/components/explorer/record-page.tsx) · [Browser regression](../../tests/e2e/list-toolbar-consistency.spec.ts)

## 212 Decoded Soroban strings show their exact meaning

**Accepted 2026-11-29.** The SDK decode model distinguishes non-UTF-8
ScString bytes from valid text. The shared reader renders valid text with
quotes and escaped control characters, including empty text and whitespace.
Undecodable bytes retain the exact hexadecimal display and a format label.
[Soroban decode model](../../src/lib/transaction-evidence.ts) · [Operation value renderer](../../src/components/explorer/operation-field-value.tsx)

## 213 Muxed destination summaries require a successful resolved outcome

**Accepted 2026-11-29.** The operation workspace uses the reconciled parent
and operation outcome for derived movement and muxed-destination sections.
A conflicting outcome withholds the derived destination. The recorded
balance changes remain inspectable in Raw JSON.
[Operation detail](../../src/components/explorer/operation-detail.tsx) · [Browser regression](../../tests/e2e/operation-muxed-destination.spec.ts)

## 214 Records and History share one Ledger collection contract

**Accepted 2026-11-29.** The relay and both views use one reader for the
descending 50-row request. It shares finalized ledger evidence with detail
and admits collection rows with an omitted base reserve. Numeric sequence
orders the window while the exact provider token identifies the next request.
Opaque archive bookmarks remain usable. Supplied self and active next links
must agree with the request and last row. The relay leases admitted heads and
leaves cursor reads to the browser, which checks them against the retained
window. History exports the accepted rows and their provider coverage.

Adding guards to each table would leave relay admission and cursor ownership
duplicated. Expanding the rule to every ledger collection would combine
latest-ledger samples, Overview and validator reads with a different paging contract. The
migration replaces the two generic 50-row readers and leaves the distinct
1-, 60- and 200-row reads on their established paths.
[Ledger collection reader](../../src/lib/ledger-collection-read.ts) · [Browser regressions](../../tests/e2e/ledger-collection-admission.spec.ts)

## 215 Retained SDK assessments publish only verified fresh evidence

**Accepted 2026-11-29.** The retained assessment uses the same staged,
rollback-capable file publisher as SDK roundtrip and fixture generation.
Each sample starts in a fresh directory. The lifter's report must reconcile
the recovered functions, completeness and presence of SDK source. Before
publication the runner checks the reported evidence again and declares the
exact paths it owns. A co-located faithful receipt protects shared sample
files while allowing publication to disjoint paths. A failed rerun leaves
the prior assessment readable. A first run can still publish per-sample
failure diagnostics.

Building in the published directory would leave freshness dependent on what
the CLI overwrites. A separate publisher would duplicate the rollback and
locking rules. The assessment keeps its output names and partial result
statuses for the native consumer.
[Retained assessment runner](../../scripts/check-sdk-real-contracts.mjs) · [Shared publisher](../../scripts/sdk-roundtrip-output.mjs)

## 216 Claimable balance collections verify one scoped page contract

**Accepted 2026-11-29.** Records, Account Claims and the Overview sample
share row identity, claimant and asset filters, and request-bound links
with the relay. Compound paging tokens witness ledger and balance order.
The legacy row ID form and opaque bookmarks remain supported. Cursor
responses stay unleased until the browser checks membership in the loaded
window. Browsing keeps raw predicates and shows omitted sponsor or time as
unavailable. The sample still requires both facts and verified predicates
for its calculations, and reads at most three 200-row pages.

Separate view validators would repeat the collection contract. Applying
the sample's summary requirements to browsing would discard usable account
evidence. The shared reader puts both views on the same membership rules
and leaves the sample's stricter calculations with their owner.
[Claimable collection reader](../../src/lib/claimable-collection-read.ts) · [Browser regressions](../../tests/e2e/claimable-collection-admission.spec.ts)

## 217 Issued asset browsing shares one request and identity boundary

**Accepted 2026-11-29.** Search, Account Issued and All Assets use one
request, row and continuation decoder before rendering or leasing evidence.
Asset code and issuer are exact and issuer-qualified XLM remains distinct
from native XLM. The provider controls the directory sort and free-text
match. The browser checks for repeated identities and paging tokens without
inferring order from an opaque cursor. A sparse fact stays unavailable.

Established retains its rank and snapshot policy. Its reviewed selection
uses the same exact limit-one decoder as detail and Watch, and invalid
replies stay retryable. Copying scope checks into each view would leave
the relay lease and shared paging rules unprotected. Applying the ranking
schema to browsing would discard valid sparse records.
[Issued collection reader](../../src/lib/issued-asset-collection-read.ts) · [Browser regressions](../../tests/e2e/issued-asset-collection-admission.spec.ts)

## 218 Provider JSON requires valid UTF-8 before admission

**Accepted 2026-11-29.** The Orion and Directory relays decode provider
JSON strictly before parsing it. Orion rejects malformed bytes as an
invalid payload, cancels the remaining stream and keeps transport and
upstream rate-limit handling independent. Directory verifies the published
size and digest on raw bytes, then validates the text. A failed refresh
keeps the last complete verified snapshot stale and cancels the sibling
download. Both relays preserve their existing BOM behavior and accept a
deliberately encoded replacement character.

Post-parse scans could discard legitimate text while missing invalid
byte boundaries. Platform decoding covers the byte grammar. Streaming and
digest verification stay with their respective relays.
[Orion relay](../../src/lib/orion-relay.ts) · [Directory relay](../../src/lib/directory-relay.ts) · [Contract tests](../../tests/provider-utf8.test.ts)

## 219 Persistent directory columns update only changed preferences

**Accepted 2026-11-29.** Asset Markets and Contract Directory share the
column preference writer. Each table owns its viewport defaults and the
storage key and event it already uses. A functional toggle determines what
changed in the rendered table and applies only those keys to the latest
stored boolean overrides. A direct Reset clears overrides and stays
available when saved choices make every optional column visible.

Saving the full viewport value could erase dormant responsive choices and
edits received just before a toggle. A separate preference schema would
require migrating existing browser data. Other table controls retain their
existing reset behavior. Browser storage still exposes separate read and
write operations, so the merge covers writes committed before the read.
[Column preference hook](../../src/hooks/use-column-preferences.ts) · [Column preference tests](../../tests/column-preferences.test.ts) · [Browser checks](../../tests/e2e/directory-column-preferences.spec.ts)

## 220 Final Top Contracts receipts recheck retained build evidence

**Accepted 2026-11-29.** After the last compiler exits, the Top Contracts
runner checks each archived original and each admitted lane's source and
two retained WASM files. Missing, unreadable or changed evidence removes
the affected lane from the corresponding build count. The receipt keeps
the subprocess exit code and marks the failed evidence. Worker recovery
coverage and a sibling lane keep their own results.

Checking only at compile completion allowed a later subprocess to change
an earlier artifact. A separate output layout would change existing archive
and replay paths. Final verification keeps those paths and the incomplete
checkpoint format, and downstream readers still check the receipt and bytes.
[Top Contracts runner](../../scripts/check-top-contracts.mjs) · [Producer tests](../../tests/top-contracts-runner.test.ts)

## 221 Market Terminal shares its selected observation with source details

**Accepted 2026-11-29.** Market Terminal selects the first admitted Stellar
DEX observation or the provider's first row when Stellar DEX is absent.
The headline, widgets and source details receive the same selected row.
The source details uses that row for observed time and ledger and keeps the
full page's activity window and ordered venue list.

Passing the whole page allowed the details to make a second selection.
Passing only the selected row would lose coverage and venue information.
The caller now supplies each value from its existing admission boundary.
[Market Terminal](../../src/components/explorer/market-detail.tsx) · [Source details](../../src/components/explorer/market-source-details.tsx)

## 222 Retry-After admits only HTTP delay evidence

**Accepted 2026-11-29.** The shared delay calculation accepts decimal
seconds and the three UTC HTTP-date forms. It validates calendar fields
and the rolling year for the legacy two-digit date. Invalid headers and
unrepresentable deadlines use the existing five-second wait. A valid
delay can exceed a single browser timer. The relay and browser keep their
existing cooldown and scheduling ownership.

General-purpose numeric conversion and date parsing could interpret other
syntaxes as long waits. Consuming the HTTP grammar at one entry point
keeps fallback, clock and bounds identical for both callers.
[Request control](../../src/lib/request-control.ts) · [Retry-After](https://www.rfc-editor.org/rfc/rfc9110.html#section-10.2.3) · [HTTP-date](https://www.rfc-editor.org/rfc/rfc9110.html#section-5.6.7)

## 223 Transaction valuation consumes admitted operation evidence

**Accepted 2026-11-29.** Transaction Detail supplies its admitted
Operations read to the fee tooltip, including loading, coverage and
recovery. Transaction Records supplies the grouped and admitted row
evidence. Other rows load operations on demand through the same decoder,
with a transaction witness built only from their admitted parent fields.
Extra amounts, operations and aliases in a scoped wire row cannot change
the tooltip's evidence. Fees and valid partial transfers remain available
as separate facts.

Filtering only by a reported hash permits a foreign application position.
Requesting operations again from Detail also duplicates its existing
request and recovery state. The shared reader binds its result to the
current parent witness and keeps the underlying request URL stable.
[Transaction operations hook](../../src/hooks/use-transaction-operations.ts) · [Valuation tooltip](../../src/components/explorer/transaction-value.tsx) · [Browser checks](../../tests/e2e/cex-prices.spec.ts)

## 224 Directory verification uses exact published keys

**Accepted 2026-11-29.** The Directory model owns one verification
registry for labels, basis descriptions and trust. Only a recognized key
can establish verification. An unknown source name remains visible as
published, and unknown verification uses the common unverified label and
basis. Search ordering, counts, Directory views and spam classification
use that authority.

Independent dictionaries repeated fields and JavaScript object inheritance
could admit values outside the published vocabulary. Private exact-key
lookups keep the established display order and text. Table and identity
views read the same basis directly from the model.
[Directory model](../../src/lib/directory.ts) · [Directory browser tests](../../tests/e2e/directory-page.spec.ts)

## 225 Ledger query scope uses the canonical ledger sequence

**Accepted 2026-11-29.** Search, Transaction History and its breadcrumbs
use the same unpadded positive uint32 ledger parser. An invalid ledger
query keeps the global History view and issues no scoped ledger request.
Valid and maximum values keep their existing route and display spelling.

Matching ten digits could select a scope that the collection contract
would reject. The query helper builds on the ledger sequence authority.
Direct ledger paths keep their existing padding compatibility. Paging
tokens keep their separate direct or shifted interpretation.
[Ledger sequence](../../src/lib/ledger-sequence.ts) · [Transaction collection browser tests](../../tests/e2e/transaction-collection-admission.spec.ts)

## 226 Contract simulation has one typed read boundary

**Accepted 2026-11-29.** The contract Read tab requests only the built-in
Stellar Asset Contract getters `decimals()` and `balance(address)`.
The server derives the contract ID with the selected network passphrase
and sends the request to that deployment’s Orion host. It checks the
observed ledger, outcome flags, and decoded XDR against the return type. Requests are explicit,
bounded and uncached. Provider errors and unavailable costs remain visible.

Enabling the general RPC path would extend the explorer's authority to
unrelated methods. A custom WASM method name supplies neither an execution
contract nor a verified interface. The dedicated route keeps the existing
GET relay and fixed provider destination. Removing the Read endpoint
disables simulation without affecting recorded execution or contract data.
Introduced with the live Preview migration.
[Read relay](../../src/lib/contract-read-relay.ts) · [Relay tests](../../tests/contract-read-relay.test.ts) · [Preview catalogue](../../src/lib/preview/README.md)

## 227 Retained browser engines have a build inventory

**Accepted 2026-11-30.** The build-time
[retained engine inventory](../../public/decompiler/retained-engines.json)
records full digests for every historical engine still served. The
[release check](../../scripts/build-decompiler.mjs) derives their names and
requires the files and digests to match. Publication carries the previous
active engine into the inventory while holding the same lock. A failed
publication restores the previous inventory.

Scanning only the files present could pass after a previously published
artifact was deleted. Adding historical entries to the active manifest
would send release inventory data to every browser worker. The build
sidecar keeps the existing manifest and hashed URLs stable. A rollback
restores the prior inventory, release check and runbook together. Engine
retirement still needs an explicit compatibility decision. Introduced in
`dfd2391`.

## 228 Watchlist halt owns the digest reader

**Accepted 2026-11-30.** The [digest reader](../../src/hooks/use-watch-digest.ts)
accepts persisted watch membership across tabs while halted. It starts
queued observations only when Resume settles the existing halt. Known
baselines and the read budget keep their current owners.

Freezing membership would make navigation and stored preferences stale.
A second pause flag would also need synchronization. Gating the one
existing reader keeps fresh membership visible and preserves the request
boundary. The same-origin browser regression verifies actual upstream
request order and stored data. Introduced in `a59bff5`.

## 229 PR review preserves published engine paths

**Accepted 2026-11-30.** The [change validator](../../scripts/check-change.mjs)
uses the prior path from hosted file status metadata to reject removing
or renaming a published hash-named engine. New publication follows the
ordinary release check. Local path-only review input keeps its existing
format.

A git-free archive has no authority for proving that a path appeared in
an earlier reviewed tree. The existing PR gate supplies that comparison
without adding a Git prerequisite to the build. Engine retirement remains
a separate support decision. Introduced in `f56341d`.

## 230 Operation parent reads preserve contextual admission

**Accepted 2026-11-30.** Both Operation surfaces share the same parent
reader. The relay strips the internal selector before requesting the
existing Orion transaction path. It validates transaction identity and
shares concurrent work while leaving the lease to the reader that knows
the operation witness. Conflicting positions withhold fee and ledger.
An outcome-only conflict can keep both admitted facts.

An ordinary immutable lease can serve a hash-valid reply that contradicts
a separately read operation. Disabling that lease for all transaction
details would change unrelated callers. The narrow scoped read recovers
without replacing the ordinary detail contract. Introduced in `b3a68d2`.
[Parent hook](../../src/hooks/use-operation-parent.ts) · [Relay evidence](../../tests/orion-relay.test.ts)

## 231 Record metadata shares route identity and alias lookup

**Accepted 2026-11-30.** [Record route identity](../../src/lib/record-route-identity.ts)
uses the existing identifier readers for crawler metadata and share cards.
A malformed input has a generic card and no indexable record title.
Pool and claimable aliases carry the original route spelling and one
normalized lookup for their mounted details.

Rejecting aliases would break bookmarked and shared URLs. Redirecting would
change URL and query behavior. Using the canonical lookup at the entry
point keeps the same record behind both supported spellings and preserves
the original asset and market routes. Introduced in `422825a`.
[Browser regressions](../../tests/e2e/record-route-aliases.spec.ts)

## 232 Simulation cooldown belongs to the simulation form

**Accepted in the private integration checkout on 2026-11-30.** The
contract simulation form owns the Retry-After deadline for its read-only
endpoint. A deadline survives edits to the input and enables explicit
retry only after expiry. The Orion GET relay retains its own cooldown
and shared notice.

The server already limits simulation capacity independently. The browser
now uses that same scope for the endpoint's local and provider throttles.
The form uses the existing Retry-After parser. The focused tests use one
actual server-capacity probe and a synthetic clock for both rate-limit
origins and a malformed header. Private integration commit `b0692d5`.

## 233 Ledger close evidence carries its embedded sequence

**Accepted 2026-11-30.** The [close-value reader](../../src/lib/ledger-close-value.ts)
requires the requested ledger's positive uint32 sequence. It checks the
XDR upgrade and signature lengths and canonical padding before deriving
the signer and close time. Ledger detail, validators and Network all
project that admitted value through the same model.

A permissive prefix reader could extract a real elected signer from a
different ledger. Full SDK loading in the browser would enlarge this
data boundary. The small reader follows the installed SDK's framing,
and its tests compare all 200 archived headers and every signature
variant with the SDK. Introduced in `5cf2c1c`.

## 234 Classic path operations share raw leg evidence

**Accepted 2026-11-30.** The [Classic reader](../../src/lib/classic-path-payment.ts)
compares wire aliases in exact atomic units, checks the reported limits
and separates the two asset legs. It removes the unknown result's
placeholder zero for a known failed operation. Existing view models
continue to own narration, applicable account roles and the decision
to count completed movements.

A shared formatted amount would conceal the source and destination
distinction and couple the domain to a particular view. Raw validated legs
let each caller project the same evidence. The portable implementation
is `cda129e`. Its valuation adoption was tested against the exact
later product snapshot before cumulative verification.

## 235 Asset holder leases require a verified page scope

**Accepted 2026-11-30.** The shared
[holder reader](../../src/lib/asset-holders.ts) checks issuer, query shape and
any active pagination links. It verifies the next cursor against the
reported tail when available. The relay can lease an admitted head.
The mounted window owns continuation overlap and Retry.

Copying a linked cursor into the requested path could silently skip
ranks. Treating every page as an independent cache entry lost the held
window's identity evidence. The reader verifies request and page
membership at both boundaries. The portable batch is `52852a2`.

## 236 Claimable removal reconciles scoped observations

**Accepted in the private integration checkout on 2026-11-30.** A
completed archive walk validates against the currently admitted balance
detail. A verified newer removal retires the active controls for this
mounted balance. Subsequent detail unavailability and sparse archive
responses preserve the verified timeline and explicit gaps.

The detail and archive can change independently. Rebinding the
request with every ledger would repeatedly load the same pages.
The mounted view uses one structural walk and checks its admitted
operations against the current observation. A complete timeline
must include both creation and removal before it can clear a
retained partial warning. Private commit `0849ebc`.

## 237 Account payment windows retain verified positions and cursors

**Accepted 2026-11-30.** Account Activity and Payments use the same
[known-order reader](../../src/lib/account-operation-order.ts).
Payments and Flow verify retained operation IDs, raw cursor
uniqueness and descending witnessed positions before admitting a
continuation. The loaded window and exact failed cursor remain available
for Retry.

The live Payments head also compares the effective first continuation
when the record identity sequence stays the same. It retains ordered
rolloff evidence and only bridges an unordered same-identity head when
the continuation agrees. Ledger and Operations keep their established
finalized-window policy. Introduced in `00faaf3`.

## 238 Directory freshness belongs to the verified observation

**Accepted 2026-11-30.** The [Directory relay](../../src/lib/directory-relay.ts)
sets HTTP freshness from the remaining verified observation window.
An expired snapshot is retained as stale and served with `no-store`.
The [browser store](../../src/hooks/use-directory.ts) holds one shared
refresh and recovery deadline. Mounted consumers retry while visible
or through explicit recovery.

A verified last-good snapshot can still supply labels and records
while reading a replacement fails. Treating that snapshot as a fresh
success delayed both HTTP and browser recovery. The independent
boundaries keep prior evidence available and expose its stale status.
Introduced in `e610307`.

## 239 Share cards use the chain vocabulary modules

**Accepted 2026-11-30.** Pool identifier validation lives in the
[Stellar model](../../src/lib/stellar-model.ts). Operation and effect
identifier validation lives with [operation TOIDs](../../src/lib/operation-toid.ts).
Callers use those definitions directly. The source gate checks eager
metadata dependency boundaries.

The input grammar stays byte-identical across the moved validators.
Compiled Account, Operation and Claimable share-card routes start
five fewer JavaScript chunks, with 120,561 fewer bytes per route.
Introduced in `93f72ac`. The private product adoption also moves the
Pool statistics and operation valuation imports to the same owner.

## 240 Contract artifacts require the active executable witness

**Accepted 2026-11-30.** The [Contract detail model](../../src/lib/contract-detail.ts)
owns both exact code request modes. The [relay](../../src/lib/orion-relay.ts)
shares in-flight work for those requests and serves valid JSON with
`no-store`. Code, Compare and Storage use the active executable observation
to determine whether an artifact or code lifetime is current.

An artifact can be valid WASM for the correct contract and still carry an
old hash. A relay-only identity check would still allow the old artifact
to block Retry. The active executable witness stays with its existing
consumer. Legacy request shapes keep their existing cache behavior.
Introduced in `ff6ae37`.

## 241 Network identity uses the exact passphrase

**Accepted 2026-11-30.** The [Network facts reader](../../src/lib/network-facts.ts)
preserves a nonblank reported passphrase within the existing length limit.
The known-network badge compares that exact string with the Stellar SDK
constants. The widget copies the same string.

Trimming during projection changed the chain identity and left the copied
value wrong even if the badge were fixed separately. The boundary still
treats blank input as unavailable. Introduced in `73d576d`.

## 242 Claimable readers share open observation evidence

**Accepted 2026-11-30.** [Claimable admission](../../src/lib/claimable-detail-read.ts)
owns the open state and the reported observation bound. Exact detail,
open collections and Watch apply that rule. Where the source reports a
snapshot, it must cover any admitted last modification. Sparse legacy
observations can still supply verified facts. Watch preserves its last
baseline during contradictory or terminal observations.

The product lifecycle reader keeps its distinct terminal proof and uses
the shared open rule. The relay leaves verified terminal and compatible
sparse responses unleased. An explicitly contradictory open record
cannot block an immediate origin Retry. Portable commit `8d20ee8` and
product integration `556b244`.

## 243 Classic liquidity pool reserves must match the pool ID

**Accepted 2026-11-30.** [Pool reserve admission](../../src/lib/pool-reserves.ts)
checks the reported immutable pool parameters and uses the Stellar SDK to
derive the ID from a complete pair. Detail, Directory and the relay share
that witness. Listings can retain an exact sparse pool with an unknown pair.
Only a matching pair supplies reserve rows, asset links and a liquidity
estimate. A known zero stays a valid reserve amount.

Checking two well-formed assets independently admitted reserves that belonged
to another pool. The original account operation valuation held the stronger
check. The shared owner subsumes that check without exposing SDK asset
objects. Its valuation caller still checks the reported transfer legs and
limits separately. Portable commit `aaf5067` and product integration `7893286`.
[Classic pool protocol](https://github.com/stellar/stellar-protocol/blob/master/core/cap-0038.md#changetrustop)

## 244 Historical Effects verifies embedded pool reserves

**Accepted 2026-11-30.** [Effects](../../src/lib/effects.ts) resolves the
recorded asset representations before applying the Classic pool commitment.
The field projection keeps the named pool and exposes only admitted reserve
identities and quantities. Bought and sold movements have their own evidence.

The reserve list can disagree with the identifier while the recorded event
remains readable. Dropping the whole event would lose exact operation and
trade evidence. The view preserves the recorded pool link and the unmodified
source JSON, and withholds the rejected reserve facts. Introduced in `faef413`.

## 245 Classic ledger fields share one exact amount range

**Accepted 2026-11-30.** [Stellar amounts](../../src/lib/stellar-amount.ts)
own exact signed-int64 admission for an individual nonnegative ledger
amount. Pool reserves and LP supply use that range. The 50-row Asset Pools
read requires exact reserve amounts. The general pool directory can
retain compatible sparse rows. An invalid supplied LP amount or an
overflowing pool reserve leaves the request available for retry.

Path-payment legs, Claimable facts, ledger supply and Classic valuation
use the same helper. Their positivity, scope and outcome rules stay with
their readers. Market aggregates and derived per-share amounts retain
unbounded arithmetic. Portable commits `5a5c234` and `40ecf18`.
Private product integration `4d5d0d9`.

## 246 Each Stellar network has its own deployment origin

**Accepted 2026-11-30.** The network registry binds each build to a fixed
Orion origin and Stellar passphrase. The menu navigates to the configured
Explorer origin while preserving the current record URL. Each deployment
has its own process caches, browser storage, workers, and canonical URLs.

A cookie selector would share public URLs and static render artifacts
between chains. Scoping every route on one origin would also require a new
scope in each browser store and worker contract. Separate origins preserve
the established route families. Sandbox reads also verify the retained
ledger identity, so an archive generation change retires old in-flight
reads and browser chain state. Reviewed Directory, fiat quotes, and issuer
references stay Mainnet scoped. [Network registry](../../src/lib/orion-origin.mjs)

## 247 Evidence files share domain projections and the Orion gateway

**Accepted 2026-11-30.** Browser exports and the exact-subject GET endpoints
reuse receipt projections. The API routes share a gateway with the SDK relay
to preserve request admission, cooldown and sandbox history guards. The
canonical payload records section coverage. Its digest verifies the canonical
payload and keeps source provenance a separate claim.

An unrestricted export proxy would bypass subject limits and error admission.
Summaries that calculate their own evidence would risk divergence. The shared
gateway admits only the existing fixed Orion destinations and exact read
operations. Closing the dedicated API routes leaves browser exports and the
underlying Explorer records available. [Evidence workflows](../EVIDENCE-WORKFLOWS.md)

## 248 Each Orion read is described once

**Proposed 2026-12-07.** `src/lib/orion-endpoints.ts` holds one row per Orion
read: the path shape, its change class (`immutable`, `aggregate`, `ledger`,
`state`), the fields it keeps and a plan that admits, refuses or reduces the
answer. The relay takes leases, refusals and reductions from the table. Only
`guarded` rows plan before Orion is asked, because only they refuse queries;
the rest plan on Orion's answer so every read starts at once and in-flight
reads stay shared. A path with no row is still served under an allowlisted
collection, as plain state.

The browser half of the table is dropped, not deferred. Each lease already
reaches the browser as `Cache-Control`, which its HTTP cache honours because
`orionJsonResponse` fetches with the default cache mode, so a browser copy
would describe every lease twice. The table as written would also load the
Stellar SDK on every route through its decoders (491 KB minified, measured
2026-12-07), undoing decision 252. Polling cadences stay with the views, which
weigh freshness against Orion's rate limits: a poll inside a lease is answered
from the HTTP cache, and polling at the shorter leases would raise request
volume for live views. The client's 60-second read cache stays for the same
reason; it bounds re-reads on mount and belongs to no endpoint. The 29 page
schemas were not merged. They differ in strictness (19 `z.object`, 10
`z.looseObject`), bounds (none, 50, 200 or 5,000 records, a page-size
constant or an exact length) and record types, while the record decoders the
relay and the browser both need are already single modules. Next step: serve
only listed shapes and retire the allowlist fallback once the wire check shows
no unlisted reads. [Endpoint table](../../src/lib/orion-endpoints.ts)

## 249 Relay leases reach browsers and isolates

**Proposed 2026-12-07.** A leased answer is what every reader receives until
the lease ends, so the relay says so: `Cache-Control: public, max-age` for the
seconds left, and `no-store` for everything else. On Cloudflare the lease is
also written to the Workers Cache API (`src/lib/shared-lease-store.ts`),
namespaced by build, so isolates stop reading the same closed record from
Orion each. Sandbox reads, which are bound to a network epoch, and failures are
never leased. A shorter, private browser lifetime was rejected because the
answer is identical for every reader. [Shared lease store](../../src/lib/shared-lease-store.ts)

## 250 Closed records are read on the server for the first HTML

**Proposed 2026-12-07.** On Mainnet, a transaction or ledger is read through
the relay (`src/lib/finalized-record.ts`) and passed to the detail view, which
shows it at once and does not read it on mount. The two record pages hand the
reader to `entity-route.tsx`; `scripts/check-architecture.mjs` approves exactly
those pages as gateway importers, since no client module can import a page. The
read is accepted only when the relay leases it, waits at most two seconds, and
otherwise leaves the read to the browser as before. On the phone profile the
largest paint fell from 6.0 s to 1.9 s (transaction) and from 5.0 s to 1.8 s
(ledger) in a local production build. With the record already leased the
server adds 2-5 ms and the document 9-12 KB compressed; a first read adds
Orion's answer time, up to the deadline.

Sandbox networks keep the read in the browser because a sandbox read is bound
to its reader's history. The record tree is now server-rendered with data, so
its first render must not depend on browser-only state. Journeys answer the
browser's reads with fixtures, so `playwright.config.ts` sends the
`explorer-reads=browser` cookie, which keeps the record out of the page. A
server-side environment switch was rejected because journeys usually run
against a server they did not start. Roll back by no longer passing
`readRecord` from the two pages and removing their approval in the import
check; the views fall back to reading in the browser.
[Seeded record journeys](../../tests/outage/seeded-records.spec.ts)

## 251 Live transactions follow the ledger clock

**Proposed 2026-12-07.** The stream of every transaction is not opened. The
shared worker follows closed ledgers; while a component that shows live
transactions is on screen, the newest page is read once, then after each
ledger that carried transactions. The relay reduces it to the nine fields a
row shows and leases it for two seconds, so one Orion read serves every reader
of a ledger. One failed read is retried quietly; the reader is told on the
second failure in a row, or at once for a rate limit. Opening the stream only
while a consumer is mounted was rejected: it still sent 289-599 KB/s to each
such tab. [Live transaction reads](../../src/lib/live-transactions.ts)

## 252 Pages load without the Stellar SDK

**Proposed 2026-12-07.** StrKey, SHA-256, asset XDR, pool ids, asset contract
ids and Soroban call names are decoded by small modules held to the SDK's
answers by parity tests. Orion is read through one `fetch` transport, and an
account's operation stream is the browser's `EventSource` (reopened 15 s after
a refusal or after 45 s of silence). The SDK loads only where XDR is decoded.
`npm run check:budget` holds each route's first-load JavaScript to
`scripts/route-budget.json` with 3% headroom, measured on macOS with outbound
requests refused; `-- --update` records a deliberate change.
[Route budgets](../../scripts/route-budget.json)

## 253 Transaction lists read row pages

**Proposed 2026-12-07.** A list of transactions reads only what its rows show.
The relay keeps `TRANSACTION_ROW_FIELDS` (the live fields plus the memo) for
`/transactions` and a ledger's transactions; a row reads its full record when
it is expanded, and a ledger's list and fee figures share the same pages of
200. Full records are about 13 KB each, so a list of full records cost
megabytes for figures that need a few fields.
[Row fields](../../src/lib/live-snapshot-read.ts)

## 254 One build mode and a Worker smoke check

**Proposed 2026-12-07.** Cache Components and partial prefetching are off in
every build, as they already were for Cloudflare: nothing used `"use cache"`
and no paint difference was measured, so the build that is tested is the
build that ships. CI also builds the Worker and runs `npm run test:worker`,
which serves it with workerd and checks pages, headers, prerendered headings,
static files, the relay's refusals and the alert controls without contacting
Orion. [Worker smoke check](../../scripts/smoke-worker.mjs)

## 255 Every response carries one security policy

**Proposed 2026-12-07.** `src/lib/security-headers.ts` defines the policy
`next.config.ts` applies and `public/_headers` repeats for static files; a test
keeps the two identical. Scripts may be inline, because prerendered pages
start React from inline scripts and a nonce would render every page per
request. HSTS covers this host for a year without `includeSubDomains`: other
hosts under the domain are not this application's to bind.
[Security headers](../../src/lib/security-headers.ts)

## 256 Alert writes are limited where they enter

**Proposed 2026-12-07.** The alerts relay is the one write path. It allows ten
rule changes a minute from one address (a Workers rate limit binding, a
process window elsewhere) and twenty rules for one browser identity, refuses
cross-site changes and form posts, and refuses a body past 16 KiB while it
is read. A webhook must be a public HTTPS host name on the default port, never
an address, a reserved name such as `.test`, or a StellarChain service.
Orion Alerts must still enforce its own destination policy at delivery; the
threat model is in [SECURITY.md](../SECURITY.md#alerts-write-path).

## 257 Logos come only from Orion's stored copy

**Proposed 2026-12-07.** `/api/asset-logos/<sha256>` fetches only that name on
the Orion origin, follows no redirect, reads at most 1 MiB within eight
seconds, and serves bytes that hash to the name and begin as PNG, JPEG, GIF or
WebP. `img-src` is `'self' data: blob:`. Proxying issuer addresses was rejected
because it adds server-side destinations chosen by issuers. Cost: 8 of 40
sampled logos disappear, and logo reads are not cached on the server.
[Logo relay](../../src/lib/asset-logo-relay.ts)

## 258 One cookieless page counter

**Superseded 2026-12-09.** The December 7 proposal kept Stats.co as a
cookieless page counter. Its hosted script sends the full page URL and
referrer and observes client navigation after loading. Remove it and its CSP
exceptions to keep searches and Watchlist visits within the Explorer.
First-party error and performance reports use the sanitised route policy.
[Site telemetry](../../src/components/explorer/site-telemetry.tsx)

**2026-12-15.** A single busy section exhausted the Stats.co quota. Pausing
individual edge instances dropped counts for other sections, including
Validators. Keep one [private dispatcher](../../workers/page-counts.mjs) for
Mainnet. Its per-label totals rotate at most once per 1.25 seconds. Each holds
12 waiting views plus space to return an in-flight view after throttling.
A full bucket previously rejected thousands of record views during a
single backoff. Record all admitted visits in private minute totals,
including a breakdown of overflow by fixed label. Keep Stats.co delivery
bounded and report its outcome separately. A provider 429 pauses dispatch globally. Without a usable Retry-After, delays
grow from one to five minutes. Drop ambiguous failures to avoid double counting.
Once per minute a private scheduled check logs the backlog size and wait.
It invokes the normal delivery path only when pending work is at least ten
seconds overdue. The provider deadline applies to both triggers.

**Updated 2026-12-16.** Preserve [public URLs](../../src/lib/page-counts.ts)
including record IDs, tabs and filters for Stats.co and opted-in Google
Analytics. Use the same [navigation rules](../../src/lib/page-sharing.ts)
as public links. The RPC passes the public path and filters. Keep the FIFO
size, minute totals and rotation keyed by page template so adding distinct
records cannot grow the queue. Drain old static counts and discard old
placeholders whose record IDs were never available. Keep the hosted
tracker disabled, the CSP unchanged and browser diagnostics independent.
The [relay](../../src/lib/page-view-relay.ts) rejects credentials and referrers,
respects opt-outs and uses its own rate limiter. Anonymous delivery sacrifices
unique visitor and location estimates.

## 259 The vendored kit keeps what ships

**Proposed 2026-12-07.** Unused antd components, the unreachable `DataTable10`
table, template SVGs and theme variables and animations nothing names are
removed. `antd` and its style engine are development dependencies that only
generate the theme variables. Re-vendor a removed kit file when a widget needs
it, rather than keeping unused copies. [Design system](../DESIGN-SYSTEM.md)

## 260 Retained decompiler engines have a support window

**Proposed 2026-12-07.** A retained engine may be removed 30 days after it
stopped being the active engine, in a PR of its own that updates
`public/decompiler/retained-engines.json` and the PR standards check. The
repository records no retirement date for the 30 retained engines, only that
each was retained by 2026-11-29, when the active engine last changed, so none
can be removed before 2026-12-29. A tab opened before a deployment can still
ask for the engine it was built with; 30 days bounds such tabs generously.
Until this is accepted, engines stay. [Decompiler runbook](../CONTRACT-DECOMPILATION.md)

## 261 One icon set

**Proposed 2026-12-07.** Icons come from `@fluentui/react-icons` only, and lint
rejects `lucide-react`. `components.json` cannot name Fluent (shadcn accepts
lucide, hugeicons, tabler, phosphor or remixicon), so a newly installed shadcn
primitive's icons are swapped on install. Fluent adds a stylesheet outside every
layer at hydration; `globals.css` hands an icon's display back to the layers.
[Design system](../DESIGN-SYSTEM.md)

## 262 One class merger

**Proposed 2026-12-07.** `cn` is defined once, in `src/lib/utils.ts`: clsx and
tailwind-merge with the kit's generated configuration, which moved unchanged to
`src/lib/tw-merge-config.generated.ts` because `src/lib` imports nothing outside
itself. The vendored kit's `lib/utils.ts` re-exports it, so the kit's files keep
their shipped import. The `cn` package carried its own conflict tables: it
dropped a line height written before a font size and read kit text sizes as
colours. Lint rejects the package and, outside the kit, the kit's path.
[Class names test](../../tests/class-names.test.ts)

## 263 Activity pages open on their records

**Proposed 2026-12-07.** Transactions and Operations open on their records.
`activityView` in `src/lib/activity-route.ts` stays the one rule, and only the
page calls it: the provider gate 002 describes was already gone. `view` names a
view. A link without one opens the overview only when it carries an overview
setting (`range`, `weekday`, `hour`), because the overview wrote those without a
view while it was the default; the records are named only while such a setting
stays in the address. This supersedes 002's overview default and 123's
shorthand rules: a filter link opens the records because the records are the
default. An address bookmarked bare for the overview now opens the records.
[Activity routes](../../src/lib/activity-route.ts)

## 264 A transaction page states what it did

**Proposed 2026-12-07.** `transactionAction` in `src/lib/transaction-action.ts`
writes the header's statement from the operation sentences the rows show, told
from the source account's side, and counts several operations with the
Operations cell's kind counting. The first operation is never presented as the
whole transaction. Until every reported operation is read, the h1 is a loading
placeholder or names the record ("Transaction") and the Action cell says why:
a fetch status is never the page's name. The outcome follows the statement, so
the Result cell is removed. [Transaction action](../../src/lib/transaction-action.ts)

## 265 Purple is Soroban, and a test keeps it so

**Proposed 2026-12-07.** Purple marks Soroban and nothing else in `src/`. Files
named for contracts or Soroban may use it; a shared file may only with an entry
in `tests/colour-rule.test.ts` that states its reason and its exact number of
purple lines, so a new use is reviewed there. The other clauses of rule 3 are
restated as what the code holds: failed outcomes are red, success rates and
changes keep fixed scales, blue is the focus ring and the default series, and
any other chip hue only identifies its widget. [Design system](../DESIGN-SYSTEM.md)

## 266 One of each widget part, and one figure tile

**Proposed 2026-12-07.** `_parts.tsx` defines each shared part once:
`ChangePill`, `HalfGauge`, `Track` and `Placeholder`, the shadcn `Skeleton`. A
small widget that is one figure uses `FigureTile` with a `Reading` (loading,
unavailable with its reason, or a value), so it cannot print a number for a
read that failed or has not arrived. A widget whose layout the tile has no slot
for, such as an identicon beside the figure or a split bar, keeps its own
markup. [Figure tile](../../src/widgets/stellar/figure-tile.tsx)
