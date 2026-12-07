import { Suspense } from "react";
import { ListPageFallback } from "@/components/explorer/list-page-fallback";
import { PAGE_INTROS } from "@/lib/page-intros";
import { ActivityAnalyticsPage } from "@/components/explorer/activity-analytics-page";
import { pageMetadata } from "@/lib/site";
export const metadata = pageMetadata({
  path: "/operations",
  title: "Operations — StellarChain",
  description: "Operations on Stellar as they are applied, by type and result, with daily activity and full history.",
});
export default function Page() {
  return (
    <Suspense fallback={<ListPageFallback intro={PAGE_INTROS.operations} view="records" />}>
      <ActivityAnalyticsPage section="operations" />
    </Suspense>
  );
}
