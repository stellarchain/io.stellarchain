"use client";

import { utcDateTime } from "@/lib/stellar-model";
import { useMemo, useState } from "react";
import { useCexLatest } from "@/hooks/use-cex-prices";
import { Columns3 } from "lucide-react";
import { useInfiniteExplorerRead } from "@/hooks/use-infinite-explorer-read";
import {
  cachedRead,
  useExplorerQuery,
  useExplorerRead,
} from "@/hooks/use-explorer-query";
import {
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
import { InfiniteScroll } from "./infinite-scroll";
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

async function loadNotablePools() {
  const results = await Promise.allSettled(
    NOTABLE_POOLS.map((id) => cachedRead<Pool>(`/liquidity_pools/${id}`)),
  );
  const records = verifiedPools(results, NOTABLE_POOLS);
  if (!records.length)
    throw new Error(
      "The pool directory could not be loaded. Please try again.",
    );
  return records;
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
  const view = asset || params.get("pool_view") === "all" ? "all" : "notable";
  const setQuery = (value: string) => change({ pool_q: value || null });
  const setSort = (value: PoolSort) =>
    change({ pool_sort: value === "liquidity-desc" ? null : value });
  const setView = (value: string) =>
    change({ pool_view: value === "all" ? "all" : null, pool_q: null });
  const notable = useExplorerQuery(
    view === "notable" ? "notable-pools" : null,
    loadNotablePools,
  );
  const all = useInfiniteExplorerRead<Collection<Pool>>(
    view === "all"
      ? `/liquidity_pools?limit=100&order=desc${asset ? `&reserves=${encodeURIComponent(asset)}` : ""}`
      : null,
  );
  const prices = useExplorerRead<Collection<PriceDay>>(
    `/statistics/markets/vwap?limit=${asset ? 31 : 1}&order=desc`,
  );
  const quote = useMemo(
    () => poolQuote(prices.data?._embedded.records ?? []),
    [prices.data],
  );
  const source = useMemo(
    () =>
      view === "notable"
        ? (notable.data ?? [])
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
  const missingSelected =
    view === "notable" && !!notable.data && rows.length < NOTABLE_POOLS.length;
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
          <PageTitle accent="by depth" description="Classic constant-product pools on Stellar. The board reads the pools in view; estimates use dated DEX rates and Orion's XLM/USD.">
            Liquidity pools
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
      <QueryError error={active.error} retry={active.retry} />
      <QueryError error={cex.error} retry={cex.retry} />
      <QueryError
        error={prices.error ? "Reference prices: " + prices.error : undefined}
        retry={prices.retry}
      />
      {missingSelected && (
        <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          <span>
            {rows.length} of {NOTABLE_POOLS.length} selected pool records
            loaded. Some records are unavailable.
          </span>
          <Button variant="link" size="sm" onClick={notable.retry}>
            Try again
          </Button>
        </div>
      )}
      <Card size="sm" className="min-w-0 gap-0 py-0">
        <CardTitle className="sr-only">Explore pools</CardTitle>
        <CardContent
          id="pool-directory-results"
          role={asset ? undefined : "tabpanel"}
          aria-label="Pool directory"
          className="px-0"
        >
          <StatusBar
            actions={
              <>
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
                      <Columns3 />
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
                        : "Loaded in ledger order; sorting applies to loaded pools"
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
          <InfiniteScroll hasMore={all.hasMore} loading={all.loadingMore} error={all.loadError} onLoadMore={all.loadMore} count={rows.length} label="pools" />
        </CardFooter>}
      </Card>
      <p className="max-w-4xl text-xs leading-relaxed text-tertiary">
        Liquidity estimates use issuer-specific DEX rates into XLM and Orion CEX XLM/USD. Missing prices are excluded. Reserve
        ratios exclude fees and price impact.
        {cex.data && " CEX observed " + utcDateTime(cex.data.quote.usd.last_updated_at) + (cex.quoteStale ? " · stale reference." : ".")}
      </p>
    </div>
  );
}
