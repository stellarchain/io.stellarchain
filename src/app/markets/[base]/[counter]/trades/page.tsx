import { Suspense } from "react";
import { notFound } from "next/navigation";
import { MarketTradeHistory } from "@/components/explorer/market-trade-history";
import { marketHref, marketIdentity } from "@/lib/asset-markets";
import { pageMetadata } from "@/lib/site";
import { assetCode } from "@/lib/explorer-discovery";
import { PageLoading } from "@/components/explorer/discovery-ui";
import { ZodError } from "zod";
import { decodeEntityId } from "@/lib/stellar-model";

type RouteParams = { base: string; counter: string };
function routeIdentity(route: RouteParams) {
  return marketIdentity(decodeEntityId(route.base) ?? "", decodeEntityId(route.counter) ?? "");
}
export async function generateMetadata({ params }: { params: Promise<RouteParams> }) {
  const route = await params;
  try {
    const identity = routeIdentity(route);
    const market = marketHref({ base_asset: identity.base, counter_asset: identity.counter });
    return pageMetadata({ path: market + "/trades", title: `${assetCode(identity.base)} / ${assetCode(identity.counter)} trade history — StellarChain`, description: "Stellar order-book trade history and supporting operations sourced from Orion.", image: { path: market + "/opengraph-image", alt: "A Stellar market on StellarChain" } });
  } catch { return { title: "Market not found — StellarChain" }; }
}
async function Content({ params }: { params: Promise<RouteParams> }) {
  const route = await params;
  let identity;
  try { identity = routeIdentity(route); } catch (error) {
    if (error instanceof ZodError || (error instanceof Error && error.message === "A market needs two different assets.")) notFound();
    throw error;
  }
  return <MarketTradeHistory identity={identity} />;
}
export default function Page({ params }: { params: Promise<RouteParams> }) {
  return <Suspense fallback={<PageLoading label="trade history" />}><Content params={params} /></Suspense>;
}
