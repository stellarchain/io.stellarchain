import { Suspense } from "react";
import { ListPageFallback } from "@/components/explorer/list-page-fallback";
import { PAGE_INTROS } from "@/lib/page-intros";
import { RichListPage } from "@/components/explorer/rich-list-page";
import { pageMetadata } from "@/lib/site";
export const metadata = pageMetadata({
  path: "/accounts",
  title: "Rich list — StellarChain",
  description:
    "Explore the largest XLM account balances, supply concentration and account activity on Stellar.",
});
export default function Page() {
  return (
    <Suspense fallback={<ListPageFallback intro={PAGE_INTROS.accounts} />}>
      <RichListPage />
    </Suspense>
  );
}
