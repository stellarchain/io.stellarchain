import type { Metadata } from "next";
import { ValidatorsPage } from "@/components/explorer/validators-page";
import { pageMetadata } from "@/lib/site";

export const metadata: Metadata = pageMetadata({
  path: "/validators",
  title: "Stellar validators — StellarChain",
  description: "Which validators close Stellar's ledgers: the validator that led each recent ledger, read live from ledger headers, by organisation, with the network's fault tolerance and close rhythm.",
});

export default function Page() {
  return <ValidatorsPage />;
}
