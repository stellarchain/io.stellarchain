import type { Metadata } from "next";
import { Suspense } from "react";
import { PageHeader } from "@/components/explorer/page-header";
import { ToolsFallback, ToolsWorkspace } from "@/components/explorer/tools-page";
import { pageMetadata } from "@/lib/site";

export const metadata: Metadata = pageMetadata({
  path: "/tools",
  title: "Stellar developer tools: XDR decoder, address converter, ledger time",
  description: "Decode Stellar XDR, convert addresses, map ledgers to time, and verify an Explorer evidence file.",
});

export default function Page() {
  return (
    <div className="explorer-page">
      <PageHeader
        title="Developer tools"
        eyebrow="Tools"
        accent="in your browser"
        description="Decode XDR, convert addresses, map ledgers to time, and verify evidence files in this browser. Only ledger lookups read the network."
      />
      <Suspense fallback={<ToolsFallback />}>
        <ToolsWorkspace />
      </Suspense>
    </div>
  );
}
