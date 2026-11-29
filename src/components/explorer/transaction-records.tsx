"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Button } from "@/components/ui/button";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { useInfiniteExplorerRead } from "@/hooks/use-infinite-explorer-read";
import { cachedRead } from "@/hooks/use-explorer-query";
import { recordRequestCursor } from "@/lib/infinite-records";
import { number } from "@/lib/stellar-model";
import { matchesQuery } from "@/lib/record-filters";
import {
  parseTransactionRecordPage,
  parseTransactionTypes,
  projectTransactionRecords,
  transactionRecordMatches,
  transactionRecordsPath,
  TRANSACTION_CATEGORIES,
  validateTransactionRecordContinuation,
  type TransactionCategory,
  type TransactionRecord,
  type TransactionRecordPage,
} from "@/lib/transaction-records";
import { InfiniteScroll } from "./infinite-scroll";
import { RecordEmpty, RecordFeed, RecordStatus } from "./record-feed";
import { useStellar } from "./stellar-provider";
import { TransactionRows } from "./transaction-activity-row";
import { TransactionRowDetails } from "./transaction-row-details";
import { ExportRows } from "./export-rows";
import { TRANSACTION_SUMMARY_COLUMNS } from "@/lib/export-columns";

const readPage = (url: string, fresh?: boolean) =>
  cachedRead(url, fresh, raw => parseTransactionRecordPage(raw, recordRequestCursor(url)));

export function TransactionRecords() {
  const params = useSearchParams(),
    router = useRouter(),
    pathname = usePathname();
  const network = useStellar();
  const [older, setOlder] = useState(false);
  const read = useInfiniteExplorerRead<TransactionRecordPage>(transactionRecordsPath, {
    read: readPage,
    validateNext: validateTransactionRecordContinuation,
    keepLiveTail: true,
    pauseLive: older,
  });
  const { refresh: refreshHead, refreshing, loadingMore, error } = read;
  const model = useMemo(
    () => projectTransactionRecords(read.data?._embedded.records ?? []),
    [read.data],
  );
  const hideFailed = params.get("hide_failed") === "1",
    hideDust = params.get("hide_dust") === "1";
  const requested =
    params.get("family") === "config" ? "configuration" : params.get("family");
  const category: TransactionCategory =
    params.get("result") === "failed" && !hideFailed
      ? "failed"
      : TRANSACTION_CATEGORIES.some(
            (entry) => entry.id === requested && entry.id !== "failed",
          )
        ? (requested as TransactionCategory)
        : "all";
  const typeValue = params.get("tx_types");
  const types = useMemo(() => parseTransactionTypes(typeValue), [typeValue]);
  const successfulOnly = params.get("result") === "success";
  // Free-text search from the tab row: hash, source account or ledger.
  const query = params.get("q") ?? "";
  const matches = useCallback(
    (row: TransactionRecord, rowCategory: TransactionCategory) =>
      transactionRecordMatches(row, {
        category: rowCategory,
        types,
        hideFailed,
        hideDust,
        successfulOnly,
      }) && matchesQuery(query, [row.hash, row.source, String(row.ledger)]),
    [types, hideFailed, hideDust, successfulOnly, query],
  );
  const filtered = useMemo(
    () => model.rows.filter((row) => matches(row, category)),
    [model.rows, matches, category],
  );
  const counts = TRANSACTION_CATEGORIES.map((entry) => ({
    ...entry,
    count: model.rows.filter((row) => matches(row, entry.id)).length,
  }));
  const filterKey = [
    category,
    typeValue,
    hideFailed,
    hideDust,
    successfulOnly,
    query,
  ].join("|");
  const [display, setDisplay] = useState({ key: filterKey, count: 25 });
  const visibleCount = display.key === filterKey ? display.count : 25;
  const visible = filtered.slice(0, visibleCount),
    canReveal = visible.length < filtered.length;
  const controls = useRef<HTMLDivElement>(null),
    refreshedAt = useRef(0);
  const following = !older && !network.paused;
  const newest = network.transactions[0]?.paging_token,
    displayed = model.rows[0]?.pagingToken;
  const hasNewer =
    !!newest &&
    !!displayed &&
    /^\d+$/.test(newest) &&
    BigInt(newest) > BigInt(displayed);
  const change = useCallback(
    (values: Record<string, string | null>) => {
      const next = new URLSearchParams(params);
      for (const [key, value] of Object.entries(values)) {
        if (value === null) next.delete(key);
        else next.set(key, value);
      }
      next.set("view", "records");
      router.replace(`${pathname}?${next}`, { scroll: false });
    },
    [params, pathname, router],
  );
  useEffect(() => {
    if (!following || !hasNewer || refreshing || loadingMore || error) return;
    const timer = setTimeout(
      () => {
        refreshedAt.current = Date.now();
        refreshHead();
      },
      Math.max(0, 6000 - (Date.now() - refreshedAt.current)),
    );
    return () => clearTimeout(timer);
  }, [
    following,
    hasNewer,
    newest,
    refreshing,
    loadingMore,
    error,
    refreshHead,
  ]);
  const showLatest = () => {
    setOlder(false);
    setDisplay({ key: filterKey, count: 25 });
    refreshedAt.current = Date.now();
    read.retry();
    controls.current?.scrollIntoView({ block: "start", behavior: "smooth" });
  };
  const loadMore = async () => {
    if (read.loadingMore || read.refreshing) return;
    setOlder(true);
    if (!canReveal) await read.loadMore();
    setDisplay((current) => ({
      key: filterKey,
      count: (current.key === filterKey ? current.count : 25) + 25,
    }));
  };
  const first = model.rows[0],
    last = model.rows.at(-1);
  // Every loaded transaction that passes the filters, not only the rows revealed so far.
  const exported = useMemo(
    () => filtered.map((row) => ({ hash: row.hash, ledger: row.ledger, created_at: row.createdAt, source_account: row.source, successful: row.successful, operation_count: row.operationCount })),
    [filtered],
  );
  return (
    <RecordFeed
      label="Transaction records"
      controlsRef={controls}
      controls={
        <ToggleGroup
          type="single"
          size="sm"
          variant="outline"
          value={category}
          onValueChange={(value) =>
            value &&
            change({
              family: ["all", "failed"].includes(value) ? null : value,
              result: value === "failed" ? "failed" : null,
            })
          }
          aria-label="Transaction category"
          className="max-w-full flex-wrap justify-start"
        >
          {counts.map((entry) => (
            <ToggleGroupItem
              key={entry.id}
              value={entry.id}
              disabled={entry.id === "failed" && hideFailed}
            >
              {entry.label}
              <span className="font-normal tabular-nums text-muted-foreground">
                {read.data ? number(entry.count) : "—"}
              </span>
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      }
      actions={
        <>
          {older && (
            <Button size="sm" variant="ghost" onClick={showLatest}>
              Show latest
            </Button>
          )}
          <ExportRows
            compact
            noun="transactions"
            columns={TRANSACTION_SUMMARY_COLUMNS}
            rows={exported}
            file={["transaction-records"]}
            scope={{
              title: "Transaction records",
              filters: [
                ...(category === "all" ? [] : [`category: ${category}`]),
                ...(types ? [`types: ${types.join(", ") || "none"}`] : []),
                ...(hideFailed ? ["failed hidden"] : []),
                ...(hideDust ? ["dust hidden"] : []),
                ...(successfulOnly ? ["successful only"] : []),
                ...(query ? [`search: "${query}"`] : []),
              ],
              source: "/operations (transactions joined)",
              order: "newest first",
              more: read.hasMore,
            }}
          />
        </>
      }
      notice={
        <>
          {successfulOnly && (
            <div className="flex items-center gap-2 text-xs text-muted-foreground">
              Successful transactions only.
              <Button
                size="xs"
                variant="link"
                className="h-auto p-0"
                onClick={() => change({ result: null })}
              >
                Clear result filter
              </Button>
            </div>
          )}
          <RecordStatus
            label="transactions"
            error={read.error}
            retry={read.retry}
            stale={read.stale}
          />
        </>
      }
      busy={read.loading || read.loadingMore}
      loading={read.loading}
      loadingLabel="Loading transactions"
      count={visible.length}
      empty={
        read.error ? undefined : (
          <RecordEmpty
            filtered={model.rows.length > 0}
            title={
              model.rows.length
                ? "No matching transactions"
                : model.incomplete
                  ? "Transaction details are incomplete"
                  : "No transactions returned"
            }
            description={
              model.rows.length
                ? `No matches among the ${number(model.rows.length)} transactions loaded. Adjust the filters or load older records.`
                : model.incomplete
                  ? "Load older records to complete transactions at this page boundary."
                  : "Try refreshing the latest activity."
            }
          />
        )
      }
      summary={
        read.data && (
          <>
            Counts cover {number(model.rows.length)} loaded transactions
            {first && last
              ? ` · ${first.ledger === last.ledger ? "ledger " + number(first.ledger) : "ledgers " + number(last.ledger) + "–" + number(first.ledger)}`
              : ""}
            .{older ? " Browsing a snapshot." : ""}
            {model.incomplete
              ? ` ${model.incomplete} boundary transaction${model.incomplete === 1 ? " awaits" : "s await"} remaining operations.`
              : ""}
          </>
        )
      }
      more={
        read.data && (
          <InfiniteScroll
            key={filterKey}
            hasMore={canReveal || read.hasMore}
            loading={read.loadingMore || read.refreshing}
            error={read.loadError}
            onLoadMore={loadMore}
            count={visible.length}
            label="transactions"
          />
        )
      }
      note={
        read.data &&
        "Failed operation amounts are attempts. Offer sizes are not transfers."
      }
    >
      <TransactionRows
        transactions={visible.map((row) => ({
          ...row,
          source_account: row.source,
          operation_count: row.operationCount,
          created_at: row.createdAt,
          paging_token: row.pagingToken,
        }))}
        now={network.now}
        joinedEvidence={({ operations, first, amount }) => ({ operations, first, amount })}
        renderDetails={(row) => (
          <TransactionRowDetails
            tx={row}
            now={network.now}
            operations={row.operations}
          />
        )}
      />
    </RecordFeed>
  );
}
