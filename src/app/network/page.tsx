import type { Metadata } from "next";
import { NetworkPage } from "@/components/explorer/network-page";
import { pageMetadata } from "@/lib/site";

export const metadata: Metadata = pageMetadata({
  path: "/network",
  title: "Stellar network — StellarChain",
  description: "The Stellar network itself: the live fee market and a suggested fee, ledger capacity and cadence, the protocol and software in force, and published validator keys.",
});

export default function Page() {
  return <NetworkPage />;
}
