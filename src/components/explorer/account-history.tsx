"use client";
import { useEffect, useMemo, useState } from "react";
import { X } from "lucide-react";
import { Card, CardContent, CardFooter } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import type { useAccountActivity } from "@/hooks/use-account-activity";
import {
  operationFamily,
  accountOperationPresentation,
} from "@/lib/entity-breakdown";
import { type EvidenceTransaction } from "@/lib/transaction-evidence";
import type { Collection } from "@/lib/explorer-discovery";
import { number } from "@/lib/stellar-model";
import { matchesResult } from "@/lib/record-filters";
import { QueryError, PageLoading } from "./discovery-ui";
import { OperationRows } from "./operation-activity-row";
import { TransactionRows } from "./transaction-activity-row";
import { TransactionRowDetails } from "./transaction-row-details";
import { useAccountQuery } from "./account-query";
import { useInfiniteExplorerRead } from "@/hooks/use-infinite-explorer-read";
import { InfiniteScroll, RecordContinuation } from "./infinite-scroll";
import { RecordEmpty } from "./record-feed";

type History = ReturnType<typeof useAccountActivity>;
export function AccountActivityHistory({
  id,
  history,
  now,
  refreshAccount,
  refreshActivity,
}: {
  id: string;
  history: History;
  now: number;
  refreshAccount: () => void;
  refreshActivity: () => void;
}) {
  const { params, change } = useAccountQuery();
  const query = params.get("op_query") ?? "",
    family = params.get("op_family") ?? "all",
    result = params.get("op_result") ?? "all",
    day = params.get("op_day") ?? "",
    hour = params.get("op_hour") ?? "";
  const filterKey = [query, family, result, day, hour].join("|");
  const [visible, setVisible] = useState({ key: "", count: 20 });
  const count = visible.key === filterKey ? visible.count : 20;
  const filtered = useMemo(
    () =>
      (history.rows ?? []).filter((op) => {
        const date = String(op.created_at);
        if (family !== "all" && operationFamily(op.type) !== family)
          return false;
        if (!matchesResult(op.transaction_successful, result)) return false;
        if (day && !date.startsWith(day)) return false;
        if (hour && !date.startsWith(hour)) return false;
        return (
          !query ||
          [
            op.id,
            op.transaction_hash,
            op.source_account,
            accountOperationPresentation(op, id).description,
            op.asset_code,
            op.asset_issuer,
          ]
            .join(" ")
            .toLowerCase()
            .includes(query.toLowerCase())
        );
      }),
    [history.rows, query, family, result, day, hour, id],
  );
  const showMore = async () => {
    if (filtered.length > count)
      setVisible({ key: filterKey, count: count + 20 });
    else if (history.hasMore) {
      await history.loadOlder();
      setVisible({ key: filterKey, count: count + 20 });
    }
  };
  // New activity streams in on its own: when the stream reports newer actions
  // and the reader is still on the first page, fold them into the top of the
  // list (rows highlight as they arrive) instead of asking for a click.
  const { pending, busy, refresh, live } = history;
  const onFirstPage = count <= 20;
  useEffect(() => {
    if (!live || !pending || busy || !onFirstPage) return;
    const timer = setTimeout(
      () =>
        void refresh().then(() => {
          refreshAccount();
          refreshActivity();
        }),
      1200,
    );
    return () => clearTimeout(timer);
  }, [pending, busy, live, onFirstPage, refresh, refreshAccount, refreshActivity]);
  return (
    <section
      id="account-history"
      aria-label="Recent activity"
      className="explorer-section"
    >
        {(day || hour) && (
          <div className="flex items-center gap-2">
            <Badge variant="outline">
              {hour ? hour.replace("T", " · ") + ":00 UTC" : day + " · UTC"}
            </Badge>
            <Button
              variant="ghost"
              size="icon-xs"
              aria-label="Clear selected date"
              onClick={() =>
                change({
                  op_day: null,
                  op_hour: null,
                  op_ledger: null,
                  operations_cursor: null,
                })
              }
            >
              <X />
            </Button>
          </div>
        )}
      <QueryError error={history.error} retry={() => void history.retry()} />
      <Card className="min-w-0 gap-0 py-0" aria-busy={history.loading || history.busy}>
      <CardContent className="px-0">
        {history.loading ? (
          <PageLoading />
        ) : filtered.length ? (
          <OperationRows
            operations={filtered.slice(0, count)}
            account={id}
            now={now}
            label="Account activity operations"
          />
        ) : (
          !history.error && (
            <RecordEmpty
              filtered={!!history.rows?.length}
              title={
                history.rows?.length
                  ? "No matching activity"
                  : "No activity yet"
              }
              description={
                history.rows?.length
                  ? "Nothing in the loaded history matches. Older activity loads as you scroll."
                  : "This account has no operations in the returned history."
              }
              action={
                filterKey !== "|all|all||" ? (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() =>
                      change({
                        op_query: null,
                        op_family: null,
                        op_result: null,
                        op_day: null,
                        op_hour: null,
                        op_ledger: null,
                        operations_cursor: null,
                      })
                    }
                  >
                    Clear filters
                  </Button>
                ) : undefined
              }
            />
          )
        )}
      </CardContent>
      <CardFooter className="flex flex-col items-stretch gap-1 px-3 py-3 empty:hidden">
        {filtered.length > 0 && (
          <p className="text-center text-xs text-muted-foreground">
            {number(Math.min(count, filtered.length))} of{" "}
            {number(filtered.length)} matching actions ·{" "}
            {number(history.rows?.length ?? 0)} loaded · UTC
          </p>
        )}
        <InfiniteScroll
          hasMore={filtered.length > count || !!history.hasMore}
          loading={history.busy || history.loading}
          error={history.error}
          onLoadMore={history.error ? history.retry : showMore}
          count={Math.min(count, filtered.length)}
          label="activity"
        />
      </CardFooter>
    </Card>
    </section>
  );
}
export function AccountTransactionHistory({
  id,
  now,
}: {
  id: string;
  now: number;
}) {
  const { params, change } = useAccountQuery(),
    cursor = params.get("cursor") ?? "",
    result = params.get("result") ?? "all",
    query = params.get("tx_query") ?? "";
  const read = useInfiniteExplorerRead<Collection<EvidenceTransaction>>(
    "/accounts/" +
      id +
      "/transactions?limit=25&order=desc&include_failed=true" +
      (cursor ? "&cursor=" + encodeURIComponent(cursor) : ""),
  );
  const rows = read.data?._embedded.records ?? [],
    filtered = rows.filter(
      (t) =>
        matchesResult(t.successful, result) &&
        (!query ||
          (t.hash + " " + t.source_account)
            .toLowerCase()
            .includes(query.toLowerCase())),
    );
  return (
    <section aria-label="Transactions" className="explorer-section">
      <QueryError error={read.error} retry={read.retry} />
      <Card className="min-w-0 gap-0 py-0" aria-busy={read.loading}>
      <CardContent className="px-0">
        {read.loading ? (
          <PageLoading />
        ) : (
          <TransactionRows
            transactions={filtered}
            now={now}
            renderDetails={(tx) => <TransactionRowDetails tx={tx} now={now} />}
          />
        )}
        {!read.loading && !read.error && !filtered.length && (
          <RecordEmpty
            filtered={rows.length > 0}
            title={
              rows.length ? "No matching transactions" : "No transactions yet"
            }
            description={
              rows.length
                ? "Nothing in the loaded history matches. Older transactions load as you scroll."
                : "This account has no transactions in the returned history."
            }
            action={
              query || result !== "all" ? (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => change({ tx_query: null, result: null })}
                >
                  Clear filters
                </Button>
              ) : undefined
            }
          />
        )}
      </CardContent>
      <CardFooter className="flex flex-col items-stretch gap-1 px-3 py-3 empty:hidden">
        {filtered.length > 0 && (
          <p className="text-center text-xs text-muted-foreground">
            {filtered.length} matching transactions
          </p>
        )}
        <div className="flex flex-wrap items-center justify-center gap-2 empty:hidden">
          {cursor && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => change({ cursor: null })}
            >
              Back to latest
            </Button>
          )}
          <RecordContinuation
            read={read}
            count={filtered.length}
            label="transactions"
          />
        </div>
      </CardFooter>
    </Card>
    </section>
  );
}
