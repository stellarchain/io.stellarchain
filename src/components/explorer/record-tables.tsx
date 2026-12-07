"use client";

import { useEffect, useMemo, useRef } from "react";
import { Button } from "@/components/ui/button";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { useLiveTransactions, useStellar } from "./stellar-provider";
import { useLedgerCollection } from "@/hooks/use-ledger-collection";
import { useOperationRecords } from "@/hooks/use-operation-records";
import { useTransactionCollection } from "@/hooks/transaction-collection-query";
import { operationRecordsPath } from "@/lib/operation-records-read";
import { GLOBAL_TRANSACTION_COLLECTION_PATH } from "@/lib/transaction-collection-read";
import { LEDGER_COLLECTION_PAGE_SIZE, ledgerCollectionPath } from "@/lib/ledger-collection-read";
import { isLedgerSequence } from "@/lib/ledger-sequence";
import { number } from "@/lib/stellar-model";
import { OperationRows } from "./operation-activity-row";
import { OPERATION_RECORD_FAMILIES, operationRecordFamily, type OperationRecordFamily } from "@/lib/activity-route";
import { operationFamily } from "@/lib/entity-breakdown";
import type { EvidenceOperation } from "@/lib/transaction-evidence";
import { RecordContinuation } from "./infinite-scroll";
import { useAccountQuery } from "./account-query";
import { RecordEmpty, RecordFeed, RecordStatus } from "./record-feed";
import { spamCounts, spamReasons } from "@/lib/spam";
import { useSpamContext } from "@/hooks/use-spam-context";
import { HistoryFilters, spamHidden } from "./history-filters";
import { AccountRows } from "./record-activity-rows";
import { LedgerRecords } from "./ledger-records";
import { LedgerSnapshot } from "./ledger-capacity";
import {
  groupActiveAccounts,
  matchesQuery,
  operationFamilyCounts,
} from "@/lib/record-filters";

function hasNewerRecord(latest: unknown, displayed: unknown) {
  if (!latest || !displayed) return false;
  const a = latest as Record<string, unknown>,
    b = displayed as Record<string, unknown>;
  const x = String(a.paging_token ?? a.id ?? ""),
    y = String(b.paging_token ?? b.id ?? "");
  if (/^\d+$/.test(x) && /^\d+$/.test(y)) return BigInt(x) > BigInt(y);
  return (
    x !== y &&
    Date.parse(String(a.created_at ?? a.closed_at)) >
      Date.parse(String(b.created_at ?? b.closed_at))
  );
}

export function LedgerTable() {
  const { ledgers: liveLedgers, now } = useStellar();
  const history = useLedgerCollection(ledgerCollectionPath());
  const { params, change } = useAccountQuery();
  const query = params.get("q") ?? "";
  const loaded = useMemo(
    () => history.data?._embedded.records ?? [],
    [history.data],
  );
  // Ledgers close every few seconds, so follow the head while the reader is
  // on the first page; new rows slide in at the top with a highlight.
  const liveSequence = liveLedgers[0]?.sequence;
  const newer = isLedgerSequence(liveSequence) && loaded.length > 0 && liveSequence > loaded[0].sequence;
  const { refresh, loadingMore, refreshing, error, loadError } = history;
  const firstPage = loaded.length <= LEDGER_COLLECTION_PAGE_SIZE && history.continuationPageCount === 0;
  useEffect(() => {
    if (!newer || !firstPage || loadingMore || refreshing || error || loadError) return;
    const timer = setTimeout(refresh, 1500);
    return () => clearTimeout(timer);
  }, [newer, firstPage, loadingMore, refreshing, error, loadError, refresh]);
  const ledgers = useMemo(
    () =>
      loaded.filter((ledger) =>
        matchesQuery(query, [String(ledger.sequence), ledger.hash]),
      ),
    [loaded, query],
  );
  return (
    <div className="flex min-w-0 flex-col gap-4">
      <LedgerSnapshot ledgers={loaded} loading={history.loading} />
      <RecordFeed
        label="Finalized ledgers"
        notice={
          <RecordStatus
            label="ledgers"
            error={history.error}
            retry={history.retryHead}
            stale={history.stale}
          />
        }
        busy={history.loading || history.loadingMore}
        loading={history.loading}
        loadingLabel="Loading ledgers"
        count={ledgers.length}
        empty={
          history.error ? undefined : (
            <RecordEmpty
              filtered={loaded.length > 0}
              action={
                loaded.length > 0 && query ? (
                  <Button variant="outline" size="sm" onClick={() => change({ q: null, view: "records" })}>
                    Clear filter
                  </Button>
                ) : undefined
              }
              title={loaded.length ? "No matching ledgers" : "No ledgers returned"}
              description={
                loaded.length
                  ? `No matches among the ${number(loaded.length)} ledgers loaded. Adjust the filter or load older ledgers.`
                  : "Try refreshing the latest activity."
              }
            />
          )
        }
        summary={
          history.data && `Counts cover ${number(loaded.length)} loaded ledgers.`
        }
        more={
          history.data && (
            <RecordContinuation
              read={history}
              count={ledgers.length}
              label="ledgers"
            />
          )
        }
      >
        <LedgerRecords ledgers={ledgers} observed={loaded} now={now} />
      </RecordFeed>
    </div>
  );
}

export function OperationTable({
  family = "all",
  onFamilyChange,
}: {
  family?: OperationRecordFamily;
  onFamilyChange?: (family: OperationRecordFamily) => void;
} = {}) {
  const { ledgers, now } = useStellar();
  const history = useOperationRecords(operationRecordsPath(true), ledgers[0]?.sequence);
  const operationsRegion = useRef<HTMLElement>(null);
  // The search field lives in the page's tab row and writes `q`.
  const { params, change } = useAccountQuery();
  const query = params.get("q") ?? "";
  const hideSpam = spamHidden(params.get("spam"));
  const spamContext = useSpamContext();
  const loaded = useMemo(
    () => history.data?._embedded.records ?? [],
    [history.data],
  );
  // The network's likely spam (dust, airdrops, flagged senders) is hidden unless asked for; counts follow what is shown.
  const reasons = useMemo(() => spamReasons(loaded, spamContext), [loaded, spamContext]);
  const shown = useMemo(() => (hideSpam ? loaded.filter((op) => !reasons.has(op.id)) : loaded), [loaded, reasons, hideSpam]);
  const counts = useMemo(() => operationFamilyCounts(shown), [shown]);
  const matches = (op: EvidenceOperation) =>
    (family === "all" || operationFamily(op.type) === family) &&
    matchesQuery(query, [op.id, op.type, op.source_account, op.transaction_hash]);
  const rows = shown.filter(matches);
  const spam = spamCounts(loaded.filter(matches).map((op) => reasons.get(op.id)));
  return (
    <RecordFeed
      label="Operations"
      regionRef={operationsRegion}
      actions={history.hasLatest && <Button size="sm" variant="outline" onClick={history.showLatest}>Show latest</Button>}
      controls={
        <div className="flex min-w-0 flex-1 flex-wrap items-center justify-between gap-2">
        {onFamilyChange && (
          <ToggleGroup
            type="single"
            size="sm"
            variant="outline"
            value={family}
            onValueChange={(value) => {
              const selected = operationRecordFamily(value);
              if (selected) onFamilyChange(selected);
            }}
            aria-label="Operation family"
            >
            {OPERATION_RECORD_FAMILIES.map((entry) => (
              <ToggleGroupItem key={entry.value} value={entry.value}>
                {entry.label}
                <span className="font-normal tabular-nums text-muted-foreground">
                  {history.data ? number(counts[entry.value] ?? 0) : "—"}
                </span>
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        )}
        <HistoryFilters spam={{ hidden: hideSpam, ...spam, onChange: (hide) => change({ spam: hide ? null : "show" }), airdropsChecked: spamContext.directoryReady }} />
        </div>
      }
      notice={
        <RecordStatus
          label="operations"
          error={history.error}
          retry={history.retry}
          stale={history.stale && !history.hasLatest}
        />
      }
      busy={history.loading || history.loadingMore}
      loading={history.loading}
      loadingLabel="Loading operations"
      count={rows.length}
      empty={
        history.error ? undefined : (
          <RecordEmpty
            filtered={loaded.length > 0}
            action={
              hideSpam && spam.total ? (
                <Button variant="outline" size="sm" onClick={() => change({ spam: "show" })}>
                  Show spam
                </Button>
              ) : loaded.length > 0 && query ? (
                <Button variant="outline" size="sm" onClick={() => change({ q: null })}>
                  Clear filter
                </Button>
              ) : undefined
            }
            title={
              !loaded.length ? "No operations returned" : hideSpam && spam.total ? "Only likely spam so far" : "No matching operations"
            }
            description={
              loaded.length
                ? `No matches among the ${number(loaded.length)} operations loaded. Adjust the filter or load older records.`
                : "Try refreshing the latest activity."
            }
          />
        )
      }
      summary={
        history.data &&
        `Counts cover ${number(shown.length)} of ${number(loaded.length)} loaded operations${hideSpam && spam.total ? `; ${number(spam.total)} likely spam hidden` : ""}.`
      }
      more={
        history.data && (
          <RecordContinuation
            read={history}
            count={rows.length}
            label="operations"
            retryFocus={operationsRegion}
          />
        )
      }
    >
      <OperationRows operations={rows} now={now} label="Operations" spam={hideSpam ? undefined : reasons} />
    </RecordFeed>
  );
}

export function AccountTable() {
  const { now } = useStellar();
  const { transactions: liveTransactions } = useLiveTransactions();
  const results = useRef<HTMLElement>(null);
  const history = useTransactionCollection(GLOBAL_TRANSACTION_COLLECTION_PATH);
  const loaded = useMemo(
    () => history.data?._embedded.records ?? [],
    [history.data],
  );
  const accounts = useMemo(() => groupActiveAccounts(loaded), [loaded]);
  // The search field lives in the Accounts tab row and writes `q`.
  const { params, change } = useAccountQuery();
  const query = params.get("q") ?? "";
  const rows = useMemo(
    () => accounts.filter((account) => matchesQuery(query, [account.id])),
    [accounts, query],
  );
  const newer = hasNewerRecord(liveTransactions[0], loaded[0]);
  const { refresh, loadingMore, refreshing } = history;
  const firstPage = loaded.length <= 50;
  useEffect(() => {
    if (!newer || !firstPage || loadingMore || refreshing) return;
    const timer = setTimeout(refresh, 1500);
    return () => clearTimeout(timer);
  }, [newer, firstPage, loadingMore, refreshing, refresh]);
  return (
    <RecordFeed
      label="Recently active accounts"
      regionRef={results}
      controls={
        history.data && (
          <span className="tabular-nums">
            {number(rows.length)} of {number(accounts.length)} active accounts
          </span>
        )
      }
      notice={
        <RecordStatus
          label="accounts"
          error={history.error}
          retry={() => {
            history.retryHead();
            results.current?.focus({ preventScroll: true });
          }}
          stale={history.stale}
        />
      }
      busy={history.loading || history.loadingMore}
      loading={history.loading}
      loadingLabel="Loading accounts"
      count={rows.length}
      empty={
        history.error ? undefined : (
          <RecordEmpty
            filtered={loaded.length > 0}
            action={
              loaded.length > 0 && query ? (
                <Button variant="outline" size="sm" onClick={() => change({ q: null })}>
                  Clear filter
                </Button>
              ) : undefined
            }
            title={
              loaded.length ? "No matching accounts" : "No accounts returned"
            }
            description={
              loaded.length
                ? `No matches among the ${number(accounts.length)} accounts loaded. Adjust the filter or load older records.`
                : "Try refreshing the latest activity."
            }
          />
        )
      }
      summary={
        history.data &&
        `Counts cover ${number(loaded.length)} loaded transactions.`
      }
      more={
        history.data && (
          <RecordContinuation
            read={history}
            count={rows.length}
            label="accounts"
            retryFocus={results}
          />
        )
      }
      note={
        history.data &&
        "Counts describe loaded transactions, not lifetime activity."
      }
    >
      <AccountRows accounts={rows} now={now} />
    </RecordFeed>
  );
}
