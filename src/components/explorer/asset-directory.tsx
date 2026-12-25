"use client";
import { SectionTabs } from "./section-tabs";
import { startTransition, useCallback, useEffect, useMemo, useState } from "react";
import { Card, CardTitle, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent } from "@/components/ui/tabs";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Button } from "@/components/ui/button";
import {
  cachedRead,
  useExplorerQuery,
  useExplorerRead,
} from "@/hooks/use-explorer-query";
import { useAssetWatchlist } from "@/hooks/use-investigations";
import { useHistoryLoader } from "@/hooks/use-history-scope";
import { useInfiniteExplorerRead } from "@/hooks/use-infinite-explorer-read";
import { useIssuedAssetCollection } from "@/hooks/use-issued-asset-collection";
import {
  DAILY_PRICES_PATH,
  chainAssetKey,
  type Collection,
  type PriceDay,
} from "@/lib/explorer-discovery";
import { IS_MAINNET } from "@/lib/orion-origin.mjs";
import { assetDirectoryPath, type AssetDirectorySort } from "@/lib/issued-asset-collection-read";
import type { HistoryReadControl } from "@/lib/history-control";
import { assetRecordLogo } from "@/lib/asset-icons";
import { OrionHttpError } from "@/lib/orion-error";
import { PAGE_INTROS } from "@/lib/page-intros";
import {
  issuedAssetLookupPath,
  parseIssuedAssetId,
  parseIssuedAssetLookup,
} from "@/lib/stellar-model";
import {
  AssetDirectoryBoard,
  type AssetSnapshot,
} from "./asset-market-overview";
import { AssetMarketTable } from "./asset-market-table";
import { directoryRows, nativeMarketRow } from "./asset-market-model";
import { QueryError, InfoLabel, PageTitle } from "./discovery-ui";
import { ListSearch, ListToolbar, SortSelect, ViewMenu } from "./list-toolbar";
import { useAccountQuery } from "./account-query";
import {
  assetDirectoryView,
  ESTABLISHED_PATH,
  isEstablishedRankingContinuation,
  loadEstablishedAssets,
  rankingSnapshotKey,
  validateRankingContinuation,
  type EstablishedCatalog,
  type MarketAsset,
} from "@/lib/asset-ranking";
import { AssetRankingDetails } from "./asset-identity-dialog";

const views = IS_MAINNET ? ["established", "all", "watchlist"] as const : ["all", "watchlist"] as const;
const ASSET_SORTS = [
  ["trusted_accounts:desc", "Most trustlines"],
  ["trusted_accounts:asc", "Fewest trustlines"],
  ["liquidity_pools:desc", "Most pools"],
  ["liquidity_pools:asc", "Fewest pools"],
] as const;
const readEstablished = (path: string, fresh = false) => {
  const bypassCache = fresh && isEstablishedRankingContinuation(new URL(path, "https://orion.invalid"));
  return loadEstablishedAssets(
    path,
    request => cachedRead(request, bypassCache),
    (request, decode) => cachedRead(request, false, decode),
  );
};
export function AssetDirectory() {
  const { params, change } = useAccountQuery();
  const period = params.get("period") === "30" ? 30 : 7;
  const sort: AssetDirectorySort =
    params.get("sort") === "liquidity_pools"
      ? "liquidity_pools"
      : "trusted_accounts";
  const order = params.get("order") === "asc" ? "asc" : "desc";
  const search = params.get("q") ?? "";
  const [query, setQuery] = useState(search.trim());
  useEffect(() => {
    const timer = setTimeout(() => setQuery(search.trim()), 300);
    return () => clearTimeout(timer);
  }, [search]);
  const view = assetDirectoryView(params, query);
  const selectView = (value: string) => {
    const requestedQuery = new URLSearchParams(window.location.search).get("q")?.trim() ?? "";
    startTransition(() => {
      setQuery(requestedQuery);
      change({ view: value });
    });
  };
  const watch = useAssetWatchlist(),
    assetWatchIds = watch.ids.filter(id => id === "XLM" || parseIssuedAssetId(id)),
    watchNative = assetWatchIds.includes("XLM"),
    watchKey = assetWatchIds.filter((id) => id !== "XLM").join("|");
  let path: string | null = null,
    validation: string | undefined;
  if (view === "all") {
    try {
      path = assetDirectoryPath(query, sort, order);
    } catch (error) {
      validation =
        error instanceof Error ? error.message : "Search is unavailable.";
    }
  }
  const ranked = useIssuedAssetCollection(path);
  const established = useInfiniteExplorerRead<EstablishedCatalog>(
    view === "established"
      ? ESTABLISHED_PATH + (query ? "&search=" + encodeURIComponent(query) : "")
      : null,
    { read: readEstablished, snapshotKey: rankingSnapshotKey, validateNext: validateRankingContinuation },
  );
  const watchedKey = view === "watchlist" ? "asset-directory-watch:" + watchKey : null;
  const readWatched = useCallback(
    async ({ beforePage, signal }: HistoryReadControl, fresh: boolean) => {
      const ids = watchKey ? watchKey.split("|") : [];
      const rows: MarketAsset[] = [];
      let missing = 0;
      for (let i = 0; i < ids.length; i += 4) {
        await beforePage?.();
        signal?.throwIfAborted();
        const results = await Promise.all(
          ids.slice(i, i + 4).map(async (id) => {
            const path = issuedAssetLookupPath(id);
            if (!path) return null;
            try {
              return await cachedRead(path, fresh, (body) =>
                parseIssuedAssetLookup(body, id) as MarketAsset | null,
              );
            } catch (error) {
              // Register for the shared retry even if another read is still pending.
              if (error instanceof OrionHttpError && error.status === 429) throw error;
              return null;
            }
          }),
        );
        signal?.throwIfAborted();
        for (const row of results) {
          if (row) rows.push(row);
          else missing++;
        }
      }
      return { rows, missing };
    },
    [watchKey],
  );
  const watchedLoader = useHistoryLoader(watchedKey, readWatched);
  const watched = useExplorerQuery(watchedKey, watchedLoader, { refreshInterval: 0 });
  const watchedLogos = useMemo(
    () => watched.data ? new Map(watched.data.rows.map(row => [chainAssetKey(row), assetRecordLogo(row)])) : null,
    [watched.data],
  );
  const prices = useExplorerRead<Collection<PriceDay & { as_of?: string }>>(
    DAILY_PRICES_PATH,
  );
  // Two weeks of the same daily statistics in one read: the latest completed
  // day is the figure, the days before it draw each widget's line.
  const stats = useExplorerRead<Collection<AssetSnapshot>>(
    "/statistics/assets?limit=14&order=desc&fields=active,trustline_growth,stablecoin_transfers",
  );
  const priceDays = prices.data?._embedded.records;
  const native = useMemo(
    () => nativeMarketRow(priceDays ?? [], period),
    [priceDays, period],
  );
  const source =
    view === "all"
      ? ranked.data?._embedded.records
      : view === "established"
        ? established.data?._embedded.records
        : watched.data?.rows;
  const rows = useMemo(() => {
    let result = directoryRows(
      source ?? [],
      priceDays ?? [],
      period,
      view === "established" &&
        established.data?.discovery_mode === "market_quality",
    );
    if (view === "watchlist" && watchNative)
      result = [native, ...result];
    if (
      view !== "all" &&
      established.data?.discovery_mode !== "market_quality"
    ) {
      const q = query.toLowerCase();
      result = result.filter((row) =>
        [row.id, row.name, row.domain ?? ""]
          .join(" ")
          .toLowerCase()
          .includes(q),
      );
      result.sort((a, b) => {
        const left = sort === "trusted_accounts" ? a.trustlines : a.pools,
          right = sort === "trusted_accounts" ? b.trustlines : b.pools;
        if (left === null) return right === null ? 0 : 1;
        if (right === null) return -1;
        return order === "desc" ? right - left : left - right;
      });
    }
    return result;
  }, [
    source,
    priceDays,
    period,
    view,
    watchNative,
    native,
    query,
    sort,
    order,
    established.data?.discovery_mode,
  ]);
  const active =
    view === "all" ? ranked : view === "established" ? established : watched;
  const qualityRanking =
    view === "established" &&
    established.data?.discovery_mode === "market_quality";
  const error = validation ?? active.error;
  const asOf = priceDays?.[0]?.as_of;
  const freshness =
    asOf && Number.isFinite(Date.parse(asOf))
      ? "Updated " +
        new Date(asOf).toLocaleTimeString("en-GB", {
          hour: "2-digit",
          minute: "2-digit",
          timeZone: "UTC",
        }) +
        " UTC"
      : "Daily market references";
  const onSort = (value: AssetDirectorySort, direction: "asc" | "desc") =>
    change({
      sort: value === "trusted_accounts" ? null : value,
      order: direction === "desc" ? null : direction,
    });
  return (
    <div className="explorer-page">
      <PageTitle accent={PAGE_INTROS.assets.accent} description={PAGE_INTROS.assets.description}>
        {PAGE_INTROS.assets.title}
      </PageTitle>
      <QueryError error={prices.error} retry={prices.retry} />
      <AssetDirectoryBoard
        native={native}
        period={period}
        onPeriod={(value) => change({ period: value === 7 ? null : String(value) })}
        snapshots={stats.data?._embedded.records ?? []}
        pricesLoading={prices.loading}
        snapshotLoading={stats.loading}
        error={stats.error}
        retry={stats.retry}
        rows={rows}
        rowsLoading={!active.data && !error}
        watched={assetWatchIds}
        watchedLogos={view === "watchlist" ? watchedLogos : undefined}
      />
      <Tabs value={view} onValueChange={selectView}>
        <SectionTabs
          label="Asset collections"
          value={view}
          onValueChange={selectView}
          items={[
            ...(IS_MAINNET ? [{ value: "established", label: "Established" }] : []),
            { value: "all", label: "All assets" },
            {
              value: "watchlist",
              label: "Watchlist",
              badge: assetWatchIds.length ? (
                <Badge variant="secondary">{assetWatchIds.length}</Badge>
              ) : undefined,
            },
          ]}
        >
          <ListToolbar>
            <ListSearch
              label="Search assets"
              placeholder="Name, code or issuer…"
              value={search}
              pending={search.trim() !== query}
              onChange={(value) => change({ q: value || null })}
            />
            <ToggleGroup
              type="single"
              variant="outline"
              aria-label="Market price history period"
              title="Price history period"
              value={String(period)}
              onValueChange={(value) =>
                value && change({ period: value === "7" ? null : value })
              }
            >
              <ToggleGroupItem value="7">7D</ToggleGroupItem>
              <ToggleGroupItem value="30">30D</ToggleGroupItem>
            </ToggleGroup>
            <ViewMenu saveTitle="Stellar asset markets" />
          </ListToolbar>
        </SectionTabs>
        <Card
          size="sm"
          className="min-w-0 gap-0 py-0"
          role="region"
          aria-label="Asset markets"
        >
          <CardTitle className="sr-only">Asset markets</CardTitle>
          {views.map((value) => (
            <TabsContent key={value} value={value} className="m-0 min-w-0">
              {view === value && (
                <>
                  {error && (
                    <div className="p-3">
                      <QueryError error={error} retry={view === "all" ? ranked.retryHead : active.retry} />
                    </div>
                  )}
                  <CardContent className="px-0">
                    <AssetMarketTable
                      rows={rows}
                      period={period}
                      loading={!active.data && !error}
                      scope={[view, query, sort, order, qualityRanking ? established.continuationKey : ""].join(":")}
                      sort={sort}
                      order={order}
                      onSort={onSort}
                      watched={watch.ids}
                      onWatch={watch.toggle}
                      continuation={
                        view === "all"
                          ? ranked
                          : view === "established"
                            ? established
                            : undefined
                      }
                      canSort={!qualityRanking}
                      emptyAction={
                        view !== "all" ? (
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => change({ view: "all" })}
                          >
                            {query ? "Search all assets" : "Browse all assets"}
                          </Button>
                        ) : undefined
                      }
                      empty={
                        view === "watchlist" && !assetWatchIds.length
                          ? "Your watchlist starts here"
                          : query
                            ? "No matching assets"
                            : view === "established"
                              ? qualityRanking
                                ? "No assets met the ranking criteria"
                                : "No reviewed assets returned"
                              : "No assets returned"
                      }
                      emptyDescription={
                        view === "watchlist" && !assetWatchIds.length
                          ? "Use the star on any asset row to add it to your watchlist."
                          : query
                            ? "No asset in this collection matches that name, code or issuer."
                            : view === "established"
                              ? qualityRanking
                                ? "No assets met the issuer and market-quality thresholds for this 30-day window. Browse All assets for the wider observed catalog."
                                : "None of the issuer-reviewed assets are currently available from the source."
                              : "The source returned no assets for this collection."
                      }
                      toolbar={
                        <>
                          <span className="text-xs tabular-nums text-muted-foreground">
                            {view === "all"
                              ? ranked.data?.observed_assets !== undefined
                                ? ranked.data.observed_assets.toLocaleString() +
                                  " catalogued assets"
                                : rows.length + " loaded"
                              : view === "established"
                                ? qualityRanking
                                  ? established.data!.ranking!.eligible_count +
                                    " ranked assets"
                                  : rows.length + " reviewed assets"
                                : rows.length + " assets"}{" "}
                            ·{" "}
                            {qualityRanking
                              ? "30D market quality"
                              : sort === "trusted_accounts"
                                ? "Authorized lines"
                                : "Pools"}{" "}
                            {qualityRanking
                              ? "↓"
                              : order === "desc"
                                ? "↓"
                                : "↑"}
                          </span>
                          {view === "established" && (
                            <>
                              <Badge variant="outline">
                                {qualityRanking
                                  ? "Market quality"
                                  : "Market ranking pending"}
                              </Badge>
                              <AssetRankingDetails
                                data={established.data}
                                retry={established.retry}
                                orderLabel={
                                  sort === "trusted_accounts"
                                    ? "authorized trustlines"
                                    : "pool count"
                                }
                              />
                            </>
                          )}
                          {view !== "established" && (
                            <InfoLabel label="asset coverage and definitions" info="All assets includes unreviewed and different-issuer assets from an incomplete observed catalog. Symbol, name, logo or domain metadata do not verify a brand. Search and sorting run before pagination. Trustlines count authorized lines, not unique people. Observed supply is not circulating supply. Prices are daily USDC DEX references; gaps stay unavailable.">
                              <span className="sr-only">
                                Asset coverage and definitions
                              </span>
                            </InfoLabel>
                          )}
                          <span className="hidden text-xs text-muted-foreground lg:inline">
                            {freshness}
                          </span>
                          {watched.data?.missing && view === "watchlist" ? (
                            <span className="text-xs text-muted-foreground">
                              {watched.data.missing} saved assets unavailable
                            </span>
                          ) : null}
                          {view === "established" &&
                            established.data?.discovery_mode === "reviewed_selection" &&
                            established.data.selection?.reason && (
                              <span className="text-xs text-muted-foreground">
                                {established.data.selection.reason}
                              </span>
                            )}
                          {view === "established" &&
                            !!established.data?.selection?.missing && (
                              <span className="text-xs text-muted-foreground">
                                {established.data.selection.missing} reviewed
                                assets unavailable
                              </span>
                            )}
                          {view === "established" &&
                            !!established.data?.selection?.expired && (
                              <span className="text-xs text-muted-foreground">
                                {established.data.selection.expired} issuer
                                reviews need renewal
                              </span>
                            )}
                        </>
                      }
                      actions={
                        !qualityRanking && (
                          <SortSelect
                            label="Rank assets"
                            value={sort + ":" + order}
                            onChange={(value) => {
                              const [metric, direction] = value.split(":");
                              onSort(
                                metric as AssetDirectorySort,
                                direction as "asc" | "desc",
                              );
                            }}
                            options={ASSET_SORTS}
                          />
                        )
                      }
                    />
                  </CardContent>
                </>
              )}
            </TabsContent>
          ))}
        </Card>
      </Tabs>
    </div>
  );
}
