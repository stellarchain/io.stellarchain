import { Suspense } from "react";
import { ListPageFallback } from "@/components/explorer/list-page-fallback";
import { PAGE_INTROS } from "@/lib/page-intros";
import { ClaimableDirectory } from "@/components/explorer/claims-page";
import { pageMetadata } from "@/lib/site";
export const metadata = pageMetadata({
  path: "/claimable-balances",
  title: "Claimable balances — StellarChain",
  description: "Claimable balances waiting on Stellar: their amounts, their claimants and the conditions for claiming them.",
});
export default function Page() {
  return (
    <Suspense fallback={<ListPageFallback intro={PAGE_INTROS.claims} />}>
      <ClaimableDirectory />
    </Suspense>
  );
}
