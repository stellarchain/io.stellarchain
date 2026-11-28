import { PoolDirectory } from "@/components/explorer/pools-page";
import { pageMetadata } from "@/lib/site";
export const metadata = pageMetadata({
  path: "/liquidity-pools",
  title: "Liquidity pools — StellarChain",
  description: "Liquidity pools on Stellar by reserves, shares and trading activity.",
});
export default function Page() {
  return <PoolDirectory />;
}
