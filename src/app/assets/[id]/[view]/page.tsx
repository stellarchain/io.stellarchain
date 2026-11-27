import { entityMetadata } from "@/lib/entity-metadata";
export const generateMetadata = entityMetadata("Asset");
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { AssetDetailPage } from "@/components/explorer/asset-detail";
import { PageLoading } from "@/components/explorer/discovery-ui";
import { decodeEntityId } from "@/lib/stellar-model";
async function Content({
  params,
}: {
  params: Promise<{ id: string; view: string }>;
}) {
  const p = await params;
  const id = decodeEntityId(p.id);
  if (!id || !["pools", "markets", "pairs", "transfers", "holders"].includes(p.view)) notFound();
  return <AssetDetailPage id={id} view={p.view} />;
}
export default function Page({
  params,
}: {
  params: Promise<{ id: string; view: string }>;
}) {
  return (
    <Suspense fallback={<PageLoading label="asset" />}>
      <Content params={params} />
    </Suspense>
  );
}
