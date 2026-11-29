"use client";
import Link from "next/link";
import { useMemo } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Button } from "@/components/ui/button";
import { cachedRead } from "@/hooks/use-explorer-query";
import { useInfiniteExplorerRead } from "@/hooks/use-infinite-explorer-read";
import { RecordContinuation } from "./infinite-scroll";
import { RecordEmpty, RecordFeed, RecordStatus } from "./record-feed";
import { ListTools } from "./account-tab-tools";
import { NetworkNotice } from "./network-notice";
import { PageTitle } from "./discovery-ui";
import type { Collection } from "@/lib/explorer-discovery";
import { counted, type Transaction, number } from "@/lib/stellar-model";
import { TransactionRows } from "./transaction-activity-row";
import { TransactionRowDetails } from "./transaction-row-details";
import { useStellar } from "./stellar-provider";
import { ExportRows } from "./export-rows";
import { TRANSACTION_COLUMNS, exportEntity } from "@/lib/export-columns";
import { describeArchiveCoverage } from "@/lib/archive-coverage";
import { parseLedgerTransactionPage, validateLedgerTransactionContinuation } from "@/lib/ledger-transaction-read";
import { ArchiveCoverageNotice } from "./archive-coverage-notice";

export const readLedgerTransactionPage = (path: string, fresh = false) =>
  cachedRead(path, fresh, value => parseLedgerTransactionPage(value, path));

const verifyLedgerContinuation = (first: Collection<Transaction>, next: Collection<Transaction>) =>
  validateLedgerTransactionContinuation(first._embedded.records, next._embedded.records);

export function ScopedTransactions({
  path,
  title = "Transactions",
  showCoverage = false,
}: {
  path: string;
  title?: string;
  showCoverage?: boolean;
}) {
  const { now } = useStellar();
  const params = useSearchParams(),
    pathname = usePathname(),
    router = useRouter(),
    cursor = params.get("cursor") ?? "",
    requestedResult = params.get("result"),
    result =
      requestedResult === "success" || requestedResult === "failed"
        ? requestedResult
        : "all",
    query = params.get("tx_query") ?? "";
  const update = (values: Record<string, string | null>) => {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(values)) {
      if (v === null) next.delete(k);
      else next.set(k, v);
    }
    router.replace(`${pathname}?${next}`, { scroll: false });
  };
  const ledger = path.startsWith("/ledgers/");
  const read = useInfiniteExplorerRead<Collection<Transaction>>(
      `${path}?limit=50&order=desc&include_failed=true${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`,
      {
        stream: path.startsWith("/contracts/"), keepLiveTail: true,
        read: ledger ? readLedgerTransactionPage : undefined,
        validateNext: ledger ? verifyLedgerContinuation : undefined,
      },
    ),
    records = read.data?._embedded.records ?? [],
    filtered = records.filter(
      (t) =>
        (result === "all" ||
          (result === "success"
            ? t.successful === true
            : t.successful === false)) &&
        (!query.trim() ||
          `${t.hash} ${t.source_account} ${t.ledger}`
            .toLowerCase()
            .includes(query.trim().toLowerCase())),
    ),
    filtering = Boolean(query.trim()) || result !== "all";
  const scope = exportEntity(path);
  const coverage = useMemo(() => showCoverage && read.data
    ? describeArchiveCoverage([read.data, ...(read.continuationPages ?? [])])
    : undefined, [read.data, read.continuationPages, showCoverage]);
  return (
    <RecordFeed
      label={title}
      controls={
        read.data && (
          <span className="tabular-nums">
            {number(filtered.length)} loaded{filtering ? " and matching" : ""} · {read.hasMore ? "older transactions load below" : "the list ends here"}
          </span>
        )
      }
      actions={
        read.data && (
          <ExportRows
            compact
            noun="transactions"
            columns={TRANSACTION_COLUMNS}
            rows={filtered}
            file={[...scope.file, "transactions"]}
            scope={{
              title,
              entity: scope.entity,
              filters: [...(result === "all" ? [] : [`result: ${result}`]), ...(query.trim() ? [`search: "${query.trim()}"`] : []), ...(cursor ? [`from cursor ${cursor}`] : [])],
              source: path,
              order: "newest first",
              more: read.hasMore,
              truncated: coverage?.status === "partial" ? coverage.summary : undefined,
              notes: coverage?.status === "partial" ? coverage.notes.slice(1) : coverage?.notes,
            }}
          />
        )
      }
      notice={
        <>
          <RecordStatus label="transactions" error={read.error} retry={read.retry} stale={read.stale} />
          {coverage && <ArchiveCoverageNotice coverage={coverage} />}
        </>
      }
      busy={read.loading || read.loadingMore}
      loading={read.loading}
      loadingLabel="Loading transactions"
      count={filtered.length}
      empty={
        read.error ? undefined : records.length ? (
          <RecordEmpty
            filtered
            title="No matching transactions"
            description="Nothing loaded matches this search or filter. Older transactions load as you scroll."
            action={
              filtering && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => update({ tx_query: null, result: null })}
                >
                  Clear filters
                </Button>
              )
            }
          />
        ) : (
          <RecordEmpty
            title="No transactions returned"
            description="No transactions were returned for this page."
          />
        )
      }
      summary={`${counted(filtered.length, "matching transaction")} · ${cursor ? "from a historical cursor" : "newest first"}`}
      more={
        <div className="flex flex-wrap items-center justify-center gap-2 empty:hidden">
          {cursor && (
            <Button
              size="sm"
              variant="ghost"
              onClick={() => update({ cursor: null })}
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
      }
    >
      <TransactionRows
        transactions={filtered}
        now={now}
        label={title}
        hideLedger={/^\/ledgers\/\d+\/transactions/.test(path)}
        renderDetails={(tx) => <TransactionRowDetails tx={tx} now={now} />}
      />
    </RecordFeed>
  );
}
export function TransactionsScope() {
  const params = useSearchParams(),
    ledger = params.get("ledger");
  const valid = ledger && /^[1-9]\d{0,9}$/.test(ledger);
  return (
    <div className="explorer-page">
      <PageTitle
        accent={valid ? "transactions" : "page by page"}
        description={valid ? "Every transaction included in this ledger, successful or failed." : "Finalized transactions, 50 per request, newest first."}
      >
        {valid ? `Ledger #${number(Number(ledger))}` : "Transaction history"}
      </PageTitle>
      <NetworkNotice />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Button variant="outline" size="sm" asChild>
          <Link href="/transactions">Return to live activity</Link>
        </Button>
        <ListTools
          tab="transactions"
          saveTitle={
            valid ? `Transactions in ledger ${ledger}` : "Transaction history"
          }
        />
      </div>
      <ScopedTransactions
        path={valid ? `/ledgers/${ledger}/transactions` : "/transactions"}
        showCoverage={!valid}
        title={
          valid ? `Transactions in ledger ${ledger}` : "Transaction history"
        }
      />
    </div>
  );
}
