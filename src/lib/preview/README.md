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

None. All previously tracked preview requirements have been promoted to live provider-backed widgets below.

## Live coverage and follow-up

- R-ACC-2 (`RichlistConcentrationWidget`) serves dated top-10, top-100, and top-1,000 XLM shares of circulating supply from Orion (`/statistics/accounts/xlm-concentration`), distinguishing measured closed month-ends from the open provisional month.
- R-ACC-5 (`AccountCreatedWidget`) serves create-account funding operations and existence/merge liveness from Orion (`/accounts/{id}/created-accounts`) with explicit coverage reporting.
- R-DIR-1 (`IdentityProfileWidget`), R-DIR-2 (`IdentityProjectWidget`), and R-DIR-3 (`IdentityRiskWidget`) read verified category, domain, tag, project membership, and typed risk-flag evidence directly from the StellarChain Directory manifest and collections.
- R-DIR-6 (`ValidatorsHostingWidget`) reads verified Tier-1 validator hosting provider and country mappings from the StellarChain Directory, leaving unmapped keys explicitly labelled Unknown.
- R-MON-1 (`AlertsRulesWidget` and `AlertsDeliveryWidget`) connect to the HMAC-cookie-scoped `/api/alerts/*` relay backed by `orion-alerts`, exposing live webhook rules, evaluations, and honest unconfigured channel states (such as Email SMTP not configured).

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
