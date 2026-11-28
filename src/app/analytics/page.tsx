import { Suspense } from "react";
import { connection } from "next/server";
import { AnalyticsWorkspace } from "@/components/explorer/analytics-workspace-lazy";
import { analyticsMetricId, researchMetric } from "@/lib/analytics-research";

export async function generateMetadata({ searchParams }: PageProps<"/analytics">) {
  const query = await searchParams;
  const metric = Array.isArray(query.metric) ? query.metric[0] : query.metric;
  const taxonomy = Array.isArray(query.taxonomy) ? query.taxonomy[0] : query.taxonomy;
  const title = researchMetric(analyticsMetricId(metric ?? "", taxonomy))?.title ?? "Network statistics";
  return { title: `${title} — StellarChain`, description: "Stellar network statistics over time: activity and adoption, performance and cost, assets and liquidity." };
}

// Query-dependent metadata streams while the shared shell remains prerenderable.
async function MetadataRequest() {
  await connection();
  return null;
}
export default function Page() {
  return <><Suspense><MetadataRequest /></Suspense><AnalyticsWorkspace /></>;
}
