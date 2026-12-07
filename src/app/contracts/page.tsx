import { Suspense } from "react";
import { ListPageFallback } from "@/components/explorer/list-page-fallback";
import { PAGE_INTROS } from "@/lib/page-intros";
import type { Metadata } from "next";
import { ContractDirectory } from "@/components/explorer/contract-directory";
import { pageMetadata } from "@/lib/site";
export const metadata: Metadata = pageMetadata({
  path: "/contracts",
  title: "Soroban contracts — StellarChain",
  description: "Soroban smart contracts on Stellar by activity, each with its interface, storage, events and reconstructed code.",
});
export default function Page() {
  return (
    <Suspense fallback={<ListPageFallback intro={PAGE_INTROS.contracts} />}>
      <ContractDirectory />
    </Suspense>
  );
}
