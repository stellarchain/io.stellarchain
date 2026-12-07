import { Suspense } from "react";
import { ListPageFallback } from "@/components/explorer/list-page-fallback";
import { PAGE_INTROS } from "@/lib/page-intros";
import type { Metadata } from "next";
import { AssetDirectory } from "@/components/explorer/asset-directory";
import { pageMetadata } from "@/lib/site";
export const metadata: Metadata = pageMetadata({
  path: "/assets",
  title: "Assets — StellarChain",
  description: "Assets issued on Stellar by trustlines, supply and liquidity, each identified by its code and its issuer.",
});
export default function Page() {
  return (
    <Suspense fallback={<ListPageFallback intro={PAGE_INTROS.assets} />}>
      <AssetDirectory />
    </Suspense>
  );
}
