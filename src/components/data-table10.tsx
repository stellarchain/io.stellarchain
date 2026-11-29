"use client";

import type {
  ColumnFiltersState,
  VisibilityState,
} from "@tanstack/react-table";
import {
  type Column,
  type ColumnDef,
  flexRender,
  getCoreRowModel,
  getFilteredRowModel,
  getPaginationRowModel,
  getSortedRowModel,
  type SortingState,
  type Table as TableType,
  useReactTable,
} from "@tanstack/react-table";
import {
  ArrowDown,
  ArrowUp,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  ChevronsUpDown,
  Columns3,
} from "lucide-react";
import * as React from "react";
import { cn } from "cn";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Card } from "@/components/ui/card";
import { PageLoading } from "@/components/explorer/discovery-ui";
import {
  RecordContinuation,
  type InfiniteReadState,
} from "@/components/explorer/infinite-scroll";
import { RecordEmpty } from "@/components/explorer/record-feed";
import { recordIdentity } from "@/lib/infinite-records";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
type UseDataTableOptions<TData> = {
  data: Array<TData>;
  columns: Array<ColumnDef<TData, unknown>>;
  getRowId?: (row: TData) => string;
  initialSorting?: SortingState;
  initialGlobalFilter?: string;
  initialFilters?: ColumnFiltersState;
  initialVisibility?: VisibilityState;
  pageSize?: number;
};

export function useDataTable<TData>(options: UseDataTableOptions<TData>) {
  const {
    data,
    columns,
    getRowId,
    initialSorting = [],
    initialFilters = [],
    initialGlobalFilter = "",
    initialVisibility = {},
    pageSize = 10,
  } = options;

  const [sorting, setSorting] = React.useState<SortingState>(initialSorting);
  const [columnFilters, setColumnFilters] =
    React.useState<ColumnFiltersState>(initialFilters);
  const [globalFilter, setGlobalFilter] =
    React.useState<string>(initialGlobalFilter);
  const [columnVisibility, setColumnVisibility] =
    React.useState<VisibilityState>(initialVisibility);

  // eslint-disable-next-line react-hooks/incompatible-library -- Supplied TanStack v8 block; React Compiler is not enabled.
  const table = useReactTable({
    data,
    columns,
    getRowId,
    autoResetPageIndex: false,
    initialState: { pagination: { pageIndex: 0, pageSize } },
    state: { sorting, columnFilters, globalFilter, columnVisibility },
    onSortingChange: setSorting,
    onColumnFiltersChange: setColumnFilters,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getFilteredRowModel: getFilteredRowModel(),
    getPaginationRowModel: getPaginationRowModel(),
    onGlobalFilterChange: setGlobalFilter,
    onColumnVisibilityChange: setColumnVisibility,
  });

  return {
    table,
    columnFilters,
    setColumnFilters,
    sorting,
    setSorting,
    globalFilter,
    setGlobalFilter,
    columnVisibility,
    setColumnVisibility,
  };
}

type DataTableColumnHeaderProps<TData, TValue> = {
  column: Column<TData, TValue>;
  title: string;
};

export const DataTableColumnHeader = <TData, TValue>({
  column,
  title,
}: DataTableColumnHeaderProps<TData, TValue>) => {
  const canSort = column.getCanSort();
  const sorted = column.getIsSorted();

  if (!canSort) {
    return (
      <span className="flex h-8 items-center text-xs font-normal text-muted-foreground">
        {title}
      </span>
    );
  }

  return (
    <Button
      variant="ghost"
      size="sm"
      // One header style: sortable and plain labels differ only by the sort glyph.
      className={cn("-ml-2.5 px-2.5 text-xs font-normal text-muted-foreground hover:text-foreground", sorted && "text-foreground")}
      onClick={() => column.toggleSorting(sorted === "asc")}
    >
      <span>{title}</span>
      {sorted === "desc" ? (
        <ArrowDown />
      ) : sorted === "asc" ? (
        <ArrowUp />
      ) : (
        <ChevronsUpDown />
      )}
    </Button>
  );
};

type DataTablePaginationProps<TData> = {
  table: TableType<TData>;
  pageSizeOptions?: number[];
};

export const DataTablePagination = <TData,>({
  table,
  pageSizeOptions = [10, 20, 30, 40, 50],
}: DataTablePaginationProps<TData>) => {
  const currentPage = table.getState().pagination.pageIndex;
  const pageSize = table.getState().pagination.pageSize;
  const totalRows = table.getFilteredRowModel().rows.length;
  const pageCount = table.getPageCount();

  const startRow = currentPage * pageSize + 1;
  const endRow = Math.min((currentPage + 1) * pageSize, totalRows);

  const relevantPageSizes = [...new Set([...pageSizeOptions, pageSize])]
    .sort((a, b) => a - b)
    .filter((size) => size <= totalRows || size === pageSize);

  return (
    <div className="flex flex-col gap-4 px-2 py-4 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex-1 text-center text-sm text-muted-foreground sm:text-left">
        <span className="font-medium">
          {totalRows === 0 ? (
            "No results"
          ) : (
            <>
              Showing {startRow} to {endRow} of {totalRows}{" "}
              {totalRows === 1 ? "row" : "rows"}
            </>
          )}
        </span>
      </div>

      <div className="flex flex-col items-center gap-4 sm:flex-row sm:gap-6 lg:gap-8">
        <div className="flex items-center gap-2">
          <p className="text-sm font-medium whitespace-nowrap">Rows per page</p>
          <Select
            value={`${pageSize}`}
            onValueChange={(value) => {
              table.setPageSize(Number(value));
            }}
            disabled={totalRows === 0}
          >
            <SelectTrigger className="h-8 w-[70px]" aria-label="Rows per page">
              <SelectValue placeholder={pageSize} />
            </SelectTrigger>
            <SelectContent side="top">
              <SelectGroup>
                {relevantPageSizes.map((size) => (
                  <SelectItem key={size} value={`${size}`}>
                    {size}
                  </SelectItem>
                ))}
              </SelectGroup>
            </SelectContent>
          </Select>
        </div>

        <div className="flex items-center gap-4">
          <div className="text-sm font-medium whitespace-nowrap">
            Page {currentPage + 1} of {Math.max(1, pageCount)}
          </div>

          <div className="flex items-center gap-1">
            <Button
              variant="outline"
              size="icon"
              className="hidden lg:flex"
              onClick={() => table.setPageIndex(0)}
              disabled={currentPage === 0 || totalRows === 0}
              aria-label="Go to first page"
            >
              <ChevronsLeft />
            </Button>
            <Button
              variant="outline"
              size="icon"
              onClick={() => table.previousPage()}
              disabled={!table.getCanPreviousPage()}
              aria-label="Go to previous page"
            >
              <ChevronLeft />
            </Button>
            <Button
              variant="outline"
              size="icon"
              onClick={() => table.nextPage()}
              disabled={!table.getCanNextPage()}
              aria-label="Go to next page"
            >
              <ChevronRight />
            </Button>
            <Button
              variant="outline"
              size="icon"
              className="hidden lg:flex"
              onClick={() => table.setPageIndex(pageCount - 1)}
              disabled={currentPage === pageCount - 1 || totalRows === 0}
              aria-label="Go to last page"
            >
              <ChevronsRight />
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
};

interface DataTableViewOptionsProps<TData> {
  table: TableType<TData>;
  compact?: boolean;
  /** Keep Reset available when stored choices make every optional column visible. */
  hasColumnOverrides?: boolean;
}

export function DataTableViewOptions<TData>({
  table,
  compact = false,
  hasColumnOverrides = false,
}: DataTableViewOptionsProps<TData>) {
  const columns = table.getAllColumns().filter((column) => column.getCanHide());

  const hiddenCount = columns.filter((col) => !col.getIsVisible()).length;
  const hasHiddenColumns = hiddenCount > 0;

  const handleResetColumns = () => {
    table.resetColumnVisibility();
  };

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant={compact ? "ghost" : "outline"}
          size={compact ? "icon-sm" : "sm"}
          aria-label={compact ? "Choose table columns" : undefined}
        >
          <Columns3 />
          {!compact && <span>View</span>}
          {hasHiddenColumns && !compact && (
            <Badge variant="secondary" className="h-4 min-w-4 px-1">
              {hiddenCount}
            </Badge>
          )}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-[200px]">
        <DropdownMenuGroup>
          <DropdownMenuLabel className="flex items-center justify-between">
            <span>Toggle columns</span>
            {(hasHiddenColumns || hasColumnOverrides) && (
              <Button
                variant="ghost"
                size="sm"
                onClick={handleResetColumns}
                className="h-auto p-1"
              >
                Reset
              </Button>
            )}
          </DropdownMenuLabel>
          <DropdownMenuSeparator />
          {columns.length === 0 ? (
            <div className="px-2 py-4 text-center text-sm text-muted-foreground">
              No columns available
            </div>
          ) : (
            columns.map((column) => {
              // Get label from meta or fallback to formatted column.id
              const label =
                (column.columnDef.meta as { label?: string })?.label ||
                (typeof column.columnDef.header === "string"
                  ? column.columnDef.header
                  : column.id.charAt(0).toUpperCase() +
                    column.id
                      .slice(1)
                      .replaceAll("_", " ")
                      .replace(/([A-Z])/g, " $1"));

              return (
                <DropdownMenuCheckboxItem
                  key={column.id}
                  checked={column.getIsVisible()}
                  onCheckedChange={(value) => column.toggleVisibility(!!value)}
                >
                  {label}
                </DropdownMenuCheckboxItem>
              );
            })
          )}
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

interface DataTableToolbarProps<TData> extends React.ComponentProps<"div"> {
  table: TableType<TData>;
  showViewOptions?: boolean;
}

export const DataTableToolbar = <TData,>({
  table,
  children,
  className,
  showViewOptions = true,
  ...props
}: DataTableToolbarProps<TData>) => {
  return (
    <div
      className={cn("flex items-center justify-between gap-2 py-4", className)}
      {...props}
    >
      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
        {children}
      </div>
      {showViewOptions && <DataTableViewOptions table={table} />}
    </div>
  );
};

// Data-only adaptation of the supplied block: same markup and utility classes.
export function DataTable10<TData>({
  data,
  columns,
  title,
  description,
  className,
  compact = false,
  loading = false,
  hideHeading = false,
  hideSearch = false,
  toolbarActions,
  initialSorting,
  continuation,
  renderRecords,
}: {
  data: TData[];
  columns: ColumnDef<TData>[];
  title: string;
  description?: string;
  className?: string;
  compact?: boolean;
  loading?: boolean;
  hideHeading?: boolean;
  hideSearch?: boolean;
  toolbarActions?: React.ReactNode;
  initialSorting?: SortingState;
  continuation?: InfiniteReadState;
  renderRecords?: (rows: TData[]) => React.ReactNode;
}) {
  const { table } = useDataTable({
    data,
    columns,
    pageSize: compact ? 7 : 15,
    initialSorting,
    getRowId: recordIdentity,
  });
  const Toolbar = (
    <DataTableToolbar table={table} showViewOptions={!renderRecords}>
      {toolbarActions}
      <Input
        placeholder="Filter loaded records…"
        aria-label={`Filter ${title.toLowerCase()}`}
        value={(table.getState().globalFilter as string) ?? ""}
        onChange={(event) => {
          table.setGlobalFilter(event.target.value);
          table.setPageIndex(0);
        }}
        className="h-8 w-full sm:max-w-64"
      />
    </DataTableToolbar>
  );
  const filter = (table.getState().globalFilter as string) ?? "";
  const Empty = (
    <RecordEmpty
      filtered={data.length > 0}
      title={data.length ? "No matching records" : "No records returned"}
      description={
        data.length
          ? "Try another search or clear your filters."
          : "There are no records to show yet."
      }
      action={
        filter && (
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              table.setGlobalFilter("");
              table.setPageIndex(0);
            }}
          >
            Clear search
          </Button>
        )
      }
    />
  );
  return (
    <section className={cn("min-w-0", className)} aria-label={title}>
      {!compact && !hideHeading && (
        <div className="mb-4 text-left">
          <h1 className="display-title text-3xl sm:text-4xl">{title}</h1>
          {description && (
            <p className="mt-2 text-sm text-muted-foreground">
              {description}
            </p>
          )}
        </div>
      )}
      {!compact && !hideSearch && Toolbar}
      <Card className="min-w-0 gap-0 py-0">
        {renderRecords ? (
          table.getPrePaginationRowModel().rows.length ? (
            renderRecords(
              (compact
                ? table.getPrePaginationRowModel().rows.slice(0, 7)
                : table.getPrePaginationRowModel().rows
              ).map((row) => row.original),
            )
          ) : loading ? (
            <PageLoading />
          ) : (
            !continuation?.error && Empty
          )
        ) : (
          <Table
            aria-label={title}
            className="[&_td:first-child]:pl-4 [&_td:last-child]:pr-4 [&_th:first-child]:pl-4 [&_th:last-child]:pr-4"
          >
            <TableHeader>
              {table.getHeaderGroups().map((headerGroup) => (
                <TableRow key={headerGroup.id}>
                  {headerGroup.headers.map((header) => (
                    <TableHead key={header.id}>
                      {header.isPlaceholder
                        ? null
                        : flexRender(
                            header.column.columnDef.header,
                            header.getContext(),
                          )}
                    </TableHead>
                  ))}
                </TableRow>
              ))}
            </TableHeader>
            <TableBody>
              {table.getPrePaginationRowModel().rows.length ? (
                (compact
                  ? table.getPrePaginationRowModel().rows.slice(0, 7)
                  : table.getPrePaginationRowModel().rows
                ).map((row) => (
                  <TableRow key={row.id} data-record-id={String(row.id)}>
                    {row.getVisibleCells().map((cell) => (
                      <TableCell key={cell.id}>
                        {flexRender(
                          cell.column.columnDef.cell,
                          cell.getContext(),
                        )}
                      </TableCell>
                    ))}
                  </TableRow>
                ))
              ) : loading ? (
                <TableRow>
                  <TableCell colSpan={columns.length} className="p-0">
                    <PageLoading />
                  </TableCell>
                </TableRow>
              ) : (
                !continuation?.error && (
                  <TableRow className="hover:bg-transparent">
                    <TableCell colSpan={columns.length} className="p-0">
                      {Empty}
                    </TableCell>
                  </TableRow>
                )
              )}
            </TableBody>
          </Table>
        )}
      </Card>
      {!compact && continuation && (
        <RecordContinuation
          read={continuation}
          count={table.getFilteredRowModel().rows.length}
        />
      )}
    </section>
  );
}
