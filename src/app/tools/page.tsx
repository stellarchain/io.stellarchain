import type { Metadata } from "next";
import { Suspense } from "react";
import { PageHeader } from "@/components/explorer/page-header";
import { ToolsFallback, ToolsWorkspace } from "@/components/explorer/tools-page";
import { pageMetadata } from "@/lib/site";

export const metadata: Metadata = pageMetadata({
  path: "/tools",
  title: "Stellar developer tools: XDR decoder, address converter, ledger time",
  description: "Decode Stellar XDR, convert account, muxed, contract and asset addresses, and map ledgers to time. Decoding and conversion run in your browser.",
});

export default function Page() {
  return (
    <div className="explorer-page">
      <PageHeader
        title="Developer tools"
        eyebrow="Tools"
        accent="in your browser"
        description="Decode XDR, convert addresses and map ledgers to time. Decoding and conversion run in this browser and send nothing; only the ledger lookups read the network."
      />
      <Suspense fallback={<ToolsFallback />}>
        <ToolsWorkspace />
      </Suspense>
    </div>
  );
}
