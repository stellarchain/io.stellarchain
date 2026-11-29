"use client";
import Link from "next/link";
import { useMemo, useRef } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardFooter } from "@/components/ui/card";
import {
  Table,
  TableHeader,
  TableHead,
  TableBody,
  TableCell,
  TableRow,
} from "@/components/ui/table";
import { useInfiniteExplorerRead } from "@/hooks/use-infinite-explorer-read";
import { useOperationRecords } from "@/hooks/use-operation-records";
import { operationRecordsPath } from "@/lib/operation-records-read";
import { RecordContinuation } from "./infinite-scroll";
import { RecordEmpty } from "./record-feed";
import { type Collection } from "@/lib/explorer-discovery";
import { type Ledger, number } from "@/lib/stellar-model";
import { EntityPreviewLink } from "./entity-controls";
import { ListToolbar, ViewMenu } from "./list-toolbar";
import { PageTitle, QueryError, PageLoading } from "./discovery-ui";
import { OperationRows } from "./operation-activity-row";
import { useStellar } from "./stellar-provider";
import type { EvidenceOperation } from "@/lib/transaction-evidence";
import { ExportRows } from "./export-rows";
import { LEDGER_COLUMNS, OPERATION_COLUMNS } from "@/lib/export-columns";
import { describeArchiveCoverage } from "@/lib/archive-coverage";
import { ArchiveCoverageNotice } from "./archive-coverage-notice";
export function HistoryPage({
  section,
}: {
  section: "ledgers" | "operations";
}) {
  const { now } = useStellar();
  const operationsRegion = useRef<HTMLDivElement>(null);
  const params = useSearchParams(),
    router = useRouter(),
    path = usePathname(),
    cursor = params.get("cursor") ?? "",
    operationRead = useOperationRecords(section === "operations" ? operationRecordsPath(false, cursor) : null),
    ledgerRead = useInfiniteExplorerRead<Collection<Ledger>>(
      section === "ledgers" ? `/ledgers?order=desc&limit=50${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}` : null,
      { keepLiveTail: true },
    ),
    read = section === "operations" ? operationRead : ledgerRead,
    rows = read.data?._embedded.records ?? [],
    label = section === "ledgers" ? "ledgers" : "operations",
    showFooter =
      rows.length > 0 ||
      Boolean(cursor) ||
      (!read.loading && (read.hasMore || read.loadingMore || !!read.loadError));
  const coverage = useMemo(() => read.data
    ? describeArchiveCoverage([read.data, ...(read.continuationPages ?? [])])
    : undefined, [read.data, read.continuationPages]);
  const exportScope = {
    title: section === "ledgers" ? "Ledger history" : "Operation history",
    filters: cursor ? [`from cursor ${cursor}`] : [],
    source: `/${section}`,
    order: "newest first",
    more: read.hasMore,
    truncated: coverage?.status === "partial" ? coverage.summary : undefined,
    notes: coverage?.status === "partial" ? coverage.notes.slice(1) : coverage?.notes,
  };
  const update = (value: string | null) => {
    const next = new URLSearchParams(params);
    if (value) next.set("cursor", value);
    else next.delete("cursor");
    router.push(`${path}?${next}`, { scroll: false });
  };
  return (
    <div className="explorer-page" ref={section === "operations" ? operationsRegion : undefined}
      role={section === "operations" ? "region" : undefined} aria-label={section === "operations" ? "Operation history" : undefined}
      tabIndex={section === "operations" ? -1 : undefined}>
      <PageTitle
        accent="page by page"
        description={section === "ledgers" ? "Closed ledgers from the available archive, 50 per request, newest first." : "Recorded operations from the available archive, 50 per request, newest first."}
      >
        {section === "ledgers" ? "Ledger history" : "Operation history"}
      </PageTitle>
      {/* Header row: a section title stands in for tabs on a page without them. */}
      <div className="flex flex-wrap items-center gap-(--explorer-section-gap)">
        <div className="flex min-w-0 flex-col">
          <h2 className="text-sm font-medium">
            {section === "ledgers" ? "Closed ledgers" : "Recorded operations"}
          </h2>
          <p className="text-xs text-muted-foreground">
            50 records per request · newest first
          </p>
        </div>
        <ListToolbar>
          <Button variant="outline" asChild>
            <Link href={`/${section}`}>Return to live activity</Link>
          </Button>
          {read.hasLatest && <Button variant="outline" onClick={read.showLatest}>Show latest</Button>}
          {section === "ledgers" ? (
            <ExportRows noun="ledgers" columns={LEDGER_COLUMNS} rows={rows.filter((row): row is Ledger => typeof row.sequence === "number")} file={["ledger-history"]} scope={exportScope} />
          ) : (
            <ExportRows noun="operations" columns={OPERATION_COLUMNS} rows={rows as EvidenceOperation[]} file={["operation-history"]} scope={exportScope} />
          )}
          <ViewMenu saveTitle={`${section} history`} />
        </ListToolbar>
      </div>
      <QueryError error={read.error} retry={read.retry} />
      {coverage && <ArchiveCoverageNotice coverage={coverage} />}
      <Card>
        <CardContent>
          {read.loading ? (
            <PageLoading />
          ) : !rows.length ? (
            !read.error && (
              <RecordEmpty
                title={`No ${label} returned`}
                description={`No ${label} were returned for this page.`}
              />
            )
          ) : section === "operations" ? (
            <OperationRows
              operations={rows as EvidenceOperation[]}
              now={now}
              label="Operation history"
            />
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>
                    {section === "ledgers" ? "Ledger" : "Operation"}
                  </TableHead>
                  <TableHead className="text-right">
                    {section === "ledgers" ? "Transactions" : "Action"}
                  </TableHead>
                  <TableHead className="text-right">
                    {section === "ledgers" ? "Operations" : "Source"}
                  </TableHead>
                  <TableHead className="text-right">
                    {section === "ledgers"
                      ? "Failed transactions"
                      : "Transaction"}
                  </TableHead>
                  <TableHead>UTC time</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows
                  .filter((r): r is Ledger => typeof r.sequence === "number")
                  .map((r) => (
                    <TableRow key={r.id}>
                      <TableCell>
                        <EntityPreviewLink
                          reference={{ kind: "ledger", id: String(r.sequence) }}
                        >
                          #{number(r.sequence)}
                        </EntityPreviewLink>
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        {number(
                          r.successful_transaction_count +
                            r.failed_transaction_count,
                        )}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        {number(r.operation_count)}
                      </TableCell>
                      <TableCell className={r.failed_transaction_count > 0 ? "text-right text-ios-red tabular-nums" : "text-right text-tertiary tabular-nums"}>
                        {number(r.failed_transaction_count)}
                      </TableCell>
                      <TableCell className="whitespace-nowrap">
                        {new Date(r.closed_at).toLocaleString("en-GB", {
                          timeZone: "UTC",
                        })}
                      </TableCell>
                    </TableRow>
                  ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
        {showFooter && (
          <CardFooter className="flex-wrap justify-between gap-3">
            <div className="flex gap-2">
              {cursor && (
                <Button variant="ghost" size="sm" onClick={() => update(null)}>
                  Back to latest
                </Button>
              )}
              <RecordContinuation
                read={read}
                count={rows.length}
                label={label}
                retryFocus={section === "operations" ? operationsRegion : undefined}
              />
            </div>
          </CardFooter>
        )}
      </Card>
    </div>
  );
}
