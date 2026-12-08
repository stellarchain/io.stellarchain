"use client";

import { Fragment, type ReactNode, useCallback, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { PAGE_INTROS } from "@/lib/page-intros";
import {
  type ColumnDef,
  type VisibilityState,
  flexRender,
  getCoreRowModel,
  useReactTable,
} from "@tanstack/react-table";
import {
  ArrowClockwise16Regular,
  ArrowDown16Regular,
  ArrowRight16Regular,
  ChevronRight16Regular,
  Info16Regular,
} from "@fluentui/react-icons";
import { DataTableViewOptions } from "@/components/data-table10";
import {
  Card,
  CardContent,
  CardFooter,
  CardTitle,
} from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { Skeleton } from "@/components/ui/skeleton";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { useInfiniteExplorerRead } from "@/hooks/use-infinite-explorer-read";
import { cachedRead, useExplorerQuery } from "@/hooks/use-explorer-query";
import { useCexLatest } from "@/hooks/use-cex-prices";
import { useInvestigations } from "@/hooks/use-investigations";
import { useDirectory } from "@/hooks/use-directory";
import { directoryDescription } from "@/lib/directory";
import { DirectoryBadge, DirectoryMark } from "./directory-label";
import {
  formatRichBalance,
  formatRichShare,
  parseRichList,
  parseRichListLedgerTotal,
  parseRichListPage,
  richListModel,
  validateRichListContinuation,
  type RichListResponse,
} from "@/lib/rich-list";
import { number } from "@/lib/stellar-model";
import { cn } from "@/lib/utils";
import { Address } from "./address";
import { AccountTable } from "./record-tables";
import {
  CopyButton,
  EntityWatchButton,
  PersonalLabel,
} from "./entity-controls";
import { PageTitle } from "./discovery-ui";
import { InfiniteScroll } from "./infinite-scroll";
import {
  ListSearch,
  ListToolbar,
  StatusBar,
  SwitchField,
  TabFilters,
  ViewMenu,
} from "./list-toolbar";
import { RecordEmpty } from "./record-feed";
import { SectionTabs } from "./section-tabs";
import { RichlistBurnWidget } from "@/widgets/stellar/richlist-burn";
import { RichlistConcentrationWidget } from "@/widgets/stellar/richlist-concentration";
import { RichlistEntryWidget } from "@/widgets/stellar/richlist-entry";
import { RichlistFundedWidget } from "@/widgets/stellar/richlist-funded";
import { RichlistHolderWidget } from "@/widgets/stellar/richlist-holder";
import { RichlistShareWidget } from "@/widgets/stellar/richlist-share";
import { RichlistSupplyWidget } from "@/widgets/stellar/richlist-supply";
import { Track } from "@/widgets/stellar/_parts";
import { AccountLiveBusiestWidget } from "@/widgets/stellar/account-live-busiest";
import { AccountLiveLatestWidget } from "@/widgets/stellar/account-live-latest";
import { AccountLiveRepeatWidget } from "@/widgets/stellar/account-live-repeat";
import { AccountLiveSourcesWidget } from "@/widgets/stellar/account-live-sources";
import { AccountLiveOperationsWidget } from "@/widgets/stellar/account-live-operations";
import { groupActiveAccounts } from "@/lib/record-filters";
import { useLiveTransactions, useStellar } from "./stellar-provider";

type RichRow = ReturnType<typeof richListModel>["rows"][number];
const RANKING = "/accounts?sort=balance&order=desc&limit=200";
const readRanking = (path: string, fresh?: boolean) =>
  cachedRead(path, fresh, path === RANKING ? parseRichList : parseRichListPage);
const usd = (amount: bigint, price: number | null) =>
  price === null
    ? "—"
    : ((Number(amount) / 1e7) * price).toLocaleString("en-US", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      });
const displayDate = (value?: string | null) =>
  value && Number.isFinite(Date.parse(value))
    ? new Date(value).toLocaleString("en-GB", {
        day: "numeric",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
        timeZone: "UTC",
      }) + " UTC"
    : "Unavailable";

// Gold, silver and bronze for the podium, as on the board above the table.
const MEDAL = ["oklch(0.76 0.17 78)", "oklch(0.6 0.012 260)", "oklch(0.67 0.21 48)"];

const rankingScope = (value: string | null) =>
  value === "100" || value === "1000" ? value : "all";

export function RichListPage() {
  const params = useSearchParams(),
    router = useRouter();
  const update = (changes: Record<string, string | null>) => {
    const next = new URLSearchParams(params);
    for (const [key, value] of Object.entries(changes)) {
      if (value === null) next.delete(key);
      else next.set(key, value);
    }
    router.replace("/accounts" + (next.size ? "?" + next : ""), {
      scroll: false,
    });
  };
  const recent = params.get("view") === "recent";
  const query = params.get("q") ?? "",
    scope = rankingScope(params.get("scope")),
    labelled = params.get("labelled") === "1",
    watched = params.get("watched") === "1";
  // The tab row sits between the board and the sheet it switches.
  const tabs = (
    <SectionTabs
      label="Accounts view"
      value={recent ? "recent" : "rich"}
      items={[
        { value: "rich", label: "Rich list", href: "/accounts" },
        {
          value: "recent",
          label: "Recent activity",
          href: "/accounts?view=recent",
        },
      ]}
    >
      <ListToolbar>
        <ListSearch
          label={recent ? "Filter accounts" : "Filter loaded accounts"}
          placeholder={recent ? "Account address…" : "Address or label…"}
          value={query}
          onChange={(value) => update({ q: value.trim() ? value : null })}
        />
        {!recent && (
          <>
            <ToggleGroup
              type="single"
              variant="outline"
              value={scope}
              onValueChange={(v) =>
                v && update({ scope: v === "all" ? null : v })
              }
              aria-label="Ranking scope"
            >
              <ToggleGroupItem value="all">All ranked</ToggleGroupItem>
              <ToggleGroupItem value="100">Top 100</ToggleGroupItem>
              <ToggleGroupItem value="1000">Top 1,000</ToggleGroupItem>
            </ToggleGroup>
            <TabFilters
              noun="account ranking"
              title="Account ranking filters"
              active={Number(labelled) + Number(watched)}
              onReset={() => update({ labelled: null, watched: null })}
              note="Filters apply to loaded accounts."
            >
              <SwitchField
                id="rich-list-labelled"
                label="With public labels"
                checked={labelled}
                onChange={(on) => update({ labelled: on ? "1" : null })}
              />
              <SwitchField
                id="rich-list-watched"
                label="On my watchlist"
                checked={watched}
                onChange={(on) => update({ watched: on ? "1" : null })}
              />
            </TabFilters>
          </>
        )}
        <ViewMenu saveTitle={recent ? "Account activity" : "XLM rich list"} />
      </ListToolbar>
    </SectionTabs>
  );
  return (
    <div className="explorer-page">
      <PageTitle
        accent={recent ? "as it lands" : PAGE_INTROS.accounts.accent}
        description={
          recent
            ? "Accounts whose ledger entry changed most recently, newest first."
            : PAGE_INTROS.accounts.description
        }
      >
        {recent ? "Account activity" : PAGE_INTROS.accounts.title}
      </PageTitle>
      {recent ? (
        <>
          <AccountLiveBoard />
          {tabs}
          <AccountTable />
        </>
      ) : (
        <RankedAccounts update={update} tabs={tabs} />
      )}
    </div>
  );
}

/** The live window as a board: who is sending right now, from the newest transactions the page reads after each ledger. */
function AccountLiveBoard() {
  const { now, error } = useStellar();
  const { transactions, pending } = useLiveTransactions();
  // Most recently seen first, as the stream delivers them; then by how much each sent.
  const latest = useMemo(() => groupActiveAccounts(transactions), [transactions]);
  const sources = useMemo(() => [...latest].sort((a, b) => b.transactions - a.transactions || b.operations - a.operations), [latest]);
  const loading = pending && !error;
  // Still reading, failed, or a window that really holds nothing.
  const idle = loading ? "Reading the newest transactions…" : error ? "Live window unavailable" : "No transactions in the live window";
  return (
    <div className="shelf-grid" role="region" aria-label="Live account activity">
      <div className="bento">
        <AccountLiveSourcesWidget index={0} sources={sources} transactions={transactions.length} ledgers={new Set(transactions.map((tx) => tx.ledger)).size} loading={loading} idle={idle} />
        <AccountLiveOperationsWidget index={1} sources={sources} loading={loading} idle={idle} />
        <AccountLiveBusiestWidget index={2} sources={sources} loading={loading} idle={idle} />
        {/* Six columns have room for two more readings of the same window. */}
        <AccountLiveRepeatWidget index={3} sources={sources} loading={loading} idle={idle} className="hidden @min-[1256px]:block" />
        <AccountLiveLatestWidget index={4} latest={latest} now={now} loading={loading} idle={idle} className="hidden @min-[1256px]:block" />
      </div>
    </div>
  );
}

function RankedAccounts({
  update,
  tabs,
}: {
  update: (changes: Record<string, string | null>) => void;
  /** The page's tab row, placed between the board and the ranking. */
  tabs: ReactNode;
}) {
  const params = useSearchParams(),
    personal = useInvestigations(),
    directory = useDirectory();
  const [pagingSnapshot, setPagingSnapshot] = useState(false);
  const read = useInfiniteExplorerRead<RichListResponse>(RANKING, {
    read: readRanking,
    // Keep admitted pages together while the user inspects a ranking.
    live: pagingSnapshot ? false : undefined,
    validateNext: validateRichListContinuation,
    snapshotKey: JSON.stringify,
  });
  const board = read.data?.leaderboard;
  const sequence = board?.latest_ledger;
  const ledgerPath = sequence === undefined ? null : `/ledgers/${sequence}`;
  const readLedger = useCallback((fresh: boolean) =>
    cachedRead(ledgerPath!, fresh, value => ({
      sequence: sequence!,
      units: parseRichListLedgerTotal(value, sequence!),
    })), [ledgerPath, sequence]);
  const ledger = useExplorerQuery(ledgerPath, readLedger, { refreshInterval: 0 });
  const prices = useCexLatest();
  const quote = useMemo(() => prices.data ? { timestamp: prices.data.quote.usd.last_updated_at } : undefined, [prices.data]);
  const price = prices.data?.quote.usd.price ?? null;
  const model = useMemo(
    () => read.data && richListModel(read.data, ledger.data),
    [read.data, ledger.data],
  );
  const query = params.get("q") ?? "";
  const [expanded, setExpanded] = useState<string | null>(null);
  const scope = rankingScope(params.get("scope")),
    labelled = params.get("labelled") === "1",
    watched = params.get("watched") === "1";
  // Each filter combination starts from the first 50 rows.
  const filterKey = [query, scope, labelled, watched].join("|");
  const [display, setDisplay] = useState({ key: filterKey, count: 50 });
  const visible = display.key === filterKey ? display.count : 50;
  const cap = scope === "100" ? 100 : scope === "1000" ? 1000 : Infinity;
  const watchedIds = useMemo(
    () =>
      new Set(
        personal.entities
          .filter((entity) => entity.ref.kind === "account")
          .map((entity) => entity.ref.id),
      ),
    [personal.entities],
  );
  const filtered = useMemo(
    () =>
      (model?.rows ?? []).filter(
        (row) =>
          row.rank <= cap &&
          (!labelled || directory.index?.addresses.has(row.account_id)) &&
          (!watched || watchedIds.has(row.account_id)) &&
          [
            row.account_id,
            directory.index?.addresses.get(row.account_id)?.label,
            personal.labels["account:" + row.account_id],
          ].some((value) =>
            value?.toLowerCase().includes(query.trim().toLowerCase()),
          ),
      ),
    [
      model?.rows,
      cap,
      labelled,
      watched,
      watchedIds,
      personal.labels,
      directory.index,
      query,
    ],
  );
  const data = useMemo(() => filtered.slice(0, visible), [filtered, visible]);
  const visibility: VisibilityState = Object.fromEntries(
    ["value", "share", "cumulative", "updated"].map((id) => [
      id,
      params.has("columns")
        ? params.get("columns")!.split(",").includes(id)
        : id !== "updated",
    ]),
  );
  const topShare = model?.rows[0]?.share ?? null;
  const columns = useMemo<ColumnDef<RichRow>[]>(
    () => [
      {
        id: "rank",
        header: "#",
        enableHiding: false,
        cell: ({ row }) => (
          <Button
            size="sm"
            variant="ghost"
            className="px-0"
            aria-expanded={expanded === row.original.account_id}
            aria-controls={"account-preview-" + row.original.account_id}
            aria-label={
              (expanded === row.original.account_id ? "Close" : "Preview") +
              " account ranked " +
              row.original.rank
            }
            onClick={() =>
              setExpanded((v) =>
                v === row.original.account_id ? null : row.original.account_id,
              )
            }
          >
            <ChevronRight16Regular
              className={cn(
                expanded === row.original.account_id && "rotate-90",
              )}
            />
            {row.original.rank <= 3 ? (
              <span className="grid size-5 place-items-center rounded-full text-[11px] leading-none font-bold text-white tabular" style={{ background: MEDAL[row.original.rank - 1] }}>
                {row.original.rank}
              </span>
            ) : (
              <span className="min-w-5 text-right text-tertiary tabular">{number(row.original.rank)}</span>
            )}
          </Button>
        ),
      },
      {
        id: "account",
        header: () => (
          <>
            <span className="md:hidden">Account / XLM balance</span>
            <span className="hidden md:inline">Account</span>
          </>
        ),
        enableHiding: false,
        cell: ({ row }) => {
          // The user's own label first, else the StellarChain Directory's.
          const r = row.original,
            saved = personal.labels["account:" + r.account_id],
            listed = saved ? undefined : directory.index?.addresses.get(r.account_id),
            label = saved || listed?.label;
          return (
            <div className="flex min-w-0 items-center gap-2">
              <div className="flex min-w-0 flex-col gap-0.5">
                {label && (
                  <span
                    className="flex max-w-32 min-w-0 items-center gap-1 text-[13px] font-semibold text-heading sm:max-w-64"
                    title={listed ? directoryDescription(listed) : label + " · personal label"}
                  >
                    <span className="truncate">{label}</span>
                    {listed && <DirectoryMark entry={listed} />}
                  </span>
                )}
                <Address id={r.account_id} label={false} />
                <span className="whitespace-nowrap font-mono text-xs tabular-nums md:hidden">
                  {formatRichBalance(r.balanceUnits)} XLM
                </span>
                <span className="text-xs text-muted-foreground md:hidden">
                  {formatRichShare(r.share)} of supply
                </span>
              </div>
            </div>
          );
        },
      },
      {
        id: "balance",
        header: () => (
          <span className="inline-flex items-center gap-1">
            XLM balance{" "}
            <ArrowDown16Regular className="size-3" aria-label="Highest first" />
          </span>
        ),
        enableHiding: false,
        cell: ({ row }) => (
          <div
            className="flex flex-col items-end gap-0.5"
            title={formatRichBalance(row.original.balanceUnits) + " XLM"}
          >
            <span className="text-[13px] font-semibold text-heading tabular">
              {formatRichBalance(row.original.balanceUnits)}
              <span className="ml-1 text-[11px] font-medium text-tertiary">XLM</span>
            </span>
            <span className="text-xs text-muted-foreground sm:hidden">
              {formatRichShare(row.original.share)} of supply
            </span>
          </div>
        ),
      },
      {
        id: "value",
        header: "Value (USD)",
        meta: { label: "USD value" },
        cell: ({ row }) => (
          <span
            className="text-secondary tabular"
            title={
              quote
                ? "XLM × Orion CEX XLM/USD · " + displayDate(quote.timestamp)
                : "No current XLM/USD quote"
            }
          >
            {price === null ? "—" : "$" + usd(row.original.balanceUnits, price)}
          </span>
        ),
      },
      {
        id: "share",
        header: "Supply share",
        cell: ({ row }) => (
          <div className="ml-auto flex w-28 flex-col items-end gap-1.5">
            <span className="font-medium text-heading tabular">
              {formatRichShare(row.original.share)}
            </span>
            {row.original.share !== null && (
              // Drawn against the largest holder so small shares stay legible; the label carries the true share.
              <Track
                className="h-1.5 w-full"
                share={topShare ? row.original.share / topShare : null}
                tint={row.original.rank <= 3 ? MEDAL[row.original.rank - 1] : "var(--ios-blue)"}
                label={
                  "Share of total XLM supply: " +
                  formatRichShare(row.original.share)
                }
                valueText={formatRichShare(row.original.share)}
              />
            )}
          </div>
        ),
      },
      {
        id: "cumulative",
        header: "Cumulative",
        cell: ({ row }) => (
          <span
            className="text-secondary tabular"
            title={
              formatRichBalance(row.original.cumulativeUnits) +
              " XLM in accounts ranked 1–" +
              row.original.rank
            }
          >
            {formatRichShare(row.original.cumulativeShare)}
          </span>
        ),
      },
      {
        id: "updated",
        header: "Last change",
        cell: ({ row }) => (
          <span className="text-xs text-muted-foreground">
            {displayDate(row.original.last_modified_time)}
          </span>
        ),
      },
    ],
    [expanded, personal.labels, directory.index, price, quote, topShare],
  );
  // eslint-disable-next-line react-hooks/incompatible-library -- TanStack v8 adaptation of the supplied DataTable10 block; React Compiler is disabled.
  const table = useReactTable({
    autoResetPageIndex: false,
    data,
    columns,
    getCoreRowModel: getCoreRowModel(),
    getRowId: (r) => r.account_id,
    state: { columnVisibility: visibility },
    onColumnVisibilityChange: (value) => {
      const next = typeof value === "function" ? value(visibility) : value;
      update({
        columns: Object.keys(next)
          .filter((k) => next[k])
          .join(","),
      });
    },
  });
  const hiddenOnMobile = (id: string) =>
    ["balance", "value", "share", "cumulative", "updated"].includes(id)
      ? "hidden md:table-cell"
      : "";
  const refresh = () => {
    setPagingSnapshot(false);
    read.retry();
    ledger.retry();
    prices.retry();
  };
  const hasMore =
    !!model &&
    !read.error &&
    (visible < filtered.length ||
      (read.hasMore && model.rows.length < cap));
  const loadMore = () => {
    if (!read.loadError && visible < filtered.length) {
      setDisplay({ key: filterKey, count: visible + 50 });
      return;
    }
    setPagingSnapshot(true);
    return read.loadMore();
  };
  const rankingError = read.error;
  const funded = board?.funded_accounts;
  const partial = read.data?.coverage?.complete === false ||
    (read.data?.coverage?.complete == null && Boolean(board && funded != null && board.total_tracked < funded));
  const filtering = Boolean(query || labelled || watched);
  return (
    <>
      {/* The ranking as a board: supply and concentration, the podium, then the figures around it. */}
      <div className="shelf-grid" role="region" aria-label="XLM supply snapshot">
        <div className="bento">
          <RichlistSupplyWidget
            index={0}
            supplyUnits={model?.supplyUnits}
            loading={ledger.loading || read.loading}
            concentration={model?.concentration}
            price={price}
            priceStale={prices.quoteStale}
            burn={model?.burn && model.burnUnits != null ? { href: "/accounts/" + model.burn.account_id, units: model.burnUnits } : undefined}
          />
          {([1, 2, 3] as const).map((rank) => {
            const holder = model?.rows[rank - 1];
            return (
              <RichlistHolderWidget
                key={rank}
                index={rank}
                rank={rank}
                holder={holder}
                topUnits={model?.rows[0]?.balanceUnits}
                label={holder ? personal.labels["account:" + holder.account_id] || directory.index?.addresses.get(holder.account_id)?.label : undefined}
                loading={read.loading}
              />
            );
          })}
          <RichlistFundedWidget index={4} funded={board?.funded_accounts} tracked={board?.total_tracked} loading={read.loading} />
          <RichlistShareWidget index={5} top={10} share={model?.concentration(10) ?? null} cumulativeUnits={model?.rows[9]?.cumulativeUnits} tint="var(--ios-yellow)" loading={read.loading} />
          <RichlistShareWidget index={6} top={100} share={model?.concentration(100) ?? null} cumulativeUnits={model?.rows[99]?.cumulativeUnits} tint="var(--ios-blue)" loading={read.loading} />
          <RichlistEntryWidget index={7} rows={model?.rows ?? []} loading={read.loading} />
          <RichlistBurnWidget
            index={8}
            burnUnits={model?.burnUnits}
            supplyUnits={model?.supplyUnits}
            href={model?.burn ? "/accounts/" + model.burn.account_id : undefined}
            loading={read.loading || ledger.loading}
          />
          <RichlistConcentrationWidget index={9} />
        </div>
      </div>
      {tabs}
      {rankingError && (
        <Alert variant="destructive">
          <Info16Regular />
          <AlertTitle>
            {read.stale ? "Ranking update unavailable" : "Ranking unavailable"}
          </AlertTitle>
          <AlertDescription>
            {rankingError}
            <Button variant="outline" size="sm" onClick={refresh}>
              <ArrowClockwise16Regular data-icon="inline-start" />
              Try again
            </Button>
          </AlertDescription>
        </Alert>
      )}
      {!ledger.loading && !model?.supplyUnits && model && (
        <Alert>
          <Info16Regular />
          <AlertTitle>Supply shares unavailable</AlertTitle>
          <AlertDescription>
            Supply shares need the total and burn-account balance from the ranking ledger.
            <Button variant="outline" size="sm" onClick={ledger.error ? ledger.retry : refresh}>
              <ArrowClockwise16Regular data-icon="inline-start" />
              Try again
            </Button>
          </AlertDescription>
        </Alert>
      )}
      <Card
        size="sm"
        role="region"
        aria-label="Ranked accounts"
        data-slot="rich-list"
      >
        <CardTitle className="sr-only">Account ranking</CardTitle>
        <CardContent className="px-0">
          <StatusBar
            actions={
              <>
                <Tooltip>
                  <TooltipTrigger asChild>
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      disabled={read.refreshing || ledger.refreshing}
                      onClick={refresh}
                      aria-label="Refresh account ranking"
                    >
                      <ArrowClockwise16Regular
                        className={cn(
                          (read.refreshing || ledger.refreshing) && "animate-spin",
                        )}
                      />
                    </Button>
                  </TooltipTrigger>
                  <TooltipContent>Refresh account ranking</TooltipContent>
                </Tooltip>
                <div className="hidden md:block">
                  <DataTableViewOptions table={table} compact />
                </div>
              </>
            }
          >
            <span className="tabular-nums">
              {number(data.length)} shown · {number(model?.rows.length ?? 0)}{" "}
              loaded
              {board ? " of " + number(board.total_tracked) + " tracked" : ""}
              {board && partial && (
                <>
                  {" · "}<span>Partial ranking</span>
                </>
              )}
              {filtering ? " · filtered" : ""}
              {board && (
                <>
                  {" · ledger "}
                  <Link
                    className="hover:text-foreground"
                    href={"/ledgers/" + board.latest_ledger}
                  >
                    #{number(board.latest_ledger)}
                  </Link>
                </>
              )}
              {read.stale ? " · Last available ranking" : ""}
              {pagingSnapshot && !read.stale ? " · Snapshot held" : ""}
            </span>
            {/^[G][A-Z2-7]{55}$/.test(query) && (
              <Link
                className="text-primary underline-offset-4 hover:underline"
                href={"/accounts/" + query}
              >
                Open this account <ArrowRight16Regular className="inline size-3" />
              </Link>
            )}
          </StatusBar>
          <Table
            className="w-full"
            aria-label="Accounts ranked by native XLM balance"
          >
            <TableHeader>
              <TableRow>
                {table.getHeaderGroups()[0].headers.map((header) => (
                  <TableHead
                    key={header.id}
                    className={cn(
                      header.id === "rank"
                        ? "w-12 pl-3"
                        : header.id === "account"
                          ? "text-left"
                          : "text-right",
                      hiddenOnMobile(header.id),
                      header.id === "balance" && "pr-3 md:pr-2",
                    )}
                  >
                    {flexRender(
                      header.column.columnDef.header,
                      header.getContext(),
                    )}
                  </TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {read.loading && !model
                ? Array.from({ length: 8 }, (_, i) => (
                    <TableRow key={i}>
                      {table.getVisibleLeafColumns().map((c) => (
                        <TableCell
                          key={c.id}
                          className={cn("py-3", hiddenOnMobile(c.id))}
                        >
                          <Skeleton className="h-5 w-full" />
                        </TableCell>
                      ))}
                    </TableRow>
                  ))
                : table.getRowModel().rows.map((row) => (
                    <Fragment key={row.id}>
                      <TableRow
                        data-account-rank={row.original.rank}
                        data-state={
                          expanded === row.id ? "selected" : undefined
                        }
                      >
                        {row.getVisibleCells().map((cell) => (
                          <TableCell
                            key={cell.id}
                            className={cn(
                              "py-3",
                              cell.column.id === "rank"
                                ? "pl-3"
                                : cell.column.id === "account"
                                  ? "text-left"
                                  : "text-right",
                              hiddenOnMobile(cell.column.id),
                              cell.column.id === "balance" && "pr-3 md:pr-2",
                            )}
                          >
                            {flexRender(
                              cell.column.columnDef.cell,
                              cell.getContext(),
                            )}
                          </TableCell>
                        ))}
                      </TableRow>
                      {expanded === row.id && (
                        <TableRow id={"account-preview-" + row.id}>
                          <TableCell
                            colSpan={row.getVisibleCells().length}
                            className="whitespace-normal bg-muted/30 p-4"
                          >
                            <AccountPreview
                              row={row.original}
                              price={price}
                              quoteTime={quote?.timestamp}
                            />
                          </TableCell>
                        </TableRow>
                      )}
                    </Fragment>
                  ))}
            </TableBody>
          </Table>
          {!read.loading && !rankingError && !data.length && (
            <RecordEmpty
              filtered={filtering}
              title={
                filtering
                  ? "No matching loaded accounts"
                  : "No ranked accounts available"
              }
              description={
                filtering
                  ? "Try another address or label, or clear your filters."
                  : "The ranking has no accounts to display."
              }
              action={
                filtering && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() =>
                      update({ q: null, labelled: null, watched: null })
                    }
                  >
                    Clear filters
                  </Button>
                )
              }
            />
          )}
        </CardContent>
        <CardFooter className="flex-col items-stretch gap-2">
          <p className="text-xs text-muted-foreground">
            Ranked accounts include custodians and Foundation holdings.
          </p>
          {(quote || (!prices.loading && price === null)) && (
            <p className="text-xs text-muted-foreground">
              {quote
                ? `USD reference · Orion CEX XLM/USD · ${displayDate(quote.timestamp)}${prices.quoteStale ? " · stale reference" : ""}`
                : "USD estimates are unavailable. XLM balances remain visible."}
            </p>
          )}
          {!read.loading && (
            <InfiniteScroll
              key={read.continuationKey}
              count={data.length + (read.data?._embedded.records.length ?? 0)}
              hasMore={hasMore}
              loading={read.loadingMore || read.refreshing}
              error={read.loadError}
              onLoadMore={() => void loadMore()}
              label="accounts"
            />
          )}
        </CardFooter>
      </Card>
    </>
  );
}

function AccountPreview({
  row,
  price,
  quoteTime,
}: {
  row: RichRow;
  price: number | null;
  quoteTime?: string;
}) {
  const listed = useDirectory().index?.addresses.get(row.account_id);
  return (
    <div
      className="flex min-w-0 flex-col gap-4"
      role="region"
      aria-label={"Account ranked " + row.rank + " preview"}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 flex-1 items-center gap-3">
          <div className="min-w-0">
            <Address id={row.account_id} full label={false} />
            {listed && <DirectoryBadge entry={listed} className="mt-1" />}
          </div>
        </div>
        <div className="flex items-center gap-1">
          <CopyButton
            value={row.account_id}
            label="Copy account address"
            iconOnly
          />
          <PersonalLabel
            reference={{ kind: "account", id: row.account_id }}
            compact
          />
          <EntityWatchButton
            reference={{ kind: "account", id: row.account_id }}
            compact
          />
        </div>
      </div>
      <dl className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="col-span-2 sm:col-span-1">
          <dt className="text-xs text-muted-foreground">Exact XLM balance</dt>
          <dd className="mt-1 break-all font-mono tabular-nums">
            {formatRichBalance(row.balanceUnits)}
          </dd>
        </div>
        <div>
          <dt className="text-xs text-muted-foreground">
            Share of total supply
          </dt>
          <dd className="mt-1 font-mono tabular-nums">
            {formatRichShare(row.share)}
          </dd>
        </div>
        <div>
          <dt className="text-xs text-muted-foreground">
            Estimated value · USD
          </dt>
          <dd
            className="mt-1 font-mono tabular-nums"
            title={
              quoteTime
                ? "Orion CEX XLM/USD · " + displayDate(quoteTime)
                : "No current quote"
            }
          >
            {usd(row.balanceUnits, price)}
          </dd>
        </div>
        <div className="col-span-2 sm:col-span-1">
          <dt className="text-xs text-muted-foreground">
            Account last changed
          </dt>
          <dd className="mt-1 text-xs">
            {displayDate(row.last_modified_time)}
          </dd>
        </div>
      </dl>
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" variant="outline" asChild>
          <Link href={"/accounts/" + row.account_id}>
            Open account <ArrowRight16Regular data-icon="inline-end" />
          </Link>
        </Button>
        <Button size="sm" variant="outline" asChild>
          <Link href={"/accounts/" + row.account_id + "?tab=transactions"}>
            Transactions <ArrowRight16Regular data-icon="inline-end" />
          </Link>
        </Button>
      </div>
    </div>
  );
}
