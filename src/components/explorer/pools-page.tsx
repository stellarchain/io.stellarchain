"use client";

import { utcDateTime } from "@/lib/stellar-model";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { readFailure } from "@/lib/orion-error";
import { useCexLatest } from "@/hooks/use-cex-prices";
import { LayoutColumnThree16Regular } from "@fluentui/react-icons";
import { useInfiniteExplorerRead } from "@/hooks/use-infinite-explorer-read";
import {
  cachedRead,
  useExplorerQuery,
  useExplorerRead,
} from "@/hooks/use-explorer-query";
import {
  DAILY_PRICES_PATH,
  NOTABLE_POOLS,
  assetCode,
  type Pool,
  type Collection,
  type PriceDay,
} from "@/lib/explorer-discovery";
import {
  poolDirectoryRows,
  poolQuote,
  poolSummary,
  visiblePools,
  verifiedPools,
  type PoolSort,
} from "@/lib/pool-directory";
import { parsePoolDirectoryPage, poolDirectoryPath, type PoolDirectoryPage } from "@/lib/pool-directory-read";
import { PAGE_INTROS } from "@/lib/page-intros";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardTitle,
  CardContent,
  CardFooter,
} from "@/components/ui/card";
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuLabel,
  DropdownMenuCheckboxItem,
} from "@/components/ui/dropdown-menu";
import { Tabs } from "@/components/ui/tabs";
import { useAccountQuery } from "./account-query";
import { PageTitle, QueryError } from "./discovery-ui";
import { RecordContinuation } from "./infinite-scroll";
import {
  ListSearch,
  ListToolbar,
  SortSelect,
  StatusBar,
  ViewMenu,
} from "./list-toolbar";
import { SectionTabs } from "./section-tabs";
import { PoolRecords, type PoolColumns } from "./pool-directory-ui";
import { PoolLeadersWidget } from "@/widgets/stellar/pool-leaders";
import { PoolLiquidityWidget } from "@/widgets/stellar/pool-liquidity";
import { PoolMedianWidget } from "@/widgets/stellar/pool-median";
import { PoolPricedWidget } from "@/widgets/stellar/pool-priced";
import { PoolTrustlinesWidget } from "@/widgets/stellar/pool-trustlines";
import { PoolXlmReferenceWidget } from "@/widgets/stellar/pool-xlm-reference";

const sortOptions = [
  ["liquidity-desc", "Most liquidity"],
  ["liquidity-asc", "Least liquidity"],
  ["trustlines-desc", "Most trustlines"],
  ["trustlines-asc", "Fewest trustlines"],
  ["pair", "Pair A–Z"],
] as const satisfies readonly (readonly [PoolSort, string])[];
const isPoolSort = (value: string | null): value is PoolSort =>
  sortOptions.some(([option]) => option === value);

const readPoolDirectory = (path: string, fresh = false) => cachedRead(path, fresh, value => parsePoolDirectoryPage(value, path));

/** A paged window can refresh when its admitted IDs and continuation are unchanged. */
function samePoolWindow(before: PoolDirectoryPage, incoming: PoolDirectoryPage) {
  const earlier = before._embedded.records;
  const rows = incoming._embedded.records;
  return rows.length === earlier.length && before._links?.next?.href === incoming._links?.next?.href &&
    rows.every((row, index) => row.id === earlier[index].id);
}

async function loadNotablePools(fresh: boolean, previous: readonly Pool[]) {
  const results = await Promise.all(NOTABLE_POOLS.map(async (id) => {
    try {
      const value = await cachedRead<Pool>(`/liquidity_pools/${id}`, fresh);
      return { status: "fulfilled", value } as const;
    } catch (reason) {
      const { status } = readFailure(reason);
      // A shared cooldown stops the entire refresh even if other pool reads succeed.
      if (status === 429) throw reason;
      return { status: "rejected", reason, absent: status === 404 } as const;
    }
  }));
  const records = verifiedPools(results, NOTABLE_POOLS);
  const absent = results.flatMap((result, index) =>
    result.status === "rejected" && result.absent ? [NOTABLE_POOLS[index]] : [],
  );
  const complete = records.length + absent.length === NOTABLE_POOLS.length;
  if (!complete && !records.length && (!absent.length || !previous.length)) {
    throw new Error(previous.length
      ? "Selected pools could not be refreshed. Showing the last loaded pools."
      : "The pool directory could not be loaded. Please try again.");
  }

  const observed = new Set([...records.map(pool => pool.id), ...absent]);
  const held = previous.filter(pool => !observed.has(pool.id));
  return { records: [...records, ...held], held: held.length };
}

function useNotablePools(enabled: boolean) {
  const previous = useRef<readonly Pool[]>([]);
  const load = useCallback((fresh: boolean) => loadNotablePools(fresh, previous.current), []);
  const query = useExplorerQuery(enabled ? "notable-pools" : null, load);
  const data = query.data;
  useEffect(() => {
    if (data) previous.current = data.records;
  }, [data]);
  return query;
}

/**
 * Pool directory, also embedded in an asset's Pools tab. View, search and
 * sort live in `pool_*` URL parameters so they survive reloads and saved
 * views without colliding with the host page's own parameters.
 */
export function PoolDirectory({ asset }: { asset?: string }) {
  const cex = useCexLatest();
  const usd = cex.data?.quote.usd;
  const xlmUsd = usd?.price ?? null;
  const { params, change } = useAccountQuery();
  const query = params.get("pool_q") ?? "";
  const requestedSort = params.get("pool_sort");
  const sort: PoolSort = isPoolSort(requestedSort)
    ? requestedSort
    : "liquidity-desc";
  const [columns, setColumns] = useState<PoolColumns>({
    reserves: true,
    ratio: true,
    trustlines: true,
  });
  const directoryResults = useRef<HTMLDivElement>(null);
  const view = asset || params.get("pool_view") === "all" ? "all" : "notable";
  const setQuery = (value: string) => change({ pool_q: value || null });
  const setSort = (value: PoolSort) =>
    change({ pool_sort: value === "liquidity-desc" ? null : value });
  const setView = (value: string) =>
    change({ pool_view: value === "all" ? "all" : null, pool_q: null });
  const notable = useNotablePools(view === "notable");
  const all = useInfiniteExplorerRead(
    view === "all" ? poolDirectoryPath(100, asset) : null,
    { read: readPoolDirectory, sameLiveWindow: samePoolWindow, holdLoadedWindow: true },
  );
  const prices = useExplorerRead<Collection<PriceDay>>(
    // An asset's pools are reached from its page, which has read the daily prices already.
    asset ? DAILY_PRICES_PATH : "/statistics/markets/vwap?limit=1&order=desc",
  );
  const quote = useMemo(
    () => poolQuote(prices.data?._embedded.records ?? []),
    [prices.data],
  );
  const source = useMemo(
    () =>
      view === "notable"
        ? (notable.data?.records ?? [])
        : (all.data?._embedded.records ?? []),
    [view, notable.data, all.data],
  );
  const rows = useMemo(() => poolDirectoryRows(source, quote, xlmUsd), [source, quote, xlmUsd]);
  const summary = useMemo(() => poolSummary(rows), [rows]);
  const filtered = useMemo(
    () => visiblePools(rows, query, sort),
    [rows, query, sort],
  );
  const active = view === "notable" ? notable : all;
  const held = notable.data?.held ?? 0;
  const missingSelected = !!notable.data && rows.length < NOTABLE_POOLS.length;
  const staleSelection = view === "notable" && notable.stale;
  const scope =
    view === "notable"
      ? "Selected XLM pairs"
      : asset
        ? `${assetCode(asset)} pools loaded`
        : "Loaded directory";
  const loading = active.loading;
  const unavailable = !!active.error && !active.data;
  const boardLoading = loading || prices.loading || cex.loading;
  const trustlines = useMemo(
    () => rows.flatMap((row) => (row.trustlines === null ? [] : [Number(row.trustlines)])).sort((a, b) => b - a),
    [rows],
  );

  return (
    <div className={asset ? "explorer-page" : "explorer-page pool-directory"}>
      {/* Embedded in an asset page, the asset's tab row carries the search.
          Here the board opens the page and reads the pools in view; the tab
          row sits above the sheet it switches. */}
      {!asset && (
        <>
          <PageTitle accent={PAGE_INTROS.pools.accent} description={PAGE_INTROS.pools.description}>
            {PAGE_INTROS.pools.title}
          </PageTitle>
          {!unavailable && (
            <div role="region" aria-label="Liquidity in this view" className="shelf-grid">
              <div className="bento">
                <PoolLiquidityWidget index={0} rows={rows} quote={quote} loading={boardLoading} scope={scope} />
                <PoolLeadersWidget index={1} rows={rows} total={summary.liquidity} loading={boardLoading} />
                <PoolTrustlinesWidget
                  index={2}
                  value={summary.trustlines === null ? null : Number(summary.trustlines)}
                  note={loading ? "Reading pools…" : `Across ${rows.length} ${rows.length === 1 ? "pool" : "pools"} · not unique accounts`}
                  series={trustlines}
                  loading={loading}
                />
                <PoolPricedWidget index={3} priced={summary.priced} total={rows.length} loading={boardLoading} />
                <PoolMedianWidget index={4} rows={rows} loading={boardLoading} />
                <PoolXlmReferenceWidget index={5} usd={usd} loading={cex.loading} quoteStale={cex.quoteStale} />
              </div>
            </div>
          )}
          <Tabs value={view} onValueChange={setView}>
            <SectionTabs
              label="Pool collections"
              value={view}
              onValueChange={setView}
              items={[
                {
                  value: "notable",
                  label: "Major pairs",
                  controls: "pool-directory-results",
                },
                {
                  value: "all",
                  label: "All pools",
                  controls: "pool-directory-results",
                },
              ]}
            >
              <ListToolbar>
                <ListSearch
                  label="Filter pools"
                  placeholder="Asset code, issuer or pool ID…"
                  value={query}
                  onChange={setQuery}
                />
                <ViewMenu saveTitle="Liquidity pools" />
              </ListToolbar>
            </SectionTabs>
          </Tabs>
        </>
      )}
      <QueryError
        error={staleSelection ? undefined : active.error}
        retry={view === "all" ? () => {
          all.retry();
          directoryResults.current?.focus({ preventScroll: true });
        } : active.retry}
      />
      <QueryError error={cex.error} retry={cex.retry} />
      <QueryError
        error={prices.error ? "Reference prices: " + prices.error : undefined}
        retry={prices.retry}
      />
      <Card size="sm" className="min-w-0 gap-0 py-0">
        <CardTitle className="sr-only">Explore pools</CardTitle>
        <CardContent
          ref={directoryResults}
          id="pool-directory-results"
          role={asset ? undefined : "tabpanel"}
          aria-label="Pool directory"
          tabIndex={view === "all" ? -1 : undefined}
          className="px-0 outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
        >
          <StatusBar
            actions={
              <>
                {view === "all" && all.hasLatest && (
                  <Button variant="ghost" size="sm" aria-label="Latest pools" onClick={() => {
                    all.showLatest();
                    directoryResults.current?.focus({ preventScroll: true });
                  }}>
                    Latest
                  </Button>
                )}
                <SortSelect
                  label="Sort pools"
                  value={sort}
                  onChange={(value) => setSort(value as PoolSort)}
                  options={sortOptions}
                />
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      aria-label="Choose table columns"
                    >
                      <LayoutColumnThree16Regular />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    <DropdownMenuGroup>
                      <DropdownMenuLabel>Toggle columns</DropdownMenuLabel>
                      {(
                        [
                          ["reserves", "Pool reserves"],
                          ["ratio", "Reserve ratio"],
                          ["trustlines", "Share trustlines"],
                        ] as const
                      ).map(([key, label]) => (
                        <DropdownMenuCheckboxItem
                          key={key}
                          checked={columns[key]}
                          onCheckedChange={(checked) =>
                            setColumns((previous) => ({
                              ...previous,
                              [key]: !!checked,
                            }))
                          }
                        >
                          {label}
                        </DropdownMenuCheckboxItem>
                      ))}
                    </DropdownMenuGroup>
                  </DropdownMenuContent>
                </DropdownMenu>
              </>
            }
          >
            <span className="tabular-nums">
              {loading
                ? "Loading pools…"
                : unavailable
                  ? "Pools unavailable"
                  : `${filtered.length.toLocaleString("en-US")}${query ? " of " + rows.length.toLocaleString("en-US") : ""} ${rows.length === 1 ? "pool" : "pools"} · ${
                      view === "notable"
                        ? "Selected XLM pairs"
                        : "Loaded by pool ID; sorting applies to loaded pools"
                    }`}
            </span>
          </StatusBar>
          {!unavailable && (
            <PoolRecords
              rows={filtered}
              total={summary.liquidity}
              loading={loading}
              query={query}
              onClear={() => setQuery("")}
              sort={sort}
              onSort={setSort}
              columns={columns}
            />
          )}
        </CardContent>
        {view === "all" && !unavailable && (all.hasMore || all.loadingMore || all.loadError) && <CardFooter>
          <RecordContinuation read={all} count={rows.length} label="pools" />
        </CardFooter>}
      </Card>
      {staleSelection && <QueryError error={notable.error} retry={notable.retry} />}
      {view === "notable" && !notable.error && (missingSelected || held > 0) && (
        <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          <span>
            {held > 0 && `${held} of ${NOTABLE_POOLS.length} selected pool records could not be refreshed. Showing their last loaded values.`}
            {held > 0 && missingSelected && " "}
            {missingSelected && `${rows.length} of ${NOTABLE_POOLS.length} selected pool records loaded. Some records are unavailable.`}
          </span>
          <Button variant="link" size="sm" onClick={notable.retry}>
            Try again
          </Button>
        </div>
      )}
      <p className="max-w-4xl text-xs leading-relaxed text-tertiary">
        Liquidity estimates use issuer-specific DEX rates into XLM and Orion CEX XLM/USD. Missing prices are excluded. Reserve
        ratios exclude fees and price impact.
        {cex.data && " CEX observed " + utcDateTime(cex.data.quote.usd.last_updated_at) + (cex.quoteStale ? " · stale reference." : ".")}
      </p>
    </div>
  );
}
