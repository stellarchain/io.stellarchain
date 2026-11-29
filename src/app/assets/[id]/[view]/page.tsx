import { entityMetadata } from "@/lib/entity-metadata";
export const generateMetadata = entityMetadata("Asset");
import { Suspense } from "react";
import { notFound, redirect } from "next/navigation";
import { AssetDetailPage } from "@/components/explorer/asset-detail";
import { PageLoading } from "@/components/explorer/discovery-ui";
import { resolveAssetRoute } from "@/lib/asset-route";
async function Content({
  params,
}: {
  params: Promise<{ id: string; view: string }>;
}) {
  const { id, view } = await params;
  if (!["pools", "markets", "pairs", "transfers", "holders"].includes(view)) notFound();
  const asset = resolveAssetRoute(id);
  if (!asset) notFound();
  if (asset.kind === "issuer-search") redirect(`/search?q=${encodeURIComponent(asset.code)}`);
  return <AssetDetailPage id={asset.id} view={view} />;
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
