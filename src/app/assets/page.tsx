import type { Metadata } from "next";
import { AssetDirectory } from "@/components/explorer/asset-directory";
export const metadata: Metadata = { title: "Assets — StellarChain" };
export default function Page() {
  return <AssetDirectory />;
}
