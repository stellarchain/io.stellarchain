import { entityMetadata } from "@/lib/entity-metadata";
import { Suspense } from "react";
import { EntityPage } from "@/components/explorer/entity-page";
import { PageLoading } from "@/components/explorer/discovery-ui";
import { notFound, redirect } from "next/navigation";
import { resolveAssetRoute } from "@/lib/asset-route";

export const generateMetadata = entityMetadata("Asset");
async function Content({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const asset = resolveAssetRoute(id);
  if (!asset) notFound();
  if (asset.kind === "issuer-search") redirect(`/search?q=${encodeURIComponent(asset.code)}`);
  return (
    <EntityPage
      key={`asset:${asset.legacyNativeAliasId ?? asset.id}`}
      kind="asset"
      id={asset.id}
      legacyNativeAliasId={asset.legacyNativeAliasId}
    />
  );
}

export default function Page({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={<PageLoading label="asset" />}>
      <Content params={params} />
    </Suspense>
  );
}
