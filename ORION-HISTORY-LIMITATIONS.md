# Historical coverage and Orion limitations

Checked on **15 November 2026** against the application's configured Orion host,
through the existing `/api/horizon` relay. This is an implementation and API
handoff record. It distinguishes frontend cutoffs, per-request limits and missing
upstream history. API responses are evidence of what Orion reports; they do not
independently certify every historical value.

## What the application now exposes

| Historical surface | Access and pagination | Coverage meaning |
| --- | --- | --- |
| Market daily prices | 7D, 30D, 90D, 1Y, All and custom inclusive dates. Every selected completed UTC day is visited in contiguous requests of at most 200 days, with two concurrent reads. | No 90-day or 200-candle total cutoff. Missing observations remain gaps. A failed page fails the selected history rather than presenting the fetched prefix as complete. |
| Exact daily observations | All fetched OHLC, VWAP, both asset volumes and trade counts; 50 rows per display page. | Display pagination preserves access to every source row and its exact decimal strings. |
| Individual market executions | Order-book and classic pool executions; venue selection, newest/oldest available order, opaque-cursor continuation and local filtering. | No total frontend record cutoff. “Oldest available” does not certify the start of the market. Partial/unreported archive coverage remains visible. |
| Asset/pool DEX reference prices | All remains weekly; shorter periods remain daily. Continuation is exhausted instead of stopping after 12 pages. | Partial coverage on an earlier page is retained even if a later page reports complete coverage. Reference prices are distinct from a pool's own execution prices. |
| Orion XLM reference candles | Validated continuations are followed beyond 5,000 combined candles, including the CEX reference leg of account valuation. | 5,000 is a request maximum, not a total-history maximum. Same identity/window/order, advancing cursors, duplicate prevention and reported total reconciliation are checked. |
| Contract caller cohorts | The existing Analytics date range, including All, now controls the source request. Every returned cohort and its return columns remains accessible through display pagination. | The old 12-period request cutoff is removed. Missing caller backfill is still an upstream limitation. |
| Account activity/value, network analytics and contract statistics/fees | Existing All/custom/date-window or cursor traversal remains in use. | Existing bounded requests do not impose a fixed total lifetime cutoff. Source gaps and absent values are preserved. |

Current balances, holders, order books and rolling leaderboards are snapshots or
rankings. A snapshot page size is not a historical-series cutoff. The current
order-book endpoint does not establish archived order-book states; no supported
historical order-book endpoint was verified in this task.

The market retains its recent default view for quick opening; **All** is a clear
selection. Custom market dates include both endpoints and end no later than
yesterday, because these are completed daily candles. Presets, dates and trade
venue/order persist in the URL. Visual scaling keeps large prices/volumes inside
the chart engine's coordinate limits; exact source values remain inspectable.

## Market history: actual source evidence

For the requested USDC/XLM pair, the full daily reader returned **2,126 candles**
covering **2021-01-19 through 2026-11-14**, using one issuer-origin lookup and eleven
bounded aggregation requests. Orion reported complete coverage for those selected
windows. This is source-reported coverage, not an independent execution audit.

The lower bound comes from Orion's matching, successful issuer `create_account` operation:

- Issuer: `GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN`.
- Operation: `144373126632894465`, dated `2021-01-19T20:45:38Z`.
- Query: `/accounts/{issuer}/operations?limit=1&order=asc&include_failed=true`.
- Its archive response reported `coverage.complete=true`.

An issuer creation is a **lower bound**, not the asset's first issuance or its
first trade. Where matching successful creation evidence is available, the frontend avoids
querying/plotting wholly pre-issuer observations. Custom/preset days before that
bound remain empty, not zero-priced candles. Unknown creation evidence does not
become an invented creation date.

### Aggregation identity/time inconsistency

A query for the same exact USDC/XLM identity with `start_time=0`, daily resolution,
ascending order and `limit=200` returned positive prices, volumes and trade counts
beginning **2015-09-30**, with `coverage.complete=true`. That predates the issuer
creation record above. The inverse native/USDC weekly query also returned positive
observations from **2015-09-24**; an earlier page reported incomplete coverage and
a later page reported complete coverage. Weekly bucket alignment can precede a
first trade within its own week, but cannot explain a multi-year difference.

This is an upstream history/identity inconsistency. The application does not use
those pre-issuer rows to claim USDC market history. The issuer-bound guard does
not prove the correctness of every remaining source candle. Public launch context
also places Stellar USDC in February 2021. [Stellar announcement](https://stellar.org/press/usdc-is-live-on-the-stellar-network),
[Circle announcement](https://www.circle.com/blog/circle-account-and-api-services-now-support-usdc-on-stellar).

Orion needs to establish and return trustworthy `first_trade_at`/available bounds,
asset-and-issuer-specific provenance, consistent missing-bucket semantics and
coverage that remains valid across pages. No positive filler or carried-forward
price should replace missing trade evidence.

### Individual execution retention

`/trades` reports partial history with reason
`horizon_recent_retention_window`. An ascending USDC/XLM response returned its
first row at **2025-10-01T17:19:39Z**, while the same response's `retained_from`
said **2025-11-17T00:00:00Z**. Those values do not define a consistent guaranteed
retention interval. Older retained islands are not evidence of a continuous
archive. The UI therefore keeps an incomplete-archive warning and does not turn
the reported date into a lifetime boundary.

The live interface serves classic order-book and classic liquidity-pool trade
objects. It does not imply complete Soroban DEX execution indexing. Reconstructing
protocol swaps from arbitrary invocation names/events is not a valid substitute
for an authoritative, identity-preserving execution index.

Date-jump requests were checked explicitly:

- `/trades?...&from=2021-01-25&to=2021-01-26`: HTTP 400, unsupported `from`.
- `/trades?...&start_time=1611532800000&end_time=1611619200000`: HTTP 400,
  unsupported `start_time`.

The frontend offers chronological access and continuation rather than pretending
these unsupported date filters work. [Horizon pagination](https://developers.stellar.org/docs/data/apis/horizon/api-reference/structure/pagination/page-arguments)
and [trade aggregation semantics](https://developers.stellar.org/docs/data/apis/horizon/api-reference/list-trade-aggregations)
are background references; deployment-specific findings above come from Orion.

## Other verified upstream limits

Effect detail lookup uses `/operations/{operation_id}/effects` with an exact
preceding cursor and `limit=1`; the returned compound effect ID must match.
Orion's direct `/effects/{effect_id}` route returned HTTP 404 in this check.
The explorer's `/effects/{id}` pages therefore use the existing operation read
path, without adding an upstream destination or scanning a whole archive. A
missing/mismatched response remains unavailable rather than showing a neighbour.

| Orion surface | Observed constraint or gap |
| --- | --- |
| Root archive metadata | `history_elder_ledger=3`; `orion_history.complete=true` applies to its named global/account transactions, operations, payments, effects and ledger-page scope. It does not certify trades, contract events or asset transfers. |
| CEX reference candles | `limit=5001` is rejected. Daily All currently returns 4,486 rows from 2014-08-05 through 2026-11-15. A small page can report `coverage.complete=true` for the entire index while more pages remain; `total_records` and continuation must be respected. |
| Contract cohorts | `periods=156` is accepted; `157` is rejected. `from`/`to` are supported. The selected current All window returns 143 weekly cohorts, but reports `historical_caller_backfill_incomplete`. This is not verified complete lifetime retention. |
| Contract invocations | Current sampled response reports a 64-record retained limit, `truncated=true`, `recent_invocation_retention_cap`. Earlier reports of 4,096 should not be treated as current. |
| Contract events | Recent-only source window, `recent_event_retention_cap` / `soroban_event_window`. |
| Contract fee history | Historical components can remain null with `historical_soroban_fee_backfill_incomplete`; missing components cannot be reconstructed as zero. |
| Asset transfers | `historical_asset_transfer_backfill_incomplete`, including gaps between old and recent retained islands. A native sample reported ledgers 3–26,280 then a gap through 65,492,194; a USDC sample reported 33,704,222–33,704,313 then a gap through that same observed tip. “Some transfers may be missing” is accurate; “only older transfers are missing” is not. |
| Pool operations | Sampled coverage remains partial with `horizon_recent_retention_window`, including an older first record inconsistent with the reported retained-from date. Cursor traversal alone cannot recover missing operations. |
| Rolling market directory | Its activity window is a directory/index scope, not proof that every dormant historical market is indexed. A known exact pair can still be opened directly for its available history. |

The account 365-day rejection and specialized aggregate ten-year rejection
recorded in older November notes were **not reproduced**: checked 366-day account
and 2015–2026 hourly aggregate requests returned HTTP 200. Existing bounded
chunking remains correct. The previously documented GDUY account-creation mismatch
also reconciled in this check. Historical notes should not be read as current
unfixed limits; these findings describe the deployment checked on the date above.

## Orion work needed for genuinely complete history

1. Backfill individual trades, contract invocations/events, asset transfers, pool
   operations, caller cohorts and fee components. Return exact missing ranges and
   an authoritative available-history boundary for each resource.
2. Repair pre-issuer aggregation observations and inconsistent retention/coverage
   metadata. Preserve full asset identities, source operation references and stable
   snapshots across pagination.
3. Add supported timestamp/date selection for raw executions, with ordinary opaque
   continuation, so users can reach a historical day without traversing millions
   of recent trades.
4. Supply a validated Soroban DEX execution index if complete contract-based market
   history is required. Keep its scope distinct from classic Horizon trade objects.
5. Expose the distinction between a complete selected **index**, a complete **page**
   and complete **chain history**. Include total/available bounds and provenance;
   never certify a whole archive from a partial retained sample.

No new data provider, submission endpoint, dependency or fabricated backfill was
introduced. These gaps require Orion data/API work; the frontend cannot repair
missing chain evidence by relabelling a capped window “full.”

## Reproduction and validation

Local request/response evidence and browser captures are retained under
`/tmp/stellarchain-full-history/`:

- `api/probe-summary.json`, `api/issuer-first.json`, `api/trades-time-filter.json`.
- `live-market-history.json` and `live-market-history-records.json`.
- `audit/findings.md`, raw audit responses, `audit/cex-continuation-live.json`.
- Deterministic regression cases in `tests/market-history.test.ts`,
  `tests/asset-price-history.test.ts`, `tests/cex-prices.test.ts`,
  `tests/contract-analytics.test.ts`, `tests/e2e/asset-markets.spec.ts` and
  `tests/e2e/history-coverage.spec.ts`.

### Verified implementation snapshot

On 15 November 2026, Node 24 and Chrome `157.0.8103.51`:

- `npm run lint`, `npm run typecheck`, `npm run build`: passed.
- `npm test`: **416 passed**; `npm run test:workflow`: **15 passed**.
- Full `npm run test:e2e` against the production build: **214 passed** across
  desktop and mobile. Cases include full traversal, custom-date persistence,
  exact older observations, huge/tiny values, missing days, a failed later page,
  incomplete empty responses, older/pool trades, cancellation, pause/visibility
  continuation and cohort date boundaries.
- Separate real-Orion browser checks verified USDC/XLM All, custom dates after
  reload, exact older observations and oldest available classic pool trades at
  1440/light and 390/dark, with no page errors or horizontal page overflow.
  Responsive All checks also passed at 320, 768, 1024 and 1920 pixels. The date
  dialog restores keyboard focus after Escape.
- Real Orion XLM reference All and contract cohort All/7D views were inspected at
  desktop/mobile, including older display pages and partial-source warnings.
  Deterministic fixtures separately exercise multi-page continuation and failures;
  they are not production data.
- Independent review rechecked the six observed history defects after correction:
  the All viewport, UTC origin parsing, mixed-origin wording, CEX date-window
  validation, disposed pagination and future-only cohort columns. No concrete
  defect remained within that review scope.

Tested production build: `n4sK1DHKphYMYz8i6QDIU`, based on HEAD
`8d1bfb013d51ec30f995727f72aff6ddd3d0c09d` plus the existing working-tree changes.
Application/source snapshot SHA-256:
`07c450a00dc395de9df422764ac43901b80bdbd17d2e1628082cc52dbaaf6a3e`.
This hashes the compact sorted JSON map of relative paths to file SHA-256 values
for 911 tracked/nonignored files, excluding Markdown and image/PDF evidence.
`final-source-manifest.json` and `final-verification.json` in the evidence directory
record that snapshot. Existing unrelated work was preserved.

Before/after browser evidence in the same directory:

- `before-market-1440.png` / `after-market-1440.png`.
- `before-market-390.png` / `after-market-390.png`.
- `after-exact-{1440,390}.png`, `after-trades-{1440,390}.png`.
- `final-browser.json`, `final-e2e.log` and `audit/review/report.json`.

This work and its independent review are AI-assisted. The remaining archive gaps
above require Orion changes; passing frontend checks does not certify missing
historical chain data.
