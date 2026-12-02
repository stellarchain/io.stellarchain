import type { Metadata } from "next";
import { Suspense } from "react";
import { ConverterFallback, ConverterWorkspace } from "@/components/explorer/converter-workspace";
import { PageHeader } from "@/components/explorer/page-header";
import { pageMetadata } from "@/lib/site";

export const metadata: Metadata = pageMetadata({
  path: "/convert",
  title: "Stellar converter: XLM and Stellar assets to USD, EUR, GBP and BTC",
  description: "Convert XLM and any Stellar asset at the live mid-market rate, and see what the Stellar DEX order book would fill for the amount.",
});

export default function Page() {
  return (
    <div className="explorer-page">
      <PageHeader
        title="Converter"
        eyebrow="Markets"
        accent="at mid-market"
        description="Convert XLM, any Stellar asset, US dollars, euros, pounds and bitcoin at the live mid-market rate, with the order book fill for real size."
      />
      <Suspense fallback={<ConverterFallback />}>
        <ConverterWorkspace />
      </Suspense>
    </div>
  );
}
