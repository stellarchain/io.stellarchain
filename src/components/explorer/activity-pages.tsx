"use client";

import dynamic from "next/dynamic";
import { useSearchParams } from "next/navigation";
import { HistoryPage } from "./history-page";
import { LedgerTable } from "./record-tables";
import { PageLoading } from "./discovery-ui";
import { RecordPage } from "./record-page";
import { PAGE_INTROS } from "@/lib/page-intros";

const LedgerOverview = dynamic(() => import("./ledger-overview").then(module => module.LedgerOverview),
  { loading: () => <div className="min-h-svh"><PageLoading /></div> });

/** `/ledgers`: the live overview, ledger records, or cursor history. */
export function LedgersPage() {
  const params = useSearchParams();
  if (params.has("history")) return <HistoryPage section="ledgers" />;
  return (
    <RecordPage
      {...PAGE_INTROS.ledgers}
      historyHref="/ledgers?history=1"
      search={{ param: "q", noun: "ledgers" }}
      overview={<LedgerOverview />}
    >
      <LedgerTable />
    </RecordPage>
  );
}
