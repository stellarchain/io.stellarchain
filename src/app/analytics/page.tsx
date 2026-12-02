import { Suspense } from "react";
import { connection } from "next/server";
import { AnalyticsWorkspace } from "@/components/explorer/analytics-workspace-lazy";
import { analyticsMetadata, analyticsMetricMetadata, analyticsPriceMetadata } from "@/lib/analytics-metadata";

export async function generateMetadata({ searchParams }: PageProps<"/analytics">) {
  const query = await searchParams;
  const section = Array.isArray(query.section) ? query.section[0] : query.section;
  if (section === "prices") return analyticsPriceMetadata;
  const metric = Array.isArray(query.metric) ? query.metric[0] : query.metric;
  const taxonomy = Array.isArray(query.taxonomy) ? query.taxonomy[0] : query.taxonomy;
  return (metric && analyticsMetricMetadata(metric, taxonomy)) || analyticsMetadata;
}

// Query-dependent metadata streams while the shared shell remains prerenderable.
async function MetadataRequest() {
  await connection();
  return null;
}
export default function Page() {
  return <><Suspense><MetadataRequest /></Suspense><AnalyticsWorkspace /></>;
}
