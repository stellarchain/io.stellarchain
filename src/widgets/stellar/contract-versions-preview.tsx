"use client";

import { History20Filled } from "@fluentui/react-icons";
import { PREVIEW_CONTRACT_VERSIONS } from "@/lib/preview/contracts";
import { Widget, WidgetHeader } from "@/motion/widget";
import { cn } from "@/registry/antuikit/lib/utils";
import { HERO, OpenLink, PreviewPill, UNIT } from "./_parts";
import { TIGHT_HIDE } from "./_contracts-parts";

/**
 * Stellar · large · PREVIEW (R-CON-3). The contract's executables over time,
 * newest first: each deployment or upgrade with its date, who made it, the
 * size of the code and its hash, on one rail. It opens the decompiled diff
 * between versions. Sample versions: Orion does not expose a contract's
 * executable history yet.
 */
export function ContractVersionsPreviewWidget({ index, href }: { index?: number; href: string }) {
  const versions = [...PREVIEW_CONTRACT_VERSIONS].reverse();
  return (
    <Widget size="large" index={index} label="Contract versions (preview, sample data)">
      <WidgetHeader
        icon={<History20Filled />}
        tint="var(--ios-purple)"
        title="Versions"
        subtitle="Upgrades of the code · sample data"
        extra={
          <div className="flex shrink-0 items-center gap-1.5">
            <PreviewPill requirement="R-CON-3" />
            <OpenLink href={href} label="Compare versions" />
          </div>
        }
      />
      <div className="mt-2.5 flex min-w-0 items-baseline gap-1.5">
        <span className={HERO}>{versions.length}</span>
        <span className={cn(UNIT, "shrink-0")}>versions</span>
        <span className={cn("ml-auto truncate text-[11px] text-tertiary tabular", TIGHT_HIDE)}>Last upgraded {versions[0].date}</span>
      </div>
      <ol className="mt-2 flex min-h-0 flex-1 flex-col" aria-label="Sample versions, newest first">
        {versions.map((version, at) => (
          <li key={version.version} className="relative flex min-h-0 max-h-[96px] flex-1 items-center gap-3">
            {/* The rail: a line through the points, cut at the first and last. */}
            <span className={cn("absolute left-[11px] w-[2px] -translate-x-1/2 bg-fill-secondary", at === 0 ? "top-1/2 bottom-0" : at === versions.length - 1 ? "top-0 bottom-1/2" : "inset-y-0")} aria-hidden />
            <span className={cn("relative grid size-[22px] shrink-0 place-items-center rounded-full text-[10px] font-semibold ring-2 ring-widget-surface", at === 0 ? "bg-ios-purple text-white" : "bg-fill-secondary text-secondary")}>v{version.version}</span>
            <span className="min-w-0 flex-1 leading-tight">
              <span className="block truncate text-[13px] font-semibold text-heading">
                {version.event} · {version.date}
              </span>
              <span className={cn("block truncate text-[11px] text-tertiary", TIGHT_HIDE)}>
                by {version.by} · {version.bytes.toLocaleString("en-US")} bytes
              </span>
            </span>
            <span className="hidden shrink-0 font-mono text-[11px] text-secondary xs:block">{version.hash}</span>
          </li>
        ))}
      </ol>
      <p className={cn("mt-1 truncate text-[11px] leading-4 text-tertiary", TIGHT_HIDE)}>Any two versions open as a decompiled diff in Compare.</p>
    </Widget>
  );
}
