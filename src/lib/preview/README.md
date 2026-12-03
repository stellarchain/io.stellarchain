# Explorer preview catalogue

This catalogue records the data needed by the preview widgets and controls
currently shipped in the explorer. Every preview shows its requirement ID.
The [design system](../../../docs/DESIGN-SYSTEM.md#preview-widgets) defines
appearance and behavior, and the [Orion handoff](../../../docs/upstream/ORION-SOTA-REQUIREMENTS.md)
specifies shared chain evidence and selected detailed API contracts.
The [remaining Preview requirements](../../../docs/upstream/PREVIEW-REQUIREMENTS.md)
describe the deliverables and acceptance checks for enabling each feature.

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
| R-ACC-2 | [Concentration over time](../../widgets/stellar/richlist-concentration-preview.tsx) | Orion. Dated top-10, top-100 and top-1,000 XLM holdings with circulating supply and a consistent month-end snapshot basis. The live ranking describes the current snapshot. |
| R-ACC-5 | [Accounts it created](../../widgets/stellar/account-created-preview.tsx) | Orion. Account creation operations keyed by funder, address and lifetime, with ledger, UTC time, exact starting balance, cursor and coverage. Publish existence at the observation ledger and merge or recreation evidence. Define whether counts are distinct addresses or creation events. |
| R-DIR-1 | [Directory profile](../../widgets/stellar/identity-profile-preview.tsx) | StellarChain Directory. Record category, tags, domain and logo with reviewed provenance and staleness. The explorer already reads snapshot-backed identity labels and their verification basis. |
| R-DIR-2 | [Project](../../widgets/stellar/identity-project-preview.tsx) | StellarChain Directory. Stable project identity and reviewed membership links with roles, sources and review time. |
| R-DIR-3 | [Risk flags](../../widgets/stellar/identity-risk-preview.tsx) | StellarChain Directory. Typed risk flags for exact identities with evidence, source and review date. Existing warning marks use the published label text. |
| R-DIR-6 | [Where validators run](../../widgets/stellar/validators-hosting-preview.tsx) | StellarChain Directory. Validator-key mappings to organisation, domain, hosting and country with verification dates and unknowns. Organisation facts can use the reviewed quorum registry today. |
| R-MON-1 | [Alert rules](../../widgets/stellar/alerts-rules-preview.tsx) and [Alert delivery](../../widgets/stellar/alerts-delivery-preview.tsx) | A separately authorised alert service. Durable scoped rules, ledger-backed evaluation, deduplicated events and consented delivery status. The watchlist works locally without alert delivery. |

## Live coverage and follow-up

- R-NET-1 connects three separately configured Explorer origins. Local
  labels and fiat valuation use their stated network coverage.
- R-CON-1 shows scoped operation-backed token movement evidence. Mirrored
  transaction-level evidence and missing quote coverage limit aggregates.
- R-MKT-2 shows measured completed hourly spread and depth on Mainnet.
  Missing observations remain gaps.
- R-IDN-1 offers explicit federation lookup with source-domain metadata,
  exact typed memos when available, and network-specific support outcomes.
- R-ACC-1 shows exact inbound, outbound and net amounts by issuer-qualified
  asset for the loaded payment window. A complete account movement history
  would require an independent index with coverage for every movement type.
- R-NET-2 through R-NET-5 show observed validator releases, daily SCP
  participation, protocol upgrades and Soroban settings. Gaps and unknown
  releases remain explicit. Participation reports observed votes rather than
  host availability.
- R-MKT-3 shows the last 30 completed UTC days of pool fees and swaps where
  the index confirms them. Yield requires compatible historical liquidity
  and USD fee observations. R-MKT-4 shows the indexed claimable balance
  lifecycle, including removed balances when Orion supplies a terminal record.
- R-CON-2 shows direct invocation edges in up to three verified transaction
  traces. R-CON-3 links to the deployed-code comparison. Historical versions
  still require activation and retirement evidence and immutable WASM by hash.
- R-CON-4 runs typed read-only getters for verified Stellar Asset Contracts.
  R-CON-5 and R-CON-6 use exact asset holder and transfer evidence for those
  built-in contracts. Generic WASM token contracts still need contract-scoped
  indexes.
- R-CON-7 reports observed TTL and ledger-bound rent inputs. Exact extension
  quotes require the protocol-metered size of every covered entry and the
  applicable fee state.

The optional local research archive retains earlier proposals, status history
and verification in `docs/ORION-DATA-REQUIREMENTS.md`. This checkout contains
everything needed to identify and maintain a shipped preview.
