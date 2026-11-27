"use client";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Button } from "@/components/ui/button";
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
    result = params.get("op_result") ?? "all";
  const update = (values: Record<string, string | null>) => {
    const next = new URLSearchParams(params);
    Object.entries(values).forEach(([k, v]) =>
      v === null ? next.delete(k) : next.set(k, v),
    );
    router.replace(`${pathname}?${next}`, { scroll: false });
  };
  const read = useInfiniteExplorerRead<Collection<EvidenceOperation>>(
      `${path}?limit=50&order=desc&include_failed=true${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`,
    ),
    rows = read.data?._embedded.records ?? [],
    filtered = rows.filter(
      (op) =>
        (family === "all" || operationFamily(op.type) === family) &&
        matchesResult(op.transaction_successful, result) &&
        (!query ||
          `${op.id} ${op.source_account} ${op.transaction_hash} ${operationDescription(op).text}`
            .toLowerCase()
            .includes(query.toLowerCase())),
    ),
    filtering = Boolean(query) || family !== "all" || result !== "all";
  return (
    <RecordFeed
      label={title}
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
            title="No matching operations"
            description="Nothing loaded matches these filters. Older operations load as you scroll."
            action={
              filtering && (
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
      summary={`${number(filtered.length)} of ${number(rows.length)} loaded operations`}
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
      <OperationRows operations={filtered} now={now} label={title} />
    </RecordFeed>
  );
}
