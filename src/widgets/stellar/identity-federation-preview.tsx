"use client";

import { Mention20Filled, ArrowRight16Regular, ArrowSwap16Regular } from "@fluentui/react-icons";
import { PREVIEW_IDENTITY_FEDERATION } from "@/lib/preview/identity";
import { Widget, WidgetHeader } from "@/motion/widget";
import { PreviewPill } from "./_parts";

const ROW = "flex min-w-0 items-center gap-1.5 text-[11px] leading-[20px]";

/**
 * Stellar · medium · PREVIEW (R-IDN-1). The federation name an account answers
 * to, checked in both directions. A sample name: resolving one means asking
 * the domain's federation server, which needs a resolver service.
 */
export function IdentityFederationPreviewWidget({ index, className }: { index?: number; className?: string }) {
  const federation = PREVIEW_IDENTITY_FEDERATION;
  const name = `${federation.name}*${federation.domain}`;
  return (
    <Widget size="medium" index={index} className={className} label="Federation name (preview, sample data)">
      <WidgetHeader icon={<Mention20Filled />} tint="var(--ios-teal)" title="Federation name" subtitle="name*domain · sample data" extra={<PreviewPill requirement="R-IDN-1" />} />
      <div className="mt-2 min-w-0 truncate font-mono text-[19px] leading-7 font-semibold tracking-tight text-heading">
        {federation.name}
        <span className="text-ios-teal">*</span>
        {federation.domain}
      </div>
      <dl className="mt-auto flex min-w-0 flex-col">
        <div className={ROW}>
          <dt className="w-14 shrink-0 text-tertiary">Forward</dt>
          <dd className="flex min-w-0 items-center gap-1.5 font-mono text-secondary">
            <span className="truncate">{name}</span>
            <ArrowRight16Regular aria-hidden className="size-3.5 shrink-0 text-tertiary" />
            <span className="shrink-0">{federation.account}</span>
          </dd>
        </div>
        <div className={ROW}>
          <dt className="w-14 shrink-0 text-tertiary">Reverse</dt>
          <dd className="flex min-w-0 items-center gap-1.5 font-mono text-secondary">
            <span className="shrink-0">{federation.account}</span>
            <ArrowRight16Regular aria-hidden className="size-3.5 shrink-0 text-tertiary" />
            <span className="truncate">{name}</span>
          </dd>
        </div>
        <div className={`${ROW} text-tertiary`}>
          <ArrowSwap16Regular aria-hidden className="size-3.5 shrink-0 text-ios-teal" />
          <span className="truncate">{federation.check}</span>
        </div>
      </dl>
    </Widget>
  );
}
