"use client";

import { useMemo } from "react";
import { Button } from "@/components/ui/button";
import { cachedRead } from "@/hooks/use-explorer-query";
import { useInfiniteExplorerRead } from "@/hooks/use-infinite-explorer-read";
import { PAYMENT_KINDS } from "@/lib/activity-route";
import { describeArchiveCoverage } from "@/lib/archive-coverage";
import { globalTransferPath, matchGlobalPayment, parseGlobalPaymentPage } from "@/lib/global-transfer-records";
import { number } from "@/lib/stellar-model";
import { useAccountQuery } from "./account-query";
import { ArchiveCoverageNotice } from "./archive-coverage-notice";
import { GlobalTransferToolbar } from "./global-transfer-toolbar";
import { RecordContinuation } from "./infinite-scroll";
import { OperationRows } from "./operation-activity-row";
import { PaymentLocator } from "./payment-locator";
import { RecordEmpty, RecordFeed, RecordStatus } from "./record-feed";
import { useStellar } from "./stellar-provider";

function loadPayments(path: string, fresh = false) {
  return cachedRead(path, fresh, value => parseGlobalPaymentPage(value, path));
}

export function PaymentRecords() {
  const { params, change } = useAccountQuery();
  const cursor = params.get("cursor"), query = params.get("q") ?? "";
  const selected = params.get("payment_kind"), kind = PAYMENT_KINDS.some(([id]) => id === selected) ? selected! : "all";
  const path = globalTransferPath("payments", cursor);
  const read = useInfiniteExplorerRead(path, { read: loadPayments, live: false });
  const rows = read.data?._embedded.records;
  const filtered = useMemo(() => (rows ?? []).filter(row => matchGlobalPayment(row, query, kind)), [rows, query, kind]);
  const coverage = useMemo(() => read.data ? describeArchiveCoverage([read.data, ...(read.continuationPages ?? [])]) : null, [read.data, read.continuationPages]);
  const filtering = Boolean(query.trim()) || kind !== "all";
  const { now } = useStellar();
  return <>
    <GlobalTransferToolbar feed="payments" query={query} kind={kind} kindParam="payment_kind" kinds={PAYMENT_KINDS} cursor={cursor} change={change} action={<PaymentLocator />} />
    <RecordFeed label="Payments" loading={read.loading} loadingLabel="Loading payments" busy={read.loading || read.loadingMore} count={filtered.length}
      controls={<>{rows && `${number(filtered.length)} of ${number(rows.length)} loaded payments`}<span>Filters apply to loaded records.</span></>}
      notice={<><RecordStatus label="payments" error={read.error} retry={read.retry} stale={read.stale} />{coverage && <ArchiveCoverageNotice coverage={coverage} />}</>}
      empty={read.error ? undefined : !path ? <RecordEmpty title="Invalid payment cursor" description="Return to the latest payments to start a new window." />
        : <RecordEmpty filtered={filtering} title={filtering ? "No matching payments" : "No payments returned"}
          description={filtering ? "Load older records to search a wider window." : "Orion returned no payment records for this window."}
          action={filtering && <Button size="sm" variant="outline" onClick={() => change({ q: null, payment_kind: null })}>Clear filters</Button>} />}
      more={<RecordContinuation read={read} count={filtered.length} label="payments" auto={false} />}>
      <OperationRows operations={filtered} now={now} label="Payment records" />
    </RecordFeed>
  </>;
}
