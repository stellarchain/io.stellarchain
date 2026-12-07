"use client";

import { EXPLORER_NETWORK } from "@/lib/orion-origin.mjs";

import { useCallback, useMemo } from "react";
import Link from "next/link";
import {
  ArrowClockwise16Regular,
  ArrowDown16Regular,
  ArrowUp16Regular,
  PeopleCommunity20Filled,
  Trophy20Filled,
} from "@fluentui/react-icons";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
  CardFooter,
} from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableHeader,
  TableHead,
  TableBody,
  TableCell,
  TableRow,
} from "@/components/ui/table";
import {
  Tooltip,
  TooltipTrigger,
  TooltipContent,
} from "@/components/ui/tooltip";
import { cachedRead } from "@/hooks/use-explorer-query";
import { useInfiniteExplorerRead } from "@/hooks/use-infinite-explorer-read";
import {
  assetHoldersPath,
  parseAssetHolders,
  assetHoldersModel,
  compareHolderBalances,
  HOLDER_SHARE_BASE,
  holderSharePercent,
  holderShareText,
  validateHolderContinuation,
  type AssetHolderPage,
} from "@/lib/asset-holders";
import { exactAssetAmount } from "@/lib/asset-detail-model";
import { recordRequestCursor } from "@/lib/infinite-records";
import { orionJson } from "@/lib/stellar";
import { counted, compact, number } from "@/lib/stellar-model";
import { cn } from "@/lib/utils";
import { AssetFactWidget } from "@/widgets/stellar/asset-fact";
import { AssetHolderConcentrationWidget } from "@/widgets/stellar/asset-holder-concentration";
import { AssetHolderSharesWidget } from "@/widgets/stellar/asset-holder-shares";
import { AssetHolderDistributionWidget } from "@/widgets/stellar/asset-holder-distribution";
import { fraction, Track } from "@/widgets/stellar/_parts";
import { Address } from "./address";
import { CopyButton } from "./entity-controls";
import { RecordContinuation } from "./infinite-scroll";
import { useListQuery } from "./list-toolbar";
import { RecordEmpty, RecordStatus } from "./record-feed";

const balanceLabel = (balance: string | null) =>
  balance === null ? "—" : compact(Number(balance));

export function AssetHolders({ id }: { id: string }) {
  const { params, change } = useListQuery();
  const [code, issuer] = id.split(":"),
    cursor = params.get("cursor");
  const query = (params.get("q") ?? "").trim().toLowerCase();
  const ascending = params.get("holders_sort") === "asc";
  const reader = useCallback(
    async (path: string, fresh?: boolean) => {
      const decode = (value: unknown) => parseAssetHolders(value, id, { path });
      // A continuation can be checked for overlap only against the mounted window.
      return recordRequestCursor(path) === null
        ? cachedRead(path, fresh, decode)
        : decode(await orionJson(path));
    },
    [id],
  );
  const read = useInfiniteExplorerRead<AssetHolderPage>(
    assetHoldersPath(id, cursor),
    {
      read: reader,
      live: 60000,
      validateNext: validateHolderContinuation,
      // Retain the loaded window across identical head reads only.
      snapshotKey: JSON.stringify,
    },
  );
  const model = useMemo(
    () => assetHoldersModel(read.data ?? { _embedded: { records: [] } }),
    [read.data],
  );
  const rows = useMemo(() => {
    const filtered = model.rows.filter(
      (row) => !query || row.address.toLowerCase().includes(query),
    );
    return ascending ? filtered.sort((left, right) => compareHolderBalances(left, right, true)) : filtered;
  }, [model.rows, query, ascending]);
  const clearSearch = (
    <Button variant="outline" size="sm" onClick={() => change({ q: null })}>
      Clear search
    </Button>
  );
  const initialError = !!read.error && !read.data;
  const indexed = read.data?.sampled_count;

  if (!issuer)
    return (
      <Card>
        <CardContent>
          <RecordEmpty
            title="XLM holders live in the rich list"
            description="Explore native balances across Stellar accounts."
            action={
              <Button variant="outline" size="sm" asChild>
                <Link href="/accounts">Open the rich list</Link>
              </Button>
            }
          />
        </CardContent>
      </Card>
    );

  const { largestShare } = model;
  const unavailable = initialError ? "Holder index unavailable" : undefined;
  return (
    <section
      aria-label="Asset holders"
      className="flex min-w-0 flex-col gap-(--explorer-page-gap)"
    >
      {/* What the index has returned so far, as a board; the exact balances follow in the sheet. */}
      <div className="shelf-grid" role="region" aria-label="Holder overview">
        <div className="bento">
          <AssetHolderSharesWidget
            index={0}
            className="@min-[1256px]:col-span-4"
            code={code}
            total={model.total === null ? null : Number(model.total)}
            exact={exactAssetAmount(model.total)}
            shares={initialError ? [] : model.segments.map((segment) => ({ address: segment.address, share: segment.share, positive: Number(segment.balance) > 0 }))}
            coverage={read.data ? (model.complete ? "complete" : "partial") : null}
            loading={read.loading}
            empty={
              initialError
                ? "Distribution will appear when the holder index is available."
                : model.rows.length
                  ? "Distribution needs a known, positive balance for every loaded address."
                  : "Distribution will appear as holder balances load."
            }
            extra={
              <Button variant="ghost" size="icon-sm" aria-label="Refresh holders" disabled={read.loading || read.refreshing} onClick={read.retry}>
                <ArrowClockwise16Regular className={cn(read.refreshing && "animate-spin motion-reduce:animate-none")} />
              </Button>
            }
          />
          <AssetFactWidget
            index={1}
            icon={<PeopleCommunity20Filled />}
            tint="var(--ios-green)"
            label="Addresses loaded"
            subtitle={read.data ? "On-chain balances" : `Stellar ${EXPLORER_NETWORK.label}`}
            help="Addresses the holder index has returned so far. More load as the table is scrolled; a partial index never lists every holder."
            value={read.data ? number(model.rows.length) : "—"}
            note={read.loading ? "Loading…" : (unavailable ?? (indexed !== undefined ? `of ${number(indexed)} in this index` : "Index size not reported"))}
            loading={read.loading}
          >
            <Track share={read.data && indexed ? model.rows.length / indexed : null} tint="var(--ios-green)" index={1} className="h-2.5" />
          </AssetFactWidget>
          <AssetFactWidget
            index={2}
            icon={<Trophy20Filled />}
            tint="var(--ios-orange)"
            label="Largest balance"
            subtitle="Among loaded addresses"
            help="The largest balance among the loaded addresses. Its share compares loaded balances, not total supply."
            value={balanceLabel(model.largest)}
            exact={exactAssetAmount(model.largest) + " " + code}
            unit={code}
            note={read.loading ? "Loading…" : (unavailable ?? (largestShare !== null ? `${holderSharePercent(largestShare)} of loaded balances` : "Share unavailable"))}
            loading={read.loading}
          >
            <Track share={fraction(largestShare)} tint="var(--ios-orange)" index={2} className="h-2.5" />
          </AssetFactWidget>
          <AssetHolderConcentrationWidget index={3} tiers={model.tiers.slice(-4)} loaded={model.rows.length} loading={read.loading} />
          <AssetHolderDistributionWidget index={4} id={id} code={code} />
        </div>
      </div>

      <Card
        size="sm"
        role="region"
        className="min-w-0 gap-0 py-0"
        aria-label="Holder balances"
        aria-busy={read.loading || read.loadingMore}
      >
        <CardHeader className="flex flex-wrap items-center justify-between gap-3 border-b py-(--card-spacing)">
          <div className="flex flex-col gap-1">
            <CardTitle>Holder balances</CardTitle>
            <CardDescription>
              {query
                ? counted(rows.length, "matching loaded address", "matching loaded addresses")
                : "Exact balances, ordered by size."}
            </CardDescription>
          </div>
          {read.data && (
            <span className="text-xs tabular-nums text-tertiary">
              {number(model.rows.length)} loaded
            </span>
          )}
        </CardHeader>
        <CardContent className="px-0">
          {read.loading ? (
            <div
              role="status"
              aria-label="Loading holders"
              className="flex flex-col divide-y"
            >
              {Array.from({ length: 8 }, (_, i) => (
                <div
                  key={i}
                  className="flex h-11 items-center justify-between gap-4 px-(--card-spacing)"
                >
                  <Skeleton className="h-5 w-36" />
                  <Skeleton className="h-5 w-40" />
                </div>
              ))}
            </div>
          ) : initialError ? (
            <RecordEmpty
              title="Holder index unavailable"
              description="Balances could not be loaded. Try refreshing the index."
              action={
                <Button variant="outline" size="sm" onClick={read.retry}>
                  Try again
                </Button>
              }
            />
          ) : rows.length ? (
            <>
              <RecordStatus
                label="holders"
                error={read.error}
                retry={read.retry}
                stale={read.stale}
              />
              <Table
                className="table-fixed"
                aria-label={`${code} holder balances`}
              >
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-8 pl-3 pr-1 text-xs sm:w-14">
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <span
                            tabIndex={0}
                            className="rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
                          >
                            #
                          </span>
                        </TooltipTrigger>
                        <TooltipContent>
                          Position in the returned index, not a global rank.
                        </TooltipContent>
                      </Tooltip>
                    </TableHead>
                    <TableHead className="text-xs">Holder</TableHead>
                    <TableHead className="w-[44%] text-right sm:w-[34%] md:w-[29%] lg:w-[24%]">
                      <Button
                        variant="ghost"
                        size="xs"
                        className="h-auto max-w-full gap-1 p-0"
                        aria-label={`Balance · ${code} — Sort loaded holders by balance, ${ascending ? "smallest" : "largest"} first`}
                        onClick={() =>
                          change({ holders_sort: ascending ? null : "asc" })
                        }
                      >
                        Balance <span>· {code}</span>
                        {ascending ? <ArrowUp16Regular /> : <ArrowDown16Regular />}
                      </Button>
                    </TableHead>
                    {/* The base stays in the heading at every width: a share of loaded rows is not a share of supply. */}
                    <TableHead className="hidden w-28 text-right text-xs sm:table-cell lg:w-40">
                      Share {HOLDER_SHARE_BASE}
                    </TableHead>
                    <TableHead className="hidden w-36 text-right text-xs lg:table-cell">
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <span tabIndex={0} className="cursor-help rounded-sm underline decoration-[var(--ant-color-text-quaternary)] decoration-dotted underline-offset-4 outline-none focus-visible:ring-2 focus-visible:ring-ring">
                            Running share
                          </span>
                        </TooltipTrigger>
                        <TooltipContent>The combined share through this address when loaded balances are ordered largest first.</TooltipContent>
                      </Tooltip>
                    </TableHead>
                    <TableHead className="hidden w-12 sm:table-cell">
                      <span className="sr-only">Copy address</span>
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {rows.map((row) => (
                    <TableRow
                      key={row.address}
                      data-slot="asset-holder-row"
                      className="group h-12 sm:h-11"
                    >
                      <TableCell className="pl-3 pr-1 text-[0.6875rem] font-medium tabular-nums text-tertiary">
                        {number(row.position)}
                      </TableCell>
                      <TableCell className="min-w-0">
                        <Address id={row.address} chars={4} />
                      </TableCell>
                      <TableCell className="min-w-0 text-right">
                        <span
                          className="block truncate font-mono text-xs tabular-nums text-heading sm:text-[0.8125rem]"
                          title={exactAssetAmount(row.balance) + " " + code}
                          data-slot="holder-exact-balance"
                        >
                          {exactAssetAmount(row.balance)}
                        </span>
                        {/* On a phone the share sits under the balance, so the holder's name keeps its width; with no heading there, it names its own base. */}
                        <span className="block truncate text-[0.6875rem] leading-4 tabular-nums text-tertiary sm:hidden">
                          {holderShareText(row.share, row.balance !== null && Number(row.balance) > 0)}
                        </span>
                      </TableCell>
                      <TableCell className="hidden text-right sm:table-cell">
                        <div className="ml-auto flex items-center justify-end gap-3">
                          <span className="whitespace-nowrap text-xs tabular-nums text-secondary">
                            {row.share === null
                              ? "—"
                              : holderSharePercent(
                                  row.share,
                                  row.balance !== null &&
                                    Number(row.balance) > 0,
                                )}
                          </span>
                          <span
                            className="hidden h-1.5 w-12 shrink-0 overflow-hidden rounded-full bg-fill-secondary lg:block"
                            aria-hidden="true"
                          >
                            <span
                              className="block h-full rounded-full bg-ios-blue"
                              style={{ width: `${row.share ?? 0}%`, minWidth: row.share ? 2 : 0 }}
                            />
                          </span>
                        </div>
                      </TableCell>
                      <TableCell className="hidden text-right lg:table-cell">
                        {row.runningShare !== null ? (
                          <div className="ml-auto flex items-center justify-end gap-3">
                            <span className="whitespace-nowrap text-xs tabular-nums text-secondary">{row.runningShare.toFixed(2)}%</span>
                            <span className="block h-1.5 w-12 shrink-0 overflow-hidden rounded-full bg-fill-secondary" aria-hidden="true">
                              <span className="block h-full rounded-full bg-ios-pink" style={{ width: `${row.runningShare}%`, minWidth: 2 }} />
                            </span>
                          </div>
                        ) : (
                          <span className="text-xs text-tertiary">—</span>
                        )}
                      </TableCell>
                      <TableCell className="hidden px-0 pr-2 sm:table-cell">
                        <span className="hidden opacity-0 transition-opacity focus-within:opacity-100 group-hover:opacity-100 sm:inline-flex">
                          <CopyButton
                            value={row.address}
                            label="Copy holder address"
                            iconOnly
                          />
                        </span>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </>
          ) : (
            <RecordEmpty
              filtered={!!query}
              title={
                query ? "No matching holders" : "No holder balances returned"
              }
              description={
                query
                  ? "Search an address in the loaded index, or clear your search."
                  : "The source has no indexed balances to display for this asset."
              }
              action={query ? clearSearch : undefined}
            />
          )}
        </CardContent>
        {read.data && (
          <CardFooter className="flex flex-col items-stretch gap-2">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-tertiary">
              <span>
                {query ? `${number(rows.length)} matches · ` : ""}
                {number(model.rows.length)} addresses loaded
                {indexed !== undefined ? ` · ${number(indexed)} indexed` : ""}
              </span>
              <span>Stellar balances · up to 7 decimals</span>
            </div>
            {cursor && (
              <Button
                size="sm"
                variant="ghost"
                onClick={() => change({ cursor: null })}
              >
                Back to latest
              </Button>
            )}
            <RecordContinuation
              read={read}
              count={rows.length}
              label="holders"
              auto={!query && !ascending}
            />
          </CardFooter>
        )}
      </Card>
    </section>
  );
}
