import { Suspense } from "react";
import { notFound } from "next/navigation";
import { ContractDetailPage } from "@/components/explorer/contract-detail";
import { PageLoading } from "@/components/explorer/discovery-ui";
import { isContractSection } from "@/lib/contract-sections";
import { entityMetadata } from "@/lib/entity-metadata";

export const generateMetadata = entityMetadata("Contract");

type Props = { params: Promise<{ id: string; view: string }> };

async function Content({ params }: Props) {
  const { id, view } = await params;
  if (!isContractSection(view)) notFound();
  return <ContractDetailPage id={id} view={view} />;
}

export default function Page({ params }: Props) {
  return (
    <Suspense fallback={<PageLoading label="contract" />}>
      <Content params={params} />
    </Suspense>
  );
}
