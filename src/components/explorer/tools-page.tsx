"use client";

import dynamic from "next/dynamic";
import { useSearchParams } from "next/navigation";
import { SectionTabs } from "./section-tabs";
import { ExplorerHistoryGate } from "./stellar-provider";
import { ToolPlaceholder } from "./tools-parts";

// Each tool loads when it is opened. The XDR and address tools carry the
// Stellar SDK's codecs, which no other page should download for a sidebar link.
const XdrTool = dynamic(() => import("./tools-xdr").then((module) => module.XdrTool), { loading: () => <ToolPlaceholder /> });
const AddressTool = dynamic(() => import("./tools-address").then((module) => module.AddressTool), { loading: () => <ToolPlaceholder /> });
const LedgerTool = dynamic(() => import("./tools-ledger").then((module) => module.LedgerTool), { loading: () => <ToolPlaceholder /> });
const EvidenceTool = dynamic(() => import("./tools-evidence").then((module) => module.EvidenceTool), { loading: () => <ToolPlaceholder /> });

export const TOOLS = [
  { value: "xdr", label: "XDR decoder", href: "/tools" },
  { value: "address", label: "Addresses", href: "/tools?tool=address" },
  { value: "ledger", label: "Ledger time", href: "/tools?tool=ledger" },
  { value: "evidence", label: "Verify evidence", href: "/tools?tool=evidence" },
] as const;
type Tool = (typeof TOOLS)[number]["value"];

/**
 * The tool in use is in the query (`?tool=`), so each tool has a link. What a
 * tool was given lives after `#`, which a browser never sends to a server.
 */
export function ToolsWorkspace() {
  const requested = useSearchParams().get("tool");
  const tool: Tool = TOOLS.some((item) => item.value === requested) ? (requested as Tool) : "xdr";
  return (
    <>
      <SectionTabs label="Tools" value={tool} items={TOOLS} />
      <div data-slot="tool-panel" data-tool={tool}>
        {tool === "xdr" && <XdrTool />}
        {tool === "address" && <AddressTool />}
        {tool === "ledger" && <ExplorerHistoryGate><LedgerTool /></ExplorerHistoryGate>}
        {tool === "evidence" && <EvidenceTool />}
      </div>
    </>
  );
}

/** The frame the workspace takes while the page reads its link. */
export function ToolsFallback() {
  return (
    <>
      <div aria-hidden className="h-8" />
      <ToolPlaceholder />
    </>
  );
}
