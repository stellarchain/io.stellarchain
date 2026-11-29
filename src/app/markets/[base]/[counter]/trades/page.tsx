import { Suspense } from "react";
import { notFound } from "next/navigation";
import { PageLoading } from "@/components/explorer/discovery-ui";
import { MarketTradeHistory } from "@/components/explorer/market-trade-history";
import { marketFromRoute, type MarketRouteParams } from "@/lib/market-identity";
import { marketMetadata } from "@/lib/market-metadata";

type Props = { params: Promise<MarketRouteParams> };

export async function generateMetadata({ params }: Props) {
  return marketMetadata(await params, "trades");
}

async function Content({ params }: Props) {
  const market = marketFromRoute(await params, "trades");
  if (!market) notFound();
  return <MarketTradeHistory identity={market.identity} />;
}

export default function Page({ params }: Props) {
  return (
    <Suspense fallback={<PageLoading label="trade history" />}>
      <Content params={params} />
    </Suspense>
  );
}
