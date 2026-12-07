import { Suspense } from "react";
import { ListPageFallback } from "@/components/explorer/list-page-fallback";
import { PAGE_INTROS } from "@/lib/page-intros";
import { LedgersPage } from "@/components/explorer/activity-pages";
import { pageMetadata } from "@/lib/site";
export const metadata = pageMetadata({
  path: "/ledgers",
  title: "Ledgers — StellarChain",
  description: "Stellar ledgers as they close: the transactions, operations, fees and capacity used in each.",
});
export default function Page() {
  return (
    <Suspense fallback={<ListPageFallback intro={PAGE_INTROS.ledgers} />}>
      <LedgersPage />
    </Suspense>
  );
}
