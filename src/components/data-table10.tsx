"use client";

import type { Column, Table as TableType } from "@tanstack/react-table";
import {
  ArrowDown16Regular,
  ArrowUp16Regular,
  ChevronUpDown16Regular,
  LayoutColumnThree16Regular,
} from "@fluentui/react-icons";
import { cn } from "@/lib/utils";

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

// The two parts of the supplied DataTable10 block the explorer's tables use.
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
        <ArrowDown16Regular />
      ) : sorted === "asc" ? (
        <ArrowUp16Regular />
      ) : (
        <ChevronUpDown16Regular />
      )}
    </Button>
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
          <LayoutColumnThree16Regular />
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
