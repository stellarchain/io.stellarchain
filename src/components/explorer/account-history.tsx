"use client";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type MouseEvent, type RefObject } from "react";
import { X } from "lucide-react";
import { Card, CardContent, CardFooter } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { useAccountActivity } from "@/hooks/use-account-activity";
import { useAccountTransactionSpam } from "@/hooks/use-account-transaction-spam";
import {
  operationFamily,
  accountOperationPresentation,
} from "@/lib/entity-breakdown";
import { type EvidenceTransaction } from "@/lib/transaction-evidence";
import type { Collection } from "@/lib/explorer-discovery";
import { counted, number } from "@/lib/stellar-model";
import { recordedUtcDay, recordedUtcHour } from "@/lib/recorded-chain-time";
import { matchesResult } from "@/lib/record-filters";
import { operationOrigin, readOrigin, spamCounts, spamReasons, transactionOrigin } from "@/lib/spam";
import type { EvidenceOperation } from "@/lib/transaction-evidence";
import { useSpamContext } from "@/hooks/use-spam-context";
import { HistoryFilters, spamHidden } from "./history-filters";
import { QueryError, PageLoading } from "./discovery-ui";
import { OperationRows } from "./operation-activity-row";
import { TransactionRows } from "./transaction-activity-row";
import { TransactionRowDetails } from "./transaction-row-details";
import { RESET_ACCOUNT_ACTIVITY_DATE, RESET_ACCOUNT_ACTIVITY_FILTERS, useAccountQuery } from "./account-query";
import { useInfiniteExplorerRead } from "@/hooks/use-infinite-explorer-read";
import { InfiniteScroll, RecordContinuation } from "./infinite-scroll";
import { RecordEmpty } from "./record-feed";

type History = ReturnType<typeof useAccountActivity>;
const EMPTY_TRANSACTIONS: EvidenceTransaction[] = [];

function useHistoryRecoveryFocus(region: RefObject<HTMLElement | null>, unresolved: boolean) {
  const retryButton = useRef<HTMLButtonElement | null>(null);
  const remember = (event?: MouseEvent<HTMLButtonElement>) => {
    const button = event?.currentTarget;
    retryButton.current = button && button === document.activeElement ? button : null;
  };
  useLayoutEffect(() => {
    const button = retryButton.current;
    if (unresolved || !button) return;
    retryButton.current = null;
    if (document.activeElement === document.body || document.activeElement === button)
      region.current?.focus({ preventScroll: true });
  }, [region, unresolved]);
  return remember;
}

export function AccountActivityHistory({
  id,
  history,
  now,
}: {
  id: string;
  history: History;
  now: number;
}) {
  const { params, change } = useAccountQuery();
  const activityRegion = useRef<HTMLElement>(null);
  const rememberRetry = useHistoryRecoveryFocus(activityRegion, !!history.error);
  const query = params.get("op_query") ?? "",
    family = params.get("op_family") ?? "all",
    result = params.get("op_result") ?? "all",
    day = params.get("op_day") ?? "",
    hour = params.get("op_hour") ?? "",
    origin = readOrigin(params.get("op_origin")),
    hideSpam = spamHidden(params.get("spam"));
  const filterKey = [query, family, result, day, hour, origin, hideSpam].join("|");
  const [visible, setVisible] = useState({ key: "", count: 20 });
  const count = visible.key === filterKey ? visible.count : 20;
  const spamContext = useSpamContext(id);
  const reasons = useMemo(() => spamReasons(history.rows ?? [], spamContext), [history.rows, spamContext]);
  const matching = useMemo(
    () =>
      (history.rows ?? []).filter((op) => {
        if (family !== "all" && operationFamily(op.type) !== family)
          return false;
        if (!matchesResult(op.transaction_successful, result)) return false;
        if (hour) {
          if (recordedUtcHour(op.created_at) !== hour || (day && hour.slice(0, 10) !== day)) return false;
        } else if (day && recordedUtcDay(op.created_at) !== day) {
          return false;
        }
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
  // Whose actions and spam narrow what the other filters matched; each count says what a choice would keep.
  const quick = useMemo(() => {
    const kept = hideSpam ? matching.filter((op) => !reasons.has(op.id)) : matching;
    const mine = kept.filter((op) => operationOrigin(op, id) === "self").length;
    const inOrigin = (op: EvidenceOperation) => origin === "all" || operationOrigin(op, id) === origin;
    return {
      origins: { all: kept.length, self: mine, others: kept.length - mine },
      spam: spamCounts(matching.filter(inOrigin).map((op) => reasons.get(op.id))),
      filtered: kept.filter(inOrigin),
    };
  }, [matching, reasons, hideSpam, origin, id]);
  const filtered = quick.filtered;
  const continuationError = history.errorTarget === "older" ? history.error : undefined;
  const retryActivity = (event?: MouseEvent<HTMLButtonElement>) => {
    if (history.busy) return;
    rememberRetry(event);
    void history.retry();
  };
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
    const timer = setTimeout(() => void refresh(), 1200);
    return () => clearTimeout(timer);
  }, [pending, busy, live, onFirstPage, refresh]);
  return (
    <section
      ref={activityRegion}
      id="account-history"
      aria-label="Recent activity"
      className="explorer-section"
      tabIndex={-1}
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
              onClick={() => change(RESET_ACCOUNT_ACTIVITY_DATE)}
            >
              <X />
            </Button>
          </div>
        )}
      <HistoryFilters
        origin={{ value: origin, counts: quick.origins, onChange: (value) => change({ op_origin: value === "all" ? null : value }) }}
        spam={{ hidden: hideSpam, ...quick.spam, onChange: (hide) => change({ spam: hide ? null : "show" }), airdropsChecked: spamContext.directoryReady }}
      />
      <QueryError error={continuationError ? undefined : history.error} retry={retryActivity} rateLimited={history.rateLimited} />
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
            spam={hideSpam ? undefined : reasons}
          />
        ) : (
          !history.error && (
            <RecordEmpty
              filtered={!!history.rows?.length}
              title={
                !history.rows?.length
                  ? "No activity yet"
                  : hideSpam && quick.spam.total
                    ? "Only likely spam so far"
                    : "No matching activity"
              }
              description={
                !history.rows?.length
                  ? "This account has no operations in the returned history."
                  : hideSpam && quick.spam.total
                    ? `${quick.spam.total === 1 ? "The one matching action loaded so far meets" : `The ${number(quick.spam.total)} matching actions loaded so far meet`} a spam rule. Older activity loads as you scroll.`
                    : "Nothing in the loaded history matches. Older activity loads as you scroll."
              }
              action={
                hideSpam && quick.spam.total ? (
                  <Button variant="outline" size="sm" onClick={() => change({ spam: "show" })}>
                    Show spam
                  </Button>
                ) : [query, family, result, day, hour, origin].join("|") !== "|all|all|||all" ? (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => change(RESET_ACCOUNT_ACTIVITY_FILTERS)}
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
            {counted(filtered.length, "matching action")} ·{" "}
            {number(history.rows?.length ?? 0)} loaded
            {hideSpam && quick.spam.total > 0 && <> · {number(quick.spam.total)} likely spam hidden</>} · UTC
          </p>
        )}
        <QueryError error={continuationError} retry={retryActivity} rateLimited={history.rateLimited} />
        <InfiniteScroll
          key={history.continuationKey + ":" + filterKey}
          hasMore={!history.error && (filtered.length > count || !!history.hasMore)}
          loading={history.busy || history.loading}
          onLoadMore={showMore}
          count={Math.min(count, filtered.length)}
          completedPages={history.continuationPageCount}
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
    query = params.get("tx_query") ?? "",
    origin = readOrigin(params.get("tx_origin")),
    hideSpam = spamHidden(params.get("spam"));
  const read = useInfiniteExplorerRead<Collection<EvidenceTransaction>>(
    "/accounts/" +
      id +
      "/transactions?limit=25&order=desc&include_failed=true" +
      (cursor ? "&cursor=" + encodeURIComponent(cursor) : ""),
    { keepLiveTail: true },
  );
  const rows = read.data?._embedded.records ?? EMPTY_TRANSACTIONS;
  const { verdicts, status, error: actionsError, retry, retryHead, rateLimited, busy, directoryReady } = useAccountTransactionSpam(id, rows, hideSpam);
  const matching = rows.filter(
      (t) =>
        matchesResult(t.successful, result) &&
        (!query ||
          (t.hash + " " + t.source_account)
            .toLowerCase()
            .includes(query.toLowerCase())),
    );
  const inOrigin = (t: EvidenceTransaction) => origin === "all" || transactionOrigin(t, id) === origin;
  const checking = hideSpam ? matching.filter((t) => inOrigin(t) && (status(t.hash) === "head" || status(t.hash) === "older")).length : 0;
  const unverified = hideSpam ? matching.filter((t) => inOrigin(t) && status(t.hash) === "unverified").length : 0;
  const canRecheck = !!retryHead && unverified > 0 && !read.loading && !read.error;
  const transactionsRegion = useRef<HTMLElement>(null);
  const rememberRetry = useHistoryRecoveryFocus(transactionsRegion, canRecheck);
  const checkingSpam = checking > 0 && !actionsError;
  const kept = hideSpam ? matching.filter((t) => status(t.hash) === null) : matching;
  const mine = kept.filter((t) => transactionOrigin(t, id) === "self").length;
  const spam = spamCounts(matching.filter(inOrigin).map((t) => verdicts.get(t.hash)));
  const filtered = kept.filter(inOrigin);
  return (
    <section ref={transactionsRegion} aria-label="Transactions" className="explorer-section" tabIndex={-1}>
      <HistoryFilters
        origin={{ value: origin, counts: { all: kept.length, self: mine, others: kept.length - mine }, onChange: (value) => change({ tx_origin: value === "all" ? null : value }) }}
        spam={{ hidden: hideSpam, ...spam, onChange: (hide) => change({ spam: hide ? null : "show" }), airdropsChecked: directoryReady }}
      />
      <QueryError error={read.error} retry={read.retry} />
      <QueryError
        error={hideSpam && actionsError ? `Activity for spam checks is unavailable. ${actionsError}` : undefined}
        retry={retry}
        rateLimited={rateLimited}
      />
      <Card className="min-w-0 gap-0 py-0" aria-busy={read.loading}>
      <CardContent className="px-0">
        {read.loading ? (
          <PageLoading />
        ) : (
          <TransactionRows
            transactions={filtered}
            now={now}
            renderDetails={(tx) => <TransactionRowDetails tx={tx} now={now} />}
            spam={hideSpam ? undefined : verdicts}
          />
        )}
        {!read.loading && !read.error && !filtered.length && checkingSpam && (
          <p role="status" className="py-6 text-center text-sm text-muted-foreground">
            {counted(checking, "transaction")} being checked for spam
          </p>
        )}
        {!read.loading && !read.error && unverified > 0 && (
          <div className="flex flex-col items-center gap-2 px-3 py-6 text-center text-sm text-muted-foreground">
            {canRecheck && busy
              ? <p role="status">Checking Activity for spam…</p>
              : <p role="status">Spam checks could not verify {counted(unverified, "transaction")}. Turn off Hide spam to see {unverified === 1 ? "it" : "them"}.</p>}
            {canRecheck && <Button variant="outline" size="sm" aria-disabled={busy || undefined} onClick={event => {
              if (busy) return;
              rememberRetry(event);
              void retryHead?.();
            }}>{busy ? "Checking…" : "Check again"}</Button>}
          </div>
        )}
        {!read.loading && !read.error && !filtered.length && checking === 0 && unverified === 0 && (
          <RecordEmpty
            filtered={rows.length > 0}
            title={
              !rows.length ? "No transactions yet" : hideSpam && spam.total ? "Only likely spam so far" : "No matching transactions"
            }
            description={
              !rows.length
                ? "This account has no transactions in the returned history."
                : hideSpam && spam.total
                  ? `${spam.total === 1 ? "The one matching transaction loaded so far meets" : `The ${number(spam.total)} matching transactions loaded so far meet`} a spam rule. Older transactions load as you scroll.`
                  : "Nothing in the loaded history matches. Older transactions load as you scroll."
            }
            action={
              hideSpam && spam.total ? (
                <Button variant="outline" size="sm" onClick={() => change({ spam: "show" })}>
                  Show spam
                </Button>
              ) : query || result !== "all" || origin !== "all" ? (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => change({ tx_query: null, result: null, tx_origin: null })}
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
            {counted(filtered.length, "matching transaction")}
            {hideSpam && spam.total > 0 && <> · {number(spam.total)} likely spam hidden</>}
            {checkingSpam && <> · {number(checking)} being checked</>}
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
