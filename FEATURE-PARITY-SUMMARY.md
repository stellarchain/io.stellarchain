# StellarChain: feature differences at a glance

**Basis:** deployment/v4 audit from 14 November; local source checked 16 November 2026, including uncommitted work. Production was not rechecked.

**Already present locally:** core explorer, account history, analytics, watchlists, decompilation, trading pairs, order books, trade history, daily DEX candles and individual effect pages.

| Area | Specific difference / remaining work |
| --- | --- |
| Networks and migration | Legacy supports Mainnet/Testnet/Futurenet; local is Mainnet-only. Old `/address`, `/tx`, `/statistics` links and saved favorites need compatibility/migration. |
| Public account identity | Local rich list and source-backed labels exist; legacy’s separate known-account directory, verification context and scam/spam warning behavior are missing. |
| Investigations and graphs | Legacy has Trust Checker, payment tracing, bounded two-hop paths, graphs, case queues and evidence exports. Local bookmarks/saved views do not provide these workflows. |
| Historical measurements | Local charts lack equivalent coverage for legacy XLM payment/trading volumes, historical TPS/close times, account creation/merges and charged-fee totals. Counts and fee percentiles measure different things. |
| Intervals and CSV | Legacy exposes five-minute/hourly/daily buckets and CSV export. Local network charts offer daily/weekly/monthly views; general subdaily history and CSV are missing. |
| Asset markets | Local books, pairs, trades and daily candles now exist. Legacy issued-asset intraday intervals, USD converter, rich issuer/anchor information and equivalent market-cap/ranking fields remain incomplete. |
| Pool history | Local Overview and operation Activity exist. Legacy’s separate pool trade, effect and transaction histories are missing. |
| Contract details | Core inspection exists. Legacy repository/commit/attestation evidence, token-holder and contract-held balances, SAC reconciliation and explicit WASM download remain incomplete. |
| Transaction investigation | Local fees, operations, balance changes, XDR and effect details exist. Legacy nested calls/returns and event/state trace inspection, plus global effects browsing, remain missing. |
| Homepage | Legacy market cap, circulating supply, dominance, SDF mandate and payment/swap/contract filters are not fully represented in the local homepage. |
| Ecosystem pages | Legacy projects/SCF details, partners/categories, guides, wallet companion, news and release browsing lack equivalent local pages. |
| Services | Legacy paid public labels/order tracking, partner administration, donations, consent-gated ads/tracking and installability are missing locally; their scope needs deciding. |

**Preserve local additions:** account/value history, exact fees, claimable balances, saved views, issuer evidence and SDK/instruction decompilation.

**Priority:** old links/saved data → identity/investigations → remaining analytics/market/pool/contract gaps → content/services.

**Backend dependency:** local uses Orion; legacy uses v4-api/Horizon/Soroban. Missing history may require indexing. Legacy statistics/investigation/contract reads failed during the original audit; current availability is unverified.

Source: [detailed audit](FEATURE-PARITY-AUDIT.md), reconciled with current source. This summary does not certify runtime behavior.
