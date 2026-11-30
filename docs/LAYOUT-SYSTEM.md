# Shared explorer layout

`ApplicationShell32` owns the outer layout for every route, in the structure of
the Panora showcase: a sticky header with the logo, search, network switcher,
Live switch and ledger, display currency, and theme control. Below 768px the
network switcher stays beside search, and the Live pill fills a second row
beside the currency menu (and the theme control from 640px). The search field
appears from 1,024px; below that a 32px search button takes its place.
A grouped sidebar of every destination appears beside the workspace from
1,024px. Below 1,024px a full-screen menu replaces it, and a tab bar fixed to the bottom edge
(`MobileTabBar`:
Overview, Transactions, Assets, Markets and Menu) keeps the main destinations
under the thumb. Its height and safe-area inset reserve workspace space and
give focused controls room to scroll into view. The main
column is at least a viewport tall, so the footer never rises into view while a
page loads. The shell is capped at 1,600px, and the top bar, sidebar
and workspace share its gutters. Routes add no further outer horizontal padding
or centered width constraint. Linked breadcrumbs open the workspace on pages
below the top level. Pages are boards of widgets on the kit's grid, then sheets;
see [DESIGN-SYSTEM.md](DESIGN-SYSTEM.md).

The spacing tokens live in `src/app/globals.css`:

| Token | Value | Use |
| --- | --- | --- |
| `--explorer-gutter` | 16px, 24px from 768px | Outer horizontal gutters |
| `--explorer-page-gap` | 16px | Major sections and layout columns: the widget grid's gap |
| `--explorer-section-gap` | 12px | Section toolbars and compact stacks |
| `--explorer-control-gap` | 8px | Controls and tab-to-content separation |

Use `explorer-page` for a route's vertical stack and `explorer-grid` for its main
columns. `explorer-section` is the smaller vertical stack. `explorer-tabs` groups
route-based section navigation with its content; Radix `Tabs` uses the same 8px
gap. Cards pad 16px by default and 12px at `size="sm"`, as widgets do. Asset and pool panels
inherit these defaults rather than defining separate padding rules.

## Section navigation

Shared `SectionTabs` in `src/components/explorer/section-tabs.tsx` renders the
kit's segmented control: a 32px track with 26px triggers and 13px labels, the
selection as a raised thumb. The installed shadcn `TabsList` uses the same
track. The route links and Radix triggers share the same trigger styles.

Use controlled `Tabs` plus `SectionTabs` for in-page panels. Provide `value`,
`onValueChange`, a descriptive `label`, and section items. An item can carry a
count/status badge and can be grouped as `advanced` in the overflow menu.
`AccountSectionTabs` is a small compatibility wrapper for account labels.

For URL-based sections, provide an `href` on every item. These render actual Next
links inside a named navigation region, with `aria-current="page"`. Their URLs,
modified clicks and normal link behavior remain available. They do not claim
ARIA tab-panel relationships across routes.

The navigation measures its container, labels, badges and overflow control after
fonts load and on resize. All fitting sections remain visible; overflow moves into
“More.” The selected section stays visible even when selected from that menu.
In-page tab menus restore keyboard focus to the promoted trigger. Measurement
content is inert and hidden, and uses plain markup outside any Radix tab context.
On short phones the two-column Account snapshot uses a shorter row to leave
room for its section controls. Its card order and the shared tab controls stay
the same when the viewport changes.

Chart metric pickers keep their data-card layout. Date ranges, dataset filters,
chart display modes and XDR format choices remain ToggleGroup/Select controls;
they do not become navigation tabs. They look like them, though: a horizontal
single-choice `ToggleGroup` draws the same segmented track and raised thumb
(`src/components/ui/toggle-group.tsx` reuses `tabsTriggerClassName`), whatever
`variant` or `size` it is given, and keeps its radio semantics. A track longer
than its row scrolls sideways instead of wrapping, its right edge fading while
more segments lie beyond it. Multiple-choice groups keep the pill toggles,
because a segmented track reads as one choice. The widgets' `Segmented`
(`src/widgets/stellar/_controls.tsx`) and the shell's theme switch draw the same
track and thumb, so every one-of-a-few choice in the app looks like the tab row.

## List toolbar grammar

Every list (directory, record feed, history view or detail tab) uses one
layout, defined in `src/components/explorer/list-toolbar.tsx`:

```text
[summary the tabs don't change: KPI cards, price cards]
[tabs or section title ............ search · period/scope · filters · ⋯]   32px
[content the tabs switch: view summary, then the data card]
  ┌ card ─────────────────────────────────────────────────────────────┐
  │ StatusBar: counts · basis · coverage · chips ....... sort · cols │  28px
  │ rows                                                              │
  └───────────────────────────────────────────────────────────────────┘
```

- A tab row sits above everything its tabs switch and below everything they
  don't. Asset and contract KPIs stay above their tab rows; pool liquidity,
  market activity and rich-list supply follow theirs. Detail pages already
  follow this: identity and summary figures, then the section tab row.
- Search is always the inline `ListSearch` field, first in the tab row's
  `ListToolbar`. It is a `searchbox`; Escape clears it and "Clear search
  text" clears and refocuses (`/` and ⌘K stay with the global search). `TabSearch` is the URL-backed
  form of the same field. The input stays uncontrolled so a URL round trip
  cannot drop keystrokes. A search never sits inside a card.
- Collections are tabs: different sources or rankings of one entity, including
  its Watchlist subset, trade venues and metric categories. Filters over loaded
  records are `TabFilters` fields in the tab row; quick-filter chips with counts
  live in the card's `StatusBar`.
- `ViewMenu` ends every tab row: related links, Browse history, then Save this
  view. The save item reads "View saved" when the exact URL is already saved.
  An embedded list (an asset's Pools or Markets tab) uses the host tab row and
  does not repeat the menu.
- Cards hold data. A table card opens with a `StatusBar`; `RecordFeed` renders
  its `controls` and `actions` there. A page without tabs uses a section title
  on the left of its header row. Page actions never get a row of their own.
  List pages render an sr-only `PageTitle`; `PageHeading` is for visible
  detail titles.
- The column chooser uses the Columns icon; filters keep the sliders icon.
- On phones a `ListToolbar` that holds a search takes its own line and wraps,
  keeping the search at least 160px wide.

The [list toolbar browser tests](../tests/e2e/list-toolbar-consistency.spec.ts)
check list routes and a detail page on desktop and mobile for stranded
right-aligned rows, the 32px tab-row role, search placement outside cards and
page-wide horizontal overflow.

### Markets directory

`/markets` follows the list layout and adds an overview for the pairs tab.
`MarketHighlights` summarises the loaded pairs (24h XLM volume, trades, indexed
pairs, Orion CEX XLM/USD) and lists top gainers, top losers and most traded
pairs from `marketMovers`, which leaves out pairs without the measure rather
than ranking them as zero. The highlights use the responsive widget board.

The table ranks pairs by the active sort. Headers with a metric sort it and a
second click flips the direction; the status-bar menu offers the same choices
and both write `market_sort`/`market_order`. Quote chips (`market_quote`) match
full asset identity, so only Circle's USDC counts as USDC. The 24h range bar and
volume share bar are visual; exact values stay in their labels and in the
inspected row. 7-day lines use daily average prices from `/trade_aggregations`
for classic Stellar DEX pairs only, read when a row is on screen, two at a time,
per UTC day, and paused with Live updates and hidden tabs.

## Breadcrumbs

The second bar is the single breadcrumb location. `explorerBreadcrumbs` in
`src/lib/explorer-breadcrumbs.ts` defines collection, entity, nested detail,
analytics, history and search contexts. `ContextBreadcrumbs` renders them with
the installed shadcn Breadcrumb components. Parent links stay within the app;
query-selected analytics and record scopes remain visible.

The second bar stays on one row, including on mobile. Intermediate entity or
category crumbs can hide at narrow widths; long labels shrink and truncate,
with their full text retained in the title. Live controls and the ledger link
remain on the right. Page-level content must not repeat the breadcrumb.

## Verification

The original spacing and tab consolidation was recorded in the local
research checkout in `docs/VERIFICATION.md` and
`docs/screenshots/spacing-tabs-*`. Earlier layout checks are documented there
as separate runs. The browser tests linked above can be run from a clean
checkout.

## Control roles and dense data

The header uses one 32px control role: default Button, icon Button and the
readonly Badge `size="context"`. Network context belongs here, with Live/Pause
in the shared context bar. The switch expresses the user's update preference;
ledger connection exceptions have their own concise Offline/Reconnecting state.
Appearance is an exclusive Light/Dark/System choice, with keyboard focus returned
to the opening control when overlays close.

Default data controls remain 32px; compact controls are 28px. Text, addresses and
small data-inspection targets retain at least a 24px hit height. Use 14px data
labels and 12px supporting labels in standard tables; compact terminal tables
use 11px figures on approximately 28px rows. Keep numeric columns right-aligned
with tabular figures. Compact notation must preserve nonzero magnitudes; retain
exact decimal strings and rational prices in accessible inspection surfaces.

`MarketPanel`/`MarketPanelHeader` compose installed Cards for adjoining panels:
12px insets, a 56px minimum heading band and square internal joins. Comparable
heading bands align; a standalone narrow band can wrap to keep controls readable.
Charts have a meaningful minimum canvas height before growing into desktop
columns. Filters describe their actual scope; a local filter does not claim to
search a complete upstream universe.

Use one coherent detail surface for exact daily data, full market identities
and source context. Keep volume, prices, units and materially incomplete coverage
visible. Healthy operation needs no repeated success, fetched-count or end-of-list
narration. Pagination remains explicit where it serves history; compact live
previews link to history instead of mixing live insertion and older pages.

Visible text supplies the accessible name of a data control. Add a short purpose
with screen-reader text where needed; full identifiers belong in descriptions,
titles and copy/detail surfaces. Exact quantities remain available in the existing
focusable tooltips. A rounded quantity must not have a different, invisible label.
Exact book and trade values also have a persistent accessible description, so
dismissing a tooltip does not remove their precision or asset units.
Loading placeholders reserve the heading actions and meaningful first-viewport
structure of the populated detail page. They should keep the footer below that
viewport while a long record is loading.

Contract summaries require every contributing value to be known. Missing outcome
counts cannot imply successful execution, and missing fee components or refunds
remain unavailable. Known zero values and provisional observations keep their
distinct meanings. A failed historical chunk is reported by the affected panel.
Fee totals and inspected components use exact decimal strings; chart coordinates
may use numbers, but small nonzero ticks must remain visibly nonzero.

Shared origin streams run while at least one subscribed client is visible.
Hiding every client closes both feeds and the watchdog timer, retaining bounded
buffers and exact cursors for resume. A hidden client must not stop another
visible client's updates.

The existing automatic reader polls current market snapshots every ten seconds,
with fresh reads and shared rate/cache coordination. Global Pause and hidden-tab
suspension apply to those reads. A focused, scrolled or selected compact window
holds its rows until the user accepts the newest window; ordinary updates do not
replace the interface with skeletons. Pending-window actions occupy existing
heading bands so their arrival does not move an inspected row. Compact book and
market columns allow for grouping separators before choosing scientific notation.
Completed daily candles advance at the next UTC boundary (or on visibility/resume),
preserving a chosen chart viewport within the same range. They remain a separate
historical observation from the last trade and current bid/ask book.

Account secondary workspaces begin with their selected task. The activity/value
charts stay in Activity rather than preceding balances, offers or configuration.
Specialist analytics keep readable fee-band labels and a locally scrolling hourly
heatmap with a sticky weekday axis; small mean values use significant digits.


Overflowing table wrappers become named keyboard scroll regions; tables that fit
keep their ordinary tab order. Raw JSON regions are labelled and focusable.
Comparable summary figures share intrinsic label/value rows, so a wrapping label
does not displace one value from its neighbours. Sparse payment workspaces show
one useful empty or recovery state; older records remain an explicit action when
a returned page has no matching records. A network-only sidebar does not reserve
a second column. Symbol-only asset aliases use the established issuer search.

## Shared role classes

`src/lib/ui-classes.ts` holds one spelling per recurring role. Import it rather
than retyping class strings; it is not a client module, so server components can
use it too.

| Constant | Use |
| --- | --- |
| `ENTITY_TITLE` | Visible entity-detail `h1` via `PageHeading` (list pages keep an sr-only `h1` via `PageTitle`) |
| `METRIC_VALUE` / `METRIC_HEADLINE` / `METRIC_DENSE` | Standard KPI, one headline figure per card, dense snapshot strips |
| `METRIC_SKELETON` | KPI value placeholder while loading (never `—`) |
| `CHART_MINI` / `CHART_STANDARD` / `CHART_PRIMARY` / `CHART_CANDLES` | Chart canvases; their skeleton and empty state use the same class |

Page-level panels are `Card` (no hand-rolled `rounded-xl border bg-card`);
surfaces nested inside a card are `rounded-lg border`. Empty states use
`RecordEmpty`, read failures use `QueryError` (retry label "Try again"), record
pages load with `DetailSkeleton`, and other route loading uses `PageLoading`.
Internal links use `ArrowRight`; `ArrowUpRight` marks external destinations only.
