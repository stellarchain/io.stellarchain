# Explorer request reliability audit

Baseline `60106610`, December 5, 2026. Sampled public Explorer and Orion reads
from one Cloudflare region, followed the browser and Worker request paths, and
checked the build, release, and regression tooling. Timings are individual
observations from the sampled region.

## Observed production behavior

| Surface | Evidence |
| --- | --- |
| Mainnet | The shell, Orion identity, recent ledgers, transaction and contract details, prices, and statistics returned 200. Chromium observed 37 successful API responses across Overview, Account, and Contract. Account operations took 4.7 seconds in one sample. |
| Previously reported account cursor | The exact continuation on `/api/orion` returned 200 with zero rows. The original `/api/horizon` URL returned 404 because that relay was retired. The current relay still distinguishes a 410 retained-history boundary from a retryable outage. |
| Testnet and Futurenet | The shell returned 200 and the Explorer history gate returned 503. Both approved Orion roots returned the correct network passphrase. The ascending ledger collection returned 502 while exact and recent ledger reads returned 200. Sampled recent and checkpoint hashes agreed with each network's RPC. |
| Promoted data surfaces | Mainnet settings, upgrades, quorum, participation, Watch, Directory, and read-only Alerts routes returned 200. Watch took 2.3 seconds in one sample. Alerts reported webhooks available and email delivery unavailable. |
| Directory refresh | Some Worker responses reported stale snapshots several minutes beyond the refresh interval while the manifest and its attachments validated. A local Workerd test reproduced cancellation of an unregistered background refresh after the response. |

## Mainnet follow-up

All nine sampled production reads on the current routes returned HTTP 200,
including the reported account continuation. The same account's newest operations took about four
seconds in one sample. Its observed row count increased from zero to 34 across
plain reads as older rows appeared. Orion's live-tip response omitted coverage
and `has_more`. HTTP 200 establishes that the request completed. It cannot
establish that the account history was exhausted. The handoff has the exact
requests and producer paths. [Orion handoff](../ORION-DATA-INTEGRITY-HANDOFF.md#december-5-mainnet-account-operations)

A deterministic Orion fixture representing a 17.5-second response reproduced
the former 15-second browser timeout while the 20-second relay still returned
200. Cloudflare rejected a read-only historical log query with HTTP 403, so
there is no measured production failure rate or attribution to this deadline.

## Corrections

- A shared provider budget keeps the relay at 20 seconds. Mainnet browser JSON
  and Stellar SDK reads allow 25 seconds for relay completion and response
  transit. Sandbox clients allow 40 seconds to include history verification.
  Caller cancellation still applies. [Orion client](../../src/lib/stellar.ts) · [Orion relay](../../src/lib/orion-relay.ts)
- Sandbox verification seeks a reproducible checkpoint inside the advertised
  retained range. A short history uses an exact ledger. The network passphrase,
  sequence and hash checks still gate reads. A changed checkpoint or hash
  invalidates the previous scope. The aligned checkpoint normally advances
  every 16,384 ledgers. [Epoch verifier](../../src/lib/network-epoch-relay.ts)
- The relay serves fresh, admitted responses during a provider cooldown.
  Misses, expired entries and stream handshakes continue to honor `Retry-After`.
  [Orion relay](../../src/lib/orion-relay.ts)
- Passive browser queries suspend while offline and restart once when visibility,
  pause state and cooldown permit. Existing results remain available.
  [Query lifecycle](../../src/hooks/use-explorer-query.ts)
- Live subscriptions have an independent fee refresh. Overview statistics
  validate each category before it reaches the shared dashboard projection.
  [Network hook](../../src/hooks/use-stellar-network.ts) · [Orion client](../../src/lib/stellar.ts)
- Next `after()` keeps a pending Directory refresh alive on Workers. It reuses the
  existing single refresh and digest checks. [Directory route](../../src/app/api/directory/route.ts)
- The availability probe separates a shell failure, Orion identity or history
  failure, and optional record misses. Cloudflare Ray IDs aid correlation.
  [Deployment runbook](../CLOUDFLARE-DEPLOYMENT.md)

## Candidate verification

- On Node 24, 1,739 unit tests and 146 workflow tests passed. Typechecking
  passed. ESLint reported the existing unused market-resolution argument.
  `npm audit --omit=dev` reported zero advisories at the time of the check.
- The Mainnet follow-up passed the pinned OpenNext build. In local Workerd, the
  shell, Orion identity, latest ledger, and reported account continuation
  returned 200. The Worker also delivered a live ledger from Orion. Eight desktop
  and mobile cases passed for offline recovery, rate limits, invalid snapshots,
  and stalled streams. An independent review checked the deadline and
  cancellation paths.
- Before the Mainnet deadline change, all three bundles built with pinned
  OpenNext and Wrangler. Local probes and streams passed on each network.
  Twenty-eight desktop and mobile cases passed against those Workers. They
  covered offline recovery, rate limits, visibility, paused data, interrupted
  streams, and sandbox history changes.

## Remaining dependencies and follow-up

| Priority | Evidence and follow-up |
| --- | --- |
| Upstream continuity | The Orion ascending sandbox archive query returned 502. A durable history generation shared across provider instances would prevent scheduled checkpoint changes from forcing browser history-scope reloads. Published Orion `history_identity` currently starts with the process's first tip observation. [Orion handoff](../ORION-DATA-INTEGRITY-HANDOFF.md) |
| Live-feed isolation | The initial ledger and transaction snapshots still share one gate. Independent startup needs a bounded backfill for an unavailable collection so a stream starting at `now` cannot leave an invisible gap. [Network hook](../../src/hooks/use-stellar-network.ts) |
| Mainnet account operations | Orion's time-bounded native and stitched history paths can return a partial page without coverage. Publish exhausted, partial, and retryable outcomes based on the actual history walk. [Orion handoff](../ORION-DATA-INTEGRITY-HANDOFF.md#december-5-mainnet-account-operations) |
| Release monitoring | CI covers deterministic local outage journeys. The opt-in network suite also starts local Next.js. Use the new probe on the published Workers after release and group sampled failures by network, route family and provider outcomes before expanding retry policy. [Cloudflare deployment](../CLOUDFLARE-DEPLOYMENT.md) · [CI workflow](../../.github/workflows/ci.yml) |

An upstream outage or historical coverage gap can still make a record
unavailable. Keep existing verified data visible where its freshness is known
and keep network-identity conflicts explicit.
