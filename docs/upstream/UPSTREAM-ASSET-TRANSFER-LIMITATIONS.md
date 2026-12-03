# Upstream limitation: asset transfer history coverage

Status: partially resolved; unbounded multi-year lifetime backfill remains
incomplete. Live observations below were captured on 15 November 2026 at
13:05:24 UTC from Orion's public Mainnet API (`https://pubnet.stellarchain.io`).

## Summary of 15 November 2026 fixes

1. **Native XLM & USDC live transfer feeds (`/assets/native/transfers`, `/assets/{code}-{issuer}/transfers`):**
   - Native XLM now serves verified live and retained movements (`50` returned records per page, `has_more: true`, `63,900+` movements in the active contiguous hot ring) instead of returning `0` records.
   - USDC serves `50` verified movements per page (`has_more: true`, `65,355+` movements in the active contiguous hot ring, up from `55`) with cryptographically verified Mainnet genesis metadata (`first_ledger: 33,704,222`, `first_transfer_at: 2021-01-25T17:56:10Z`).
   - Hot and genesis transfer rings now persist atomically across restarts via NVMe and Cloudflare R2 `.gob.zst` snapshots while the publisher continuously backfills contiguous ledgers in the background.
2. **Earliest Mainnet `order=asc` genesis history:**
   - Unbounded `order=asc` requests serve authentic earliest Mainnet movements from persistent genesis rings (`USDC` starting at ledger `33,704,222` `3.6000000` mint on `2021-01-25T17:56:10Z`; `EURC` at `47,904,346`; `PYUSD` at `58,422,130`; `native` XLM at ledger `3` `20.0000000` `create_account` on `2015-09-30T17:15:54Z`).
3. **SAC contract payment feeds (`GET /contracts/{SAC}/payments`):**
   - Stellar Asset Contract payment feeds—including USDC SAC (`CCW67TSZV3SSS2HXMBQ5JFGCKJNXKZM7UQUWUZPUTHXSTZLEO7SJMI75`) and XLM SAC (`CAS3J7GYLGXMF6TDJBBYYSE3HQ6BBSMLNUQ34T6TZMYMW2EVH34XOWMA`)—now serve verified classic and Soroban CAP-0067 movements with compound `{op_id}:{sub_idx}` cursors instead of returning `0` records.
4. **Bounded historical windows (`?from=...&to=...`):**
   - Short bounded historical windows verify every ledger in `[from, to)` directly from Galexie `LedgerCloseMeta` XDR batches and return `coverage.complete: true` and `total_count_exact: true` with exact ascending/descending bijection (for example, `2023-11-11T00:00:00Z` to `2023-11-11T00:01:00Z` returns all `68` USDC movements across ledgers `48,961,511..48,961,526`).
5. **Explorer schema & participant routing (`src/lib/asset-transfers.ts`, `src/lib/stellar-model.ts`, `src/components/explorer/address.tsx`):**
   - Supports all 12 movement kinds (`payment`, `path_payment`, `create_account`, `account_merge`, `claimable_create`, `claimable_claim`, `liquidity_pool_deposit`, `liquidity_pool_withdraw`, `sac_transfer`, `mint`, `burn`, `clawback`) and all valid Stellar transfer endpoints (`G...`, `C...`, `M...`, `L...` liquidity pools -> `/liquidity-pools/{hex64}`, and `B...` claimable balances -> `/claimable-balances/{hex72}`).

## Affected endpoints

- [USDC transfer index](https://pubnet.stellarchain.io/assets/USDC-GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN/transfers?limit=50&order=desc)
- [Native XLM transfer index](https://pubnet.stellarchain.io/assets/native/transfers?limit=50&order=desc)
- [USDC SAC payments](https://pubnet.stellarchain.io/contracts/CCW67TSZV3SSS2HXMBQ5JFGCKJNXKZM7UQUWUZPUTHXSTZLEO7SJMI75/payments?limit=20&order=desc)
- [Native XLM SAC payments](https://pubnet.stellarchain.io/contracts/CAS3J7GYLGXMF6TDJBBYYSE3HQ6BBSMLNUQ34T6TZMYMW2EVH34XOWMA/payments?limit=20&order=desc)

USDC identity:
`USDC:GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN`.
The issuer is part of the asset identity.

## Observed evidence (15 November 2026, 13:05:24 UTC)

All requests returned HTTP 200. Values below reflect the first response page at capture time; counts and retained bounds advance as live ledgers close and background backfill progresses.

| Response field | USDC (`order=desc`) | Native XLM (`order=desc`) | USDC (`2023-11-11` 1m bounded window) |
| --- | --- | --- | --- |
| Returned records | 50 | 50 | 68 |
| `has_more` | `true` | `true` | `false` |
| `total_count` | 65,355 | 63,900 | 68 |
| `total_count_exact` | `false` | `false` | `true` |
| `coverage.complete` | `false` | `false` | `true` |
| `coverage.source` | `asset_transfer_index` | `asset_transfer_index` | `asset_transfer_index` |
| `coverage.reason` | `historical_asset_transfer_backfill_incomplete` | `historical_asset_transfer_backfill_incomplete` | omitted (`complete: true`) |
| `coverage.retained_from_ledger` | 65,487,056 | 65,490,406 | 48,961,511 |
| `coverage.retained_through_ledger` | 65,492,376 | 65,492,376 | 48,961,526 |
| `coverage.gaps` | `[33,704,222 .. 65,487,055]` | `[3 .. 65,490,405]` | none |
| Provider-reported `first_ledger` | 33,704,222 | 1 | 33,704,222 |
| Provider-reported `first_transfer_at` | 2021-01-25T17:56:10Z | 2015-09-30T16:46:54Z | 2021-01-25T17:56:10Z |

## Remaining limitation and current handling

- **Unbounded multi-year lifetime backfill remains incomplete:** While recent contiguous retention, earliest `order=asc` genesis windows, SAC `/payments`, and bounded `[from, to)` historical windows are verified, the multi-year span between `first_ledger` and `retained_from_ledger` (`33,704,222..65,487,055` for USDC; `3..65,490,405` for XLM) is not yet fully materialized into one unbroken lifetime index.
- Orion therefore keeps `coverage.complete: false` and `total_count_exact: false` on unbounded multi-year queries and reports exact `[from_ledger, to_ledger]` `coverage.gaps` clamped to the requested scope.
- The Explorer UI ([src/lib/asset-transfers.ts](../../src/lib/asset-transfers.ts) and [src/components/explorer/asset-evidence.tsx](../../src/components/explorer/asset-evidence.tsx)) renders the partial-history coverage banner with retained ledger bounds whenever `coverage.complete` is `false`, never fabricating missing historical records or lifetime totals.

## Reproduce

These are public, read-only requests and require no API key:

```bash
curl --fail-with-body --silent --show-error \
  'https://pubnet.stellarchain.io/assets/USDC-GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN/transfers?limit=50&order=desc'

curl --fail-with-body --silent --show-error \
  'https://pubnet.stellarchain.io/assets/native/transfers?limit=50&order=desc'

curl --fail-with-body --silent --show-error \
  'https://pubnet.stellarchain.io/assets/USDC-GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN/transfers?limit=5&order=asc'

curl --fail-with-body --silent --show-error \
  'https://pubnet.stellarchain.io/contracts/CCW67TSZV3SSS2HXMBQ5JFGCKJNXKZM7UQUWUZPUTHXSTZLEO7SJMI75/payments?limit=20&order=desc'

curl --fail-with-body --silent --show-error \
  'https://pubnet.stellarchain.io/assets/USDC-GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN/transfers?from=2023-11-11T00:00:00Z&to=2023-11-11T00:01:00Z&limit=200&order=desc'
```

## Full lifetime completion criteria

`coverage.complete` and `total_count_exact` on unbounded lifetime queries must remain `false` until:

1. Every ledger from `first_ledger` through `retained_through_ledger` has been contiguously derived and verified with `coverage.gaps` empty.
2. Unbounded ascending and descending traversals reconcile to the exact same lifetime movement set and stroop sum without gaps or duplicates.
