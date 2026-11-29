"use client";

import { useEffect, useMemo } from "react";
import Link from "next/link";
import { type ColumnDef } from "@tanstack/react-table";
import { DataTable10, DataTableColumnHeader } from "@/components/data-table10";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { useStellar } from "./stellar-provider";
import { Address } from "./address";
import { useInfiniteExplorerRead } from "@/hooks/use-infinite-explorer-read";
import type { Collection } from "@/lib/explorer-discovery";
import {
  entityHref,
  number,
  shorten,
  type EntityRef,
  type Ledger,
  type Transaction,
} from "@/lib/stellar-model";
import type { AssetRecord, ContractRecord } from "@/lib/stellar";

import { TransactionRows } from "./transaction-activity-row";
import { TransactionRowDetails } from "./transaction-row-details";
import { OperationRows } from "./operation-activity-row";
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
  matchesResult,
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

export function RecordLink({
  reference,
  children,
}: {
  reference: EntityRef;
  children: React.ReactNode;
}) {
  return (
    <Button variant="link" className="h-auto p-0" asChild>
      <Link href={entityHref(reference)} title={reference.id}>
        {children}
      </Link>
    </Button>
  );
}

export function TransactionTable({
  compact = false,
  data,
  title = "Transactions",
  hideHeading = false,
}: {
  compact?: boolean;
  data?: Transaction[];
  title?: string;
  hideHeading?: boolean;
}) {
  const network = useStellar();
  const history = useInfiniteExplorerRead<Collection<Transaction>>(
    !compact && !data
      ? "/transactions?limit=50&order=desc&include_failed=true"
      : null,
    { keepLiveTail: true },
  );
  const records = useMemo(
    () =>
      data ??
      (compact
        ? network.transactions
        : (history.data?._embedded.records ?? [])
      ).filter(
        (tx) => matchesResult(tx.successful, network.resultFilter),
      ),
    [data, compact, history.data, network.transactions, network.resultFilter],
  );
  const columns = useMemo<ColumnDef<Transaction>[]>(
    () => [
      { accessorKey: "hash", header: "Transaction" },
      { accessorKey: "source_account", header: "Source account" },
      { accessorKey: "successful", header: "Result" },
      { accessorKey: "ledger", header: "Ledger" },
      { accessorKey: "operation_count", header: "Operations" },
      { accessorKey: "created_at", header: "Age" },
    ],
    [],
  );
  return (
    <DataTable10
      data={records}
      columns={columns}
      renderRecords={(rows) => (
        <TransactionRows
          transactions={rows}
          now={network.now}
          renderDetails={(tx) => (
            <TransactionRowDetails tx={tx} now={network.now} />
          )}
        />
      )}
      toolbarActions={
        !compact &&
        !data &&
        hasNewerRecord(
          network.transactions[0],
          history.data?._embedded.records[0],
        ) ? (
          <Button variant="outline" size="sm" onClick={history.retry}>
            New activity
          </Button>
        ) : undefined
      }
      title={title}
      description={
        compact
          ? "Latest activity on Stellar mainnet"
          : data
            ? "Transactions associated with this record"
            : "Confirmed records. Scroll to load older transactions."
      }
      compact={compact}
      continuation={!compact && !data ? history : undefined}
      loading={!data && (compact ? !network.ledgers.length : history.loading)}
      className="py-0"
      hideHeading={hideHeading}
    />
  );
}

export function LedgerTable() {
  const { ledgers: liveLedgers, now } = useStellar();
  const history = useInfiniteExplorerRead<Collection<Ledger>>(
    "/ledgers?limit=50&order=desc",
    { keepLiveTail: true },
  );
  const { params, change } = useAccountQuery();
  const query = params.get("q") ?? "";
  const loaded = useMemo(
    () => history.data?._embedded.records ?? [],
    [history.data],
  );
  // Ledgers close every few seconds, so follow the head while the reader is
  // on the first page; new rows slide in at the top with a highlight.
  const newer = hasNewerRecord(liveLedgers[0], loaded[0]);
  const { refresh, loadingMore, refreshing } = history;
  const firstPage = loaded.length <= 50;
  useEffect(() => {
    if (!newer || !firstPage || loadingMore || refreshing) return;
    const timer = setTimeout(refresh, 1500);
    return () => clearTimeout(timer);
  }, [newer, firstPage, loadingMore, refreshing, refresh]);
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
            retry={history.retry}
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

const operationFamilies = [
  { value: "all", label: "All operations" },
  { value: "payments", label: "Payments" },
  { value: "trading", label: "Trading" },
  { value: "contracts", label: "Soroban" },
  { value: "configuration", label: "Configuration" },
] as const;

export function OperationTable({
  family = "all",
  onFamilyChange,
}: {
  family?: string;
  onFamilyChange?: (family: string) => void;
} = {}) {
  const { operations: liveOperations, now } = useStellar();
  const history = useInfiniteExplorerRead<Collection<EvidenceOperation>>(
    "/operations?limit=50&order=desc&include_failed=true",
    { keepLiveTail: true },
  );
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
  const newer = hasNewerRecord(liveOperations[0], loaded[0]);
  const { refresh, loadingMore, refreshing } = history;
  const firstPage = loaded.length <= 50;
  useEffect(() => {
    if (!newer || !firstPage || loadingMore || refreshing) return;
    const timer = setTimeout(refresh, 1500);
    return () => clearTimeout(timer);
  }, [newer, firstPage, loadingMore, refreshing, refresh]);
  return (
    <RecordFeed
      label="Operations"
      controls={
        <div className="flex min-w-0 flex-1 flex-wrap items-center justify-between gap-2">
        {onFamilyChange && (
          <ToggleGroup
            type="single"
            size="sm"
            variant="outline"
            value={family}
            onValueChange={(value) => value && onFamilyChange?.(value)}
            aria-label="Operation family"
            >
            {operationFamilies.map((entry) => (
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
          stale={history.stale}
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
          />
        )
      }
    >
      <OperationRows operations={rows} now={now} label="Operations" spam={hideSpam ? undefined : reasons} />
    </RecordFeed>
  );
}

export function AccountTable() {
  const { transactions: liveTransactions, now } = useStellar();
  const history = useInfiniteExplorerRead<Collection<Transaction>>(
    "/transactions?limit=50&order=desc&include_failed=true",
    { keepLiveTail: true },
  );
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
          retry={history.retry}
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

export function AssetTable({
  data,
  loading,
}: {
  data: AssetRecord[];
  loading: boolean;
}) {
  const columns = useMemo<ColumnDef<AssetRecord>[]>(
    () => [
      {
        accessorKey: "asset_code",
        header: ({ column }) => (
          <DataTableColumnHeader column={column} title="Asset" />
        ),
        cell: ({ row }) => (
          <RecordLink
            reference={{
              kind: "asset",
              id: `${row.original.asset_code}:${row.original.asset_issuer}`,
            }}
          >
            {row.original.asset_code}
          </RecordLink>
        ),
      },
      {
        accessorKey: "asset_issuer",
        header: "Issuer",
        cell: ({ row }) => (
          <Address id={row.original.asset_issuer} />
        ),
      },
      {
        accessorKey: "asset_type",
        header: "Type",
        cell: ({ row }) => (
          <Badge variant="secondary">
            {row.original.asset_type.replaceAll("_", " ")}
          </Badge>
        ),
      },
      {
        accessorKey: "num_accounts",
        header: ({ column }) => (
          <DataTableColumnHeader column={column} title="Accounts" />
        ),
        cell: ({ row }) => number(row.original.num_accounts),
      },
      { accessorKey: "amount", header: "Authorized balance" },
    ],
    [],
  );
  return (
    <DataTable10
      data={data}
      columns={columns}
      title="Issued assets"
      description="An alphabetical window of 60 assets. Search an asset code to find its issuers. Asset names alone do not establish identity."
      loading={loading}
      className="py-0"
    />
  );
}

export function ContractTable({
  data,
  loading,
}: {
  data: ContractRecord[];
  loading: boolean;
}) {
  const columns = useMemo<ColumnDef<ContractRecord>[]>(
    () => [
      {
        accessorKey: "contract_id",
        header: "Contract",
        cell: ({ row }) => (
          <Address id={row.original.contract_id} />
        ),
      },
      {
        accessorKey: "executable_type",
        header: "Executable",
        cell: ({ row }) => (
          <Badge variant="secondary">{row.original.executable_type}</Badge>
        ),
      },
      {
        accessorKey: "last_modified_ledger",
        header: "Last modified",
        cell: ({ row }) => (
          <RecordLink
            reference={{
              kind: "ledger",
              id: String(row.original.last_modified_ledger),
            }}
          >
            {number(row.original.last_modified_ledger)}
          </RecordLink>
        ),
      },
      {
        accessorKey: "invocations_24h",
        header: ({ column }) => (
          <DataTableColumnHeader column={column} title="Calls · 24h" />
        ),
        cell: ({ row }) => number(row.original.invocations_24h),
      },
      {
        accessorKey: "wasm_hash",
        header: "WASM hash",
        cell: ({ row }) =>
          shorten(row.original.wasm_hash || "Native asset contract", 8),
      },
    ],
    [],
  );
  return (
    <DataTable10
      data={data}
      columns={columns}
      title="Soroban contracts"
      description="60 contract addresses in descending order. Call counts cover the observed rolling 24-hour window."
      loading={loading}
      className="py-0"
    />
  );
}
