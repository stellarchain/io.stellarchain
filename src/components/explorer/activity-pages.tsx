"use client";

import dynamic from "next/dynamic";
import { useSearchParams } from "next/navigation";
import { HistoryPage } from "./history-page";
import { LedgerTable } from "./record-tables";
import { PageLoading } from "./discovery-ui";
import { RecordPage } from "./record-page";

const LedgerOverview = dynamic(() => import("./ledger-overview").then(module => module.LedgerOverview),
  { loading: () => <div className="min-h-svh"><PageLoading /></div> });

/** `/ledgers`: live ledger records with an overview tab, or the cursor history. */
export function LedgersPage() {
  const params = useSearchParams();
  if (params.has("history")) return <HistoryPage section="ledgers" />;
  return (
    <RecordPage
      title="Ledgers"
      accent="as they close"
      description="Each closed ledger with its transactions, operations and capacity, live from the network."
      historyHref="/ledgers?history=1"
      search={{ param: "q", noun: "ledgers" }}
      overview={<LedgerOverview />}
    >
      <LedgerTable />
    </RecordPage>
  );
}
