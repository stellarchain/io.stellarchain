# Orion requirements for StellarChain's research features

This handoff covers the remaining data work for the November 2026 feature audit.
The explorer uses a restricted, read-only Orion relay on the selected Stellar
network. This handoff describes Mainnet coverage unless it specifies another
network. Paths below are proposed Orion interfaces unless marked as existing.
The contract can use equivalent versioned fields if it preserves identity,
semantics and the acceptance checks. The explorer can enable a feature when
both the schema and its observation coverage pass those checks.

## Shared evidence contract

- Identify the network and requested dataset. Keep asset code and issuer
  together, and include the full muxed address and exact multiplexing ID when
  the ledger records one. Preserve transaction, operation and event identity
  across classic and Soroban records.
- Return amounts, signed deltas, integer identifiers, fee components and
  cursor tokens as strings at their exact precision. For rational prices,
  return the exact numerator and denominator and specify their orientation.
- Pin historical pages to a snapshot ID and source ledger. Preserve query
  predicates and ordering in opaque continuations. State `has_more` explicitly,
  including on short pages. An empty intermediate page needs an explicit,
  advancing cursor or a completeness ending; never recycle a cursor.
- Include coverage scoped to the resource, filters and requested interval.
  For ledger bounds use `minimum_ledger`, `valid_through` and distinct
  `missing_ranges` entries with inclusive `from_ledger` and `to_ledger`.
  Return `complete`, source, observation time, and a reason on partial data.
  For bucketed series use half-open UTC intervals with explicit measured,
  provisional and unavailable observations. A measured zero is a valid value.
- Define an unavailable response separately from an empty, covered result.
  Preserve typed error details and `Retry-After` for bounded retries. The
  provider can publish a coverage response for each resource without claiming
  completeness for unrelated indexes.

Acceptance uses fixtures with a short continuation, a missing middle interval,
an older and newer snapshot, an issuer mismatch, a maximum uint64, a measured
zero, and an unavailable value. Check actual payloads on Mainnet as well as
deterministic fixtures. The frontend's existing general history pages consume
the archive metadata only when each loaded page provides compatible coverage.

## 1. Indexed payment locator

**Deliverable.** A paginated `GET /payments/search` or equivalent Orion query
over payment evidence. Accept an indexed combination of `from`, `to`, exact
issuer-qualified `asset`, `memo_type`, exact `memo`, UTC `start` and `end`,
and explicit execution result. Specify how filters apply to path payments,
account creation and merge, and supported Soroban movements. Distinguish the
transaction source from the movement sender and the base account or contract
from an exact muxed destination.

Return the exact amount and asset, movement kind, ledger and close time,
transaction hash, operation ID, and event ID where applicable. Group path or
router actions without hiding the individual movements. Indicate the
authoritative coverage of each supported kind and maintain a stable descending
execution order when multiple records share a close time. Support direct
lookup without scanning pages on the client.

**Acceptance.** An invoice memo plus sender, Circle USDC issuer and UTC range
returns the exact operation on the Mainnet archive, including a merged account
fixture. Exclude a same-code different-issuer fixture. Show a true covered empty
query and a partial query over a gap as distinct results. Ensure a continued
query keeps its original snapshot even as new ledgers close.

**Current evidence.** Orion global payment pages already return real records.
The explorer relay admits cursor, order and limit on the global collection.
It rejects unsupported predicates and the proposed search path locally. The
explorer’s current search covers the fetched pages and exposes record links.

## 2. Historical records and reconciled statements

**Deliverable.** Serve the raw transaction envelope, result and metadata by
hash with archive provenance. Backfill calls, events, trades, pool operations
and asset transfers where coverage remains partial. Include availability by
ledger range and reason. Support an exact UTC seek into each ordered archive
or a ledger/time lookup that preserves millisecond precision. Define a tie
rule using the ledger sequence when multiple closes share an observation time.

For account statements, offer a paged or resumable bounded period result with
opening and closing balance snapshots at the declared ledger boundaries.
Return applied balance deltas with explicit fee payer, fee/refund, asset and
operation/effect identities. Carry the same manifest into the whole filtered
export. Include signed effects for reserves, trustline lifecycle, pool shares
and sponsorship where they affect the statement definition.

**Acceptance.** Opening balance plus applied deltas equals closing balance for
each included exact asset. Demonstrate classic and Soroban movements, fee bump
with a different payer, failed execution with a charged fee, and a period with
a missing archive segment. Replaying the same snapshot and query produces the
same ordered rows and amounts.

**Current evidence.** The browser statement accepts up to ten years, with
5,000 records per numbered CSV part. It continues by exact operation cursor
and reports coverage across the parts read. Partial or unconfirmed reads keep
their coverage notes.
A snapshot on a live wallet page is insufficient to certify opening and
closing balances for an old period.

### Archived account payment membership and seeks

**Requirement.** Index both the recorded funding account and destination
for account-creation payments. The scoped archive must return the same
matching operations in forward and reverse reads over a common snapshot.
Document the accepted historical cursor or seek format. If a segment or
participant index is degraded, report the affected ledger range and reason
with the terminal response.

**Acceptance.** Use Mainnet operation `12884905985` and read the funder and
destination from its direct operation record. Verify that both scoped
payment collections return it when reading across ledger 3 in either
direction. Exercise the 50-record list, 200-record Flow, and joined
statement request. A deliberate archive gap has explicit partial coverage
and can be distinguished from a covered empty result.

**Observed 2026-11-29.** The direct operation and the funder's ascending
account payment page included this creation. The destination's descending
50-record read from cursor `12884905986` returned zero rows with
`has_more: false`, `complete: false`, and `degraded_archive: true`. Its
coverage named `hash_verified_archive_and_horizon` and ledger bounds
3 through 65,736,751.

## 3. Recorded Soroban execution and Protocol 30 destinations

**Deliverable.** Extend `GET /transactions/{hash}` or supply
`GET /transactions/{hash}/invocations` with coverage for v3/v4 metadata and
stable operation IDs. Preserve committed operation and transaction events,
failed-attempt diagnostics, raw typed values, return values, before and after
storage or TTL changes, and exact fee components. Where recorded instrumentation
supports it, provide parent/child invocation IDs, call and return order and
inclusive resource fields with their measurement source. Provide independent
field coverage for call tree, costs and authorization. A signed authorization
tree represents authorized calls and is a separate input from execution.

Carry muxed destinations in event, balance-change and effect records. Return
the base `C…` identity with the exact `W…` address or the canonical decimal ID
required to derive it under CAP-84. Carry standard event `to_muxed_id` as exact
chain evidence. Keep base-address aggregation and exact destination filtering
separate in indexed transfers.

**Acceptance.** Cover a standard SAC transfer or mint to a `W…` address with
multiplexing ID `18446744073709551615`, a fee bump, a successful nested call,
an execution trap, a missing pre-state entry and missing diagnostics. Raw
evidence and display identities agree. Failed changes have no committed-state
claim, and absent measurements stay unavailable.

**Current evidence.** The relay returned decodable v4 metadata for a sampled
transaction. The explorer renders the evidence present in that XDR. Sampled
contract calls and events still reported recent retention caps. Verified
historical availability and per-call attribution require provider work.

## 4. Executable history and source verification

**Deliverable.** Provide `GET /contracts/{id}/executables` with activation
ledger, optional retirement ledger, exact executable/WASM hash, and source
transaction or operation. Distinguish creation, replacement, restoration and
the active executable as of a requested ledger. Provide immutable, hash-bound
WASM lookup and source provenance for historical hashes.

Extend existing `GET /contracts/{id}/source` with versioned provenance when
available. Include the bound `wasm_hash`, exact source archive digest, pinned
repository and commit, toolchain and build inputs, verification time and
method. Distinguish provider assertion, independently verified signed
attestation, and independently reproduced byte match. Include the signed
statement, signer/workflow identity and verification evidence needed to check
an attestation. Provide source files only when available and bound to the
artifact being viewed.

**Acceptance.** An execution from before an upgrade resolves to the old hash,
and its downloaded bytes hash to the advertised value. An unrelated repository,
wrong artifact hash, unverified source, unavailable archival interval and
same-contract restore produce distinct results. Installations can show both a
localized reconstruction and available published provenance with explicit labels.

**Current evidence.** Existing source responses for sampled Mainnet contracts
were HTTP 200 with `status: unverified`, zero files and absent provenance.
Current WASM reads support hash-checked download. Contract-to-contract
comparison works with observed current executables. Storage uses the existing
`include_wasm=false` metadata read and requires the response to match the
active summary hash before showing code expiry. To establish historical or
same-ledger expiry, bind the TTL and active executable to an explicit source
ledger or snapshot. Separate cached observations may report different TTLs.

## 5. Market executions and complete daily observations

**Deliverable.** Begin with one explicitly identified Soroban venue and
verified factory. Index execution records by pool/emitting contract, pair,
ordered operation/event identity and ledger. Include exact input/output and
fees, contract and token identity, an optional route/intent association and
observation scope. Reconcile router intent with individual pool executions so
venue totals count each pool execution once. Retain classic SDEX and classic
AMM semantics separately from the new venue.

For existing classic pool trades, verify that the requested pool and its
issuer-qualified reserve pair both match the specific trade leg. A sampled
XLM/USDC response named the requested pool on a leg with different assets, and
its continuation contained unrelated pairs. Return authoritative execution
scope, a stable cursor, covered ledger bounds and a reason on retention gaps.
Add or complete per-pool daily statistics with exact fees collected by asset,
unique swaps, volume, liquidity observations and price provenance. Only compute
a trailing annualized fee rate with compatible complete observations for fees
and time-weighted liquidity. Define units and the observation window.

**Acceptance.** A multi-leg swap fixture shows each pool's own executions,
including reversed base/quote orientation, and aggregates without duplicates.
For fees, distinguish a measured zero-volume day from an unindexed day. Pricing
coverage is explicit for USD-derived values. The same pair code with a different
issuer cannot enter the sample or the aggregate.

**Current evidence.** A sampled pool trade endpoint returns exact executions
alongside rows whose scope needs checking. Its sampled pagination did not
declare coverage. The XLM/USDC daily statistics response returned 30 rows with
zero complete days and `unindexed_pool_history`. A live chart can use only
validated observations. Historical order-book/liquidity snapshots need a
separate indexed dataset with observation time and coverage.

## 6. Asset history and coverage beyond populated snapshots

**Deliverable.** Keep the existing `GET /assets/{asset}/holders/distribution`
contract stable across issuer-qualified assets. Pin all bucket counts, exact
atomic totals, the positive-balance denominator and holdings by location to the
same ledger. Define treatment of zero trustlines and of pool, contract, issuer
and claimable holdings. Publish explicit availability for each asset and
explain what the selected denominator includes.

Fill missing completed days in `GET /assets/{asset}/statistics/transfers`.
Return UTC bucket bounds, exact movement counts and amounts by kind, and
unique sender/recipient counts when measured. Define de-duplication and the
semantics for failed events and routed exchanges. Publish historical coverage
and missing ledger ranges independently of the selected index window.

**Acceptance.** Counts and atomic amounts reconcile to the declared populated
denominator at one ledger. Two issuers of the same code return distinct
snapshots. An unindexed asset and a measured empty asset produce distinct
results. An open UTC day is marked provisional, an unindexed day is missing,
and a true zero day is rendered as zero.

**Current evidence.** Live probes returned complete ten-bucket snapshots for
multiple sampled assets, including Circle USDC. Daily transfer samples contain
exact counts and amounts for some coverage, with gaps and unavailable unique
participant counts. A successful request or a single complete snapshot does
not establish completeness for every date or asset.

## 7. Ledger-backed watch changes and delivery

**Deliverable.** Add a bounded batch read such as `GET /watch/changes` or an
equivalent read-only query accepting canonical entity references, `since_ledger`,
limit and continuation. Return ordered events with exact identity, before and
after values where observed, origin record links and a replay watermark. Cover
contract executable changes first. Account balance changes, asset flags,
pool/market activity and validator anomalies require explicit dataset coverage.

**Acceptance.** A value that changes twice and returns to the baseline produces
two ordered records. Replaying a cursor after interruption gives stable IDs and
supports client deduplication. Show ineligible, unindexed and covered/no-change
entities as separate states. Bound request size by the selected watch list.

**Delivery dependency.** Background rule evaluation and notification delivery
also need an authorized alert service with opt-in channels, durable state and
user-visible delivery history. One alert per qualifying event, retries and
unsubscribe are acceptance criteria for that service. The existing private
browser digest remains usable while the event API and alert service are absent.

## 8. Ledger configuration and read-only simulation

[Orion's endpoint reference](https://orion.stellarchain.io/guide/endpoints)
documents the provider's ledger configuration and read-only simulation
surfaces. The generic explorer relay excludes arbitrary RPC access.

R-NET-5 uses `GET /network/soroban_settings`, validates the observation
ledger and the provenance of each parsed setting, and preserves exact limits,
fees and TTL values. R-CON-4 uses a dedicated route that permits
`decimals()` and `balance(address)` for exact Mainnet Stellar Asset
Contract identities. Typed responses must match their returned XDR and
attest to read-only execution at an observed ledger. Costs without
provider evidence remain unavailable. Generic WASM methods require a
separate contract for safe introspection and simulation.

## 9. Ledger-pinned account balance rankings

**Deliverable.** Extend the existing balance-sorted `GET /accounts` response
with a snapshot ID and an opaque continuation bound to that snapshot. Retain
the ranking long enough to page through it while new ledgers close. Use a
deterministic tie break for equal exact balances. Include the ranking ledger,
known funded and tracked counts, and an explicit partial-coverage reason.
Expose the exact burn-account balance at that ledger if it lies outside the
retained ranking window.

**Acceptance.** Fetch the first page and then advance several network ledgers
before following its continuation. The same snapshot, recorded ledger, counts
and ordered ranks still apply. Request a fresh head separately and compare its
supply only against its own immutable ledger. An expired or unavailable
snapshot returns a distinct state with a path to a fresh ranking.

**Current evidence.** One read-only Mainnet probe received ranks 1–3 at
ledger 65,734,059 and ranks 4–6 at ledger 65,734,061 using the returned
continuation seven seconds later. The explorer verifies each page against
the first ledger, preserves already admitted rows, and reads the supply
denominator from the ranking ledger's existing detail route.

## 10. Exact liquidity pool execution continuations

**Deliverable.** Define the existing
`GET /liquidity_pools/{pool_id}/trades` newest-first order as a stable pair
of operation ID and execution position, or return an opaque continuation
that preserves an equivalent total order. A cursor must resume after the
exact execution, including within a group that shares an operation ID.
Return the selected pool and its reserve pair for each execution. For a
multi-hop operation, distinguish the legs on the selected pool from the
other legs and report incomplete execution coverage explicitly. Identify
the effective price from the executed amounts. If a separately rounded or
reference ratio is included, describe its orientation and rounding.

**Acceptance.** Traverse a fixed window with multiple executions in one
operation and a page boundary inside that group. Every execution appears
once, in the same order as a larger overlapping read. A different position
in the same operation resumes at a different execution when one lies
between those positions. Multi-hop fixtures prove the selected pool's
reserve pair and let the consumer exclude unrelated legs without losing the
continuation. Scope any completeness claim to the verified pool executions.

**Current evidence.** The November 29 Mainnet probe observed descending
operation IDs and increasing execution positions within the same operation.
For pool `a468d41d8e9b8f3c7209651608b74b7db7ac9952dcae0cdf24871d1d9c7b0088`,
a one-row probe returned `282326922128875521-0`. A four-row probe at the same
cursor returned positions 0 through 3. Resuming after position 0 skipped to
operation `282326879179055105`. The sampled window also included rows for
other reserve pairs, and one matching pair's price ratio differed from its
executed amounts by one stroop. StellarChain verifies the order it can
observe, preserves exact source cursors and withholds executions that fail
the selected pool, reserve pair or exact execution price checks.

## 11. Snapshot identity for the mutable pool directory

**Deliverable.** Add a retained directory revision to the existing
`GET /liquidity_pools` page and bind subsequent cursors to that revision.
Specify the order and tie-break rules for pool IDs. Preserve reserve
filters across continuations and report an expired revision separately
from a covered empty page.

**Acceptance.** Page a directory through a newly inserted or removed pool
and a change in an existing pool's reserves. Continuing a pinned revision
returns each pool at most once under the original filter and preserves its
observed reserve values. A separate fresh head advertises a new revision.

**Current evidence.** A November 29 read-only head and continuation used
the exact 64-character pool ID as the paging token, and the six sampled
rows were descending by ID. Modification ledgers were out of order, and
neither response supplied a retained directory revision. The explorer
preserves its paged window when a new head's membership changes and lets
the reader adopt the latest head explicitly.

## 12. Consistent daily capacity measurements

**Deliverable.** For each completed ledger day, publish mean and peak capacity
from the same ledger population and denominator. Return an explicit unavailable
value for either missing measurement. Include any archive limitation that makes
the comparison incomplete.

**Acceptance.** A measured zero remains distinguishable from an unobserved
peak. When both values are available, peak is greater than or equal to mean at
their reported precision. The response can still carry independently observed
days when one day lacks a measurement.

**Current evidence.** A November 29 read-only sample had 30 recent completed
days with compatible measurements. Four of the 12 earliest completed rows
reported a positive mean and a zero peak. The explorer keeps their dates and
withholds both values because the response supplies no witness for which
measurement is usable. [Orion ledger statistics sample](https://pubnet.stellarchain.io/statistics/ledgers?limit=12&order=asc)

## Verification references

- [Historical coverage and Orion limitations](ORION-HISTORY-LIMITATIONS.md)
- [Stellar transaction and ledger XDR](https://github.com/stellar/stellar-xdr/blob/main/Stellar-ledger.x)
- [CAP-84 muxed contract addresses](https://github.com/stellar/stellar-protocol/blob/master/core/cap-0084.md)
- [Stellar RPC history and retention](https://developers.stellar.org/docs/data/apis/rpc/api-reference/methods/getTransaction)
- [Stellar archival export with Galexie](https://developers.stellar.org/docs/data/indexers/build-your-own/galexie)
- [Horizon liquidity pool resources](https://developers.stellar.org/docs/data/apis/horizon/api-reference/resources/liquiditypools)
