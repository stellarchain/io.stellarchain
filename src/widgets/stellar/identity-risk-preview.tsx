"use client";

import type { ReactNode } from "react";
import { CheckmarkStarburst16Filled, Person16Filled, Search16Regular, ShieldError16Filled, ShieldError20Filled, Warning16Filled } from "@fluentui/react-icons";
import { PREVIEW_IDENTITY_RISK } from "@/lib/preview/identity";
import { Widget, WidgetHeader } from "@/motion/widget";
import { cn } from "@/registry/antuikit/lib/utils";
import { PreviewPill } from "./_parts";

const CAPTION = "text-[10px] leading-[14px] font-semibold tracking-wide text-tertiary uppercase";
const SHOWN = "ml-auto shrink-0 pl-2 font-mono text-[11px] text-tertiary @max-[419px]:hidden";

function Line({ flagged = false, className, children }: { flagged?: boolean; className?: string; children: ReactNode }) {
  return <div className={cn("flex min-h-0 min-w-0 flex-1 items-center gap-2 px-2 text-[12px]", flagged && "bg-ios-red/10", className)}>{children}</div>;
}

/**
 * Stellar · large · PREVIEW (R-DIR-3). How a flagged identity would read in the
 * three places a reader meets it, each beside an unflagged one: in a list of
 * addresses, in search results and at the top of its page. Sample identities
 * only: the Directory has no risk field yet, and nothing here marks a real
 * record.
 */
export function IdentityRiskPreviewWidget({ index, className }: { index?: number; className?: string }) {
  const { genuine, row, search, header } = PREVIEW_IDENTITY_RISK;
  return (
    <Widget size="large" index={index} className={className} label="Risk flags (preview, sample data)">
      <WidgetHeader icon={<ShieldError20Filled />} tint="var(--ios-red)" title="Risk flags" subtitle="Where a warning shows · sample data" extra={<PreviewPill requirement="R-DIR-3" />} />
      <div className="mt-2 flex min-h-0 flex-1 flex-col gap-2 overflow-hidden">
        <section className="flex min-h-0 min-w-0 flex-[2] flex-col">
          <h3 className={CAPTION}>In a list</h3>
          <div className="mt-1 flex min-h-0 flex-1 flex-col divide-y-[0.5px] divide-split overflow-hidden rounded-lg bg-fill-quaternary">
            <Line>
              <Person16Filled aria-hidden className="size-4 shrink-0 text-ios-teal" />
              <span className="truncate font-mono font-medium text-heading">{genuine.label}</span>
              <CheckmarkStarburst16Filled aria-hidden className="size-3.5 shrink-0 text-ios-blue" />
              <span className={SHOWN}>{genuine.shown}</span>
            </Line>
            <Line flagged>
              <ShieldError16Filled aria-hidden className="size-4 shrink-0 text-ios-red" />
              <span className="truncate font-mono font-medium text-ios-red">{row.label}</span>
              <span className="shrink-0 rounded-full bg-ios-red/15 px-1.5 text-[10px] leading-4 font-semibold text-ios-red">{row.flag}</span>
              <span className={SHOWN}>{row.shown}</span>
            </Line>
          </div>
        </section>
        <section className="flex min-h-0 min-w-0 flex-[2.4] flex-col">
          <h3 className={CAPTION}>In search</h3>
          <div className="mt-1 flex min-h-0 flex-1 flex-col divide-y-[0.5px] divide-split overflow-hidden rounded-lg bg-fill-quaternary">
            <Line>
              <Search16Regular aria-hidden className="size-4 shrink-0 text-tertiary" />
              <span className="min-w-0 leading-tight">
                <span className="flex min-w-0 items-center gap-1 font-medium text-heading">
                  <span className="truncate">{genuine.label}</span>
                  <CheckmarkStarburst16Filled aria-hidden className="size-3.5 shrink-0 text-ios-blue" />
                </span>
                <span className="block truncate text-[11px] text-tertiary">{genuine.note}</span>
              </span>
              <span className={SHOWN}>{genuine.shown}</span>
            </Line>
            <Line flagged className="border-l-2 border-l-ios-red">
              <ShieldError16Filled aria-hidden className="size-4 shrink-0 text-ios-red" />
              <span className="min-w-0 leading-tight">
                <span className="block truncate font-medium text-heading">{search.label}</span>
                <span className="block truncate text-[11px] text-ios-red">
                  {search.flag}: not {search.impersonates}
                </span>
              </span>
              <span className={SHOWN}>{search.shown}</span>
            </Line>
          </div>
        </section>
        <section className="flex min-h-0 min-w-0 flex-[2] flex-col">
          <h3 className={CAPTION}>On its page</h3>
          <div className="mt-1 flex min-h-0 min-w-0 flex-1 items-center gap-2 overflow-hidden rounded-lg bg-ios-orange/15 px-2">
            <Warning16Filled aria-hidden className="size-4 shrink-0 text-ios-orange" />
            <span className="min-w-0 flex-1 leading-tight">
              <span className="block truncate text-[12px] font-semibold text-heading">
                {header.label} · reported as {header.flag.toLowerCase()}
              </span>
              <span className="block truncate text-[11px] text-secondary">{header.basis}</span>
              <span className="block truncate text-[11px] text-tertiary">
                {header.evidence} · {header.reviewed}
              </span>
            </span>
          </div>
        </section>
      </div>
    </Widget>
  );
}
