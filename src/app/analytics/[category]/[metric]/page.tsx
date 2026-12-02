import { Suspense } from "react";
import { notFound } from "next/navigation";
import { AnalyticsWorkspace } from "@/components/explorer/analytics-workspace-lazy";
import { PageLoading } from "@/components/explorer/discovery-ui";
import { isAnalyticsMetricRoute } from "@/lib/analytics-research";
import { analyticsMetricMetadata } from "@/lib/analytics-metadata";
import { UNLISTED_ROBOTS } from "@/lib/site";
export async function generateMetadata({ params, searchParams }: PageProps<"/analytics/[category]/[metric]">) {
  const [route, query] = await Promise.all([params, searchParams]);
  const taxonomy = Array.isArray(query.taxonomy) ? query.taxonomy[0] : query.taxonomy;
  return analyticsMetricMetadata(`${route.category}/${route.metric}`, taxonomy) ?? {
    title: "Network metric — StellarChain",
    robots: UNLISTED_ROBOTS,
  };
}
async function Content({
  params,
}: {
  params: Promise<{ category: string; metric: string }>;
}) {
  const p = await params;
  if (!isAnalyticsMetricRoute(p.category, p.metric)) notFound();
  return <AnalyticsWorkspace fixed={p} />;
}
export default function Page({
  params,
}: {
  params: Promise<{ category: string; metric: string }>;
}) {
  return (
    <Suspense fallback={<PageLoading label="analytics" />}>
      <Content params={params} />
    </Suspense>
  );
}
