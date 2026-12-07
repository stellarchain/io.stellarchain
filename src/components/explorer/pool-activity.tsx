"use client";

import { Pulse20Regular } from "@fluentui/react-icons";
import { useCallback } from "react";
import { cachedRead } from "@/hooks/use-explorer-query";
import { useInfiniteExplorerRead } from "@/hooks/use-infinite-explorer-read";
import { Button } from "@/components/ui/button";
import { operationDescription } from "@/lib/entity-breakdown";
import { parsePoolActivityPage, poolActivityPath } from "@/lib/pool-activity";
import { InfiniteScroll } from "./infinite-scroll";
import { RecordEmpty, RecordFeed, RecordStatus } from "./record-feed";
import {
  ListToolbar,
  SelectField,
  TabFilters,
  TabSearch,
  ViewMenu,
  useListQuery,
} from "./list-toolbar";
import { OperationRows } from "./operation-activity-row";
import { useStellar } from "./stellar-provider";

const KINDS = ["payments", "liquidity"] as const;

function usePoolActivityQuery() {
  const { params, change } = useListQuery();
  const raw = params.get("pool_ops") ?? "";
  const kind = (KINDS as readonly string[]).includes(raw) ? raw : "all";
  return { kind, query: params.get("op_query") ?? "", change };
}

export function PoolActivity({ id }: { id: string }) {
  const { now } = useStellar();
  const { kind, query, change } = usePoolActivityQuery();
  const readPage = useCallback((path: string, fresh?: boolean) =>
    cachedRead(path, fresh, value => parsePoolActivityPage(value, path)), []);
  const read = useInfiniteExplorerRead(poolActivityPath(id), { keepLiveTail: true, read: readPage });
  const rows = read.data?._embedded.records ?? [];
  const needle = query.trim().toLowerCase();
  const filtered = rows.filter(
    (op) =>
      (kind === "all" ||
        (kind === "liquidity"
          ? op.type.startsWith("liquidity_pool_")
          : op.type.startsWith("path_payment_"))) &&
      (!needle ||
        `${op.id} ${op.source_account} ${op.transaction_hash} ${operationDescription(op).text}`
          .toLowerCase()
          .includes(needle)),
  );
  const filtering = kind !== "all" || Boolean(needle);
  return (
    <RecordFeed
      label="Pool operations"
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
      loadingLabel="Loading pool operations"
      count={filtered.length}
      empty={
        read.error ? undefined : rows.length ? (
          <RecordEmpty
            filtered
            title="No matching operations"
            description="No loaded operations match these filters. Older operations load as you scroll."
            action={
              filtering && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => change({ pool_ops: null, op_query: null })}
                >
                  Clear filters
                </Button>
              )
            }
          />
        ) : (
          <RecordEmpty
            icon={<Pulse20Regular />}
            title="No operations returned"
            description="The source returned no operations for this pool."
          />
        )
      }
      summary={`${filtered.length} of ${rows.length} loaded operations · newest first`}
      more={
        read.data && (
          <InfiniteScroll
            hasMore={read.hasMore}
            loading={read.loadingMore}
            error={read.loadError}
            onLoadMore={read.loadMore}
            count={filtered.length}
            label="operations"
          />
        )
      }
      note="Operations returned for this pool. Routed payments can involve other markets."
    >
      <OperationRows operations={filtered} now={now} label="Pool operations" />
    </RecordFeed>
  );
}

/** Tab-row toolbar for the pool Activity list. */
export function PoolActivityTools({ saveTitle }: { saveTitle: string }) {
  const { kind, query, change } = usePoolActivityQuery();
  return (
    <ListToolbar>
      <TabSearch
        param="op_query"
        noun="operations"
        value={query}
        change={change}
      />
      <TabFilters
        noun="operations"
        title="Pool activity filters"
        active={Number(kind !== "all")}
        onReset={() => change({ pool_ops: null, op_query: null })}
        note="Filters apply to loaded operations."
      >
        <SelectField
          id="pool-activity-kind"
          label="Operation type"
          value={kind}
          onChange={(v) => change({ pool_ops: v === "all" ? null : v })}
          options={[
            ["all", "All operations"],
            ["payments", "Routed payments"],
            ["liquidity", "Liquidity changes"],
          ]}
        />
      </TabFilters>
      <ViewMenu saveTitle={saveTitle} label="Tab actions" />
    </ListToolbar>
  );
}
