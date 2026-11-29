import { Suspense } from "react";
import { PageLoading } from "@/components/explorer/discovery-ui";
import { PageHeader } from "@/components/explorer/page-header";
import { PaymentRecords } from "@/components/explorer/payment-records";
import { pageMetadata } from "@/lib/site";

const description = "Direct payments, payment paths, account funding and Soroban operations from Orion’s payments index.";
export const metadata = pageMetadata({ path: "/payments", title: "Stellar payments — StellarChain", description });

export default function Page() {
  return <div className="explorer-page">
    <PageHeader title="Payments" description={description} />
    <Suspense fallback={<PageLoading label="payments" />}><PaymentRecords /></Suspense>
  </div>;
}
