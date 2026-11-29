# Explorer preview catalogue

This catalogue records the data needed by the preview widgets and controls
currently shipped in the explorer. Every preview shows its requirement ID.
The [design system](../../../docs/DESIGN-SYSTEM.md#preview-widgets) defines
appearance and behavior, and the [Orion handoff](../../../ORION-SOTA-REQUIREMENTS.md)
specifies shared chain evidence and selected detailed API contracts.

## Sample data

- Each page family has a file in this directory. Export deterministic
  `PREVIEW_*` literals and name their catalogue requirement in a comment.
- Import these values only from a `*-preview.tsx` widget that shows a
  `PreviewPill`. A preview control remains disabled and sends or stores nothing.
- Enable live data after the provider returns the stated identity, evidence
  and coverage. Verify complete, partial and unavailable responses in
  deterministic fixtures and confirm the provider contract on the intended
  network. Remove the sample values and preview marker when the live surface
  takes over, and remove the row when its last preview is gone.

## Active requirements

| ID | Preview | Provider and evidence needed |
| --- | --- | --- |
| R-ACC-1 | [Net flow by asset](../../widgets/stellar/account-flow-preview.tsx) | Orion. Complete inbound and outbound exact asset amounts by UTC interval for this account and a defined movement scope. The live payment-flow view uses a stated window of payments. |
| R-ACC-2 | [Concentration over time](../../widgets/stellar/richlist-concentration-preview.tsx) | Orion. Dated top-10, top-100 and top-1,000 XLM holdings with circulating supply and a consistent month-end snapshot basis. The live ranking describes the current snapshot. |
| R-ACC-5 | [Accounts it created](../../widgets/stellar/account-created-preview.tsx) | Orion. Account creation operations keyed by funder, address and lifetime, with ledger, UTC time, exact starting balance, cursor and coverage. Publish existence at the observation ledger and merge or recreation evidence. Define whether counts are distinct addresses or creation events. |
| R-CON-1 | [Value moved](../../widgets/stellar/contract-flows-preview.tsx) | Orion. Exact inbound and outbound token movements by contract and UTC scope, with event and operation attribution. USD totals also require timestamped token prices, quote provenance and compatible pricing coverage. |
| R-CON-2 | [Contract relations](../../widgets/stellar/contract-relations-preview.tsx) | Orion. Observed caller-to-callee edges and counts with invocation IDs, execution order and stated trace coverage. A shared transaction or signed authorization alone does not establish an edge. |
| R-CON-3 | [Versions](../../widgets/stellar/contract-versions-preview.tsx) and [Version diff](../../widgets/stellar/contract-version-diff-preview.tsx) | Orion. Historical executable activation and retirement ledgers, binding to source operations, and immutable WASM by hash. The live comparison can compare available deployed hashes and reconstructions. |
| R-CON-4 | [Read contract](../../widgets/stellar/contract-read-preview.tsx) | A restricted Soroban RPC relay. Simulate typed calls by contract, function and arguments, with observed ledger, typed results and errors. The preview form sends nothing. |
| R-CON-5 | [Token holders](../../widgets/stellar/contract-token-holders-preview.tsx) | Orion. Snapshot-bound holder pages by contract token with exact balances, supply basis, account or contract identity, cursor and completeness. |
| R-CON-6 | [Token transfers](../../widgets/stellar/contract-token-transfers-preview.tsx) | Orion. Contract-token transfer, mint and burn observations by UTC day with exact counts, quantities, event attribution and coverage. |
| R-CON-7 | [Rent to extend](../../widgets/stellar/contract-rent-preview.tsx) | Orion. Covered entry lifetimes and an extension quote with target ledger horizon and exact fee inputs. The live storage board shows expiry for the retrieved entries. |
| R-DIR-1 | [Directory profile](../../widgets/stellar/identity-profile-preview.tsx) | StellarChain Directory. Record category, tags, domain and logo with reviewed provenance and staleness. The explorer already reads snapshot-backed identity labels and their verification basis. |
| R-DIR-2 | [Project](../../widgets/stellar/identity-project-preview.tsx) | StellarChain Directory. Stable project identity and reviewed membership links with roles, sources and review time. |
| R-DIR-3 | [Risk flags](../../widgets/stellar/identity-risk-preview.tsx) | StellarChain Directory. Typed risk flags for exact identities with evidence, source and review date. Existing warning marks use the published label text. |
| R-DIR-6 | [Where validators run](../../widgets/stellar/validators-hosting-preview.tsx) | StellarChain Directory. Validator-key mappings to organisation, domain, hosting and country with verification dates and unknowns. Organisation facts can use the reviewed quorum registry today. |
| R-IDN-1 | [Federation name](../../widgets/stellar/identity-federation-preview.tsx) | Federation resolver. Forward and reverse lookup with the source domain, canonical account and exact memo where supplied, plus explicit lookup errors. Search recognises the form without sending a request. |
| R-MKT-2 | [Spread and depth](../../widgets/stellar/market-liquidity-preview.tsx) | Orion. Hourly order-book observations over 24 hours for an issuer-qualified pair. Provide bid and ask prices, midpoint, and quote-notional depth within ±2% of that midpoint, with missing hours marked. |
| R-MKT-3 | [Fee yield](../../widgets/stellar/pool-fees-preview.tsx) | Orion. Reconciled daily swap coverage and exact volume and fees per pool asset, with the liquidity valuation basis and compatible UTC observations needed to calculate yield. |
| R-MKT-4 | [Claimable balance history](../../widgets/stellar/claim-lifecycle-preview.tsx) | Orion. Creation, sponsorship, claim and clawback operations ordered by ledger and operation for a balance ID, including histories for removed balances. |
| R-MON-1 | [Alert rules](../../widgets/stellar/alerts-rules-preview.tsx) and [Alert delivery](../../widgets/stellar/alerts-delivery-preview.tsx) | A separately authorised alert service. Durable scoped rules, ledger-backed evaluation, deduplicated events and consented delivery status. The watchlist works locally without alert delivery. |
| R-NET-1 | [Network menu](../../components/application-shell32.tsx) | Orion and StellarChain Directory. Network-scoped queries, streams, identities and coverage for Testnet and Futurenet. Mainnet is the only enabled choice. |
| R-NET-2 | [Node software](../../widgets/stellar/validators-software-preview.tsx) | Orion network observer. Timestamped software and protocol observations keyed by validator with source, scope and unknown releases. The ledger headers establish lead validators, not their software versions. |
| R-NET-3 | [Availability](../../widgets/stellar/validators-uptime-preview.tsx) | Orion network observer. Daily validator vote participation with an observed eligible-ledger denominator and gap coverage. The live leader panel describes the last 200 ledger headers. |
| R-NET-4 | [Protocol upgrade](../../widgets/stellar/network-upgrade-preview.tsx) | Orion network observer and ledger index. Observed upgrade votes and activation status by sequence and UTC time. The live ledger identifies the protocol in force. |
| R-NET-5 | [Soroban limits](../../widgets/stellar/network-soroban-settings-preview.tsx) | Orion. Ledger-bound configuration for per-transaction and per-ledger limits, fee rates and state lifetimes, with exact units and activation ledger. |

The optional local research archive retains earlier proposals, status history
and verification in `docs/ORION-DATA-REQUIREMENTS.md`. This checkout contains
everything needed to identify and maintain a shipped preview.
