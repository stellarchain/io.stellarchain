"use client";
import { Fragment, useMemo, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import {
  flexRender,
  getCoreRowModel,
  useReactTable,
  type ColumnDef,
  type VisibilityState,
  type Updater,
} from "@tanstack/react-table";
import {
  FileCode2,
  ChevronDown,
  ChevronRight,
  Braces,
  Coins,
} from "lucide-react";
import {
  DataTableColumnHeader,
  DataTableViewOptions,
} from "@/components/data-table10";
import {
  Table,
  TableHeader,
  TableHead,
  TableRow,
  TableCell,
  TableBody,
} from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Skeleton } from "@/components/ui/skeleton";
import { WatchButton } from "./discovery-ui";
import { InfiniteScroll, type InfiniteReadState } from "./infinite-scroll";
import { RecordEmpty } from "./record-feed";
import { StatusBar } from "./list-toolbar";
import { ContractPreview } from "./contract-preview";
import {
  contractId,
  contractRowMetrics,
  type DirectoryContract,
} from "@/lib/contract-directory";
import { number, shorten } from "@/lib/stellar-model";
import { Address } from "./address";

const columnsKey = "stellarchain:contract-columns:v1",
  columnsEvent = "stellarchain-contract-columns";
const subscribeColumns = (cb: () => void) => {
  window.addEventListener("storage", cb);
  window.addEventListener(columnsEvent, cb);
  return () => {
    window.removeEventListener("storage", cb);
    window.removeEventListener(columnsEvent, cb);
  };
};
const snapshotColumns = () => {
  try {
    return localStorage.getItem(columnsKey) ?? "{}";
  } catch {
    return "{}";
  }
};
const screenSnapshot = () =>
  window.innerWidth >= 1280
    ? "wide"
    : window.innerWidth >= 1024
      ? "desktop"
      : window.innerWidth >= 768
        ? "tablet"
        : "mobile";
const subscribeScreen = (cb: () => void) => {
  window.addEventListener("resize", cb);
  return () => window.removeEventListener("resize", cb);
};
const optional = ["type", "callers", "success", "ledger"];
const numeric = ["calls", "callers", "success", "ledger"];
const widths: Record<string, number> = {
  rank: 40,
  expand: 36,
  watch: 36,
  type: 112,
  calls: 96,
  callers: 104,
  success: 112,
  ledger: 128,
  open: 48,
};
/** On phones the calls column also carries the success rate, on one line. */
const columnWidth = (id: string, screen: string) => (id === "calls" && screen === "mobile" ? 124 : (widths[id] ?? 100));
/** What the cells read at render time; see the note on `columns`. */
type Live = {
  open: string | null;
  watched: Set<string>;
  onWatch: (id: string) => void;
  labels: Record<string, string>;
  periodMetrics?: Record<string, ReturnType<typeof contractRowMetrics>>;
};
const live = (table: { options: { meta?: unknown } }) => table.options.meta as Live;

export function ContractDirectoryTable({
  records,
  loading,
  scope,
  read,
  watched,
  onWatch,
  labels,
  sort,
  order,
  onSort,
  toolbar,
  periodLabel = "24h",
  periodMetrics,
  unavailable = false,
  panel = false,
}: {
  records: DirectoryContract[];
  loading: boolean;
  scope: string;
  read?: InfiniteReadState;
  watched: Set<string>;
  onWatch: (id: string) => void;
  labels: Record<string, string>;
  sort: string;
  order: "asc" | "desc";
  onSort: (order: "asc" | "desc") => void;
  toolbar: React.ReactNode;
  periodLabel?: string;
  periodMetrics?: Record<string, ReturnType<typeof contractRowMetrics>>;
  unavailable?: boolean;
  /** Set when SectionTabs control this list (legacy directory). */
  panel?: boolean;
}) {
  const screen = useSyncExternalStore(
      subscribeScreen,
      screenSnapshot,
      () => "wide",
    ),
    raw = useSyncExternalStore(subscribeColumns, snapshotColumns, () => "{}");
  const defaults = useMemo(
    () => ({
      watch: screen !== "mobile",
      type: screen !== "mobile",
      callers: ["wide", "desktop"].includes(screen),
      success: screen !== "mobile",
      ledger: screen === "wide",
      open: screen !== "mobile",
    }),
    [screen],
  );
  const visibility = useMemo<VisibilityState>(() => {
    let parsed: Record<string, unknown> = {};
    try {
      parsed = JSON.parse(raw);
    } catch {}
    return {
      ...defaults,
      ...Object.fromEntries(
        Object.entries(parsed ?? {}).filter(
          ([key, value]) =>
            optional.includes(key) && typeof value === "boolean",
        ),
      ),
    };
  }, [raw, defaults]);
  const setVisibility = (updater: Updater<VisibilityState>) => {
    const next = typeof updater === "function" ? updater(visibility) : updater;
    try {
      localStorage.setItem(
        columnsKey,
        JSON.stringify(
          Object.fromEntries(
            Object.entries(next).filter(
              ([key, value]) =>
                optional.includes(key) &&
                value !== defaults[key as keyof typeof defaults],
            ),
          ),
        ),
      );
      window.dispatchEvent(new Event(columnsEvent));
    } catch {}
  };
  const [open, setOpen] = useState<string | null>(null),
    [reveal, setReveal] = useState({ scope: "", size: 20 });
  const size = reveal.scope === scope ? reveal.size : 20;
  const rows = useMemo(
    () => records.filter((row) => contractId(row)).slice(0, size),
    [records, size],
  );
  // Cells are rendered as components, so a new column definition re-mounts every
  // cell. What changes between polls (the open row, the watchlist, labels and
  // period metrics) therefore travels through the table's `meta`, and the
  // definitions only change with the screen, the sort and the period.
  const columns = useMemo<ColumnDef<DirectoryContract>[]>(
    () => [
      {
        id: "rank",
        header: "#",
        enableHiding: false,
        enableSorting: false,
        cell: ({ row }) => (
          <span className="font-mono text-xs text-muted-foreground">
            {row.index + 1}
          </span>
        ),
      },
      {
        id: "expand",
        enableHiding: false,
        enableSorting: false,
        header: () => <span className="sr-only">Preview</span>,
        cell: ({ row, table }) => (
          <Button
            size="icon-sm"
            variant="ghost"
            aria-label={
              (live(table).open === row.id ? "Close" : "Preview") + " contract " + row.id
            }
            aria-expanded={live(table).open === row.id}
            onClick={() => setOpen(live(table).open === row.id ? null : row.id)}
          >
            {live(table).open === row.id ? <ChevronDown /> : <ChevronRight />}
          </Button>
        ),
      },
      {
        id: "watch",
        enableHiding: false,
        enableSorting: false,
        header: () => <span className="sr-only">Watchlist</span>,
        cell: ({ row, table }) => (
          <WatchButton
            active={live(table).watched.has(row.id)}
            onClick={() => live(table).onWatch(row.id)}
            label={shorten(row.id, 4)}
          />
        ),
      },
      {
        id: "contract",
        header: "Contract",
        enableHiding: false,
        enableSorting: false,
        cell: ({ row, table }) => {
          const c = row.original,
            label = live(table).labels["contract:" + row.id],
            fn =
              c.function_mix_24h?.[0]?.function_name ??
              c.function_mix_24h?.[0]?.fn;
          return (
            <div className="flex min-w-0 items-center gap-2">
              <Avatar className="hidden rounded-lg sm:flex">
                <AvatarFallback className="rounded-lg">
                  {c.executable_type === "stellar_asset" ? (
                    <Coins />
                  ) : (
                    <Braces />
                  )}
                </AvatarFallback>
              </Avatar>
              <div className="flex min-w-0 flex-col gap-1">
                <Address id={row.id} />
                <span className="truncate text-xs text-muted-foreground">
                  {label
                    ? "Personal label"
                    : screen === "mobile"
                      ? (c.executable_type === "stellar_asset"
                          ? "Asset"
                          : "WASM") + (fn ? " · " + fn + "()" : "")
                      : fn
                        ? fn + "()"
                        : live(table).periodMetrics
                          ? "Contract address"
                          : "No retained function activity"}
                </span>
              </div>
            </div>
          );
        },
      },
      {
        id: "type",
        header: "Executable",
        enableSorting: false,
        cell: ({ row }) => (
          <Badge variant="outline">
            {row.original.executable_type === "stellar_asset"
              ? "Asset contract"
              : row.original.executable_type === "wasm"
                ? "WASM"
                : "Unknown"}
          </Badge>
        ),
      },
      {
        id: "calls",
        accessorKey: "invocations_24h",
        header: ({ column }) => (
          <DataTableColumnHeader
            column={column}
            title={"Calls · " + periodLabel}
          />
        ),
        enableHiding: false,
        cell: ({ row, table }) => {
          const m =
            live(table).periodMetrics?.[row.id] ?? contractRowMetrics(row.original);
          return (
            <div className="flex flex-col gap-1 tabular-nums">
              <span className="font-medium">
                {m.calls === null ? "—" : number(m.calls)}
              </span>
              {screen === "mobile" && (
                <span className="text-xs whitespace-nowrap text-muted-foreground">
                  {m.success === null
                    ? "—"
                    : m.success.toFixed(1) + "% success"}
                </span>
              )}
            </div>
          );
        },
      },
      {
        id: "callers",
        header: "Accounts · " + periodLabel,
        enableSorting: false,
        meta: { label: "Distinct callers" },
        cell: ({ row, table }) => {
          const n = (
            live(table).periodMetrics?.[row.id] ?? contractRowMetrics(row.original)
          ).callers;
          return (
            <span className="tabular-nums">{n === null ? "—" : number(n)}</span>
          );
        },
      },
      {
        id: "success",
        header: "Success · " + periodLabel,
        enableSorting: false,
        meta: { label: "Execution success" },
        cell: ({ row, table }) => {
          const m =
            live(table).periodMetrics?.[row.id] ?? contractRowMetrics(row.original);
          return (
            <span
              className="tabular-nums"
              title={
                m.failed === null
                  ? "Execution outcomes unavailable"
                  : number(m.failed) + " failed invocations"
              }
            >
              {m.success === null ? "—" : m.success.toFixed(2) + "%"}
            </span>
          );
        },
      },
      {
        id: "ledger",
        header:
          sort === "created_ledger" ? "Deployed ledger" : "Modified ledger",
        enableSorting: false,
        meta: {
          label:
            sort === "created_ledger" ? "Deployed ledger" : "Modified ledger",
        },
        cell: ({ row }) => {
          const ledger =
            sort === "created_ledger"
              ? row.original.created_ledger
              : row.original.last_modified_ledger;
          return ledger ? (
            <Link
              className="font-mono text-xs text-primary hover:underline"
              href={"/ledgers/" + ledger}
            >
              #{number(ledger)}
            </Link>
          ) : (
            "—"
          );
        },
      },
      {
        id: "open",
        header: "Code",
        enableSorting: false,
        enableHiding: false,
        cell: ({ row }) => (
          <Button variant="ghost" size="icon-sm" asChild>
            <Link
              prefetch={false}
              aria-label={"Inspect code for contract " + row.id}
              href={"/contracts/" + row.id + "/code"}
            >
              <FileCode2 />
            </Link>
          </Button>
        ),
      },
    ],
    [screen, sort, periodLabel],
  );
  // eslint-disable-next-line react-hooks/incompatible-library -- installed TanStack v8 DataTable10 pattern
  const table = useReactTable({
    data: rows,
    columns,
    getRowId: (row) => row.contract_id,
    getCoreRowModel: getCoreRowModel(),
    meta: { open, watched, onWatch, labels, periodMetrics } satisfies Live,
    manualSorting: true,
    autoResetPageIndex: false,
    state: {
      columnVisibility: visibility,
      sorting:
        sort === "invocations_24h"
          ? [{ id: "calls", desc: order === "desc" }]
          : [],
    },
    onColumnVisibilityChange: setVisibility,
    onSortingChange: (updater) => {
      const current =
        sort === "invocations_24h"
          ? [{ id: "calls", desc: order === "desc" }]
          : [];
      const next = typeof updater === "function" ? updater(current) : updater;
      if (next[0]) onSort(next[0].desc ? "desc" : "asc");
    },
  });
  const loadMore = async () => {
    if (size < records.length) setReveal({ scope, size: size + 20 });
    else if (read?.hasMore) {
      await read.loadMore();
      setReveal({ scope, size: size + 20 });
    }
  };
  const minWidth = table
    .getVisibleLeafColumns()
    .reduce(
      (sum, column) =>
        sum +
        (column.id === "contract"
          ? screen === "mobile"
            ? 112
            : 128
          : columnWidth(column.id, screen)),
      0,
    );
  return (
    <section
      id="contract-directory-results"
      role={panel ? "tabpanel" : undefined}
      className="min-w-0"
      aria-label="Contract directory"
      aria-busy={loading || read?.loadingMore || undefined}
    >
      <StatusBar actions={<DataTableViewOptions table={table} compact />}>
        {toolbar}
      </StatusBar>
      <Table
        className="table-fixed"
        style={{ minWidth }}
        aria-label="Stellar contracts"
      >
        <TableHeader>
          {table.getHeaderGroups().map((group) => (
            <TableRow key={group.id}>
              {group.headers.map((header) => (
                <TableHead
                  key={header.id}
                  style={
                    header.id === "contract"
                      ? undefined
                      : { width: columnWidth(header.id, screen) }
                  }
                  className={
                    numeric.includes(header.id)
                      ? "text-right [&>button]:ml-auto"
                      : ""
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
            ? Array.from({ length: 20 }, (_, i) => (
                <TableRow key={i} className="h-16">
                  {table.getVisibleLeafColumns().map((column) => (
                    <TableCell key={column.id}>
                      <Skeleton className="h-5 w-full" />
                    </TableCell>
                  ))}
                </TableRow>
              ))
            : table.getRowModel().rows.map((row) => (
                <Fragment key={row.id}>
                  <TableRow
                    className="h-16 cursor-pointer"
                    tabIndex={0}
                    onClick={(event) => {
                      if (
                        event.target instanceof Element &&
                        !event.target.closest("a,button,input")
                      )
                        setOpen(open === row.id ? null : row.id);
                    }}
                    onKeyDown={(event) => {
                      if (
                        event.target === event.currentTarget &&
                        ["Enter", " "].includes(event.key)
                      ) {
                        event.preventDefault();
                        setOpen(open === row.id ? null : row.id);
                      }
                    }}
                  >
                    {row.getVisibleCells().map((cell) => (
                      <TableCell
                        key={cell.id}
                        className={
                          cell.column.id === "contract"
                            ? "min-w-0 overflow-hidden"
                            : ["expand", "watch", "open"].includes(
                                  cell.column.id,
                                )
                              ? "px-1"
                              : numeric.includes(cell.column.id)
                                ? "text-right"
                                : undefined
                        }
                      >
                        {flexRender(
                          cell.column.columnDef.cell,
                          cell.getContext(),
                        )}
                      </TableCell>
                    ))}
                  </TableRow>
                  {open === row.id && (
                    <TableRow className="bg-muted/30 hover:bg-muted/30">
                      <TableCell
                        colSpan={table.getVisibleLeafColumns().length}
                        className="whitespace-normal p-0"
                      >
                        <ContractPreview contract={row.original} />
                      </TableCell>
                    </TableRow>
                  )}
                </Fragment>
              ))}
        </TableBody>
      </Table>
      {!loading && !unavailable && !read?.error && !rows.length && (
        <RecordEmpty
          className="border-t"
          title="No matching contracts"
          description="Try another contract ID or filter, or save contracts to your watchlist."
        />
      )}
      {!loading && rows.length > 0 && (
        <div className="border-t px-(--card-spacing)">
          <InfiniteScroll
            key={scope}
            count={Math.min(size, records.length)}
            label="contracts"
            hasMore={size < records.length || !!read?.hasMore}
            loading={read?.loadingMore}
            error={read?.loadError}
            onLoadMore={loadMore}
          />
        </div>
      )}
    </section>
  );
}
