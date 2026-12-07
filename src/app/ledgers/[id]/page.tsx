import { entityMetadata } from "@/lib/entity-metadata";
import { Suspense } from "react";
import { EntityRoute } from "@/components/explorer/entity-route";
import { PageLoading } from "@/components/explorer/discovery-ui";
import { readFinalizedRecord } from "@/lib/orion-gateway";

export const generateMetadata = entityMetadata("Ledger");
export default function Page({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={<PageLoading label="ledger" />}>
      <EntityRoute params={params} kind="ledger" readRecord={readFinalizedRecord} />
    </Suspense>
  );
}
