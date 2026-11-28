import type { Metadata } from "next";
import { DirectoryPage } from "@/components/explorer/directory-page";
import { pageMetadata } from "@/lib/site";

export const metadata: Metadata = pageMetadata({
  path: "/directory",
  title: "Stellar directory — StellarChain",
  description: "Browse the StellarChain Directory: names for Stellar accounts, contracts, assets and validators, each with its source and what the label rests on.",
});

export default function Page() {
  return <DirectoryPage />;
}
