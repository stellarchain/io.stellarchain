import type { Metadata } from "next";
import { ContractDirectory } from "@/components/explorer/contract-directory";
import { pageMetadata } from "@/lib/site";
export const metadata: Metadata = pageMetadata({
  path: "/contracts",
  title: "Soroban contracts — StellarChain",
  description: "Soroban smart contracts on Stellar by activity, each with its interface, storage, events and reconstructed code.",
});
export default function Page() {
  return <ContractDirectory />;
}
