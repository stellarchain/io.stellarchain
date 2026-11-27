"use client";
import dynamic from "next/dynamic";
import { memo, useMemo, useSyncExternalStore, useState } from "react";
import Link from "next/link";
import {
  flexRender,
  getCoreRowModel,
  useReactTable,
  type Column,
  type ColumnDef,
  type VisibilityState,
  type Updater,
  type SortingState,
} from "@tanstack/react-table";
import { ArrowDown16Filled, ArrowSort16Regular, ArrowUp16Filled } from "@fluentui/react-icons";
import { ChevronRight } from "lucide-react";
import { DataTableViewOptions } from "@/components/data-table10";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { Avatar, AvatarImage, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { InfiniteScroll, type InfiniteReadState } from "./infinite-scroll";
import { RecordEmpty } from "./record-feed";
import { StatusBar } from "./list-toolbar";
import { WatchButton } from "./discovery-ui";
import { MarketChange } from "./asset-market-overview";
import { directoryPrice, type MarketRow } from "./asset-market-model";
import { compact, number, shorten } from "@/lib/stellar-model";
import { Address } from "./address";
import { AssetIdentityButton } from "./asset-identity-dialog";
import { cn } from "@/lib/utils";

// Loaded on demand: the chart library is large, and a statically imported chart
// would ride along whenever this page is prefetched from another one.
const AssetTrendChart = dynamic(() => import("./asset-trend-chart").then((module) => module.AssetTrendChart), { loading: () => <span aria-hidden className="block h-9 w-28" /> });

const storageKey = "stellarchain:asset-columns:v1",
  storageEvent = "stellarchain-asset-columns";
const optional = [
  "rank",
  "daily",
  "change",
  "trustlines",
  "supply",
  "pools",
  "trend",
];
const subscribeColumns = (cb: () => void) => {
  window.addEventListener("storage", cb);
  window.addEventListener(storageEvent, cb);
  return () => {
    window.removeEventListener("storage", cb);
    window.removeEventListener(storageEvent, cb);
  };
};
const columnsSnapshot = () => {
  try {
    return localStorage.getItem(storageKey) ?? "{}";
  } catch {
    return "{}";
  }
};
const screenSnapshot = () =>
  window.innerWidth >= 1280
    ? "wide"
    : window.innerWidth >= 900
      ? "desktop"
      : window.innerWidth >= 640
        ? "tablet"
        : "mobile";
const subscribeScreen = (cb: () => void) => {
  window.addEventListener("resize", cb);
  return () => window.removeEventListener("resize", cb);
};

/** What the watch column reads from the table at render time. */
interface DirectoryMeta {
  watched: string[];
  onWatch: (id: string) => void;
}

export const AssetTrend = memo(function AssetTrend({
  row,
}: {
  row: MarketRow;
}) {
  const enough = row.series.filter((p) => p.value !== null).length >= 2;
  if (!enough)
    return (
      <span
        className="text-xs text-tertiary"
        title="Not enough daily reference prices"
      >
        —
      </span>
    );
  const color =
    row.change === null
      ? "var(--ios-blue)"
      : row.change < 0
        ? "var(--ios-red)"
        : row.change > 0
          ? "var(--ios-green)"
          : "var(--ant-color-text-tertiary)";
  return <AssetTrendChart row={row} color={color} />;
});

/** A sortable column label in the same small style as the plain ones; only the glyph differs. */
function SortHeader({ column, title }: { column: Column<MarketRow, unknown>; title: string }) {
  const sorted = column.getIsSorted();
  if (!column.getCanSort()) return <>{title}</>;
  return (
    <button
      type="button"
      onClick={() => column.toggleSorting(sorted === "asc")}
      className={cn(
        "-mr-1 inline-flex min-h-6 items-center gap-0.5 rounded-md px-1 text-[0.6875rem] font-medium outline-none transition-colors duration-200 hover:text-heading focus-visible:ring-2 focus-visible:ring-ring",
        sorted ? "text-heading" : "text-tertiary",
      )}
    >
      {title}
      {sorted === "desc" ? <ArrowDown16Filled className="size-3" /> : sorted === "asc" ? <ArrowUp16Filled className="size-3" /> : <ArrowSort16Regular className="size-3" />}
    </button>
  );
}

function AssetName({
  row,
  compact = false,
}: {
  row: MarketRow;
  compact?: boolean;
}) {
  return (
    <div className="flex min-w-0 items-center gap-3">
      <Avatar className="hidden min-[380px]:flex">
        <AvatarImage
          src={row.image?.startsWith("https://") ? row.image : undefined}
          alt=""
        />
        <AvatarFallback>{row.code.slice(0, 2).toUpperCase()}</AvatarFallback>
      </Avatar>
      <div className="flex min-w-0 flex-col gap-0.5">
        <div className="flex min-w-0 items-center gap-1">
          <Button
            variant="link"
            asChild
className="h-auto min-h-6 min-w-0 max-w-full shrink justify-start p-0"
          >
            <Link
              href={"/assets/" + encodeURIComponent(row.id)}
              title={row.id}
              prefetch={false}
            >
              <span className="truncate font-semibold text-heading">
                {compact ? row.code : row.name}
              </span>
              {row.name !== row.code && (
                <span className="ml-1.5 hidden text-xs font-normal text-tertiary sm:inline">
                  {row.code}
                </span>
              )}
            </Link>
          </Button>
          <AssetIdentityButton row={row} />
        </div>
        <span
          className="flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-1 text-xs text-tertiary lg:flex-nowrap"
          title={row.issuer ?? "Stellar native asset"}
        >
          {row.identity.status === "different_issuer" ? (
            <>
              <Badge variant="outline">
                <span className="hidden sm:inline">Different issuer</span>
                <span className="sm:hidden">Other issuer</span>
              </Badge>
              <Address id={row.issuer!} />
            </>
          ) : row.issuer ? (
            <>
              {row.domain && <span className="min-w-12 truncate">{row.domain}</span>}
              <Address id={row.issuer} />
            </>
          ) : (
            <span className="truncate">Stellar native asset</span>
          )}
        </span>
      </div>
    </div>
  );
}

export function AssetMarketTable({
  rows,
  period,
  loading,
  scope,
  sort,
  order,
  onSort,
  watched,
  onWatch,
  continuation,
  empty,
  emptyDescription = "Try another search or browse all assets.",
  toolbar,
  actions,
  canSort = true,
  emptyAction,
}: {
  rows: MarketRow[];
  period: number;
  loading: boolean;
  scope: string;
  sort: "trusted_accounts" | "liquidity_pools";
  order: "asc" | "desc";
  onSort: (
    sort: "trusted_accounts" | "liquidity_pools",
    order: "asc" | "desc",
  ) => void;
  watched: string[];
  onWatch: (id: string) => void;
  continuation?: InfiniteReadState;
  empty: string;
  emptyDescription?: string;
  /** Status bar, left: counts, ranking basis and coverage. */
  toolbar?: React.ReactNode;
  /** Status bar, right: arrangement controls placed before the column chooser. */
  actions?: React.ReactNode;
  canSort?: boolean;
  emptyAction?: React.ReactNode;
}) {
  const screen = useSyncExternalStore(
    subscribeScreen,
    screenSnapshot,
    () => "wide",
  );
  const raw = useSyncExternalStore(
    subscribeColumns,
    columnsSnapshot,
    () => "{}",
  );
  const defaults = useMemo<VisibilityState>(
    () => ({
      rank: screen !== "mobile",
      open: screen !== "mobile",
      daily: screen === "wide",
      change: screen !== "mobile",
      trustlines: screen !== "mobile",
      supply: ["wide", "desktop"].includes(screen),
      pools: screen === "wide",
      trend: ["wide", "desktop"].includes(screen),
    }),
    [screen],
  );
  const visibility = useMemo(() => {
    let stored: Record<string, unknown> = {};
    try {
      stored = JSON.parse(raw);
    } catch {}
    return {
      ...defaults,
      ...Object.fromEntries(
        Object.entries(stored ?? {}).filter(
          (entry): entry is [string, boolean] =>
            optional.includes(entry[0]) && typeof entry[1] === "boolean",
        ),
      ),
    };
  }, [raw, defaults]);
  const setVisibility = (updater: Updater<VisibilityState>) => {
    const next = typeof updater === "function" ? updater(visibility) : updater;
    const overrides = Object.fromEntries(
      Object.entries(next).filter(
        ([key, value]) => optional.includes(key) && value !== defaults[key],
      ),
    );
    try {
      localStorage.setItem(storageKey, JSON.stringify(overrides));
      window.dispatchEvent(new Event(storageEvent));
    } catch {}
  };
  const [revealed, setRevealed] = useState({ key: "", count: 20 });
  const visible = revealed.key === scope ? revealed.count : 20;
  const visibleRows = useMemo(() => rows.slice(0, visible), [rows, visible]);
  const columns = useMemo<ColumnDef<MarketRow>[]>(
    () => [
      {
        id: "watch",
        header: () => <span className="sr-only">Watchlist</span>,
        enableHiding: false,
        enableSorting: false,
        // The watchlist arrives through the table's meta, not the column
        // definition: a column list rebuilt on every parent render gives each
        // cell a new component type, and React then re-mounts every row.
        cell: ({ row, table }) => {
          const { watched, onWatch } = table.options.meta as DirectoryMeta;
          return (
          <WatchButton
            active={
              watched.includes(row.original.id) ||
              (row.original.id === "XLM" && watched.includes("native"))
            }
            onClick={() => onWatch(row.original.id)}
            label={
              row.original.code +
              " " +
              (row.original.issuer ? shorten(row.original.issuer, 4) : "")
            }
          />
          );
        },
      },
      {
        id: "rank",
        header: "#",
        enableSorting: false,
        cell: ({ row }) => (
          <span className="text-[0.6875rem] font-medium tabular-nums text-tertiary">
            {row.original.established?.ranking.rank ?? row.index + 1}
          </span>
        ),
      },
      {
        id: "asset",
        header: "Asset",
        enableHiding: false,
        enableSorting: false,
        cell: ({ row }) => (
          <AssetName row={row.original} compact={screen === "mobile"} />
        ),
      },
      {
        id: "price",
        header: "Price · USDC",
        enableHiding: false,
        enableSorting: false,
        cell: ({ row }) => (
          <div className="flex flex-col items-end gap-1">
            <span
              className="font-semibold tabular-nums text-heading"
              title={
                row.original.price === null
                  ? "No reference price"
                  : String(row.original.price) + " USDC"
              }
            >
              {directoryPrice(row.original.price)}
            </span>
            {screen === "mobile" && (
              <MarketChange value={row.original.change} compact />
            )}
          </div>
        ),
      },
      {
        id: "daily",
        header: "1D change",
        enableSorting: false,
        meta: { label: "1D change" },
        cell: ({ row }) => <MarketChange value={row.original.daily} />,
      },
      {
        id: "change",
        header: period + "D change",
        enableSorting: false,
        meta: { label: period + "D change" },
        cell: ({ row }) => <MarketChange value={row.original.change} />,
      },
      {
        id: "trustlines",
        accessorKey: "trustlines",
        enableSorting: canSort,
        header: ({ column }) => <SortHeader column={column} title="Trustlines" />,
        meta: { label: "Trustlines" },
        cell: ({ row }) => (
          <span className="tabular-nums">
            {row.original.trustlines === null
              ? "—"
              : number(row.original.trustlines)}
          </span>
        ),
      },
      {
        id: "supply",
        header: "Observed supply",
        enableSorting: false,
        meta: { label: "Observed supply" },
        cell: ({ row }) => (
          <span
            className="tabular-nums"
            title={row.original.supply ?? "Supply unavailable"}
          >
            {row.original.supply === null
              ? "—"
              : compact(Number(row.original.supply))}
          </span>
        ),
      },
      {
        id: "pools",
        accessorKey: "pools",
        enableSorting: canSort,
        header: ({ column }) => <SortHeader column={column} title="Pools" />,
        meta: { label: "Liquidity pools" },
        cell: ({ row }) =>
          row.original.pools === null ? (
            <span>—</span>
          ) : (
            <Button
              variant="subtle-link"
              size="xs"
              className="h-auto p-0 tabular-nums"
              asChild
            >
              <Link
                href={
                  "/assets/" + encodeURIComponent(row.original.id) + "/pools"
                }
              >
                {number(row.original.pools)}
              </Link>
            </Button>
          ),
      },
      {
        id: "trend",
        header: period + "D price",
        enableSorting: false,
        meta: { label: period + "D price chart" },
        cell: ({ row }) => <AssetTrend row={row.original} />,
      },
      {
        id: "open",
        header: () => <span className="sr-only">Open asset</span>,
        enableHiding: false,
        enableSorting: false,
        cell: ({ row }) => (
          <Button variant="ghost" size="icon-sm" asChild>
            <Link
              href={"/assets/" + encodeURIComponent(row.original.id)}
              aria-label={
                "Explore " +
                row.original.code +
                " " +
                (row.original.issuer ? shorten(row.original.issuer, 4) : "")
              }
            >
              <ChevronRight />
            </Link>
          </Button>
        ),
      },
    ],
    [period, screen, canSort],
  );
  const sorting: SortingState = [
    {
      id: sort === "trusted_accounts" ? "trustlines" : "pools",
      desc: order === "desc",
    },
  ];
  // DataTable10's TanStack pattern, with sorting performed by Orion before pagination.
  // eslint-disable-next-line react-hooks/incompatible-library -- supplied TanStack v8 pattern
  const table = useReactTable({
    data: visibleRows,
    columns,
    getRowId: (row) => row.id,
    meta: { watched, onWatch } satisfies DirectoryMeta,
    getCoreRowModel: getCoreRowModel(),
    manualSorting: true,
    autoResetPageIndex: false,
    state: { sorting: canSort ? sorting : [], columnVisibility: visibility },
    onColumnVisibilityChange: setVisibility,
    onSortingChange: (updater) => {
      const next = typeof updater === "function" ? updater(sorting) : updater;
      const active = next[0];
      if (active)
        onSort(
          active.id === "pools" ? "liquidity_pools" : "trusted_accounts",
          active.desc ? "desc" : "asc",
        );
    },
  });
  const loadMore = async () => {
    if (visible < rows.length) setRevealed({ key: scope, count: visible + 20 });
    else if (continuation?.hasMore) {
      await continuation.loadMore();
      setRevealed({ key: scope, count: visible + 20 });
    }
  };
  return (
    <section
      className="flex min-w-0 flex-col"
      aria-label="Stellar asset directory"
      aria-busy={loading || continuation?.loadingMore || undefined}
    >
      <StatusBar
        actions={
          <>
            {actions}
            <DataTableViewOptions table={table} compact />
          </>
        }
      >
        {loading ? (
          <span className="flex items-center gap-2" role="status">
            <Spinner aria-label="Loading assets" />
            Loading assets…
          </span>
        ) : (
          toolbar
        )}
      </StatusBar>
      <Table className="table-fixed" aria-label="Stellar assets">
        <TableHeader>
          {table.getHeaderGroups().map((group) => (
            <TableRow key={group.id}>
              {group.headers.map((header) => (
                <TableHead
                  key={header.id}
                  className={
                    header.column.id === "asset"
                      ? "w-auto"
                      : header.column.id === "watch" ||
                          header.column.id === "open"
                        ? "w-10"
                        : header.column.id === "rank"
                          ? "w-9"
                          : header.column.id === "price"
                            ? "w-28 text-right sm:w-32"
                            : header.column.id === "trend" ||
                                header.column.id === "supply"
                              ? "w-32 text-right"
                              : header.column.id === "pools"
                                ? "w-20 text-right [&>button]:ml-auto"
                                : "w-28 text-right [&>button]:ml-auto"
                  }
                >
                  {flexRender(
                    header.column.columnDef.header,
                    header.getContext(),
                  )}
                </TableHead>
              ))}
            </TableRow>
          ))}
        </TableHeader>
        <TableBody>
          {loading
            ? Array.from({ length: 8 }, (_, i) => (
                <TableRow key={i} className="h-16">
                  {table.getVisibleLeafColumns().map((col) => (
                    <TableCell key={col.id}>
                      <Skeleton className="h-8 w-full" />
                    </TableCell>
                  ))}
                </TableRow>
              ))
            : table.getRowModel().rows.map((row) => (
                <TableRow key={row.id} className="h-16">
                  {row.getVisibleCells().map((cell) => (
                    <TableCell
                      key={cell.id}
                      className={
                        cell.column.id === "asset"
                          ? "min-w-0 overflow-hidden"
                          : cell.column.id === "watch" ||
                              cell.column.id === "open" ||
                              cell.column.id === "rank"
                            ? "px-2"
                            : "text-right [&>button]:ml-auto [&>div]:ml-auto"
                      }
                    >
                      {flexRender(
                        cell.column.columnDef.cell,
                        cell.getContext(),
                      )}
                    </TableCell>
                  ))}
                </TableRow>
              ))}
        </TableBody>
      </Table>
      {!loading && !continuation?.error && !rows.length && (
        <RecordEmpty
          title={empty}
          description={emptyDescription}
          action={emptyAction}
        />
      )}
      {!loading && rows.length > 0 && (
        <div className="border-t-[0.5px] border-split px-(--card-spacing)">
          <InfiniteScroll
            key={scope}
            hasMore={visible < rows.length || !!continuation?.hasMore}
            loading={continuation?.loadingMore}
            error={continuation?.loadError}
            onLoadMore={loadMore}
            count={Math.min(visible, rows.length)}
            label="assets"
          />
        </div>
      )}
    </section>
  );
}
