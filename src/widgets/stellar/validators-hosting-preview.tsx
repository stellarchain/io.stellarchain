"use client";

import { Globe20Filled } from "@fluentui/react-icons";
import { PREVIEW_HOSTING, type PreviewShare } from "@/lib/preview/network";
import { Widget, WidgetHeader } from "@/motion/widget";
import { PreviewPill } from "./_parts";

// One hue, lighter down the ranking; the remainder is neutral.
const SHADE = ["bg-ios-indigo", "bg-ios-indigo/70", "bg-ios-indigo/45", "bg-ios-indigo/25"];
const shade = (at: number) => SHADE[at] ?? "bg-fill-secondary";

function Shares({ title, unit, shares }: { title: string; unit: string; shares: readonly PreviewShare[] }) {
  const total = shares.reduce((sum, share) => sum + share.validators, 0);
  const [top] = shares;
  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col justify-center gap-1">
      <p className="flex items-baseline justify-between gap-2 text-[12px] leading-4">
        <span className="font-medium text-heading">{title}</span>
        <span className="min-w-0 truncate text-[11px] text-tertiary tabular">
          {top.name} {unit} {top.validators} of {total}
        </span>
      </p>
      <div aria-hidden className="flex h-1.5 gap-[3px]">
        {shares.map((share, at) => (
          <span key={share.name} className={`min-w-1 rounded-full ${shade(at)}`} style={{ flexGrow: share.validators }} />
        ))}
      </div>
      <ul className="flex min-w-0 gap-x-3 overflow-hidden text-[10px] leading-[14px] whitespace-nowrap text-tertiary tabular" aria-label={`Sample ${title.toLowerCase()} and the validators in each`}>
        {shares.map((share, at) => (
          <li key={share.name} className="flex shrink-0 items-center gap-1">
            <span aria-hidden className={`size-1.5 rounded-[2px] ${shade(at)}`} />
            {share.name} {share.validators}
          </li>
        ))}
      </ul>
    </div>
  );
}

/**
 * Stellar · medium, PREVIEW (R-DIR-6). Where validators run: the split by
 * country and by hosting provider, each as one bar with its largest share
 * named. The network leans on what its validators share, so concentration in
 * one place or one host matters. Sample data until the Directory records
 * where each validator runs.
 */
export function ValidatorsHostingPreviewWidget({ index }: { index?: number }) {
  return (
    <Widget size="medium" index={index} label="Where validators run (preview, sample data)">
      <WidgetHeader icon={<Globe20Filled />} tint="var(--ios-indigo)" title="Where validators run" subtitle="By country and hosting provider" extra={<PreviewPill requirement="R-DIR-6" />} />
      <div className="mt-2 flex min-h-0 flex-1 flex-col gap-1.5">
        <Shares title="Countries" unit="hosts" shares={PREVIEW_HOSTING.countries} />
        <Shares title="Hosting" unit="runs" shares={PREVIEW_HOSTING.providers} />
      </div>
    </Widget>
  );
}
