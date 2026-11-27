import { entityMetadata } from "@/lib/entity-metadata";
import { Suspense } from "react";
import { EntityRoute } from "@/components/explorer/entity-route";
import { PageLoading } from "@/components/explorer/discovery-ui";
import { redirect } from "next/navigation";
import { decodeEntityId } from "@/lib/stellar-model";

export const generateMetadata = entityMetadata("Asset");
async function Content({ params }: { params: Promise<{ id: string }> }) {
  const { id: encodedId } = await params;
  const id = decodeEntityId(encodedId);
  if (
    id &&
    /^[a-z\d]{1,12}$/i.test(id) &&
    !["xlm", "native"].includes(id.toLowerCase())
  ) {
    redirect(`/search?q=${encodeURIComponent(id)}`);
  }
  return <EntityRoute params={params} kind="asset" />;
}

export default function Page({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={<PageLoading label="asset" />}>
      <Content params={params} />
    </Suspense>
  );
}
