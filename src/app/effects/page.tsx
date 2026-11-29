import { Suspense } from "react";
import { PageLoading } from "@/components/explorer/discovery-ui";
import { EffectRecords } from "@/components/explorer/effect-records";
import { PageHeader } from "@/components/explorer/page-header";
import { pageMetadata } from "@/lib/site";

const description = "Ledger changes reported by Orion, with exact effect records and links to the operations that produced them.";
export const metadata = pageMetadata({ path: "/effects", title: "Stellar effects — StellarChain", description });

export default function Page() {
  return <div className="explorer-page">
    <PageHeader title="Effects" description={description} />
    <Suspense fallback={<PageLoading label="effects" />}><EffectRecords path="/effects" /></Suspense>
  </div>;
}
