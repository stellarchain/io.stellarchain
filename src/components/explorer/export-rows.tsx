"use client";

import { EXPLORER_NETWORK } from "@/lib/orion-origin.mjs";
import { useState } from "react";
import { ArrowDownload16Regular, Warning16Regular } from "@fluentui/react-icons";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { csvFileName, exportNotes, toCsv, type CsvColumn, type ExportScope } from "@/lib/csv";
import { trackExplorerAction } from "@/lib/google-events";
import { number } from "@/lib/stellar-model";

/** The file name and contents stay in the browser. */
export function downloadCsv(name: string, csv: string) {
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  // The download has its own reference by the next task.
  setTimeout(() => URL.revokeObjectURL(url), 0);
  trackExplorerAction("csv_download");
}

/**
 * The export control of a list: downloads exactly the rows the list has
 * loaded, as CSV. It states the scope before the download (how many rows,
 * which filters, whether the list goes on) and writes the same facts into the
 * file. In a table's `StatusBar` use `compact` (28px); in a tab row it is a
 * 32px icon button.
 */
export function ExportRows<Row>({
  columns,
  rows,
  scope,
  file,
  noun,
  compact = false,
}: {
  columns: readonly CsvColumn<Row>[];
  rows: readonly Row[];
  /** What the rows are and where they came from; `more` says whether the list continues. */
  scope: ExportScope;
  /** File name parts after the network, e.g. `["account-GABC", "transactions"]`. */
  file: readonly string[];
  /** Plural name of a row, e.g. "transactions". */
  noun: string;
  compact?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const label = `Export loaded ${noun} as CSV`;
  const download = () => {
    const at = new Date();
    downloadCsv(csvFileName([`stellar-${EXPLORER_NETWORK.id}`, ...file, `${rows.length}-rows`], at), toCsv({ columns, rows, notes: exportNotes(scope, rows.length, at) }));
    setOpen(false);
  };
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        {compact ? (
          <Button variant="ghost" size="sm" aria-label={label} title={label} disabled={!rows.length} data-slot="export-rows">
            <ArrowDownload16Regular data-icon="inline-start" />
            Export
          </Button>
        ) : (
          <Button variant="ghost" size="icon" aria-label={label} title={label} disabled={!rows.length} data-slot="export-rows">
            <ArrowDownload16Regular />
          </Button>
        )}
      </PopoverTrigger>
      <PopoverContent align="end" className="flex w-72 flex-col gap-3 text-sm" aria-label="Export as CSV">
        <div className="flex flex-col gap-1">
          <p className="font-medium text-heading">Export as CSV</p>
          <p className="text-xs text-muted-foreground">
            <span className="tabular-nums">{number(rows.length)}</span> {rows.length === 1 ? noun.replace(/s$/, "") : noun} loaded in this list
            {scope.filters?.length ? `, with ${scope.filters.join("; ")}` : ""}.
          </p>
        </div>
        {(scope.truncated || scope.more === true) && (
          <p className="flex gap-2 rounded-lg bg-ios-orange/12 p-2 text-xs text-heading" data-slot="export-incomplete">
            <Warning16Regular className="mt-0.5 size-3.5 shrink-0 text-ios-orange" aria-hidden="true" />
            <span>{scope.truncated ?? "The list is longer than this file. Load more rows first to include them; the file says it is incomplete."}</span>
          </p>
        )}
        <Button size="sm" onClick={download}>
          <ArrowDownload16Regular data-icon="inline-start" />
          Download CSV
        </Button>
        <p className="text-xs text-muted-foreground">Exact values from the API. Scope, time and source are written at the top of the file.</p>
      </PopoverContent>
    </Popover>
  );
}
