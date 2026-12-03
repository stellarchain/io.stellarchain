# Remaining StellarChain Preview requirements

Seven requirements still need provider data or a delivery service. Each section
records the verified gap, the requested contract, and an acceptance check.
[Explorer preview catalogue](../../src/lib/preview/README.md#active-requirements)

## Orion data

### R-ACC-2 XLM concentration over time

The live current ranking reconciles holdings to the stated ledger and supply.
The monthly endpoint exists. `/statistics/accounts/xlm-concentration?months=24`
returned 23 unavailable periods and one provisional period. The explicit August through October 2026 and
October through December 2019 queries returned no measured month ends.
[Orion endpoint reference](https://orion.stellarchain.io/guide/endpoints/)

Publish completed month-end snapshots with exact top-10, top-100 and top-1,000
XLM amounts and circulating supply. Pin each month's amounts to one ledger.
Document the treatment of inactive accounts, exclusions, and ties.

**Acceptance** requires several completed snapshots whose exact amounts and
denominator reconcile at the same ledger. An absent or provisional month
must remain visibly distinct from a completed observation.
[Ledger-pinned rankings](ORION-SOTA-REQUIREMENTS.md#9-ledger-pinned-account-balance-rankings)

### R-ACC-5 Accounts created by a funder

Orion publishes `/accounts/{funder}/created-accounts` with lifetime IDs,
cursors and coverage. The endpoint returned an empty, complete page for
funder `GAAZI4TCR3TY5OJHCTJC2A4QSY6CJWJH5IAJTGKIN2ER7LBNVKOCCWN7` under
`limit=2&order=asc`. The direct operation and that account's earliest
payment page both show a successful ledger-3 creation of `20.0000000` XLM.
[Recorded operation](https://mainnet.stellarchain.io/operations/12884905985)

Reconcile the new index against committed creation operations keyed by the
recorded funder. Return the address, lifetime ID, transaction and operation,
start amount, close time, and existence at the observation ledger. Publish
stable continuations and mark any missing coverage. Define whether the
headline counts addresses or creation events.

**Acceptance** requires the ledger-3 case to appear under the correct
funder. Add a funder different from the transaction source and an account
that was created, merged and recreated. Verify the exact cursor, lifetime,
and coverage across pages of the same snapshot.
[Archived account payment evidence](ORION-SOTA-REQUIREMENTS.md#archived-account-payment-membership-and-seeks)

## StellarChain Directory data

The deployed digest-verified Directory is Mainnet-scoped. Its address and
asset records supply identity, label, source, and verification fields.
Publish the additional fields below through reviewed versions of the same
snapshots. [Published Directory schema](https://directory.stellarchain.io/schema.json)

### R-DIR-1 Directory profile

Publish reviewed category, tags, domain and logo for exact identities with
field-level provenance, review date and staleness. Issued assets can
already show separately sourced Orion SEP-1 evidence where available.

**Acceptance** requires verified, incomplete and stale profiles to display
their distinct states and retain existing identity labels.

### R-DIR-2 Project membership

Publish stable project IDs and links to exact member accounts, contracts
and assets, with a role, source and review date for each link.

**Acceptance** requires similarly named projects to stay separate and a
corrected membership to appear in the next verified snapshot.

### R-DIR-3 Reviewed risk flags

Publish typed flags on exact identities with supporting evidence, source,
review date, and a rule for updates or withdrawal. Orion's existing
issuer-specific advisories are heuristic signals with their own scope.

**Acceptance** requires a flag to link to its evidence and apply only to the
exact intended issuer. Cover correction and withdrawal in later snapshots.

### R-DIR-6 Validator hosting

Publish reviewed validator key mappings to operator, peer domain, hosting
provider and country, with review dates and explicit unknowns. Current
quorum and validator records supply keys and some operator/domain facts.
Hostnames alone do not establish hosting provider or country.

**Acceptance** requires duplicate reports to count once per key. Unverified
locations and providers remain unknown in the breakdown.

## Delivery service

### R-MON-1 Alert rules and delivery

Orion's live Watch Changes API reports coverage per entity. A small exact
contract window declared covered and empty. A wider query reported a tail
gap and left account, asset and validator subjects unindexed. The current
contract change feed needs durable replay and restart evidence.
[Orion Watch endpoint](https://mainnet.stellarchain.io/watch/changes)

Publish stable event IDs and replayable cursors with an accurate retained
window. Provide a separate service for user-scoped rules, event evaluation,
deduplicated retry, consent, unsubscribe and delivery status. Select the
initial rule types and delivery channels.

**Acceptance** requires a qualifying event to deliver once after replay and
a worker restart. Verify unsubscribe and distinct results for failed delivery,
unindexed data and a covered interval with no matching events.
[Watch delivery contract](ORION-SOTA-REQUIREMENTS.md#7-ledger-backed-watch-changes-and-delivery)

## Coverage limits on the new live features

- **R-NET-1 Network selection.** Mainnet, Testnet and Futurenet use separate
  Explorer origins and approved Orion endpoints. Check each deployment's
  passphrase, retained-history identity and application URL. On Testnet and
  Futurenet, a change to the verified retained-ledger anchor starts a new
  browser data scope. Directory verification, Mainnet issuer references and
  fiat valuation stay scoped to Mainnet. Provider coverage varies by network.
  [Orion API guide](https://orion.stellarchain.io/guide/)
- **R-CON-1 Contract flows.** Show exact operation-backed movement evidence
  with separate participant and execution-caused scopes. Provider
  transaction-level mirrors can duplicate the same movement with a
  different USD estimate. The interface discloses the scope and coverage
  and withholds unsupported totals. To enable aggregates, publish one stable
  event identity per committed movement, reconcile any mirrored records and
  bind per-token USD quotes to the same covered interval.
- **R-MKT-2 Market spread and depth.** Mainnet shows available completed
  hourly snapshots for the exact issuer-qualified pair. Missing hours and
  one-sided quotes stay explicit. Orion publishes top-200 quote-depth
  summaries. Independent replay of historical depth still requires the
  underlying captured order-book levels.
- **R-IDN-1 Federation.** Explicit lookup reports the source-domain reply,
  exact account and typed memo where supplied. Reverse lookup depends on
  the domain and network. A valid federation name supplies identity metadata,
  while account existence is established by a separate network read.
