"use client";

import { useCallback, useMemo } from "react";
import Link from "next/link";
import { ArrowDown, ArrowUp, RefreshCw } from "lucide-react";
import { PeopleCommunity20Filled, Trophy20Filled } from "@fluentui/react-icons";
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
  parseAssetHolders,
  assetHoldersModel,
  validateHolderContinuation,
  type AssetHolderPage,
} from "@/lib/asset-holders";
import { exactAssetAmount } from "@/lib/asset-detail-model";
import { counted, compact, number } from "@/lib/stellar-model";
import { cn } from "@/lib/utils";
import { AssetFactWidget } from "@/widgets/stellar/asset-fact";
import { AssetHolderConcentrationWidget } from "@/widgets/stellar/asset-holder-concentration";
import { AssetHolderSharesWidget } from "@/widgets/stellar/asset-holder-shares";
import { AssetHolderDistributionWidget } from "@/widgets/stellar/asset-holder-distribution";
import { ShareTrack } from "@/widgets/stellar/_assets-parts";
import { Address } from "./address";
import { CopyButton } from "./entity-controls";
import { RecordContinuation } from "./infinite-scroll";
import { useListQuery } from "./list-toolbar";
import { RecordEmpty, RecordStatus } from "./record-feed";

const percentage = (share: number, positive = true) =>
  share < 0.01 && positive ? "<0.01%" : `${share.toFixed(2)}%`;
const balanceLabel = (balance: string | null) =>
  balance === null ? "—" : compact(Number(balance));

export function AssetHolders({ id }: { id: string }) {
  const { params, change } = useListQuery();
  const [code, issuer] = id.split(":"),
    cursor = params.get("cursor");
  const query = (params.get("q") ?? "").trim().toLowerCase();
  const ascending = params.get("holders_sort") === "asc";
  const reader = useCallback(
    async (path: string, fresh?: boolean) =>
      parseAssetHolders(await cachedRead<unknown>(path, fresh), id),
    [id],
  );
  const read = useInfiniteExplorerRead<AssetHolderPage>(
    issuer
      ? `/assets/${encodeURIComponent(code)}-${issuer}/holders?limit=50&order=desc${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`
      : null,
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
    return filtered.sort((a, b) => {
      if (a.balance === null) return b.balance === null ? 0 : 1;
      if (b.balance === null) return -1;
      // Decimal strings remain exact even beyond JavaScript's safe integer range.
      const units = (value: string) => {
        const [whole, fraction = ""] = value.split(".");
        return (
          BigInt(whole) * BigInt(10000000) + BigInt(fraction.padEnd(7, "0"))
        );
      };
      const left = units(a.balance),
        right = units(b.balance);
      return left === right
        ? a.position - b.position
        : (left > right ? -1 : 1) * (ascending ? -1 : 1);
    });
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

  const largestShare = model.rows.find((row) => row.balance === model.largest)?.share ?? null;
  // Running share by position: what this address and every larger loaded one hold together.
  const ordered = [...model.rows].sort((a, b) => a.position - b.position);
  const running = new Map<string, number>();
  let held = 0;
  const known = ordered.every((row) => row.share !== null);
  for (const row of ordered) running.set(row.address, (held += row.share ?? 0));
  const tiers = known ? [1, 10, 25, 50, 100].filter((top) => top <= ordered.length).map((top) => ({ top, share: Math.min(100, running.get(ordered[top - 1].address)!) })) : [];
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
                <RefreshCw className={cn(read.refreshing && "animate-spin motion-reduce:animate-none")} />
              </Button>
            }
          />
          <AssetFactWidget
            index={1}
            icon={<PeopleCommunity20Filled />}
            tint="var(--ios-green)"
            label="Addresses loaded"
            subtitle={read.data ? "On-chain balances" : "Stellar Mainnet"}
            help="Addresses the holder index has returned so far. More load as the table is scrolled; a partial index never lists every holder."
            value={read.data ? number(model.rows.length) : "—"}
            note={read.loading ? "Loading…" : (unavailable ?? (indexed !== undefined ? `of ${number(indexed)} in this index` : "Index size not reported"))}
            loading={read.loading}
          >
            <ShareTrack share={read.data && indexed ? (model.rows.length / indexed) * 100 : null} tint="var(--ios-green)" index={1} className="h-2.5" />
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
            note={read.loading ? "Loading…" : (unavailable ?? (largestShare !== null ? `${percentage(largestShare)} of loaded balances` : "Share unavailable"))}
            loading={read.loading}
          >
            <ShareTrack share={largestShare} tint="var(--ios-orange)" index={2} className="h-2.5" />
          </AssetFactWidget>
          <AssetHolderConcentrationWidget index={3} tiers={initialError ? [] : tiers.slice(-4)} loaded={model.rows.length} loading={read.loading} />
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
                        {ascending ? <ArrowUp /> : <ArrowDown />}
                      </Button>
                    </TableHead>
                    <TableHead className="hidden w-24 text-right text-xs sm:table-cell lg:w-40">
                      Share
                      <span className="sr-only lg:not-sr-only"> of loaded</span>
                    </TableHead>
                    <TableHead className="hidden w-36 text-right text-xs lg:table-cell">
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <span tabIndex={0} className="cursor-help rounded-sm underline decoration-[var(--ant-color-text-quaternary)] decoration-dotted underline-offset-4 outline-none focus-visible:ring-2 focus-visible:ring-ring">
                            Running share
                          </span>
                        </TooltipTrigger>
                        <TooltipContent>The share of loaded balances held by this address and every larger loaded one together.</TooltipContent>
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
                        {/* On a phone the share sits under the balance, so the holder's name keeps its width. */}
                        <span className="block text-[0.6875rem] leading-4 tabular-nums text-tertiary sm:hidden">
                          {row.share === null ? "—" : percentage(row.share, row.balance !== null && Number(row.balance) > 0)}
                        </span>
                      </TableCell>
                      <TableCell className="hidden text-right sm:table-cell">
                        <div className="ml-auto flex items-center justify-end gap-3">
                          <span className="whitespace-nowrap text-xs tabular-nums text-secondary">
                            {row.share === null
                              ? "—"
                              : percentage(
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
                        {known && running.has(row.address) ? (
                          <div className="ml-auto flex items-center justify-end gap-3">
                            <span className="whitespace-nowrap text-xs tabular-nums text-secondary">{Math.min(100, running.get(row.address)!).toFixed(2)}%</span>
                            <span className="block h-1.5 w-12 shrink-0 overflow-hidden rounded-full bg-fill-secondary" aria-hidden="true">
                              <span className="block h-full rounded-full bg-ios-purple" style={{ width: `${Math.min(100, running.get(row.address)!)}%`, minWidth: 2 }} />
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
