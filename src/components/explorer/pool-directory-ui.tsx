"use client";

import Link from "next/link";
import {
  ArrowDown,
  ArrowUp,
  ChevronRight,
  ChevronsUpDown,
  Info,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { compact, shorten } from "@/lib/stellar-model";
import { assetCode, formatPrice } from "@/lib/explorer-discovery";
import type { PoolDirectoryRow, PoolSort } from "@/lib/pool-directory";
import { exactAssetAmount } from "@/lib/asset-detail-model";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { PairIcons } from "./market-ui";
import { RecordEmpty } from "./record-feed";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Tooltip,
  TooltipTrigger,
  TooltipContent,
} from "@/components/ui/tooltip";
import {
  Table,
  TableHead,
  TableHeader,
  TableBody,
  TableRow,
  TableCell,
} from "@/components/ui/table";

export const poolLiquidity = (value: number | null) =>
  value === null ? "—" : value > 0 && value < 0.01 ? "<0.01" : compact(value);
const reserveAmount = (value: string) =>
  /^\d+(\.\d{1,7})?$/.test(value) && Number.isFinite(Number(value))
    ? Number(value) >= 1000
      ? compact(Number(value))
      : formatPrice(Number(value))
    : "—";
export const assetHref = (asset: string) =>
  "/assets/" + encodeURIComponent(asset === "native" ? "XLM" : asset);
export const feeLabel = (fee: number) =>
  Number.isInteger(fee) && fee >= 0 && fee <= 10000
    ? (fee / 100).toFixed(2) + "%"
    : "—";

export function PoolHelp({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button variant="ghost" size="icon-xs" aria-label={label}>
          <Info />
        </Button>
      </TooltipTrigger>
      <TooltipContent className="max-w-72">{children}</TooltipContent>
    </Tooltip>
  );
}

function PairName({ row }: { row: PoolDirectoryRow }) {
  return (
    <div className="flex min-w-0 items-center gap-3">
      <PairIcons base={row.reserves[0].asset} counter={row.reserves[1].asset} />
      <div className="flex min-w-0 flex-col gap-1.5">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <Link
            href={`/liquidity-pools/${row.id}`}
            prefetch={false}
            className="inline-block min-h-6 truncate leading-6 font-medium outline-none transition-colors hover:text-primary focus-visible:rounded-sm focus-visible:ring-2 focus-visible:ring-ring"
          >
            {row.pair}
          </Link>
          <Badge variant="secondary">{feeLabel(row.fee_bp)}</Badge>
        </div>
        <span
          title={row.id}
          className="font-mono text-xs text-muted-foreground"
        >
          {shorten(row.id, 6)}
        </span>
      </div>
    </div>
  );
}
function Reserves({ row }: { row: PoolDirectoryRow }) {
  return (
    <div className="flex flex-col gap-1.5">
      {row.reserves.map((reserve, index) => (
        <div
          key={reserve.asset + index}
          // The amount is right-aligned in its own column and the code follows it: a figure is read with its unit.
          className="flex items-center gap-2 text-xs"
        >
          <Tooltip>
            <TooltipTrigger asChild>
              <span
                tabIndex={0}
                className="inline-flex min-h-6 min-w-[4.25rem] items-center justify-end rounded-sm font-medium text-heading tabular-nums outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {reserveAmount(reserve.amount)}
              </span>
            </TooltipTrigger>
            <TooltipContent className="max-w-72 break-all">
              {exactAssetAmount(reserve.amount)} {assetCode(reserve.asset)}
            </TooltipContent>
          </Tooltip>
          <Link
            href={assetHref(reserve.asset)}
            prefetch={false}
            title={reserve.asset}
            className="inline-flex min-h-6 max-w-24 items-center truncate text-muted-foreground outline-none underline-offset-4 hover:text-primary hover:underline focus-visible:rounded-sm focus-visible:ring-2 focus-visible:ring-ring"
          >
            {assetCode(reserve.asset)}
          </Link>
        </div>
      ))}
    </div>
  );
}
function Ratio({ row }: { row: PoolDirectoryRow }) {
  if (row.ratio === null)
    return <span className="text-muted-foreground">—</span>;
  return (
    <div className="flex flex-col gap-1 text-xs">
      <span className="tabular-nums">
        {formatPrice(row.ratio)} {assetCode(row.reserves[1].asset)}
      </span>
      <span className="text-muted-foreground">
        per 1 {assetCode(row.reserves[0].asset)}
      </span>
    </div>
  );
}
function Liquidity({
  row,
  total,
  className,
}: {
  row: PoolDirectoryRow;
  total: number | null;
  className?: string;
}) {
  return (
    <div className={cn("flex flex-col gap-2", className)}>
      <span className="font-medium tabular-nums">
        {poolLiquidity(row.liquidity)}
        <span className="sr-only"> USD</span>
      </span>
      {row.liquidity !== null && total !== null && total > 0 && (
        <div
          aria-hidden="true"
          className="h-1 w-20 overflow-hidden rounded-full bg-fill-secondary"
        >
          <div
            className="h-full rounded-full bg-ios-blue"
            style={{
              width: `${Math.max(0, Math.min(100, (row.liquidity / total) * 100))}%`,
            }}
          />
        </div>
      )}
    </div>
  );
}

export interface PoolColumns {
  reserves: boolean;
  ratio: boolean;
  trustlines: boolean;
}
export function PoolRecords({
  rows,
  total,
  loading,
  query,
  onClear,
  sort,
  onSort,
  columns,
}: {
  rows: PoolDirectoryRow[];
  total: number | null;
  loading: boolean;
  query: string;
  onClear: () => void;
  sort: PoolSort;
  onSort: (sort: PoolSort) => void;
  columns: PoolColumns;
}) {
  if (loading)
    return (
      <div
        aria-label="Loading pools"
        className="flex flex-col gap-(--explorer-page-gap) px-(--explorer-page-gap) py-(--explorer-page-gap)"
      >
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="flex items-center gap-4">
            <Skeleton className="size-10 rounded-full" />
            <Skeleton className="h-9 flex-1" />
            <Skeleton className="h-9 w-20" />
          </div>
        ))}
      </div>
    );
  if (!rows.length)
    return (
      <RecordEmpty
        filtered={Boolean(query)}
        title={query ? "No matching pools" : "No pools returned"}
        description={
          query
            ? "Search the loaded pools by asset code, issuer or pool ID."
            : "No pool records are available in this view."
        }
        action={
          query && (
            <Button variant="outline" size="sm" onClick={onClear}>
              Clear search
            </Button>
          )
        }
      />
    );
  const sortable = (field: "liquidity" | "trustlines", label: string) => (
    <Button
      variant="ghost"
      size="sm"
      className="justify-end px-0"
      onClick={() =>
        onSort(sort === `${field}-desc` ? `${field}-asc` : `${field}-desc`)
      }
    >
      {label}
      {!sort.startsWith(field) ? (
        <ChevronsUpDown data-icon="inline-end" />
      ) : sort === `${field}-asc` ? (
        <ArrowUp data-icon="inline-end" />
      ) : (
        <ArrowDown data-icon="inline-end" />
      )}
    </Button>
  );
  return (
    <>
      <div className="hidden lg:block [&_td:first-child]:pl-(--card-spacing) [&_td:last-child]:pr-(--card-spacing) [&_th:first-child]:pl-(--card-spacing) [&_th:last-child]:pr-(--card-spacing)">
        <Table aria-label="Liquidity pools">
          <TableHeader>
            <TableRow>
              <TableHead>Pool / swap fee</TableHead>
              <TableHead
                className="text-right tabular-nums"
                aria-sort={
                  sort.startsWith("liquidity")
                    ? sort.endsWith("desc")
                      ? "descending"
                      : "ascending"
                    : undefined
                }
              >
                {sortable("liquidity", "Liquidity · USD")}
              </TableHead>
              {columns.reserves && (
                <TableHead>Pool reserves</TableHead>
              )}
              {columns.ratio && (
                <TableHead>
                  <span className="inline-flex items-center gap-1">
                    Reserve ratio
                    <PoolHelp label="About reserve ratios">
                      Counter reserve divided by base reserve. This excludes
                      swap fees and price impact, so it is not an executable
                      trade quote.
                    </PoolHelp>
                  </span>
                </TableHead>
              )}
              {columns.trustlines && (
                <TableHead
                  className="text-right tabular-nums"
                  aria-sort={
                    sort.startsWith("trustlines")
                      ? sort.endsWith("desc")
                        ? "descending"
                        : "ascending"
                      : undefined
                  }
                >
                  {sortable("trustlines", "Share trustlines")}
                </TableHead>
              )}
              <TableHead className="w-14">
                <span className="sr-only">Explore pool</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((row) => (
              <TableRow key={row.id} data-pool-id={row.id}>
                <TableCell className="py-(--explorer-page-gap)">
                  <PairName row={row} />
                </TableCell>
                <TableCell className="py-(--explorer-page-gap) text-right tabular-nums">
                  <Liquidity row={row} total={total} className="items-end" />
                </TableCell>
                {columns.reserves && (
                  <TableCell>
                    <Reserves row={row} />
                  </TableCell>
                )}
                {columns.ratio && (
                  <TableCell>
                    <Ratio row={row} />
                  </TableCell>
                )}
                {columns.trustlines && (
                  <TableCell className="text-right tabular-nums">
                    {row.trustlines?.toLocaleString("en-US") ?? "—"}
                  </TableCell>
                )}
                <TableCell>
                  <Button variant="ghost" size="icon-sm" asChild>
                    <Link
                      href={`/liquidity-pools/${row.id}`}
                      prefetch={false}
                      aria-label={`Explore ${row.pair} pool ${row.id}`}
                    >
                      <ChevronRight />
                    </Link>
                  </Button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      <ul
        aria-label="Liquidity pools"
        className="grid sm:grid-cols-2 lg:hidden"
      >
        {rows.map((row) => (
          <li
            key={row.id}
            data-pool-id={row.id}
            className="flex min-w-0 flex-col gap-(--explorer-page-gap) border-t p-(--explorer-page-gap) sm:odd:border-r"
          >
            <div className="flex min-w-0 items-center justify-between gap-2">
              <PairName row={row} />
              <Button variant="ghost" size="icon-sm" asChild>
                <Link
                  href={`/liquidity-pools/${row.id}`}
                  prefetch={false}
                  aria-label={`Explore ${row.pair} pool ${row.id}`}
                >
                  <ChevronRight />
                </Link>
              </Button>
            </div>
            <dl className="grid grid-cols-2 gap-4">
              <div className="flex flex-col gap-2">
                <dt className="text-xs text-muted-foreground">
                  Liquidity · USD
                </dt>
                <dd>
                  <Liquidity row={row} total={total} />
                </dd>
              </div>
              {columns.trustlines && (
                <div className="flex flex-col gap-2">
                  <dt className="text-xs text-muted-foreground">
                    Share trustlines
                  </dt>
                  <dd className="font-medium tabular-nums">
                    {row.trustlines?.toLocaleString("en-US") ?? "—"}
                  </dd>
                </div>
              )}
              {columns.reserves && (
                <div className="flex flex-col gap-2">
                  <dt className="text-xs text-muted-foreground">
                    Pool reserves
                  </dt>
                  <dd>
                    <Reserves row={row} />
                  </dd>
                </div>
              )}
              {columns.ratio && (
                <div className="flex flex-col gap-2">
                  <dt className="text-xs text-muted-foreground">
                    Reserve ratio
                  </dt>
                  <dd>
                    <Ratio row={row} />
                  </dd>
                </div>
              )}
            </dl>
          </li>
        ))}
      </ul>
    </>
  );
}
