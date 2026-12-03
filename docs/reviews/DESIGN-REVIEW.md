# Explorer design review — 15 November 2026

Local capture paths record historical review evidence stored outside the repository.

The requested pass covers visual consistency across the existing explorer, with
particular attention to straight panel rules, consistent insets and usable
responsive states. The established Geist typography, semantic theme, read-only
Orion data paths and shared shell are retained.

## Reviewed scope

The browser review covers 25 views at 1440px/light and 390px/dark: Overview,
network analytics, metric overview, global markets, a pair terminal, assets,
asset overview, holders, asset markets, accounts, ledgers, transactions,
operations, contracts, pools, claimable balances, watchlist, search and one live
example of each of the seven non-asset entity detail types. This is 50 observed
states, rather than a claim to have exhaustively reviewed every record and tab.

The market geometry regression additionally checks 320, 390, 768, 1280, 1440
and 1920 CSS-pixel widths in both themes. It measures the actual rendered
header boundaries, padding, inner radii, adjoining panel heights and table insets.
The overview journey retains its equal row and footer alignment checks.

## Findings addressed

- **Header rules:** the order book and chart headers measured 57px, while the
  related-markets header measured 51px. Content-sized headers and inherited
  16px bottom padding overrode the intended 12px inset. Shared `MarketPanel`
  and `MarketPanelHeader` composition now provides symmetric 12px padding,
  a 56px minimum header and square inner joins. Headers can wrap when only one
  mobile panel is visible. The chart loading placeholder retains its header.
- **Panel and table rhythm:** chart headings had a different inset from their
  content, trade headings differed from data cells, and inner card footers
  rounded against straight grid dividers. Insets and inner edges now agree.
  Chart and book panels fill their columns; the chart grows into available
  space, preserving its zoom controls and exact observation table.
- **Navigation:** Analytics used a filled primary active state while other main
  workspaces used the neutral secondary state. Header/footer workspace navigation
  now uses the same active treatment.
- **Dense links:** address and transaction links exposed 16px targets with too
  little separation in several tables and mobile activity rows. Shared links
  now have a 24px minimum hit height. Mobile record padding retains the existing
  56px row rhythm, and pool reserve labels and values remain vertically aligned.
- **Supply-list semantics:** a decorative wrapper separated terms and values
  from their definition-list group. Each group now directly contains its term
  and value; swatches and exact amounts retain their placement.
- **XDR tabs:** transaction triggers pointed at a missing panel. The existing
  installed `TabsContent` now connects the selected panel to its trigger while
  retaining raw/decoded controls and on-demand decoding.

These fixes add no dependencies, upstream destinations, wallet writes or inferred
market values. The known malformed layout, dense link and supply-list cases were
observed failing before their corrections; the final browser journeys retain
those regressions. Exact chain amounts and source coverage were not changed.

## Verification

Executed on Darwin 25.5.0 arm64, Node 24.22.2, npm 11.19.1, Next.js 16.4.6
and installed Chrome. The final commands all exited 0:

| Check | Result |
| --- | --- |
| `npm run lint` | Passed |
| `npm test` | 387 passed, none skipped |
| `npm run typecheck` | Passed |
| `npm run build` | Passed, including decompiler integrity and TypeScript checks |
| `npm run test:workflow` | 15 passed |
| `PLAYWRIGHT_BASE_URL=http://localhost:3107 npm run test:e2e` | 160 passed against the final production build |
| `git diff --check` | Passed |

The separate live-Orion production review checked all 50 states listed above.
All had no page-wide horizontal overflow, browser page errors or axe-core
WCAG 2 A/AA, 2.1 AA or 2.2 AA violations. The initially reported dense-link,
definition-list and tab-panel violations were corrected and the complete scan
was rerun. These are observed checks, not exhaustive accessibility certification.

Four additional USDC/yXLM views at device pixel ratio 2 covered 320px and 1440px
in both themes, with no overflow or browser errors. The three desktop headers
all measured top 244px, bottom 300px and height 56px. The narrow chart header
wrapped to retain readable controls. The final development smoke also rendered
live candle data without a browser error. Port 3000 remains running; the temporary
production validation server is stopped after verification.

The tested 895-file code/artifact snapshot has SHA-256
`1d7887d75ae904cc3310815f527e47c95377accf9fa1b656cbe716d38d3124b6`.
This digest covers a sorted compact JSON mapping of repository-relative paths
to file SHA-256 values, followed by a newline, for tracked and nonignored
untracked files. Markdown and PNG/JPG/JPEG/PDF files are excluded so evidence
updates do not change the tested source identity. The snapshot remained
unchanged after validation.

HEAD advanced independently during verification to
`8d1bfb013d51ec30f995727f72aff6ddd3d0c09d` without changing that source snapshot.
Codex implemented and locally reviewed the design changes; no commit, push or
deployment command was issued by this pass. Existing unrelated transfer and
research work was preserved. Chrome is the verified browser; the review samples
representative views and responsive states rather than every possible record,
workspace selection and browser engine.

### Effects records — 15 November 2026

Ledger and operation Effects use the same compact Accordion row composition as
Operations. At desktop, the type, affected account, exact change, source operation
and time share one baseline on a 44px row. Narrow rows follow Operations' compact
wrapping. Row previews expose the recorded change fields without leaving the list;
the linked type opens `/effects/{id}` for full identifiers, parent navigation and
raw JSON. Effect search/group controls use the existing tab toolbar and describe
their loaded-record scope. Unknown quantities and identities remain unavailable.

Effects verification: lint, type checking and production build passed; 425 Node
checks, 15 workflow checks and all 230 desktop/mobile Playwright journeys passed
on the final source. Real Orion list/detail checks passed in both themes, with
additional list reflow at 320/768/1024/1920px. Six focused axe scans found no
violations among the selected WCAG 2 A/AA, 2.1 A/AA and 2.2 AA rules in the sampled main regions. Independent review
closed all observed model, navigation and accessible-name findings. These checks
cover the changed surfaces, rather than certifying every possible record.

The final source/build identity and full outcomes are recorded in
`/tmp/stellarchain-effects/verification.json`: build `mzFtWW9_cUk3jyvTXQ3UB`,
source SHA-256 `6ec596a4a482b64b70d6fc17dad8cd75648011d472157c8ef20bb82a49c706dc`.
The compact sorted path/hash manifest excludes Markdown and image/PDF evidence.
Codex implemented and independently reviewed this refinement; existing unrelated
work and original screenshot artifacts were preserved.

| Changed surface | Coverage |
| --- | --- |
| Ledger Effects | `/ledgers/65492753?tab=effects`: desktop/mobile, all 177 effects, exact search, groups, cursor continuation, keyboard preview and linked details |
| Operation Effects | Shared row layout and toolbar, source-scoped records and detail navigation on desktop/mobile |
| Effect details | Exact ID lookup, credit/trade/trustline/pool variants, issuer links, parent navigation, source JSON, canonical/malformed/missing IDs, retry, cleared values and zero values |

Browser evidence: before desktop (`/tmp/stellarchain-effects/before-1440.png`),
after desktop (`/tmp/stellarchain-effects/responsive-1440.png`),
after mobile (`/tmp/stellarchain-effects/after-list-390.png`).
The preview remains at `http://localhost:3000`.

### Separate transaction classifications — 15 November 2026

Transaction families and transaction operation types are independent Analytics
sections, each with its own sidebar/mobile selection, directory card, page title
and breadcrumb. Server metadata uses the same identities, preserving the section
title when Next.js streams the response. Their logical metric identities share
Orion's transaction-types endpoint with a fixed classification per section. Both count logical transactions;
the operation-type view does not represent raw operation counts. Legacy taxonomy
query links resolve to the matching section. Switching sections retains dates and
clears incompatible type filters. Responses with the wrong classification fail
locally instead of displaying a different dataset under the selected heading.
Metric navigation derives accessible names from its visible title and unit, and
the date selector includes the displayed range in its accessible name.

| Changed surface | Browser coverage |
| --- | --- |
| Transaction families | Original query URL and `/analytics/transactions/types`; selected entry, title, breadcrumb and family data |
| Transaction operation types | Original taxonomy URL and `/analytics/transactions/operation-types`; independent selection and exact-type data |
| Metric directory | Separate cards, correct source previews and canonical links |
| Shared Analytics controls | Desktop sidebar, mobile dialog, date retention, incompatible-filter cleanup, reload, keyboard activation and Escape focus restoration |

Both sections were inspected with real Orion data at 1440px/light and 390px/dark.
The deterministic journeys also check server-rendered titles, and a controlled
wrong-classification response was rejected with working retry recovery. The scope
of this pass is the Analytics split; it does not re-audit unrelated templates.

Browser evidence: before (`/tmp/stellarchain-analytics-sections/before-families.png`),
families (`/tmp/stellarchain-analytics-sections/after-families-1440.png`),
operation types (`/tmp/stellarchain-analytics-sections/after-exact-1440.png`),
mobile selector (`/tmp/stellarchain-analytics-sections/after-navigation-exact-390.png`).

Final validation passed: lint, type checking, production build, 428 Node tests,
15 workflow checks and all 238 production desktop/mobile Playwright journeys.
Six settled accessibility scans found no violations among the selected WCAG
2 A/AA, 2.1 A/AA and 2.2 AA rules. Independent functional, keyboard and streamed-title
reviews closed the observed findings. Chrome is the verified browser; no coverage
gap remains for this scoped change.

The commands, environment, coverage and final 921-file source/build identity are
recorded in `/tmp/stellarchain-analytics-sections/verification.json`: build
`Fff5VAHZvc5qCIkSKkQp_`, source SHA-256
`e02735431adabbaaf9f7cf113d4cf41522135d35c65d6945f29cc55ee5518a7d`.
Codex implemented and independently reviewed the change. No dependencies, source
precision, upstream destinations or committed screenshot artifacts changed.

### Audit fixes — 15 November 2026

This pass implements the five findings from the subsequent whole-application
audit, following simple, correct, fast. It keeps the existing visual foundation,
read-only Orion boundary and prior Analytics classification work.

| Finding and source | Correction | Implementation / browser verification |
| --- | --- | --- |
| Six unreachable dashboard, chart, statistic and balance entries/adapters | Remove unused application code; retain installed primitives and design attribution in README | Complete; import reachability has no unreachable application entry; route review passes |
| Contract summaries treated absent failures, fee components and refunds as zero | Require known contributing values, distinguish unavailable from real zero, preserve exact decimal totals and inspected values | Complete; controlled missing, zero, tiny and large values on desktop/mobile |
| Shared record, market, holder-sort and Analytics controls replaced visible text with different accessible names | Derive names from visible text; retain full issuer/hash identity and exact values through descriptions, copy and inspection | Complete; visible-label findings cleared across the route scan; keyboard and touch descriptions survive tooltip closure |
| Transaction loading moved heading actions and brought the footer into the first viewport | Reserve the three actions and meaningful first-viewport loading height | Complete; delayed reads, real fee-bump records and navigation checked at desktop/mobile |
| SharedWorker left feeds and its timer running with no visible clients | Suspend both streams and watchdog, retain bounded buffers/cursors and resume when a client returns | Complete; unit lifecycle regressions and a native browser SharedWorker with real relay events; another visible client keeps receiving updates |

Shared conventions are documented in [the layout system](../LAYOUT-SYSTEM.md).
The changes are in the existing record/value/market compositions, contract
adapter and charts, transaction detail loading branch and shared live transport.
They introduce no new UI kit, upstream destination or dependency.

The final production route review covers all 28 `page.tsx` templates through 47
representative URLs, each at 1440px/light and 390px/dark (94 states). The
template checklist (`/tmp/stellarchain-current-audit/coverage.json`) maps every
template to its examples; exact representative URLs (`/tmp/stellarchain-audit-fixes/after/routes.json`)
and per-state outcomes (`/tmp/stellarchain-audit-fixes/after/browser.json`) are retained.

| Route families | Templates | Browser status |
| --- | ---: | --- |
| Overview; Analytics workspace, directory and metric details | 4 | Verified desktop/mobile |
| Accounts and assets: lists, details and asset secondary views | 5 | Verified desktop/mobile |
| Contracts: directory, WASM/SAC identity, code and Analytics | 3 | Verified desktop/mobile |
| Ledgers, transactions, operations and effect details | 7 | Verified desktop/mobile |
| Liquidity pools and claimable balances: lists/details | 4 | Verified desktop/mobile |
| Markets directory, terminal and trade history | 3 | Verified desktop/mobile |
| Search and watchlist | 2 | Verified desktop/mobile |

Contract missing-data and market layouts also pass at 320, 768, 1024 and 1920px
in light/dark representative combinations. Visually inspected screens include
the terminal, asset market/holder views, transaction detail and contract charts.
No route was blocked; no runtime errors, failed API reads, unfinished visible
loaders or horizontal page overflow occurred in the 94-state review. The label
mismatch findings are gone. Automated target-size flags remain on dense overview
ledger visualization segments; these may use the essential-visualization
exception and are not asserted accessibility failures. These scans and selected
keyboard checks are not accessibility certification.

Matched controlled contract responses show the correctness change:
before (`/tmp/stellarchain-current-audit/partial-contract.png`),
after (`/tmp/stellarchain-audit-fixes/after/partial-contract.png`).
Other evidence includes the desktop terminal (`/tmp/stellarchain-audit-fixes/after/screenshots/market-terminal-1440.png`),
mobile transaction (`/tmp/stellarchain-audit-fixes/after/screenshots/transaction-detail-390.png`),
tiny-fee keyboard inspection (`/tmp/stellarchain-audit-fixes/independent/contract-tiny-390.png`)
and independent review (`/tmp/stellarchain-audit-fixes/independent/review-summary.json`).

On the same real fee-bump transaction, three unthrottled local mobile loads
improved from CLS 0.730–0.732 to 0.0325–0.0341; the desktop sample improved from
0.279 to 0.0240. These are local lab observations, not field Core Web Vitals.
The before (`/tmp/stellarchain-current-audit/layout.json`) and
after (`/tmp/stellarchain-audit-fixes/after/layout.json`) measurements retain sources.

One upstream tooling limitation remains: `npm audit` reports 12 development-only
low/moderate dependency findings, with zero production, high or critical findings.
The checked latest shadcn 4.23.0, typescript-eslint 8.72.2 and deepmerge 4.3.1 still
contain affected dependencies. The suggested shadcn 1.0.0 downgrade and minimatch
11 overrides fall outside the current foundation/parent dependency ranges; no
unsupported dependency change was applied. The exact audit JSON is retained in
`/tmp/stellarchain-audit-fixes/npm-audit.json` and `npm-audit-production.json`.
Browser coverage is Chrome; specialized Rust conformance and the completeness of
Orion's historical indexes were not re-certified by this frontend fix pass.

Final production validation passed: lint, type checking, build (including shipped
engine integrity), 432 Node tests, all 248 desktop/mobile Playwright journeys and
15 workflow checks. Independent review closed the tiny-fee chart and full-issuer
description findings it discovered. The 916-file code/artifact snapshot is
SHA-256 `20ccb7a1e7419ad1846551356ca0c8bd8fdb8c8630e0db6f8eb4eef538cd862d`,
using the compact sorted path/hash manifest with Markdown/image/PDF exclusions.
Production build: `-KhBhKkj4mIikZjJnp5Hk`. Commands, outcomes, coverage and limits
are recorded in `/tmp/stellarchain-audit-fixes/verification.json`.
Codex implemented the changes and an independent read-only reviewer examined
them. Existing unrelated edits were preserved; no commit or deployment was made.
The preview at `http://localhost:3000` runs this verified production build.
A clean development-server restart still produced an invalid Turbopack chart
preload URL (404), followed by a successful fallback and rendered chart. That
development-only limitation remains; production serves the chart without the
failed preload. No framework configuration was changed to mask it.

### Development dependency and preload fixes — 15 November 2026

The two limitations recorded above are addressed in this follow-up. The
application remains on Next 16.4.6, the installed shadcn 4.23.0 component
foundation and its existing chart library.

The market chart parent was already loaded with `next/dynamic`. Its additional
inner `next/dynamic` boundary produced a manifest entry for an unemitted chunk
in Turbopack development. The canvas now joins that existing parent chunk through
a normal import; browser APIs still run only inside its effects. This removes
the redundant boundary without eagerly adding chart code to unrelated pages.
Direct navigation, reload and chart-style switching are covered by the market
browser suite, which now also fails on unsuccessful `/_next/` asset responses.

Scoped npm overrides replace deepmerge only beneath shadcn and its registry with
`@stackline/deepmerge` 1.1.2, and minimatch only beneath `@ts-morph/common` and
`@typescript-eslint/typescript-estree` with 11.0.8. Existing minimatch 3 consumers
and all production dependencies remain unchanged. These exceptions are pinned
outside the parent packages' declared dependency ranges and carry maintenance
responsibility until those packages adopt patched compatible releases.

The merge replacement is an independent MIT-licensed implementation, not a
release from the original deepmerge maintainer. Its published CommonJS code and
security guards were reviewed, and npm verified the installed registry signatures
and available provenance attestations. It has no runtime dependencies or install
hooks. Tests exercise the package resolved from both actual shadcn consumers:
null-prototype inputs, unsafe source/target keys, nested merging, arrays, symbols,
custom array hooks and input immutability. Additional checks exercise real
ts-morph source discovery/editing and the typescript-eslint project-service path.
Minimatch 11 removes old internal RegExp APIs; neither scoped consumer uses them.
Its MIT/BlueOak dependency notices remain in the installed packages and lockfile.

References: [deepmerge advisory](https://github.com/advisories/GHSA-gcqx-w48m-w2h4),
[replacement source](https://github.com/alexandroit/stackline-deepmerge),
[minimatch advisory](https://github.com/advisories/GHSA-g3hv-75wg-m249),
[minimatch breaking changes](https://github.com/isaacs/minimatch/blob/main/changelog.md)
and [matching Turbopack issue](https://github.com/vercel/next.js/issues/99149).

Remove each override when its parent resolves a fixed compatible dependency,
then run the consumer tests, CLI inspection, clean install, audit and normal
application gates. Do not replace this with a global override, an audit exclusion
or a shadcn downgrade.

For the development-specific regression, start `npm run dev` and run:

```sh
npm run test:e2e -- tests/e2e/asset-markets.spec.ts --grep 'market chart assets resolve'
```

Set `PLAYWRIGHT_BASE_URL` if the development server is on a non-default port.
The normal CI browser suite also runs this case against the production build.

Final validation: clean `npm ci`, lint, typecheck and production build passed;
440 Node tests, 15 workflow checks and all 250 production desktop/mobile browser
tests passed. Both warm and empty-cache Turbopack runs passed the new chart-asset
regression; the real USDC/XLM preview also returned no missing assets, page errors
or horizontal overflow. Full and production-only `npm audit` report zero findings.
Registry verification passed for 727 packages, with 239 available attestations.
The shadcn CLI's project inspection and non-mutating button dry run passed.

Independent read-only review found no actionable issue in the replacements or
chart behavior. New dependency source/license and package integrity checks were
reviewed locally; this is not a guarantee against future dependency defects.
The first overlapping browser runs collided in Playwright's shared artifact
directory; the final 250-test run used an isolated output directory and passed.
No assertions were weakened to accommodate those harness failures.

Evidence: independent review (`/tmp/stellarchain-tooling-fixes/independent/review-summary.json`),
desktop chart (`/tmp/stellarchain-tooling-fixes/production-browser/market-1440.png`),
mobile chart (`/tmp/stellarchain-tooling-fixes/production-browser/market-390.png`)
and verification record (`/tmp/stellarchain-tooling-fixes/verification.json`).
The tested 917-file source/artifact manifest SHA-256 is
`73cd4fe58ae4002f1ace1c15e2ac7f772ceca947968ae6c1471b74f87338995c`;
production build `TjnAUJW321WCTTPkBXmKw`. Markdown and image/PDF evidence are
excluded from that compact sorted path/hash manifest. Codex implemented the
changes, preserving earlier work; nothing was committed or deployed.
The preview now runs `npm run dev` at `http://localhost:3000`.

## Follow-up correctness and history lifecycle fixes — 2026-11-15

This pass resolves the three findings from the follow-up audit, preserving the
existing visual system and prior changes in the checkout.

| Area | Defect and correction | Implementation | Browser evidence |
| --- | --- | --- | --- |
| Claimable balances overview | Unknown nested predicates could turn into a positive claim through negation. Validate the entire predicate before classification; invalid conditions use the existing retry surface. Hide empty analytical placeholders on first-load failure. | Complete | Verified desktop/mobile on final production build |
| Asset transfer history | Rows without either outcome flag were treated as failures and filtered into a misleading empty list. Reject an unverifiable page; preserve explicit failed-record filtering and retry. | Complete | Verified desktop/mobile on final production build |
| Account activity/value history | Annual reads continued after leaving the view; DEX reference-price continuation had the same gap. Reuse the existing per-consumer history scope for every queued phase, with pause/visibility gates and unmount cancellation. | Complete | Verified desktop/mobile on final production build |

The history scope remains independent of shared cached requests. Reads already
in flight may finish and populate the cache; disposal stops this consumer's
subsequent pages. Hidden/paused consumers wait, resume the selected history, and
retain the existing two-worker annual request bound. The CEX compatibility
export retains existing consumers.

Predicate evaluation uses exact integer milliseconds and Stellar's shape
constraints. Ordinary dates and Horizon's expanded-year/int64 representation
remain valid; UI-only deadlines outside the calendar range read “Distant future”
and link to the existing exact predicate detail. Invalid or contradictory input
cannot become an asserted claimability percentage.
[Core validation](https://github.com/stellar/stellar-core/blob/master/src/transactions/CreateClaimableBalanceOpFrame.cpp)
and [Horizon serialization examples](https://github.com/stellar/go/blob/master/xdr/json_test.go)
were checked while reviewing the boundary cases.

The failing-before fixtures and request counts are in
`/tmp/stellarchain-data-fixes`. They reproduce malformed provider data; no claim
is made that those malformed records were observed on the live chain. Historical
coverage remains subject to the existing Orion limitations; this pass does not
infer missing records or replace unavailable data.

Codex implemented the changes and an independent read-only reviewer checked the
parsers and lifecycle. Review caught the far-future deadline edge case and DEX
continuation phase before acceptance. No actionable finding remains in this scope.


The preceding audit's 28-template checklist (`/tmp/stellarchain-followup-audit/routes.json`)
and 94-state results (`/tmp/stellarchain-followup-audit/summary.json`) remain the
whole-app visual baseline. This fix pass rechecks the affected views and runs the
full desktop/mobile suite; it does not mislabel the preceding audit as a new scan.
The relevant template paths are `/claimable-balances?view=overview`,
`/assets/USDC:GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN/transfers`,
and `/accounts/GBFJ5TMQINXXKN2CO3NFT2ESI4RZONHHBQ65CFWSWYUWUDSIPU6HWET2?activity_range=all`.

Controlled before/after evidence:

| Case | Before | After |
| --- | --- | --- |
| Unknown predicate | False 100% claimable (`/tmp/stellarchain-followup-audit/unknown-predicate.png`) | Local recovery (`/tmp/stellarchain-data-fixes/browser/predicate-1440.png`) |
| Unknown transfer outcome | Misleading empty list (`/tmp/stellarchain-followup-audit/unknown-transfer.png`) | Local recovery (`/tmp/stellarchain-data-fixes/browser/transfer-1440.png`) |
| History after leaving | 10 queued annual requests (`/tmp/stellarchain-followup-audit/probes.json`) | Both phases: stop, pause and resume (`/tmp/stellarchain-data-fixes/history-final.log`) |

Additional mobile boundary case (`/tmp/stellarchain-data-fixes/browser/distant-390.png`),
live claims (`/tmp/stellarchain-data-fixes/browser/live-claims.png`),
live transfers (`/tmp/stellarchain-data-fixes/browser/live-transfers.png`),
independent review (`/tmp/stellarchain-data-fixes/independent/review-summary.json`)
and verification record (`/tmp/stellarchain-data-fixes/final/verification.json`).

Live verification classified 200 of 200 returned claimable balances and accepted
50 transfer records through the actual asset-transfer route. The browser also
rendered the full 600-balance overview sample and populated transfers without
page errors or overflow. This is read-only sampled verification, not a guarantee
of complete Orion history. Initial probes using an incorrect colon-form API route
returned400; the documented hyphen-form path generated by `assetTransfersPath`
returned200. No production routing change was needed.


Final checks: 443 unit tests, 15 workflow checks and all 268 production
browser tests passed; lint, TypeScript and production build passed. The normal
Turbopack preview passed both desktop/mobile chart asset checks. `npm audit`
reports zero advisories. The final source manifest contains 912 non-Markdown,
non-image files (SHA-256
`19c3328354b20dadada8b79656894bdf0adbe67faea94cda9d8db0a26e3e6b81`),
production build `Ps1tPGhdrni2MoKFPpYta`. No source changed during the final
browser run. The different file count from the preceding report reflects its
manifest exclusion rules, not deleted project files. Full command logs and
exclusions are recorded in the linked verification record.

The initial browser run was stopped for the final expanded-year correction;
its partial output is excluded. The final 268-test run uses isolated artifacts
and completed without failures. No assertions were weakened. All prior workspace
changes remain in place. Nothing was committed or deployed; the temporary
production server was closed after verification and the development preview
remains at `http://localhost:3000`.
