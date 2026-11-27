import { entityMetadata } from "@/lib/entity-metadata";
import { Suspense } from "react";
import { EntityRoute } from "@/components/explorer/entity-route";
import { PageLoading } from "@/components/explorer/discovery-ui";

export const generateMetadata = entityMetadata("Contract");
export default function Page({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={<PageLoading label="contract" />}>
      <EntityRoute params={params} kind="contract" />
    </Suspense>
  );
}
