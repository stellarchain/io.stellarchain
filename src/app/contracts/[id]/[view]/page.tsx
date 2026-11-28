import { entityMetadata } from "@/lib/entity-metadata";
export const generateMetadata = entityMetadata("Contract");
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { ContractSectionPage } from "@/components/explorer/contract-sections";
import { PageLoading } from "@/components/explorer/discovery-ui";
async function Content({
  params,
}: {
  params: Promise<{ id: string; view: string }>;
}) {
  const p = await params;
  if (
    ![
      "functions",
      "events",
      "storage",
      "transactions",
      "insights",
      "code",
      "activity",
      "read",
      "compare",
    ].includes(p.view)
  )
    notFound();
  return <ContractSectionPage id={p.id} view={p.view} />;
}
export default function Page({
  params,
}: {
  params: Promise<{ id: string; view: string }>;
}) {
  return (
    <Suspense fallback={<PageLoading label="contract" />}>
      <Content params={params} />
    </Suspense>
  );
}
