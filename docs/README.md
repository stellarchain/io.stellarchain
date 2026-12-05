# StellarChain documentation

Start with the [project README](../README.md) to run the explorer. Use this
index to find the guide that owns a product behavior, engineering decision,
or upstream requirement.

## Product and workflows

| Guide | What it covers |
| --- | --- |
| [Explorer capabilities](product/EXPLORER.md) | Browse records, research Soroban contracts, and understand data sources and coverage. |
| [Asset markets](product/ASSET-MARKETS.md) | Stellar DEX pairs, market data, order books, and chart behavior. |
| [Evidence workflows](EVIDENCE-WORKFLOWS.md) | Transaction and payment receipts, contract artifacts, saved cases, and Watch replay. |
| [Contract decompilation](CONTRACT-DECOMPILATION.md) | Browser lifter, SDK reconstruction, verification commands, and coverage limits. |

## Engineering and operations

| Guide | What it covers |
| --- | --- |
| [Architecture](ARCHITECTURE.md) · [Ownership map](architecture/MAP.md) | Module responsibilities, dependency boundaries, data and state ownership. |
| [Architecture decisions](architecture/DECISIONS.md) · [Progress](architecture/PROGRESS.md) · [Task pool](architecture/TASKS.md) | Decisions, completed refactors, their evidence, and pending work. |
| [Design system](DESIGN-SYSTEM.md) · [Layout system](LAYOUT-SYSTEM.md) · [Widget authoring](../src/widgets/AUTHORING.md) | Tokens, shells, responsive layouts, and widgets. |
| [Cloudflare deployment](CLOUDFLARE-DEPLOYMENT.md) · [Maintainer setup](../.github/MAINTAINERS.md) | Build and deploy each network, verify production, and configure GitHub checks. |
| [Contributing](CONTRIBUTING.md) · [Changelog](CHANGELOG.md) · [Security policy](SECURITY.md) | Validation, reviews, releases, and private vulnerability reporting. |

## Orion and Preview

- [Preview catalogue](../src/lib/preview/README.md) links each preview to its requirements.
- [Remaining Preview requirements](upstream/PREVIEW-REQUIREMENTS.md) and [research feature contracts](upstream/ORION-SOTA-REQUIREMENTS.md) describe upstream work and acceptance checks.
- [Historical coverage](upstream/ORION-HISTORY-LIMITATIONS.md), [asset transfer coverage](upstream/UPSTREAM-ASSET-TRANSFER-LIMITATIONS.md), and the [data integrity handoff](ORION-DATA-INTEGRITY-HANDOFF.md) document provider limits and observed issues.

## Review archive

- [Explorer request reliability audit](reviews/RELIABILITY-2026-12-05.md)
- [Application refinement](reviews/APP-REFINEMENT.md) and [design review](reviews/DESIGN-REVIEW.md)
- [Feature parity summary](reviews/FEATURE-PARITY-SUMMARY.md) and [detailed audit](reviews/FEATURE-PARITY-AUDIT.md)

These records retain their original observations and local evidence paths. Use
the current guides and changelog for shipped behavior.

## README screenshots

The screenshots were captured with Chromium on December 3, 2026, using real
Mainnet data. The [overview](screenshots/overview.webp) is from the
[live explorer](https://stellarchain.io/) at 1440×900. The
[XLM price chart](screenshots/xlm-analytics.webp) is from the
[live 30-day daily view](https://stellarchain.io/analytics?section=prices&price_range=30&price_interval=1d)
at 1440×1000. The [transaction failure](screenshots/transaction-failure.webp)
uses a local Mainnet preview of the revision that introduced the “Why it
failed” panel, showing the recorded failure for [this transaction](https://stellarchain.io/transactions/db3996219f3e8b5883fcf3e71f0d92507b5711aaebf0612c12d9812eb90fa93d)
at 1440×900. The [mobile overview](screenshots/mobile-overview.webp) uses a
local Mainnet preview at revision `e9d1101` in dark mode at 390×844.

For a refresh, open the same route in Chromium, wait for actual records and
charts, and capture the page viewport without browser chrome. For example:

```bash
npx playwright screenshot --browser chromium --viewport-size "1440,900" \
  --wait-for-selector 'main [aria-label^="Latest ledger "]' \
  https://stellarchain.io/ /tmp/stellar-overview.png
cwebp -q 87 -m 6 /tmp/stellar-overview.png -o docs/screenshots/overview.webp
```
