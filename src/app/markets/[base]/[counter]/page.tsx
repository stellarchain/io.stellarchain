import { Suspense } from "react";
import { notFound } from "next/navigation";
import { PageLoading } from "@/components/explorer/discovery-ui";
import { MarketDetailPage } from "@/components/explorer/market-detail";
import { marketFromRoute, type MarketRouteParams } from "@/lib/asset-markets";
import { marketMetadata } from "@/lib/market-metadata";

type Props = { params: Promise<MarketRouteParams> };

export async function generateMetadata({ params }: Props) {
  return marketMetadata(await params, "market");
}

async function Content({ params }: Props) {
  const identity = marketFromRoute(await params);
  if (!identity) notFound();
  return <MarketDetailPage identity={identity} />;
}

export default function Page({ params }: Props) {
  return (
    <Suspense fallback={<PageLoading label="market" />}>
      <Content params={params} />
    </Suspense>
  );
}
