import { Suspense } from "react";
import { notFound } from "next/navigation";
import { MarketDetailPage } from "@/components/explorer/market-detail";
import { marketIdentity } from "@/lib/asset-markets";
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
    return { title: `${assetCode(identity.base)} / ${assetCode(identity.counter)} market — StellarChain`, description: "Stellar market observations, price history, order book and on-chain trades sourced from Orion." };
  } catch { return { title: "Market not found — StellarChain" }; }
}
async function Content({ params }: { params: Promise<RouteParams> }) {
  const route = await params;
  let identity;
  try { identity = routeIdentity(route); } catch (error) {
    if (error instanceof ZodError || (error instanceof Error && error.message === "A market needs two different assets.")) notFound();
    throw error;
  }
  return <MarketDetailPage identity={identity} />;
}
export default function Page({ params }: { params: Promise<RouteParams> }) {
  return <Suspense fallback={<PageLoading label="market" />}><Content params={params} /></Suspense>;
}
