"use client";

import { History20Filled } from "@fluentui/react-icons";
import { useState } from "react";
import { SourceDiff } from "@/components/explorer/contract-source-diff";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { PREVIEW_CONTRACT_VERSION_SOURCES, PREVIEW_CONTRACT_VERSIONS } from "@/lib/preview/contracts";
import { IconChip } from "@/motion/widget";
import { cn } from "@/registry/antuikit/lib/utils";
import { Segmented } from "./_controls";
import { PreviewPill } from "./_parts";

/**
 * Sheet · PREVIEW (R-CON-3). A contract's version history: every executable it
 * has run, newest first, and the decompiled diff between two of them. The
 * versions and their sources are samples; the diff between them is computed by
 * the same engine that compares two live contracts. Orion does not expose a
 * contract's executable history yet.
 */
export function ContractVersionDiffPreview() {
  const versions = PREVIEW_CONTRACT_VERSIONS;
  const [to, setTo] = useState<number>(versions[versions.length - 1].version);
  const from = to - 1;
  return (
    <Card id="versions" role="region" aria-label="Version history (preview, sample data)">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <IconChip tint="var(--ios-purple)">
            <History20Filled />
          </IconChip>
          Version history
        </CardTitle>
        <CardAction>
          <PreviewPill requirement="R-CON-3" />
        </CardAction>
        <CardDescription>Sample versions of a sample contract. With executable history from Orion, every upgrade of this contract is listed here and any two versions can be compared.</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <ol className="flex flex-col" aria-label="Sample versions, newest first">
          {[...versions].reverse().map((version, at) => (
            <li key={version.version} className={cn("flex min-w-0 flex-wrap items-center gap-x-3 gap-y-0.5 py-2 text-[12px]", at > 0 && "border-t-[0.5px] border-split")}>
              <span className={cn("grid size-6 shrink-0 place-items-center rounded-full text-[11px] font-semibold", at === 0 ? "bg-ios-purple/15 text-ios-purple" : "bg-fill-tertiary text-secondary")}>v{version.version}</span>
              <span className="min-w-0 flex-1 basis-40 leading-tight">
                <span className="block truncate font-semibold text-heading">
                  {version.event} · {version.date}
                  {at === 0 && <span className="ml-1.5 font-medium text-ios-purple">current</span>}
                </span>
                <span className="block truncate text-[11px] text-tertiary">
                  by {version.by} · ledger #{version.ledger.toLocaleString("en-US")}
                </span>
              </span>
              <span className="shrink-0 font-mono text-[11px] text-secondary">{version.hash}</span>
              <span className="w-24 shrink-0 text-right text-[11px] text-tertiary tabular">{version.bytes.toLocaleString("en-US")} bytes</span>
            </li>
          ))}
        </ol>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
          <Segmented
            aria-label="Sample versions to compare"
            value={to}
            onChange={setTo}
            options={versions.slice(1).map((version) => ({ label: `v${version.version - 1} → v${version.version}`, value: version.version }))}
          />
          <span className="text-[11px] text-tertiary">Experimental reconstruction, not original or verified source.</span>
        </div>
        <SourceDiff
          key={to}
          before={PREVIEW_CONTRACT_VERSION_SOURCES[from]}
          after={PREVIEW_CONTRACT_VERSION_SOURCES[to]}
          beforeLabel={`v${from}`}
          afterLabel={`v${to}`}
          label={`Sample differences between v${from} and v${to}`}
        />
      </CardContent>
    </Card>
  );
}
