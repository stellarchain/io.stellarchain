"use client";
import { useMemo } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { spamCounts, spamReasons } from "@/lib/spam";
import { useSpamContext } from "@/hooks/use-spam-context";
import { HistoryFilters, spamHidden } from "./history-filters";
import { Button } from "@/components/ui/button";
import { cachedRead } from "@/hooks/use-explorer-query";
import { useInfiniteExplorerRead } from "@/hooks/use-infinite-explorer-read";
import { RecordContinuation } from "./infinite-scroll";
import { RecordEmpty, RecordFeed, RecordStatus } from "./record-feed";
import type { Collection } from "@/lib/explorer-discovery";
import { number } from "@/lib/stellar-model";
import { matchesResult } from "@/lib/record-filters";
import { operationFamily, operationDescription } from "@/lib/entity-breakdown";
import {
  type EvidenceOperation,
} from "@/lib/transaction-evidence";
import { OperationRows } from "./operation-activity-row";
import { useStellar } from "./stellar-provider";
import { ExportRows } from "./export-rows";
import { OPERATION_COLUMNS, exportEntity } from "@/lib/export-columns";
import {
  ledgerOperationOrderingValue, parseLedgerOperationPage, validateLedgerOperationContinuation,
} from "@/lib/ledger-operation-read";

const readLedgerOperationPage = (path: string, fresh = false) =>
  cachedRead(path, fresh, value => parseLedgerOperationPage(value, path));

const verifyLedgerContinuation = (first: Collection<EvidenceOperation>, next: Collection<EvidenceOperation>) =>
  validateLedgerOperationContinuation(first._embedded.records, next._embedded.records);

export function ScopedOperations({
  path,
  title = "Operations",
  description = "No operations have been recorded for this scope.",
}: {
  path: string;
  title?: string;
  description?: string;
}) {
  const { now } = useStellar();
  const params = useSearchParams(),
    router = useRouter(),
    pathname = usePathname(),
    cursor = params.get("operations_cursor") ?? "",
    family = params.get("op_family") ?? "all",
    query = params.get("op_query") ?? "",
    result = params.get("op_result") ?? "all",
    hideSpam = spamHidden(params.get("spam"));
  const spamContext = useSpamContext();
  const update = (values: Record<string, string | null>) => {
    const next = new URLSearchParams(params);
    Object.entries(values).forEach(([k, v]) =>
      v === null ? next.delete(k) : next.set(k, v),
    );
    router.replace(`${pathname}?${next}`, { scroll: false });
  };
  const read = useInfiniteExplorerRead<Collection<EvidenceOperation>>(
      `${path}?limit=50&order=desc&include_failed=true${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`,
      {
        keepLiveTail: true,
        read: readLedgerOperationPage,
        validateNext: verifyLedgerContinuation,
        orderingValue: ledgerOperationOrderingValue,
      },
    );
  const rows = useMemo(() => read.data?._embedded.records ?? [], [read.data]);
  const matching = rows.filter(
      (op) =>
        (family === "all" || operationFamily(op.type) === family) &&
        matchesResult(op.transaction_successful, result) &&
        (!query ||
          `${op.id} ${op.source_account} ${op.transaction_hash} ${operationDescription(op).text}`
            .toLowerCase()
            .includes(query.toLowerCase())),
    ),
    filtering = Boolean(query) || family !== "all" || result !== "all";
  const reasons = useMemo(() => spamReasons(rows, spamContext), [rows, spamContext]);
  const spam = spamCounts(matching.map((op) => reasons.get(op.id)));
  const filtered = hideSpam ? matching.filter((op) => !reasons.has(op.id)) : matching;
  const scope = exportEntity(path);
  return (
    <RecordFeed
      label={title}
      controls={
        read.data && (
          <div className="flex min-w-0 flex-1 flex-wrap items-center justify-between gap-2">
            <span className="tabular-nums">
              {number(filtered.length)} loaded{filtering ? " and matching" : ""} · {read.hasMore ? "older operations load below" : "the list ends here"}
            </span>
            <HistoryFilters spam={{ hidden: hideSpam, ...spam, onChange: (hide) => update({ spam: hide ? null : "show" }), airdropsChecked: spamContext.directoryReady }} />
          </div>
        )
      }
      actions={
        read.data && (
          <ExportRows
            compact
            noun="operations"
            columns={OPERATION_COLUMNS}
            rows={filtered}
            file={[...scope.file, "operations"]}
            scope={{
              title,
              entity: scope.entity,
              filters: [...(family === "all" ? [] : [`family: ${family}`]), ...(result === "all" ? [] : [`result: ${result}`]), ...(query ? [`search: "${query}"`] : []), ...(hideSpam && spam.total ? [`likely spam hidden: ${spam.total}`] : []), ...(cursor ? [`from cursor ${cursor}`] : [])],
              source: path,
              order: "newest first",
              more: read.hasMore,
            }}
          />
        )
      }
      notice={
        <RecordStatus
          label="operations"
          error={read.error}
          retry={read.retry}
          stale={read.stale}
        />
      }
      busy={read.loading || read.loadingMore}
      loading={read.loading}
      loadingLabel="Loading operations"
      count={filtered.length}
      empty={
        read.error ? undefined : rows.length ? (
          <RecordEmpty
            filtered
            title={hideSpam && spam.total && !filtered.length ? "Only likely spam so far" : "No matching operations"}
            description="Nothing loaded matches these filters. Older operations load as you scroll."
            action={
              hideSpam && spam.total ? (
                <Button variant="outline" size="sm" onClick={() => update({ spam: "show" })}>
                  Show spam
                </Button>
              ) : filtering && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() =>
                    update({ op_family: null, op_query: null, op_result: null })
                  }
                >
                  Clear filters
                </Button>
              )
            }
          />
        ) : (
          <RecordEmpty
            title="No operations returned"
            description={description}
          />
        )
      }
      summary={`${number(filtered.length)} of ${number(rows.length)} loaded operations${hideSpam && spam.total ? ` · ${number(spam.total)} likely spam hidden` : ""}`}
      more={
        <div className="flex flex-wrap items-center justify-center gap-2 empty:hidden">
          {cursor && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => update({ operations_cursor: null })}
            >
              Back to latest
            </Button>
          )}
          <RecordContinuation
            read={read}
            count={filtered.length}
            label="operations"
          />
        </div>
      }
    >
      <OperationRows operations={filtered} now={now} label={title} spam={hideSpam ? undefined : reasons} />
    </RecordFeed>
  );
}
