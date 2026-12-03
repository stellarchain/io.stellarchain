# StellarChain application refinement

Local capture paths record historical review evidence stored outside the repository.

Local implementation and verification record, 15 November 2026. The existing
Geist typography, semantic palette, Radix Nova shadcn foundation, Lucide icons,
Recharts and Lightweight Charts are retained. No dependencies, framework,
upstream destinations or write capabilities were added.

The task began at `8d1bfb013d51ec30f995727f72aff6ddd3d0c09d` with existing ASSET-MARKETS.md and
DESIGN-REVIEW.md edits preserved. Additional pool/claimable identity changes found
during verification were preserved and independently checked against the installed
SDK, unit tests and actual Orion pool endpoints. No commit, deployment or merge
was performed.

## Working checklist and corrections

The codes below connect observed defects to every route that inherits their
correction. A retained composition was inspected; it did not receive speculative
route-specific styling.

| Code / surface | Observed problem and source | Disposition / implemented correction | Evidence |
| --- | --- | --- | --- |
| S1 · toolbar, search, navigation | Network 20px, search 28px and appearance 32px; search Escape lost focus; mobile destination unclear (`application-shell32`, `global-search`) | Shared 32px toolbar role, one network context; exclusive appearance choices, focus return and current navigation | 12 toolbar width/theme states; 6 search states; focused shell regressions |
| S2 · lists and scrolling data | End-of-list narration and duplicate head-error/poll footers (`infinite-scroll`); keyboard-inaccessible scrolling JSON/table regions | Healthy completion renders no extra wrapper; continuation owns only older-page status; shared scroll surfaces support keyboard focus | Continuation unit tests, whole-route axe and keyboard review |
| S4 · legacy aliases / narrow identity | Symbol-only assets used a capped 20-entry legacy issuer template; classic payment parent hash wrapped one character (`assets/[id]`, `operation-detail`) | Reuse paginated issuer search for symbols; preserve full parent hash/title/exact navigation with single-line truncation | 26 search/result desktop/mobile cases; live contrast captures |
| S3 · duplicate page context | Network labels repeated in search, asset, operation, contract and pool surfaces; network-only claimable sidebar; repeated pool client counts | Remove redundant labels/counts/prose; retain meaningful price coverage and full identity inspection | Route sweep and independent pool/search/contract review |
| M1 · summary | Action strip, duplicate Mainnet/back/copy/refresh, ticker left unbalanced right area (`market-detail`) | Remove strip and wrappers; identity plus responsive last-price/change/high/low/volume/trade grid | Market geometry and compact-navigation regressions |
| M2 · adjacent panels | Headers/dividers/insets and sidebar rows inconsistent (`market-panel`, related/trades) | Shared 56px heading band/12px insets; compact Pair/Price/24hchange rows; contextual local Filter markets | Light/dark320–1920 screenshots; header geometry checks |
| M3 · trade history | Compact live panel mixed insertion with older cursors (`market-detail`) | Stable live head links to `/markets/{base}/{quote}/trades`; explicit cursor continuation and filtering there | Older-operation pagination, reload, breadcrumb and filter checks |
| M4 · live reads | Book/trades/observation/related were static; pausing restarted some reads (`use-explorer-query`) | Fresh 10s reads using existing coordinator, pause/visibility suspension, current data on resume; held inspection windows with header Latest action | Controlled actual response changes, read counts, focus/row-position preservation and hidden/resume checks |
| M5 · chart/data inspection | Tiny prices could become0; mobile canvas collapsed; Inspect did not transfer focus; daily window never rolled forward | Nonzero display, meaningful minimum canvas, exact details focus, UTC-boundary refresh preserving fractional viewport; Reset remains distinct | Tiny-value units, controlled midnight/pause/resume and independent chart comparison |
| A1 · account workspaces | Activity/value charts appeared before every secondary task (`account-detail`) | Navigation precedes selected content; charts and history reads belong to Activity; sparse Payments uses one state and an explicit older-history action | All11 account modes at1440/390; no history aggregates on Holdings |
| A2 · specialist analytics | Fee-band labels and hourly cells too small; tiny means became 0 (`analytics-aggregate-metric`) | Horizontal fee bars; readable locally scrolling hourly grid/sticky weekdays; selected cell stays visible; exact tiny values inspectable | 20 width/theme states and controlled sparse10-year fixture |
| D1 · source status | Valid Orion `unverified` response rendered a schema error (`contract-detail` parser / `contract-code`) | Explicit unverified status with no published source/attestation; deployed-WASM path; genuine503 retains retry | Red/green source-status unit;6 artifact views and503 recovery |
| D2 · transfer identities | Observed L… pool movements were rejected by account/contract-only schema | Preserve checksum-validated L/B support and canonical pool/claimable routing; no identity weakening |13 focused tests; live native/USDC50-row samples at desktop/mobile |

## Deliberate shared conventions

- Default toolbar/control height 32px; compact controls 28px; small inspection targets at least 24px. Existing density variants remain.
- Standard labels/data use the existing type scale; compact terminal figures use 11px/tabular numerals and aligned numeric columns. A compact quantity first uses grouped decimals with fitting fractional precision, then scientific notation for tiny/large magnitudes. Exact decimal strings, rational prices, units and full identities remain inspectable.
- `MarketPanelHeader` aligns neighbouring 56px bands with 12px content insets. Charts keep usable minimum height; local scrolling has a clear boundary and keyboard access.
- Normal operation has no repeated loaded-count/success/end narration. Actual partial coverage, missing data, errors, recovery, offline/reconnecting and user Pause stay understandable.
- Focused/scrolled live windows hold rows until Latest; the pending action uses the existing heading band and does not shift rows. The historical trade page stays separate from live insertion. Completed UTC candles advance at midnight/visibility/resume while preserving the inspected chart range.

Browser “Verified” statuses describe the rendered interface and navigation; they
do not certify contract source or execution equivalence.

These conventions are also recorded in the existing
[layout guide](../LAYOUT-SYSTEM.md). The relevant shared sources are
[application shell](../../src/components/application-shell32.tsx),
[Badge](../../src/components/ui/badge.tsx), [Command](../../src/components/ui/command.tsx),
[Table](../../src/components/ui/table.tsx), [continuation](../../src/components/explorer/infinite-scroll.tsx),
[market panels](../../src/components/explorer/market-panel.tsx),
[trade table](../../src/components/explorer/market-trades-table.tsx),
[query lifecycle](../../src/hooks/use-explorer-query.ts) and
[stable live windows](../../src/hooks/use-stable-live-collection.ts).

## Route coverage

There are 27 actual App Router page definitions plus shared layout/loading/404
surfaces. The inventory includes103 route/view combinations, valid actual chain
identities, native/issued assets, WASM/SAC contracts, account workspaces, specialist
analytics, local watchlists and counted Saved views. API relays are not visual
page templates. Settings are the actual appearance and table/display menus.

Baseline: 198 captured states from 99 modes, 1440/light and 390/dark, frozen build
`FBTflrobA6OFy1gc0C9Oo`. Some baseline captures contain loading data; these are
explicitly recorded, not claimed to be populated. The added history page has no
pre-existing counterpart.

Verified build: `qOMKOr4719SrrVkmbE4Iq`. The table below records the final
browser outcome for each route/mode; context activation and valid representative
URLs are in the full inventory (`/tmp/stellarchain-refinement/routes.json`).

| Route / mode | Source | Correction / disposition | Desktop · 1440/light | Mobile · 390/dark |
| --- | --- | --- | --- | --- |
| [overview](http://localhost:3000/) | `src/app/page.tsx` | S1–S3 · retain composition / refine shared patterns | Verified | Verified |
| [analytics](http://localhost:3000/analytics) | `src/components/explorer/analytics-workspace.tsx` | S1–S3 · retain composition / refine shared patterns | Verified | Verified |
| [analytics-prices](http://localhost:3000/analytics?section=prices) | `src/components/explorer/analytics-workspace.tsx` | S1–S3 · retain composition / refine shared patterns | Verified | Verified |
| [analytics-heatmap](http://localhost:3000/analytics?chart=heatmap) | `src/components/explorer/analytics-workspace.tsx` | S1–S3 · retain composition / refine shared patterns | Verified | Verified |
| [analytics-hourly](http://localhost:3000/analytics/network/activity-hours) | `src/components/explorer/analytics-workspace.tsx` | A2 + S1 · refine | Verified | Verified |
| [analytics-fee-distribution](http://localhost:3000/analytics/fees/distribution) | `src/components/explorer/analytics-workspace.tsx` | A2 + S1 · refine | Verified | Verified |
| [analytics-chain-size](http://localhost:3000/analytics/ledgers/history-size) | `src/components/explorer/analytics-workspace.tsx` | S1–S3 · retain composition / refine shared patterns | Verified | Verified |
| [analytics-transaction-types](http://localhost:3000/analytics/transactions/types) | `src/components/explorer/analytics-workspace.tsx` | S1–S3 · retain composition / refine shared patterns | Verified | Verified |
| [analytics-fixed](http://localhost:3000/analytics/payments/direct) | `src/components/explorer/analytics-workspace.tsx` | S1–S3 · retain composition / refine shared patterns | Verified | Verified |
| [analytics-metrics](http://localhost:3000/analytics/metrics) | `src/components/explorer/statistics-pages.tsx` | S1–S3 · retain composition / refine shared patterns | Verified | Verified |
| [accounts-rich](http://localhost:3000/accounts) | `src/components/explorer/rich-list-page.tsx` | S1–S3 · retain composition / refine shared patterns | Verified | Verified |
| [accounts-recent](http://localhost:3000/accounts?view=recent) | `src/components/explorer/rich-list-page.tsx` | S1–S3 · retain composition / refine shared patterns | Verified | Verified |
| [account-activity](http://localhost:3000/accounts/GBNKAS3ZEG2ANZDBLKLCU5ASZPNJMA4LPT555IGMWXQHHC2MLFEENZNI) | `src/components/explorer/account-detail.tsx` | A1 + S1 · refine | Verified | Verified |
| [account-transactions](http://localhost:3000/accounts/GBNKAS3ZEG2ANZDBLKLCU5ASZPNJMA4LPT555IGMWXQHHC2MLFEENZNI?tab=transactions) | `src/components/explorer/account-detail.tsx` | A1 + S1 · refine | Verified | Verified |
| [account-holdings](http://localhost:3000/accounts/GBNKAS3ZEG2ANZDBLKLCU5ASZPNJMA4LPT555IGMWXQHHC2MLFEENZNI?tab=holdings) | `src/components/explorer/account-detail.tsx` | A1 + S1 · refine | Verified | Verified |
| [account-payments](http://localhost:3000/accounts/GBNKAS3ZEG2ANZDBLKLCU5ASZPNJMA4LPT555IGMWXQHHC2MLFEENZNI?tab=payments) | `src/components/explorer/account-detail.tsx` | A1 + S1 · refine | Verified | Verified |
| [account-issued](http://localhost:3000/accounts/GBNKAS3ZEG2ANZDBLKLCU5ASZPNJMA4LPT555IGMWXQHHC2MLFEENZNI?tab=issued) | `src/components/explorer/account-detail.tsx` | A1 + S1 · refine | Verified | Verified |
| [account-offers](http://localhost:3000/accounts/GBNKAS3ZEG2ANZDBLKLCU5ASZPNJMA4LPT555IGMWXQHHC2MLFEENZNI?tab=offers) | `src/components/explorer/account-detail.tsx` | A1 + S1 · refine | Verified | Verified |
| [account-claimable](http://localhost:3000/accounts/GBNKAS3ZEG2ANZDBLKLCU5ASZPNJMA4LPT555IGMWXQHHC2MLFEENZNI?tab=claimable) | `src/components/explorer/account-detail.tsx` | A1 + S1 · refine | Verified | Verified |
| [account-pools](http://localhost:3000/accounts/GBNKAS3ZEG2ANZDBLKLCU5ASZPNJMA4LPT555IGMWXQHHC2MLFEENZNI?tab=pools) | `src/components/explorer/account-detail.tsx` | A1 + S1 · refine | Verified | Verified |
| [account-data](http://localhost:3000/accounts/GBNKAS3ZEG2ANZDBLKLCU5ASZPNJMA4LPT555IGMWXQHHC2MLFEENZNI?tab=data) | `src/components/explorer/account-detail.tsx` | A1 + S1 · refine | Verified | Verified |
| [account-technical](http://localhost:3000/accounts/GBNKAS3ZEG2ANZDBLKLCU5ASZPNJMA4LPT555IGMWXQHHC2MLFEENZNI?tab=technical) | `src/components/explorer/account-detail.tsx` | A1 + S1 · refine | Verified | Verified |
| [account-raw](http://localhost:3000/accounts/GBNKAS3ZEG2ANZDBLKLCU5ASZPNJMA4LPT555IGMWXQHHC2MLFEENZNI?tab=raw) | `src/components/explorer/account-detail.tsx` | A1 + S1 · refine | Verified | Verified |
| [assets-established](http://localhost:3000/assets) | `src/components/explorer/asset-directory.tsx` | S1–S3 · retain composition / refine shared patterns | Verified | Verified |
| [assets-all](http://localhost:3000/assets?view=all) | `src/components/explorer/asset-directory.tsx` | S1–S3 · retain composition / refine shared patterns | Verified | Verified |
| [assets-watchlist](http://localhost:3000/assets?view=watchlist) | `src/components/explorer/asset-directory.tsx` | S1–S3 · retain composition / refine shared patterns | Verified | Verified |
| [asset-issued-overview](http://localhost:3000/assets/USDC%3AGA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN) | `src/components/explorer/asset-detail.tsx` | S1–S3 · refine shared patterns | Verified | Verified |
| [asset-issued-pairs](http://localhost:3000/assets/USDC%3AGA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN/pairs) | `src/components/explorer/asset-detail.tsx` | S1–S3 · refine shared patterns | Verified | Verified |
| [asset-issued-markets](http://localhost:3000/assets/USDC%3AGA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN/markets) | `src/components/explorer/asset-detail.tsx` | S1–S3 · refine shared patterns | Verified | Verified |
| [asset-issued-transfers](http://localhost:3000/assets/USDC%3AGA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN/transfers) | `src/components/explorer/asset-detail.tsx` | D2 + S1 · preserve / verify | Verified | Verified |
| [asset-issued-holders](http://localhost:3000/assets/USDC%3AGA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN/holders) | `src/components/explorer/asset-detail.tsx` | S1–S3 · refine shared patterns | Verified | Verified |
| [asset-issued-pools](http://localhost:3000/assets/USDC%3AGA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN/pools) | `src/components/explorer/asset-detail.tsx` | S1–S3 · refine shared patterns | Verified | Verified |
| [asset-native-overview](http://localhost:3000/assets/XLM) | `src/components/explorer/asset-detail.tsx` | S1–S3 · refine shared patterns | Verified | Verified |
| [asset-native-pairs](http://localhost:3000/assets/XLM/pairs) | `src/components/explorer/asset-detail.tsx` | S1–S3 · refine shared patterns | Verified | Verified |
| [asset-native-markets](http://localhost:3000/assets/XLM/markets) | `src/components/explorer/asset-detail.tsx` | S1–S3 · refine shared patterns | Verified | Verified |
| [asset-native-transfers](http://localhost:3000/assets/XLM/transfers) | `src/components/explorer/asset-detail.tsx` | D2 + S1 · preserve / verify | Verified | Verified |
| [asset-native-holders](http://localhost:3000/assets/XLM/holders) | `src/components/explorer/asset-detail.tsx` | S1–S3 · refine shared patterns | Verified | Verified |
| [asset-native-pools](http://localhost:3000/assets/XLM/pools) | `src/components/explorer/asset-detail.tsx` | S1–S3 · refine shared patterns | Verified | Verified |
| [contracts-ranked](http://localhost:3000/contracts) | `src/components/explorer/contract-directory.tsx` | S1–S3 · retain composition / refine shared patterns | Verified | Verified |
| [contracts-recent](http://localhost:3000/contracts?view=recent) | `src/components/explorer/contract-directory.tsx` | S1–S3 · retain composition / refine shared patterns | Verified | Verified |
| [contracts-saved](http://localhost:3000/contracts?view=saved) | `src/components/explorer/contract-directory.tsx` | S1–S3 · retain composition / refine shared patterns | Verified | Verified |
| [contracts-period](http://localhost:3000/contracts?period=7d) | `src/components/explorer/contract-directory.tsx` | S1–S3 · retain composition / refine shared patterns | Verified | Verified |
| [contracts-legacy-directory](http://localhost:3000/contracts?panel=directory) | `src/components/explorer/contract-directory.tsx` | S1–S3 · retain composition / refine shared patterns | Verified | Verified |
| [contracts-legacy-functions](http://localhost:3000/contracts?panel=functions) | `src/components/explorer/contract-directory.tsx` | S1–S3 · retain composition / refine shared patterns | Verified | Verified |
| [contract-wasm-overview](http://localhost:3000/contracts/CBGSBKYMYO6OMGHQXXNOBRGVUDFUDVC2XLC3SXON5R2SNXILR7XCKKY3) | `src/components/explorer/contract-detail.tsx` | S1–S3 · retain composition / refine shared patterns | Verified | Verified |
| [contract-wasm-code](http://localhost:3000/contracts/CBGSBKYMYO6OMGHQXXNOBRGVUDFUDVC2XLC3SXON5R2SNXILR7XCKKY3/code) | `src/components/explorer/contract-detail.tsx` | S1–S3 · retain composition / refine shared patterns | Verified | Verified |
| [contract-wasm-functions](http://localhost:3000/contracts/CBGSBKYMYO6OMGHQXXNOBRGVUDFUDVC2XLC3SXON5R2SNXILR7XCKKY3/functions) | `src/components/explorer/contract-detail.tsx` | S1–S3 · retain composition / refine shared patterns | Verified | Verified |
| [contract-wasm-storage](http://localhost:3000/contracts/CBGSBKYMYO6OMGHQXXNOBRGVUDFUDVC2XLC3SXON5R2SNXILR7XCKKY3/storage) | `src/components/explorer/contract-detail.tsx` | S1–S3 · retain composition / refine shared patterns | Verified | Verified |
| [contract-wasm-activity](http://localhost:3000/contracts/CBGSBKYMYO6OMGHQXXNOBRGVUDFUDVC2XLC3SXON5R2SNXILR7XCKKY3/activity) | `src/components/explorer/contract-detail.tsx` | S1–S3 · retain composition / refine shared patterns | Verified | Verified |
| [contract-wasm-transactions](http://localhost:3000/contracts/CBGSBKYMYO6OMGHQXXNOBRGVUDFUDVC2XLC3SXON5R2SNXILR7XCKKY3/transactions) | `src/components/explorer/contract-detail.tsx` | S1–S3 · retain composition / refine shared patterns | Verified | Verified |
| [contract-wasm-events](http://localhost:3000/contracts/CBGSBKYMYO6OMGHQXXNOBRGVUDFUDVC2XLC3SXON5R2SNXILR7XCKKY3/events) | `src/components/explorer/contract-detail.tsx` | S1–S3 · retain composition / refine shared patterns | Verified | Verified |
| [contract-wasm-insights](http://localhost:3000/contracts/CBGSBKYMYO6OMGHQXXNOBRGVUDFUDVC2XLC3SXON5R2SNXILR7XCKKY3/insights) | `src/components/explorer/contract-detail.tsx` | S1–S3 · retain composition / refine shared patterns | Verified | Verified |
| [contract-sac-overview](http://localhost:3000/contracts/CA225FQSDZIELXZCHP55EXW3W2IV3UPLDYB3CIPBI6TCBVWML7HV2SKO) | `src/components/explorer/contract-detail.tsx` | S1–S3 · retain composition / refine shared patterns | Verified | Verified |
| [contract-sac-code](http://localhost:3000/contracts/CA225FQSDZIELXZCHP55EXW3W2IV3UPLDYB3CIPBI6TCBVWML7HV2SKO/code) | `src/components/explorer/contract-detail.tsx` | S1–S3 · retain composition / refine shared patterns | Reviewed; source exception | Reviewed; source exception |
| [contract-sac-functions](http://localhost:3000/contracts/CA225FQSDZIELXZCHP55EXW3W2IV3UPLDYB3CIPBI6TCBVWML7HV2SKO/functions) | `src/components/explorer/contract-detail.tsx` | S1–S3 · retain composition / refine shared patterns | Verified | Verified |
| [contract-sac-storage](http://localhost:3000/contracts/CA225FQSDZIELXZCHP55EXW3W2IV3UPLDYB3CIPBI6TCBVWML7HV2SKO/storage) | `src/components/explorer/contract-detail.tsx` | S1–S3 · retain composition / refine shared patterns | Verified | Verified |
| [contract-wasm-source](http://localhost:3000/contracts/CBGSBKYMYO6OMGHQXXNOBRGVUDFUDVC2XLC3SXON5R2SNXILR7XCKKY3/code?artifact=source) | `src/components/explorer/contract-code.tsx` | D1 + S1 · refine | Verified | Verified |
| [contract-wasm-wasm](http://localhost:3000/contracts/CBGSBKYMYO6OMGHQXXNOBRGVUDFUDVC2XLC3SXON5R2SNXILR7XCKKY3/code?artifact=wasm) | `src/components/explorer/contract-code.tsx` | S1–S3 · retain composition / refine shared patterns | Verified | Verified |
| [ledgers-default](http://localhost:3000/ledgers) | `src/components/explorer/activity-pages.tsx` | S1–S3 · retain composition / refine shared patterns | Verified | Verified |
| [ledgers-overview](http://localhost:3000/ledgers?view=overview) | `src/components/explorer/activity-pages.tsx` | S1–S3 · retain composition / refine shared patterns | Verified | Verified |
| [ledgers-history](http://localhost:3000/ledgers?history=1) | `src/components/explorer/activity-pages.tsx` | S1–S3 · retain composition / refine shared patterns | Verified | Verified |
| [transactions-default](http://localhost:3000/transactions) | `src/components/explorer/activity-analytics-page.tsx` | S1–S3 · retain composition / refine shared patterns | Verified | Verified |
| [transactions-overview](http://localhost:3000/transactions?view=overview) | `src/components/explorer/activity-analytics-page.tsx` | S1–S3 · retain composition / refine shared patterns | Verified | Verified |
| [transactions-records](http://localhost:3000/transactions?view=records) | `src/components/explorer/activity-analytics-page.tsx` | S1–S3 · retain composition / refine shared patterns | Verified | Verified |
| [transactions-history](http://localhost:3000/transactions?history=1) | `src/components/explorer/activity-analytics-page.tsx` | S1–S3 · retain composition / refine shared patterns | Verified | Verified |
| [operations-default](http://localhost:3000/operations) | `src/components/explorer/activity-analytics-page.tsx` | S1–S3 · retain composition / refine shared patterns | Verified | Verified |
| [operations-overview](http://localhost:3000/operations?view=overview) | `src/components/explorer/activity-analytics-page.tsx` | S1–S3 · retain composition / refine shared patterns | Verified | Verified |
| [operations-records](http://localhost:3000/operations?view=records) | `src/components/explorer/activity-analytics-page.tsx` | S1–S3 · retain composition / refine shared patterns | Verified | Verified |
| [operations-history](http://localhost:3000/operations?history=1) | `src/components/explorer/activity-analytics-page.tsx` | S1–S3 · retain composition / refine shared patterns | Verified | Verified |
| [transactions-scoped](http://localhost:3000/transactions?ledger=65491239) | `src/components/explorer/scoped-transactions.tsx` | S1–S3 · retain composition / refine shared patterns | Verified | Verified |
| [ledger-transactions](http://localhost:3000/ledgers/65491239) | `src/components/explorer/ledger-detail.tsx` | S1–S3 · retain composition / refine shared patterns | Verified | Verified |
| [ledger-operations](http://localhost:3000/ledgers/65491239?tab=operations) | `src/components/explorer/ledger-detail.tsx` | S1–S3 · retain composition / refine shared patterns | Verified | Verified |
| [ledger-effects](http://localhost:3000/ledgers/65491239?tab=effects) | `src/components/explorer/ledger-detail.tsx` | S1–S3 · retain composition / refine shared patterns | Verified | Verified |
| [ledger-technical](http://localhost:3000/ledgers/65491239?tab=technical) | `src/components/explorer/ledger-detail.tsx` | S1–S3 · retain composition / refine shared patterns | Verified | Verified |
| [transaction-detail](http://localhost:3000/transactions/af618e135294d4e7a5da2b67b2a684c18407d5b108914cf90665f5a76f0e9a89) | `src/components/explorer/transaction-detail.tsx` | S1–S3 · retain composition / refine shared patterns | Verified | Verified |
| [operation-overview](http://localhost:3000/operations/281282721090134017) | `src/components/explorer/operation-detail.tsx` | S1–S3 · refine shared patterns | Verified | Verified |
| [operation-effects](http://localhost:3000/operations/281282721090134017?tab=effects) | `src/components/explorer/operation-detail.tsx` | S1–S3 · refine shared patterns | Verified | Verified |
| [operation-technical](http://localhost:3000/operations/281282721090134017?tab=technical) | `src/components/explorer/operation-detail.tsx` | S1–S3 · refine shared patterns | Verified | Verified |
| [pools-major](http://localhost:3000/liquidity-pools) | `src/components/explorer/pools-page.tsx` | S1–S3 · refine shared patterns | Verified | Verified |
| [pools-all](http://localhost:3000/liquidity-pools) | `src/components/explorer/pools-page.tsx` | S1–S3 · refine shared patterns | Verified | Verified |
| [pool-overview](http://localhost:3000/liquidity-pools/0000a8198b5e25994c1ca5b0556faeb27325ac746296944144e0a7406d501e8a) | `src/components/explorer/pool-detail.tsx` | S1–S3 · refine shared patterns | Verified | Verified |
| [pool-activity](http://localhost:3000/liquidity-pools/0000a8198b5e25994c1ca5b0556faeb27325ac746296944144e0a7406d501e8a) | `src/components/explorer/pool-detail.tsx` | S1–S3 · refine shared patterns | Verified | Verified |
| [claimable-records](http://localhost:3000/claimable-balances) | `src/components/explorer/claims-page.tsx` | S1–S3 · retain composition / refine shared patterns | Verified | Verified |
| [claimable-overview](http://localhost:3000/claimable-balances?view=overview) | `src/components/explorer/claims-page.tsx` | S1–S3 · retain composition / refine shared patterns | Verified | Verified |
| [claimable-detail](http://localhost:3000/claimable-balances/00000000178826fbfe339e1f5c53417c6fedfe2c05e8bec14303143ec46b38981b09c3f9) | `src/components/explorer/chain-entity-page.tsx` | S1–S3 · retain composition / refine shared patterns | Verified | Verified |
| [markets-pairs](http://localhost:3000/markets) | `src/components/explorer/asset-markets.tsx` | S1–S3 · retain composition / refine shared patterns | Verified | Verified |
| [markets-pools](http://localhost:3000/markets?market_view=pools) | `src/components/explorer/asset-markets.tsx` | S1–S3 · retain composition / refine shared patterns | Verified | Verified |
| [market-terminal](http://localhost:3000/markets/USDC%3AGA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN/XLM) | `src/components/explorer/market-detail.tsx` | M1–M5 · refine | Verified | Verified |
| [market-terminal-book](http://localhost:3000/markets/USDC%3AGA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN/XLM?market_panel=book) | `src/components/explorer/market-detail.tsx` | M1–M5 · refine | Verified | Verified |
| [market-terminal-trades](http://localhost:3000/markets/USDC%3AGA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN/XLM?market_panel=trades) | `src/components/explorer/market-detail.tsx` | M1–M5 · refine | Verified | Verified |
| [market-terminal-markets](http://localhost:3000/markets/USDC%3AGA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN/XLM?market_panel=markets) | `src/components/explorer/market-detail.tsx` | M1–M5 · refine | Verified | Verified |
| [market-terminal-line](http://localhost:3000/markets/USDC%3AGA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN/XLM?chart_style=area) | `src/components/explorer/market-history-chart.tsx` | M1–M5 · refine | Verified | Verified |
| [watchlist-entities](http://localhost:3000/watchlist) | `src/components/explorer/watchlist-page.tsx` | S1–S3 · retain composition / refine shared patterns | Verified | Verified |
| [watchlist-views](http://localhost:3000/watchlist) | `src/components/explorer/watchlist-page.tsx` | S1–S3 · retain composition / refine shared patterns | Verified | Verified |
| [search-empty](http://localhost:3000/search) | `src/components/explorer/search-page.tsx` | S1–S3 · refine | Verified | Verified |
| [search-symbol](http://localhost:3000/search?q=USDC) | `src/components/explorer/search-page.tsx` | S1–S3 · refine | Verified | Verified |
| [search-exact](http://localhost:3000/search?q=GBNKAS3ZEG2ANZDBLKLCU5ASZPNJMA4LPT555IGMWXQHHC2MLFEENZNI) | `src/components/explorer/search-page.tsx` | S1–S3 · refine | Verified | Verified |
| [search-invalid](http://localhost:3000/search?q=not-a-stellar-record) | `src/components/explorer/search-page.tsx` | S1–S3 · refine | Verified | Verified |
| [not-found](http://localhost:3000/this-page-does-not-exist) | `src/app/not-found.tsx` | S1–S3 · retain composition / refine shared patterns | Verified | Verified |
| [market-trade-history](http://localhost:3000/markets/USDC%3AGA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN/XLM/trades) | `src/app/markets/[base]/[counter]/trades/page.tsx` | M3 · add history | Verified | Verified |
| [asset-symbol-legacy](http://localhost:3000/assets/USDC) | `src/app/assets/[id]/page.tsx` | S4 · redirect to issuer search | Verified; background snapshot pending (rechecked) | Verified |
| [operation-classic-payment](http://localhost:3000/operations/281285379675009025) | `src/components/explorer/operation-detail.tsx` | S4 + S1 · refine identifier | Verified | Verified |
| [transaction-classic-multiple](http://localhost:3000/transactions/6a3240b1d101f747540c01cfc67b091c2c525d06e21b82ee5a1bb551255a8e75) | `src/components/explorer/transaction-detail.tsx` | S1–S3 · retain composition / refine shared patterns | Verified | Verified |

The old `/markets/sdex/{base}/{quote}` alias is additionally covered by desktop
and mobile redirect regressions, including preserved chart query preferences.
Loading, empty/populated, partial, failure/retry, stale snapshots, hidden/pause and
resume cases are exercised by controlled existing browser responses, separately
from actual live-source observations. Saved entity/view, copy, address identity,
columns, filters, menus, dialogs, tooltips, chart selection and source inspections
remain covered by the existing browser journeys and focused additions.

## Browser evidence

Local evidence workspace: `/tmp/stellarchain-refinement/`. Baseline and after
screens are actual browser renders; live values and capture times differ. This is
layout/interaction evidence, not a controlled pricing or performance benchmark.

| Representative | Before | After |
| --- | --- | --- |
| Market terminal 1440 | Before (`/tmp/stellarchain-refinement/baseline/routes/market-terminal-1440.png`) | After (`/tmp/stellarchain-refinement/after/routes/market-terminal-1440.png`) |
| Market terminal 390 | Before (`/tmp/stellarchain-refinement/baseline/routes/market-terminal-390.png`) | After (`/tmp/stellarchain-refinement/after/routes/market-terminal-390.png`) |
| Account technical 1440 | Before (`/tmp/stellarchain-refinement/baseline/routes/account-technical-1440.png`) | After (`/tmp/stellarchain-refinement/after/routes/account-technical-1440.png`) |
| Fee distribution 390 | Before (`/tmp/stellarchain-refinement/baseline/routes/analytics-fee-distribution-390.png`) | After (`/tmp/stellarchain-refinement/after/routes/analytics-fee-distribution-390.png`) |
| Global toolbar 1440 | Before (`/tmp/stellarchain-refinement/shell-before/toolbar-1440.png`) | After (`/tmp/stellarchain-refinement/shell-after/toolbar-1440-light.png`) |

Additional evidence includes the whole-route after results (`/tmp/stellarchain-refinement/after/results.json`),
baseline results (`/tmp/stellarchain-refinement/baseline/results.json`),
independent review (`/tmp/stellarchain-refinement/independent-review/review-summary.json`),
analytics report (`/tmp/stellarchain-refinement/analytics/verified-report.json`),
source states (`/tmp/stellarchain-refinement/source-status/report.json`) and
transfer identity report (`/tmp/stellarchain-refinement/transfer-identity/report.json`).

## Verification and limitations

The final production sweep covers all 103 modes at both viewport/theme pairs:
206/206 captures, with no blocked routes, browser page errors, accidental page
overflow or detected WCAG 2 A/AA, 2.1 AA or 2.2 AA violations. All 21 contact sheets
and representative full-size screens were visually reviewed, followed by the
independent reviewer’s final outlier pass. The independent
review includes 16 sampled families and market widths 320/390/768/1024/1440/1920.
Shared shell checks also include Light/Dark/System and keyboard restoration.
A 720-CSS-pixel/2x reflow check covers market, account and hourly layouts without
page overflow or browser errors. Native GUI browser zoom could not be exercised:
the computer-use browser host returned “unavailable.” Headless responsive/reflow
checks are explicitly distinguished from native browser zoom.

Preview: http://localhost:3000. Temporary production verification ran at 3107 and is now stopped. The development
server is running at 3000 from the final frozen source.


| Final check | Outcome | Local evidence |
| --- | --- | --- |
| `npm run lint` | Passed | Output (`/tmp/stellarchain-refinement/lint-final.log`) |
| `npm test` | 395 passed | Output (`/tmp/stellarchain-refinement/unit-final.log`) |
| `npm run typecheck` | Passed | Output (`/tmp/stellarchain-refinement/types-final.log`) |
| `npm run build` | Passed; shipped decompiler digest checked | Output (`/tmp/stellarchain-refinement/build-final.log`) |
| `npm run test:e2e` on final production build | 192 passed, desktop/mobile | Output (`/tmp/stellarchain-refinement/e2e-final.log`) |
| `npm run test:workflow` | 15 passed | Output (`/tmp/stellarchain-refinement/workflow-final.log`) |
| Complete route capture + axe | 206/206, no detected violations/errors/overflow | Summary (`/tmp/stellarchain-refinement/after/summary.json`) |
| Independent visual review | No unresolved actionable findings in reviewed scope | Report (`/tmp/stellarchain-refinement/independent-review/README.md`), final outliers (`/tmp/stellarchain-refinement/independent-review/outliers/report.json`) |

The final gallery is available locally (`/tmp/stellarchain-refinement/after/gallery.html`).
Additional claimable comparison: before (`/tmp/stellarchain-refinement/baseline/routes/claimable-detail-1440.png`)
/ after (`/tmp/stellarchain-refinement/after/routes/claimable-detail-1440.png`).
Sparse Payments and exact quantity/UTC boundary controlled captures remain in the
account and independent-review evidence folders.

There are no blocked application routes in the inventory. The built-in SAC code
endpoint’s 404 is expected and renders its appropriate unavailable-WASM treatment.
Unverified published source remains explicitly unverified; some source history is
partial and keeps its gap/coverage meaning. Offscreen lazy price/metric placeholders
are recorded separately from visible loading; representative scrolling checks
confirm they resolve when visible. One legacy-alias desktop capture retained a
pending background ledger snapshot after its issuer table was fully populated;
the follow-up (`/tmp/stellarchain-refinement/after/revisits/asset-symbol-legacy-1440.json`)
confirms 50 usable issuer rows with no visible loading/errors, while unrelated
shared ledger/transaction/fee snapshots remain pending. This is a background-source
observation, not a missing issuer page. The original capture metadata is preserved.

Tested environment: Darwin arm64, Node v24.22.2, Next 16.4.6,
React 19.3.1 and Google Chrome 157.0.8103.51. Production build `qOMKOr4719SrrVkmbE4Iq`
uses the 906-file source snapshot `698a9b054ce00235f9d8a72470955524b36bfcfbf93e8bef470e9cfc84b21c5b`.
Snapshot metadata (`/tmp/stellarchain-refinement/final-snapshot.json`) and
per-file hashes (`/tmp/stellarchain-refinement/final-source-hashes.json`) record
tracked/nonignored source content, excluding Markdown and raster/PDF evidence.
Generated screenshot replacements are restored from the task’s original 376-image
backup; the before/after evidence above is retained separately.

Implementation and parallel reviews were AI-assisted. The commands, source
snapshot and rendered evidence state what was reviewed; no review approval,
release, deployment or performance score is implied.


Fresh development-preview verification after restarting the development server:
market, trade history and the symbol alias all render with HTTP 200, correct
headings/final URLs, no browser page errors and no page overflow. The earlier
hot-reload performance-instrumentation timestamp error did not recur in this
fresh smoke pass. Preview evidence (`/tmp/stellarchain-refinement/preview-smoke.json`).
The application source hashes still match the tested production snapshot.
