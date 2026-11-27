import { Suspense } from "react";
import { notFound } from "next/navigation";
import { AnalyticsWorkspace } from "@/components/explorer/analytics-workspace-lazy";
import { PageLoading } from "@/components/explorer/discovery-ui";
import { analyticsMetricId, researchMetric } from "@/lib/analytics-research";
import { CATEGORIES } from "@/lib/explorer-discovery";
export async function generateMetadata({ params, searchParams }: PageProps<"/analytics/[category]/[metric]">) {
  const [route, query] = await Promise.all([params, searchParams]);
  const taxonomy = Array.isArray(query.taxonomy) ? query.taxonomy[0] : query.taxonomy;
  const title = researchMetric(analyticsMetricId(`${route.category}/${route.metric}`, taxonomy))?.title ?? "Network metric";
  return { title: `${title} — StellarChain` };
}
async function Content({
  params,
}: {
  params: Promise<{ category: string; metric: string }>;
}) {
  const p = await params;
  if ((!CATEGORIES[p.category] && !researchMetric(p.category + "/" + p.metric)) || !/^[-a-z0-9]+$/.test(p.metric)) notFound();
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
