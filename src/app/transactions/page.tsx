import { Suspense } from "react";
import { ListPageFallback } from "@/components/explorer/list-page-fallback";
import { PAGE_INTROS } from "@/lib/page-intros";
import { ActivityAnalyticsPage } from "@/components/explorer/activity-analytics-page";
import { pageMetadata } from "@/lib/site";
export const metadata = pageMetadata({
  path: "/transactions",
  title: "Transactions — StellarChain",
  description: "Transactions on Stellar as they are confirmed, with their results and fees, daily activity and full history.",
});
export default function Page() {
  return (
    <Suspense fallback={<ListPageFallback intro={PAGE_INTROS.transactions} view="records" />}>
      <ActivityAnalyticsPage section="transactions" />
    </Suspense>
  );
}
