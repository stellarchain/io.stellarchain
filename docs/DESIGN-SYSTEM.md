# Design system

The explorer is built around **Panora**, a kit of animated React widgets on Ant
Design v6 (the UI8 "antuikit" kit). Every page is a board of widgets on the
kit's grid, followed by full-width sheets for tables and long records.
[Layout rules](LAYOUT-SYSTEM.md) cover the shell and the list-toolbar grammar.

## What is in the repository

| Path | What it is |
| --- | --- |
| `src/registry/antuikit/` | What the explorer keeps of the kit's UI registry: the theme and its generated variables, the stylesheet, a re-export of `cn` (defined with the kit's merge configuration in `src/lib/utils.ts`), and the provider that the token generator renders. The kit's antd components are not carried |
| `src/motion/` | The kit's widget shell: `Widget`, `WidgetHeader`, `AnimatedNumber`, `GlowEffect` |
| `src/widgets/AUTHORING.md` | The kit's guide to writing a widget. Read it before writing one |
| `src/widgets/stellar/` | The explorer's own widgets, one per file, fed by live network data |
| `src/widgets/stellar/_parts.tsx` | Shared pieces, one of each: `Spark`, `ChangePill` (a change, toned by the value it shows), `HalfGauge`, `Track` (a share bar), `StatusPill`, `OpenLink`, `Placeholder` (the `Skeleton` block), `Sheet`, and the `HERO`, `UNIT`, `META` type classes |
| `src/widgets/stellar/figure-tile.tsx` | `FigureTile`, the small widget that is one figure, and `reading`, which turns a value, its loading flag and an unavailable reason into its state |
| `src/components/panora/bento-fill.tsx` | Keeps boards free of empty cells (see The grid) |
| `src/widgets/stellar/_controls.tsx` | The tooltip and segmented control widgets use, without antd |
| `src/components/ui/` | The explorer's existing controls (dialogs, menus, tables, toolbars), restyled on the kit's tokens |

The kit's sample widgets are not in the repository: they carry sample data.
They remain the reference for patterns. The explorer shows chain data, with one
labelled exception: a **preview widget**, designed ahead of an Orion endpoint
(see [Preview widgets](#preview-widgets)).

### Deviations from the kit as shipped

- **Namespaced scales.** The kit's named spacing and text scales are `ak-`
  prefixed (`p-ak-sm`, `text-ak-base`) in `src/registry/antuikit/styles/antuikit.css` and in the
  kit's components. Unprefixed, Tailwind resolves `max-w-sm` and `w-xl` from the
  spacing scale and collapses them to a few pixels. `text-sm` and friends keep
  Tailwind's sizes; the kit's breakpoints are left out except `xs`.
- **One variable key.** The theme's CSS variables are keyed on the class
  `antuikit`, which `<html>` carries, so portalled layers read them too.
- **Static variables.** `src/registry/antuikit/styles/antuikit.tokens.generated.css` holds the theme's
  variables for both modes as static CSS, keyed on the `dark` class that an
  inline script sets before first paint. A server cannot know the visitor's
  theme, so without it a dark page would paint with light variables until
  hydration. After a theme change, regenerate it with
  `npx tsx scripts/build-antuikit-tokens.tsx`. Run `npm run check:tokens` to
  compare the generated CSS byte-for-byte without writing it.
- **Text tones.** Secondary and tertiary text are a step stronger than the
  kit's (72% and 55-60% instead of 65% and 45%) so small labels meet AA.
- **Type stack.** Apple's system stack first, then Geist; SF Mono, then Geist
  Mono.
- **No antd runtime.** The explorer keeps the kit's design (tokens, grid,
  widget shell, rolling digits) but does not mount antd in the browser. The
  theme's variables are the static CSS on `<html>`; the widget surface is a
  plain element instead of an antd Card; and the two kit controls widgets
  needed, a tooltip and a segmented control, are explorer-owned
  (`src/widgets/stellar/_controls.tsx`). Mounting antd's provider and Card cost
  about 140 KB of compressed JavaScript on every page for those few uses, and
  its `<App>` wrapper stopped production builds from streaming record pages
  (React error 419). The kit's antd components are therefore not in the
  repository, and an architecture test stops application code from importing
  antd. `antd` and its style engine are development dependencies: only the
  token generator (`npm run check:tokens`) runs them.
- **Charts load on demand.** Load chart-bearing workspaces or individual
  widgets through a dynamic import. Give an individually deferred widget
  a same-size `WidgetSlot` placeholder. Shell links use
  [`NavigationLink`](../src/components/explorer/navigation-link.tsx), which
  defers Next.js prefetching until pointer hover or keyboard focus. Explicit
  per-link settings still apply. Keep chart code out of routes that never
  render it, and keep helpers other modules need out of chart files.
- **Calm motion.** The kit's shell blurs and scales every widget in with a long
  stagger, lifts it on hover and suggests ambient loops. The explorer keeps
  none of that: see [Motion](#motion).

## The grid

`shelf-grid` is the container; `bento` is the grid inside it.

| Size | Cells | Use |
| --- | --- | --- |
| `small` | 1 x 1 | One figure and one small visual |
| `medium` | 2 x 1 | A figure with a row of detail, a short list, an action bar |
| `large` | 2 x 2 | A chart, a ring with a legend, a list of five to seven rows |
| `xlarge` | 4 x 2 | The page's lead chart |

Cells are 196px tall with a 16px gap and 16px of padding. Columns are counted
from the container: one below 320px (the narrowest phones), two below 832px,
four from 832px, six from 1256px. On a phone-width board (under 420px) a cell is
about 171px wide: `WidgetHeader` and `OpenLink` tighten there on their own, and
a widget recomposes its interior with `@max-[419px]:` rather than shrinking type
below 11px. Cell widths follow the board, so explorer widgets are written to
stretch sideways: flex layouts, `min-w-0`, truncation,
charts at full width. Content that does not fit is clipped; the cell never
grows.

`bento bento-compact` is the same grid with 124px rows, for a row of `small`
facts that have no visual of their own (a figure, a unit and a note; see
`FactWidget`). A widget with a chart, ring or strip belongs on the full grid.

`bento bento-charts` uses 136px rows for the account page's Activity and Value
charts. Each spans two rows for a 288px chart height that keeps a year's
calendar days square. Use this board for two-row charts.

`bento bento-account-snapshot` gives the two-column Account snapshot a bounded
height on short phones so the section controls can stay above the fixed bar.
Its cards keep their values and visuals.

**A board has no empty cells.** Which widgets a page renders depends on its
data, and the column count on the width, so a board is not composed by hand for
each case. `BentoFill` (mounted once by the shell) widens widgets until every
cell is covered: the tall widget beside a gap takes it first, otherwise the
narrowest widgets in the short row share it, earliest first. It never adds a
row and never narrows a widget; the rule itself is `fillSpans` in
`src/lib/bento-fill.ts`. Write widgets so that any size can be one or more
cells wider than declared, and do not pin a widget to a grid line.

A **sheet** is a widget surface that is not a cell: it spans the page and grows
with its content. Tables, record lists and long property lists are sheets, after
the board. `Card` renders one; `Sheet` in `_parts.tsx` adds the entrance.

## Writing a widget

Follow `src/widgets/AUTHORING.md`. In short:

- One hero figure, one visual, a small meta row. Open with `WidgetHeader`: an
  icon chip tinted with an iOS colour, a title, a subtitle, an optional `extra`.
- Every changing number is an `AnimatedNumber`. Rings, bars and lines enter
  once after `entranceDelay(index)`, without bounce. Pass `index` through.
- Colour: iOS system colours for data (`text-ios-green`, `bg-ios-red/15`),
  antd tokens for neutrals (`text-heading`, `text-secondary`, `text-tertiary`,
  `bg-fill-tertiary`, `border-split`). Hairlines are `border-t-[0.5px]`.
- Icons: `@fluentui/react-icons` only, across the explorer: `...20Filled` in
  the header chip, `...16Regular` inline. shadcn cannot install Fluent icons
  (`iconLibrary` in `components.json` accepts lucide, hugeicons, tabler,
  phosphor or remixicon, so it stays `lucide`): a newly installed primitive's
  icons are swapped for their Fluent glyphs on install, and lint rejects any
  `lucide-react` import. The spinner draws its own arc, because a labelled
  Fluent icon is given `role="img"` and a spinner is a `status`. Class names
  are merged by `cn` from `@/lib/utils`, which is the kit's merge.
- Inside widgets use `Tooltip` and `Segmented` from `_controls.tsx` and the
  explorer's controls in `src/components/ui/`; the kit's antd controls are not
  loaded.
- A widget that needs its own `@container` keeps `WidgetHeader` outside it.
  The header's compact form reads the board (under 420px), and any container
  around it would be taken for a phone-width board.

The explorer adds four rules:

1. **Real data only.** A widget reads the page's existing hooks and models. An
   unavailable figure shows a dash and says it is unavailable; a loading one
   shows a `Placeholder`. Never a sample, an inferred total or a zero.
   `FigureTile` does this for a one-figure widget: pass it
   `reading(value, loading, reason)`. Zero stays a value.
2. **Navigation is a link.** A widget that opens something has a real link:
   `OpenLink` in the header, or the figure itself. `pressable` is for paging
   through views, not for navigation.
3. **Purple is Soroban; other colours follow fixed scales or only identify.**
   Purple marks Soroban and nothing else: contracts, their calls and functions,
   Soroban resources, limits and fees. `text-contract` and the `contract` badge
   say so by name. `tests/colour-rule.test.ts` fails, naming this rule, when
   any other purple appears outside the files named for contracts or Soroban
   and its reviewed list of shared files. Outcomes are drawn one way: a failed
   transaction or operation is red; a success rate is green from 85%, orange
   from 65% and red below (`successTint` / `successTone` in `_parts.tsx`); a
   change is green when it rises, red when it falls and neutral when it reads
   zero (`ChangePill`, `MarketChange`). Blue is the focus ring (red on a
   destructive button) and the default for lines, areas, tracks and heat maps.
   No other hue is reserved: a header chip's tint identifies its widget unless
   it follows the value (a change, a slow close, an operation's state), and a
   series hue identifies its series. Give a new widget a chip hue its
   neighbours on the board do not use, unless it joins their family, and each
   series in one chart its own hue.
4. **AA text.** Small text is `text-secondary` or `text-tertiary`, never
   `text-quaternary`.

## Preview widgets

Some designs need a data source that is unavailable. They can ship as previews
while the provider and the explorer agree on the evidence.

- It is its own widget, in a file named `*-preview.tsx`, with `PreviewPill` in
  its header and "preview" in its accessible name. It never replaces a live
  element, and sample values never appear inside a live widget.
- Its values are literals in `src/lib/preview/<family>.ts` (`PREVIEW_*`).
- In the [preview catalogue](../src/lib/preview/README.md), record what the
  reader learns, the provider and fields needed, current coverage and what
  must be verified before enabling live data.
- A preview control (the Testnet and Futurenet entries of the network menu, the
  alert rule builder, the Read contract form) is visibly non-operational:
  disabled, marked `Preview`, and it sends and stores nothing.
- Use few of them: a page is still made of chain data. When a current source
  can answer part of the question, build that part live and state its limit
  (the payment flow draws a stated window of payments, a statement is capped
  and says so); the preview covers only the rest.

## Motion

Nothing moves unless the data changed or the reader acted, and then it moves
once. A page that keeps moving reads as flicker.

- **Entrance.** Surfaces fade and rise 8px over 240ms, staggered 25ms a cell
  up to eight cells, on the first page of a visit only. After that
  (`settleEntrances()` sets `data-settled` on `<html>`) a navigation swaps pages
  in place, with no fade up from the background. The entrance is CSS
  (`[data-entrance]` and `--rise-step`, set by `Widget`, `Sheet` and
  `BoardCell`), not a motion `initial`: inline start styles kept a
  server-rendered surface invisible until hydration, and differed between
  server and browser for a reader who prefers reduced motion. The route placeholder
  (`src/app/loading.tsx`) is a still frame of empty widget surfaces, shown only
  while a route's payload is on its way. No blur, no scale.
- **Pointer.** Moving the pointer moves nothing. No hover lift; hover changes a
  colour at most. `pressable` widgets press on tap, and stay focusable under
  reduced motion (the press then has no scale).
- **Loops.** None, except the live marker in the top bar and a spinner while
  something loads. No breathing dots, edge beams, sweeps or pulsing glows.
- **Live values.** Digits roll (450ms). A sliding-window line or bar chart is
  redrawn, not morphed: a morph moves every point to its neighbour's value and
  the whole chart shivers. A value derived from the clock is rounded to a step
  the eye can see before it becomes an animation target, and a countdown shows
  whole seconds.
- **Springs** are critically damped or over-damped. Nothing bounces.
- **Placeholders** are still blocks: `Placeholder` in a widget, which is the
  shadcn `Skeleton`, both drawn by the `skeleton` class.
  The class is not named `shimmer`: the shadcn stylesheet ships a text effect
  under that name which makes a block invisible.
- **Live status.** Use `useSteadyStatus` for a status label: the stream hands
  over between connections every few seconds, and a label must not flap.
- A prop that wraps a widget's content (`beam`) must not change over the
  widget's life: toggling it re-mounts everything inside.
- `prefers-reduced-motion` removes the entrances.
- **Markets directory.** The board shows figures and bars immediately, and the
  quote mix stays steady under the pointer. Sticky navigation uses opaque
  surfaces, and the ledger indicator updates in a fixed box. Only the trend
  cells read the day boundary from the network clock.
- The Markets and Liquidity Pools directories use circular corners on their
  boards and tables. Wide Chrome windows showed missing paint tiles with
  squircle clipping under GPU memory pressure.

## Page compositions

**Directory page** (assets, contracts, accounts, markets, pools, record lists)

1. A calm title: `PageTitle` with a serif accent and one sentence.
2. The board: widgets built from the page's own data. A lead `large` or
   `xlarge` chart, `small` figures with a visual each, a `medium` list of
   leaders or movers.
3. The tab row: `SectionTabs` with the `ListToolbar`.
4. A sheet with the `StatusBar` and the rows or table.

**History lists** (an account's Activity, Transactions and Payments; the
network's operations; a ledger's operations) open with `HistoryFilters`, the
quick filters a reader changes most, in view rather than in the filter popover:

- "All · By this account · By others", with the count each choice keeps (on an
  account's lists only). An operation is the account's when it is the source;
  a transaction when it is the source or paid the fee.
- "Hide spam", on by default (`spam=show` in the URL turns it off), with the
  number hidden beside it. That number opens the rules (`src/lib/spam.ts`) and
  how many each rule hid. With the switch off, every row shows and a
  likely-spam row is tagged "Spam" with its rule; its amount loses the
  colour of money moving but keeps full contrast. An account's own
  actions are never spam. When everything that matches is likely spam, the
  empty state says so and offers "Show spam".
- Both apply to loaded records, like the popover's filters; the footer says how
  many were hidden. A board computed from the list (the Payments tab's) counts
  only what is left.

Routes with an Overview section open there by default. Explicit section links
and existing search links keep their selected view.

**Expanded rows** (transactions, operations, effects, ledgers, claimable
balances, accounts, asset markets) all open the same `RowDetails`
(`src/components/explorer/row-details.tsx`):

- The row's header keeps the hover tint while it is open; the details sit on
  the list's own surface, with no card, border or background of their own.
- Facts first, on hairline rows (`Facts`, the property list the record pages
  use; two columns once the list itself is 56rem wide, so a preview in a
  half-width card stays one column). The identifier comes first, whole, with
  its copy control. Labels are sentence case; a raw source field goes through
  `fieldLabel` (`asset_type` reads "Asset type").
- The row already shows the record's name and age, so the details have no
  heading (`label` names the region for assistive technology) and give the
  exact time instead of the age. Operations inside one transaction show no age
  of their own.
- Then any list of the record's parts, such as a transaction's operations, in
  one bordered group, and last the link to the record: "Full transaction →".
- A failed record opens with the destructive alert "Execution failed".

**Text that repeats across pages** is written by one helper each:
`relativeTime` for ages ("45s", "5h", "40d", "3mo", "4y ago"), `utcDateTime`
for exact times, tooltips included ("18 Nov 2026, 14:30:47 UTC"), `counted`
for a count and its noun ("1 matching transaction"), and `operationTag` for an
operation row's type tag, short enough to fit its column; the full title is
the tag's tooltip.

**Record page** (transaction, ledger, operation, account, asset, contract, pool,
market)

1. Breadcrumbs, from the shell, then the record's identity: `EntityHero`, two
   lines at most and the same on every kind of record.
   - A 48px avatar: the identicon on a tile (accounts, contracts), the asset or
     pair icons, or the kind's icon on a tinted tile (`KindTile`: ledger,
     transaction, operation, effect).
   - Line one is the name and one mark that says who vouches for it
     (`entityName`). A filled blue tick (`VerifiedTick`) means the StellarChain
     Directory verified the label; a red warning (`WarningMark`) means the
     label is itself a warning, and replaces the tick; "· unverified" means the
     Directory has the label but no verification; a person icon means the
     reader's own label; a question mark means nobody has named it, so the
     identifier is the name. Each mark is a button that explains itself on
     hover, focus or tap. A Directory label wins over a personal one, which
     then shows as a chip, so a warning is never hidden. The tick sits beside
     the label it vouches for, never beside a code or ticker. State chips
     follow the name; those that do not fit are hidden whole.
   - Line two is the kind (left out when the title says it), the exact
     identifier (`HeroIdentifier`: whole from a 1000px header, shortened in the
     middle below) with a subtle copy control, then short facts joined with
     " · ", which truncate first. Sentences of explanation belong in a
     tooltip or the board, not here.
2. A warning, only when a signal applies (`RiskWarning`, rules in
   `src/lib/risk-signals.ts`). Red, "Security warning": the StellarChain
   Directory labels the record, its issuer or a participant as a warning.
   Orange, "Caution": a rule the record itself meets, such as an asset with a
   verified asset's code from another issuer, dust or an unverified claimable
   balance sent to another account, or a web address in a text memo. Each row
   names what it rests on; the footer gives the Directory snapshot and says a
   label is the Directory's description, not a finding. It is static, shows a
   memo's address as text, never a link, and renders nothing when no signal
   applies.
3. The board: the record as fact widgets. State, timing, cost, participants and
   resources each get a cell with a visual; the defining chart is `large` or
   `xlarge`. A failed transaction leads with the `large` "Why it failed"
   (`tx-failure.tsx`, model in `src/lib/transaction-failure.ts`), the four
   fact cells beside it on a wide board: the first failure in plain English
   with its exact code and what to change, the error a Soroban contract
   raised, and two recorded operation results in order, failures first, with
   the operations sheet holding the rest. It names an operation only when the
   results match the operation count, and the balance-changes cell is left out.
4. `SectionTabs` when the record has sections.
5. Sheets for evidence: operations, effects, balances, raw data.

**Analysis page** (analytics, metric detail, price history)

The chart is an `xlarge` widget. The reading of the selected period sits around
it as `small` widgets; controls sit in the chart's header; tables are sheets.


### Pages added with the feature pass

- **Network** (`/network`): a live board (fee market, suggested fee, capacity,
  cadence, fees and capacity by day, node software, network identity, who led
  the stream's ledgers), then a second board that holds the Soroban-settings
  preview alone: a large and a medium there left a cell empty at six columns.
- **Validators** (`/validators`): a live board led by the leader roll
  (`xlarge`), then the organisations table, then a labelled board of previews.
  The roll is drawn in its own measured pixels so marks stay crisp, shows as
  many of the newest ledgers as fit (all 200 from about 600px of track, some
  70 on a phone) and is a `slider`: arrow keys, Page Up and Down, Home, End
  and Escape move its cursor, and one fixed line under it reads the ledger out,
  so nothing pops up or shifts. Marks are blue (the series), the newest ledger
  yellow. A validator's dot is green when it led in the window, an orange ring
  when it led none over at least 150 ledgers, grey while the window is still
  short; none is red, because leading none is not failure. Three provenances
  appear on the page and each is worded where it is used: ledger headers
  (live), the reviewed configuration (organisations, fault tolerance), and
  samples (previews). The table's strips and the roll are each other's text
  and picture; the three mediums under the roll tile at four and six columns,
  and "Latest leaders" shows a second column of rows when it is stretched.
- **Directory** (`/directory`): five live widgets on the loaded snapshot, a
  table with kind tabs and URL filters, then a labelled board of identity
  previews. A label that is itself a warning ("Scam", "Phishing") is drawn with
  a warning mark in place of the verified tick everywhere a label appears
  (`directory-label.tsx`): what was verified is the warning, not the address.
- **Tools** (`/tools`): a server-rendered header, then one tool at a time
  chosen by `?tool=`. Inputs live after `#`, which is never sent to a server.
  [The Tools page](../src/components/explorer/tools-page.tsx) loads each tool
  on demand, including the XDR tool's Stellar SDK codecs.
- **Converter** (`/convert`): the conversion is a sheet (amount, From, swap,
  To; the result with both unit rates; each rate's source and time), then a
  board, then the quick conversion tables. The board holds the daily rate
  history, the order book fill (only when both units are Stellar assets) and
  the amount in other currencies. The history's span follows the board: beside
  the list alone it takes half of four columns and two thirds of six; with the
  fill it takes its own row at four columns and a third of six, so the board
  tiles at every width. The currency list shows two columns of rows when a
  board widens it.
- **Account Flow tab** (`?tab=flow`): the payment-flow picture is an `xlarge`
  widget that takes three or four rows on boards under 560px, sized from its
  row count; that is safe because every widget is full width there. The
  counterparts sheet under it is the picture's text equivalent.
- **Contract views**: Code, Interface, Read, Storage, Compare. The identity
  pair on the Overview sits after the history chart: two mediums there tile at
  four and six columns for every contract variant, one alone leaves a gap
  beside a large widget. Check a new widget's position against all three
  variants (WASM, WASM token, asset contract) before adding it.
- **Watchlist**: "Since you last looked" is a board widget plus a Changes tab.
- **Export.** A list's Export control downloads exactly the rows loaded and
  says so when the list is longer. CSV rules live in `src/lib/csv.ts`: exact
  decimal strings pass through untouched, and text that a spreadsheet would
  run as a formula gets a leading apostrophe, because memos and labels are
  written by strangers.
- **Header controls**: search, the network and display-currency menus, the
  Live pill and the theme switch are 32px tall on one tinted surface
  (`bg-fill-tertiary`); menu triggers use `HEADER_CONTROL` from
  `src/lib/ui-classes.ts`, never a filled or borderless button. The network
  trigger shows the active network name; its menu marks the current selection
  and opens each configured alternative at its own Explorer origin.

## Rules

- Keep behaviour, URL state, focus order, roles, accessible names and
  `data-slot` hooks when changing layout.
- Tab-row controls are 32px tall. Touch targets under 24px need 24px of clear
  space. No page-wide horizontal overflow at 320px.
- Blur only on sticky or portalled layers.
