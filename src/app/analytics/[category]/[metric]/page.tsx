import { Suspense } from "react";
import { notFound } from "next/navigation";
import { AnalyticsWorkspace } from "@/components/explorer/analytics-workspace-lazy";
import { PageLoading } from "@/components/explorer/discovery-ui";
import { analyticsMetricId, researchMetric } from "@/lib/analytics-research";
import { CATEGORIES } from "@/lib/explorer-discovery";
import { absoluteUrl } from "@/lib/site";
export async function generateMetadata({ params, searchParams }: PageProps<"/analytics/[category]/[metric]">) {
  const [route, query] = await Promise.all([params, searchParams]);
  const taxonomy = Array.isArray(query.taxonomy) ? query.taxonomy[0] : query.taxonomy;
  const title = researchMetric(analyticsMetricId(`${route.category}/${route.metric}`, taxonomy))?.title ?? "Network metric";
  const known = /^[-a-z0-9]+$/.test(route.category) && /^[-a-z0-9]+$/.test(route.metric);
  return {
    title: `${title} — StellarChain`,
    description: `${title} on the Stellar network over time, with its definition, coverage and period comparison.`,
    ...(known ? { alternates: { canonical: absoluteUrl(`/analytics/${route.category}/${route.metric}`) } } : {}),
  };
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
