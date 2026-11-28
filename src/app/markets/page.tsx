import type { Metadata } from "next";
import { StellarMarkets } from "@/components/explorer/asset-markets";
import { pageMetadata } from "@/lib/site";

export const metadata: Metadata = pageMetadata({ path: "/markets", title: "Stellar markets — StellarChain", description: "Explore Stellar on-chain pairs, volume, depth and liquidity pools, with dedicated market pages and source coverage." });

export default function Page() {
  return <StellarMarkets />;
}
