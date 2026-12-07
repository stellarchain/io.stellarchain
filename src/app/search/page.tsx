import { Suspense } from "react";
import { ListPageFallback } from "@/components/explorer/list-page-fallback";
import { PAGE_INTROS } from "@/lib/page-intros";
import { SearchPage } from "@/components/explorer/search-page";
import { pageMetadata } from "@/lib/site";
// Results depend on the query, so the page itself is not indexed.
export const metadata = pageMetadata({
  path: "/search",
  title: "Search — StellarChain",
  description: "Search Stellar by account, contract, asset, transaction, ledger, operation or name.",
  index: false,
});
export default function Page() {
  return (
    <Suspense fallback={<ListPageFallback intro={PAGE_INTROS.search} eyebrow="Search" />}>
      <SearchPage />
    </Suspense>
  );
}
