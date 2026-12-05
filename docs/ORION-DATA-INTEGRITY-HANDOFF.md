# Orion data integrity handoff

Restore network-specific ledger history and make Watch and pool statistics coverage measurable. The three work items can ship in order as separate changes. The evidence below comes from read-only checks on November 30, 2026, and inspection of Orion `c66316fb`. Recheck the current deployment before promotion. Follow Orion’s `AGENTS.md` and record the runs and rollout in its existing `TODO.md`.

## 1. Verify historical ledgers and time lookups by network

### Reproduction

- Futurenet `GET /ledgers/83717` returned HTTP 200 with Mainnet hash `73aab35a50fcf9051470255bdb225ce3db1f5217d0f2a68a8318bd8957273a26` and close time `2015-10-06T01:04:09Z`. Futurenet RPC `getLedgers` at the same sequence returned `fac9014b448cd3d76b8d3830c7cd04a3941dbe03e0fca25eb03c57cbca95474d`, closed `2026-11-30T13:23:12Z`. REST and RPC disagreed on `83715`, `83716`, `83717`, and `83719` and agreed on `83718`. The local Explorer relay attached its current Futurenet history ID to the foreign response. This is a targeted sample of five ledgers. A later check on November 30 found the correct hash on the Futurenet detail route. Both timestamp mismatches still reproduced. Investigate source selection and warm caches even if a fresh detail request agrees.
- Futurenet `GET /ledgers/at/2026-11-30T13:12:02.000Z` returned the same foreign ledger `83717` with `network: "public"` and `coverage.complete: true`. Futurenet’s direct REST route for `83583` showed a close within the requested second. Use the authenticated header’s precise close time to determine the expected result at the cutoff.
- Testnet `GET /ledgers/at/2026-11-30T13:08:40.500Z` returned `6004095` with `closed_at_ms: 1796044120838` (`.838Z`), 338 milliseconds after the cutoff. It also declared `network: "public"` and complete coverage.

### Code and changes

1. Trace the deployed source used for each of the five sequences before changing routing. `cmd/orion-edge-node/upstream_proxy.go:75–123` chooses archive and recent upstreams from cutover and configured URLs. `network_config.go:129–145` accepts any of three configured Horizon networks through one predicate. Check `history_federation.go:338–359` too. Its sandbox single-source branch uses advertised bounds and an unverified overlap marker. The deployed upstream or cache that supplied these exact foreign rows still needs to be identified.
2. Resolve and bind every serving source to the configured network passphrase and retained history. Key the retained history to a verified network-specific checkpoint or equivalent existing reset witness. A passphrase distinguishes networks but survives a sandbox reset. Validate the requested sequence, decoded header hash, source network, and chain membership before admitting archive or cache records. An origin or syntactically valid header hash alone provides no chain membership. Corroborate with the selected network’s retained RPC where available and use an authenticated archive checkpoint and continuous header hashes for older ranges. A missing witness is an availability failure. A hash disagreement is a history conflict. Keep failures non-cacheable and carry the reason through detail, list, and ledger subcollection responses. Preserve existing Horizon payloads for successful records and use Orion’s problem format for failures. [Stellar RPC retention and ledger fields](https://developers.stellar.org/docs/data/apis/rpc/api-reference/methods/getLedgers) · [Stellar Core trusted checkpoint hashes](https://github.com/stellar/stellar-core/blob/master/docs/quick-reference.md#trusted-ledger-hashes)
3. Apply the same admission to all sources and route paths. `live_history.go:2006–2027` uses disk filenames and admission keyed by sequence. Lines 2057–2067, 2127–2136, and 2296–2342 admit headers into memory, disk, and shared flights. Account for raw meta, decoded headers, REST response caches, list pages, and prewarming. Namespace cache entries and flights by network and retained history, and include the authoritative record hash where available. Make versions and identities explicit at the cache boundary. Verify before caching, including on cache refill. Quarantine the old namespace and audit any persisted archive or bundle before reuse. Use targeted purge or versioned keys for publicly cached archive and timestamp responses.
4. Have both timestamp routes use the same verified resolver. `ledger_time_lookup.go:168–215,225–249` sets immutable caching, declares coverage, and hard-codes `public`. Lines 291–317 and 443–486 use Mainnet bounds or interpolation and compare close times at whole-second precision. Resolve the earliest, tip, and any index hints from the same verified history. Use the exact header timestamp when supported by the protocol, retain fractional input in response and cache keys, and admit a complete result only when `candidate.close <= cutoff < successor.close` with matching adjacent headers. If the verified candidate is the current tip, expose the tip clamp and its freshness. Publish gaps or unavailable results when the input lies in unverifiable history. Preserve `public` as the historical Mainnet label where the existing contract uses it and set the configured network’s proper label on sandbox responses. [Bell upgrade and millisecond ledger close times](https://stellar.org/blog/developers/bell-protocol-30-upgrade-guide)

### Acceptance

- Compare a cold cache, a warmed cache, and a restart for the five Futurenet sequences. All successful records have the verified Futurenet hash, including detail, list, and the corresponding ledger subcollections such as transactions. When required evidence is absent, the API returns an explicit conflict or unavailable outcome. Mainnet still returns the recorded Mainnet hash.
- Supply a well-formed foreign header at the correct sequence in serving-path tests, and a foreign list row and subcollection parent. Verify rejection and the absence of admitted cache entries. Also cover same-passphrase reset, RPC retention expiry with an authenticated archive, expired history with no witness, and a missing successor during timestamp lookup.
- On Testnet, test the inputs immediately before, at, and after the captured close time. `.500Z` does not resolve to `6004095`, while `.838Z` resolves to it when the fixture provides the next verified close. Exercise both `/ledgers/at/{time}` and `/ledgers?closed_at_lte=...`, their links, and fractional timestamps within a shared second. Include an older whole-second fixture and the verified tip clamp.

## 2. Derive Watch coverage from durable processed ledgers

`cmd/orion-edge-node/watch_changes.go:88–112` keeps up to 50,000 events in memory and moves its coverage bounds when changes appear. Lines 427–478 infer coverage between those bounds and allow no interior holes. The sole production writer in `live_contracts.go:807–827` emits changes from a contract summary callback without transaction, operation, or change position. The summary callback at lines 540–542 also falls back to wall-clock time when the observation time is absent.

1. For immediate containment, expose missing or unindexed coverage for windows whose processing was inferred from event observations. Preserve independently supported point observations where the endpoint can label them with the right scope. Keep alert delivery disabled for unverifiable windows and never use such a response to advance an alert checkpoint.
2. Read executable transitions from the existing canonical close-meta processing path and keep the existing authenticated ingestion boundary. Store committed transitions from an identified ledger in the actual application order. Record the ledger hash and exact close time, transaction hash and index, operation index and ID when known, and a stable change ordinal. Represent an unavailable position explicitly in any new contract. Treat the v1 wire’s numeric default as an unknown position unless a witness establishes it. Exclude attempted changes that failed to commit and distinguish restoration when the source supports it. [Stellar developer guide to ledger-entry changes](https://developers.stellar.org/docs/data/indexers/build-your-own/ingest-sdk/examples/changes)
3. Persist each ledger’s transition records and processed-ledger marker atomically. Record quiet ledgers and distinguish them from never indexed, known gap, and retention-expired cases. Partition by configured network, retained history, dataset and definition version. Apply deduplication on reingest with stable event IDs based on actual position and subject. Reuse existing persistence and rebuild mechanisms where suitable. Keep the canonical Mainnet statistics reducer and authentication rules in `AGENTS.md` intact.
4. Publish processed and retained intervals, inclusive gaps and reasons, indexed through, and observed tip separately. A bounded replay needs a stable snapshot and cursor bound to network, epoch, dataset version, entities, kinds, and interval. Advance a durable delivery checkpoint to the requested end only after processing fully covered data, including a verified empty interval. Preserve the v1 pagination watermark’s existing wire semantics. Preserve the existing `watch-changes-v1` response and event ID format for its supported contiguous semantics. The current [Explorer Watch parser](../src/lib/watch-changes.ts) enforces that version, a contiguous authority interval, and at most two exterior gaps. Project one proven contiguous range with only its matching rows when possible, or report the requested range as unindexed. Coordinate a versioned contract for interior gaps and richer event identities before Explorer clients opt in.

### Acceptance

- A fixture with same-ledger `A → B → A` returns two chronological events with distinct stable IDs, including with `limit=1`, after process restart, and on replaying the same input. Include an attempted mutation in a failed transaction and a first operation with a known numeric position.
- A quiet fully processed interval yields zero events and complete coverage. A missing interior ledger, verified backfill, retention expiry, and sandbox reset each produce the corresponding coverage state. A pre-reset or expired cursor returns an explicit restart boundary and cannot quote full coverage.
- Interrupt an index write and a paginated replay. Verify the event and coverage commits are atomic and reingest is idempotent. Confirm stable pagination with new ledgers arriving. Verify current Explorer compatibility with the conservative v1 response, including its no-event unindexed response.

## 3. Separate pool snapshot, tip, and metric coverage

In the November 30 sample, Mainnet `GET /liquidity_pools/stats` returned `as_of_ledger = latest_live_ledger = 64,600,767`. Its direct ledger closed `2026-09-24T22:40:14Z`. The Mainnet tip sampled at `2026-11-30T18:53:05Z` was `65,755,736`. Testnet reported snapshot `6,004,095` against tip `6,008,229`, and Futurenet reported `83,583` against tip `87,676`. Both sandbox responses had `tvl_usd: null`. The Futurenet zero pool count described snapshot `83,583`.

1. Correct the producer and validator together. `cmd/orion-edge-node/embedded_pool_router.go:289` supplies the embedded state ledger as the live ledger. `pool_proxies.go:294–299` requires `latest_live_ledger == state_ledger`, and the sandbox holder fallback at lines 378–399 sets the same value and has no price or activity fields. Preserve `state_ledger`, `state_ledger_hash`, and `as_of_ledger` as authenticated facts about the snapshot. Add or version a separate, verified `network_tip_ledger` with its observation time. Keep the legacy field semantics during an additive transition and document deprecation. Change the meaning of an existing field only in a coordinated contract version. Cover the embedded, upstream, memoized, and holder fallback paths. The current Orion pool contract is in `docs/api/liquidity-pool-queries.md`.
2. Report snapshot time, lag, and freshness from the same network and history. Return a usable stale snapshot with explicit coverage when the product permits it. Return unavailable or unknown for an unobserved tip or price. Preserve zero when the authenticated snapshot actually contains zero pools. Track state coverage, activity windows, and valuation separately so coverage of one does not imply coverage of the others. Give the consumer per-dataset processed ranges and gaps only where the source tracks full interval coverage. A point snapshot establishes a single observed ledger.
3. Keep cached snapshot data separate from the moving tip, or include verified tip and history identity in bounded cache validity. Refresh the writer from a verified newer state publication on each network. Avoid assigning dates, extrapolating missing days, or filling unknown USD metrics with zeros. Define the operational freshness target per dataset using observed ingest and publication lag. Keep freshness and coverage visible without a target when evidence is still being collected.

### Acceptance

- A snapshot at ledger 200 and observed tip 240 yields state at 200 and lag 40. A tip outage leaves tip unknown and the authenticated snapshot unchanged. A holder fallback with a known zero count keeps zero and exposes null, unavailable valuation and activity. A stale or mixed-history response cannot claim live coverage.
- Cross-check the response’s as-of hash and timestamp against the selected network’s verified ledger record. The tip observation advances while a quiet, unchanged snapshot can remain fixed. Verify with warmed caches and after a sandbox reset. Confirm Mainnet and sandbox subscriptions or dashboards consume the appropriate fields before retiring the legacy name.

## Read-only production checks

Run these from a shell with network access and `jq`. They print the fields needed to compare records and retain no credentials. The JSON-RPC POST is a read. The recorded sandbox sequence may fall out of retention or be reused after a reset. Compare the same retained history, and use recent retained sequences for the live sample when necessary.

```sh
future=https://futurenet.stellarchain.io
pub=https://pubnet.stellarchain.io
testnet=https://testnet.stellarchain.io

curl -fsS --max-time 10 -H 'content-type: application/json' \
  --data '{"jsonrpc":"2.0","id":1,"method":"getLedgers","params":{"startLedger":83715,"pagination":{"limit":5}}}' \
  "$future/rpc" | jq '{error, ledgers: [.result.ledgers[]? | {sequence,hash,ledgerCloseTime}]}'
for ledger in 83715 83716 83717 83718 83719; do
  curl -fsS --max-time 10 "$future/ledgers/$ledger" | jq '{sequence,hash,closed_at,closed_at_ms}'
done
curl -fsS --max-time 10 "$pub/ledgers/83717" | jq '{sequence,hash,closed_at}'
curl -fsS --max-time 10 "$future/ledgers/at/2026-11-30T13:12:02.000Z" \
  | jq '{network,sequence,hash,closed_at,closed_at_ms,coverage}'
curl -fsS --max-time 10 "$testnet/ledgers/at/2026-11-30T13:08:40.500Z" \
  | jq '{network,sequence,hash,closed_at,closed_at_ms,coverage}'
for endpoint in "$pub" "$testnet" "$future"; do
  curl -fsS --max-time 10 "$endpoint/liquidity_pools/stats" \
    | jq '{network,as_of_ledger,state_ledger,state_ledger_hash,latest_live_ledger,network_tip_ledger,pool_count,tvl_usd,coverage}'
  curl -fsS --max-time 10 "$endpoint/ledgers?limit=1&order=desc" \
    | jq '._embedded.records[0] | {sequence,hash,closed_at,closed_at_ms}'
done
```

## December 5 sandbox availability follow-up

Both sandbox roots advertised valid network passphrases and current retained
bounds. Exact ledger reads agreed with the selected RPC in the sampled range.
The ascending `GET /ledgers?limit=1&order=asc` query returned 502 on both
networks. Restore the query or publish its coverage limit explicitly.

Publish a durable history generation on the sandbox root. Preserve it across
provider restarts, replicas, backfills, and normal retention pruning. Change it
when the chain resets or its lineage changes. The current `history_identity`
in settings and date lookups starts with an Orion process's first tip
observation. A shared durable generation would let the Explorer keep browser
history scopes stable as its verified checkpoints advance.

## December 5 Mainnet account operations

The exact previously reported continuation for
`GBXUO4ZFIZSSSEQA2EEPWTN3X5DU3MOU6AMC37THGEG4JNL43FAE35O5` at
cursor `225392032494755867` returned HTTP 200 with zero rows through the current
`/api/orion` relay. The latest-page query for the
same account returned progressively more rows across read-only samples around
17:01 UTC. The Explorer initially returned zero rows. A later direct Orion
plain read returned 34, extending into June. The direct live-tip responses
carried `X-Orion-Cache: MISS-LIVE-TIP`, `X-Orion-Cache-Policy: BYPASS`, and
`Cache-Control: no-store`, with no `coverage` or `has_more` in the body.
Adding `join=transactions` also returned short pages during the sample. Their
counts increased over time, so the samples do not isolate join as the cause.

Recheck both the direct Orion and Explorer relay targets as the history warms.
Inspect counts and coverage without requesting the complete account export.

```sh
account=GBXUO4ZFIZSSSEQA2EEPWTN3X5DU3MOU6AMC37THGEG4JNL43FAE35O5
query='limit=200&order=desc&include_failed=true'
for origin in https://pubnet.stellarchain.io https://stellarchain.io/api/orion; do
  curl -fsS --max-time 25 "$origin/accounts/$account/operations?$query" \
    | jq '{rows:(._embedded.records|length), coverage, has_more, next:._links.next.href}'
done
```

1. Trace `tryServeLiveTipRoute` in `cmd/orion-edge-node/main.go` through
   `live_history.go` and `r2_parquet_seam.go`. The native and stitched paths use
   `accountWalkIncomplete` to bypass caching after hitting the walk budget.
   Preserve that result in the response metadata. Reuse established coverage
   and pagination semantics from `history_federation.go`.
2. Report partial coverage on an unfinished walk. Publish an exhausted page
   only for a verified completed range. A nonempty partial page can continue
   from its last safe operation token. For an empty unfinished walk, report
   partial coverage without a cursor or return a typed retryable error. The
   Explorer cannot safely advance an empty page that claims `has_more: true`.
3. Test a cold and warmed index with quiet and active accounts, with and without
   transaction joins. Include an empty scan that hits the walk budget, a partial
   nonempty page, a verified empty page, and a cursor outside retention. Once
   coverage is complete, both projections of the same pinned page must return
   the same ordered operation IDs. Verify both native and stitched read paths.

## Verification and release order

1. Add fixtures and observe the failure on the original paths. Start with `go test -count=1 -timeout 10m ./cmd/orion-edge-node -run 'LedgerTimeLookup|HistoryFederation|NetworkConfig|WatchChanges|LiquidityPoolStats'`. Add exact names of new tests if they fall outside the filter. Run the project’s `make arch-check` and `make test` with the existing CI environment and inspect their results.
2. Roll out network and history admission first. Verify the affected ledger rows or explicitly unavailable responses, old namespace isolation, and Mainnet historical controls after restart. Backfill verified data into a separate versioned namespace and publish only once its manifest and retained ranges pass verification. Keep provenance failures visible during backfill. A rollback may withdraw affected coverage, while the admission safeguard stays in force.
3. Roll out conservative Watch coverage before publishing durable replay. Compare indexed intervals and fixture counts, validate reset and retention, and hold alert delivery until verified ordering and complete coverage survive interrupted writes and restarts. Then roll out pool freshness independently with explicit source and time fields. Retain provenance and coverage in the response through the rollout.
4. Share the deployed contract version, sample network/history identifiers, and observed test results with the Explorer integration. The [broader evidence workflow requirements](EVIDENCE-WORKFLOWS.md#provider-work-still-required) remain the reference for other upstream features.
