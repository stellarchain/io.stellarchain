import { entityMetadata } from "@/lib/entity-metadata";
import { Suspense } from "react";
import { EntityRoute } from "@/components/explorer/entity-route";
import { PageLoading } from "@/components/explorer/discovery-ui";

export const generateMetadata = entityMetadata("Transaction");
export default function Page({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={<PageLoading label="transaction" />}>
      <EntityRoute params={params} kind="transaction" />
    </Suspense>
  );
}
