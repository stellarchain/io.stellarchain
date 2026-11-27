import type { Metadata } from "next";
import { ContractDirectory } from "@/components/explorer/contract-directory";
export const metadata: Metadata = { title: "Soroban contracts — StellarChain" };
export default function Page() {
  return <ContractDirectory />;
}
