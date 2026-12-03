# StellarChain evidence workflows

The transaction and payment views connect their summaries to Orion records and
available XDR attachments. A downloadable receipt carries the exact network,
subject, covered sections and, on sandbox networks, the history identity recorded
by the exporter.
It records where an attachment is partial or unavailable.

- Open **Inspect execution** on a Soroban transaction to follow its recorded
  frames and copy a frame link. Host counters remain at the scope at which they
  were measured. Signed authorization is shown separately from recorded calls.
- Use the **Receipt** tab on a supported payment operation to inspect the
  committed movement or failed attempt, destination, issuer and parent fee.
  A share link binds the operation to its recorded transaction hash. An available
  historical reference comes with its observation time and source.
- Open **Find historical payment** from Payments. Pick an exact anchor account
  and UTC dates, then narrow the bounded search by asset, counterparty or memo.
  The result shows gaps and evidence omissions before linking to receipts.
- Use **Code Evidence** on a contract to find records indexed under the same
  WASM hash. Use Compare to check both byte sets. A transaction can establish
  an executable change at that transaction position. A historical activation
  interval requires complete executable history. When Orion's transaction
  detail omits metadata, Code Evidence can recover a retained RPC record that
  agrees on the transaction hash, ledger, result, close time and position.
- Use the Watchlist **Changes** view to replay one contract over an inclusive
  ledger window. It shows Orion’s reported observations and gaps. The current
  feed leaves complete ledger coverage and within-ledger order unverified.
  Watchlist **Saved views** can back up local watches,
  private labels and saved views, then preview and merge them on the same network
  and history identity.
- Use **Estimate fill** on a market order book to model a size against the
  captured levels. The estimate identifies its snapshot, depth limit, freshness,
  and any unfilled remainder. Issuer controls use an exact issuer account read.
  Source reviews carry their own freshness, independently of ledger flags.

## Evidence format and read interfaces

`stellar-explorer-evidence/v2` identifies transaction and payment receipts by
`receiptId`. It hashes the network, history identity, receipt kind and canonical
subject. For transactions the canonical subject is the outer transaction hash,
including when the receipt was reached through a fee-bump inner hash. For
payments it is the exact operation ID. Each available section has its own digest
bound to the receipt ID. The file checksum covers the receipt ID, attachment
manifest and payload, so exports with more available sections can share the
receipt ID and have different file checksums.

The format carries JSON values and base64 XDR. Exact chain amounts, IDs outside
the safe integer range, and monetary decimals are strings. SHA-256 uses canonical
JSON with object keys in UTF-16 order. Watch exports and prior files use
`stellar-explorer-evidence/v1`, which hashes `format` and `payload`.

Verify either version in the **Verify evidence** tab under Developer tools or
with Node 24. The browser stays usable during a network history outage and
processes the file locally. A successful check confirms that the file matches
its digests. Network, history and source claims in the file require separate
chain evidence.

```sh
npm run evidence:verify -- receipt.json
npm run --silent evidence:fetch -- mainnet <transaction-hash> > receipt.json
```

The fetch command uses the standard localhost Explorer ports. The local stdio
agent server runs with `node scripts/serve-explorer-evidence.mjs` and offers the
same bounded transaction read and offline file verification.

The read-only API provides `/api/evidence/transactions/{hash}` and
`/api/evidence/payments/{id}` on each configured Explorer instance. It admits
one exact subject and uses the same restricted Orion gateway as Explorer reads.
Error responses keep unavailable evidence distinct from empty records. For a
sandbox, send the verified `x-stellarchain-network-epoch` returned by
`/api/network-epoch` when the caller is pinned to a particular history.

The Explorer cross-checks sandbox ledger details, list rows and ledger-scoped
reads against the selected Orion RPC. A conflict returns HTTP 409. A ledger
outside available witness coverage returns HTTP 503. The shared live worker
uses the same relay to admit sandbox ledger updates.

## Provider work still required

| Deliverable | Required evidence and acceptance |
| --- | --- |
| Global historical payment lookup and reconciled statements | Index memo, committed payments and exact `W…` recipients with explicit covered ledger intervals and immutable cursors. Confirm a known Classic payment and a Protocol 30 SAC payment. Reconcile opening and closing checkpoints at exact ledgers with fees, failed transactions, recreate/merge, and non-payment balance changes. The Explorer can already search a bounded account window. |
| Contract executable timeline and historical replay | Publish immutable artifacts by hash and activation/retirement witnesses for a complete interval. Replaying a recorded call also needs transaction-position pre-state, the matching executable and protocol host configuration. Verify a pre-upgrade call and distinguish restoration from replacement. |
| Independent source verification | Fetch source and signed build records through an approved artifact source. Verify the hashed source files, publisher/signature, build inputs and the exact independently rebuilt bytes as separate claims. |
| Alert delivery | Replace in-memory Watch observations with durable event IDs, replayable cursors and provable coverage. Authorize a delivery service with scoped subscriptions, consent, deduplicated retries, and unsubscribe. A restart and interrupted replay must preserve A → B → A as two events. |
| Historical liquidity and issuer timelines | Publish exact captured order-book levels and venue state for reconstruction. Supply ledger-pinned issuer-control changes and reviewed, dated external disclosure and oracle records with explicit coverage. Current captures and current issuer controls remain independently usable. |

The [Orion data integrity handoff](ORION-DATA-INTEGRITY-HANDOFF.md) covers
cross-network history, timestamp precision, Watch coverage and pool snapshot
freshness. See the [Orion evidence requirements](upstream/ORION-SOTA-REQUIREMENTS.md)
and [Preview handoff](upstream/PREVIEW-REQUIREMENTS.md) for additional provider work.
