import type { Metadata } from "next";
import { StellarMarkets } from "@/components/explorer/asset-markets";

export const metadata: Metadata = { title: "Stellar markets — StellarChain", description: "Explore Stellar on-chain pairs, volume, depth and liquidity pools, with dedicated market pages and source coverage." };

export default function Page() {
  return <StellarMarkets />;
}
