"use client";

import { ArrowCircleUp20Filled } from "@fluentui/react-icons";
import { PREVIEW_UPGRADE } from "@/lib/preview/network";
import { Widget, WidgetHeader } from "@/motion/widget";
import { HERO, META, PreviewPill, UNIT } from "./_parts";
import { FactRow } from "./_records-parts";

/**
 * Stellar · medium, PREVIEW (R-NET-4). A pending protocol upgrade: how many
 * top-tier organisations have armed it, one segment each, when it is scheduled
 * and when the earlier upgrades took effect. Sample data until upgrade votes
 * are served.
 */
export function NetworkUpgradePreviewWidget({ index }: { index?: number }) {
  const { armed, scheduledIn, history } = PREVIEW_UPGRADE;
  const votes = armed.filter(Boolean).length;
  return (
    <Widget size="medium" index={index} label="Protocol upgrade (preview, sample data)">
      <WidgetHeader icon={<ArrowCircleUp20Filled />} tint="var(--ios-indigo)" title="Protocol upgrade" subtitle="Votes and schedule" extra={<PreviewPill requirement="R-NET-4" />} />
      <div className="mt-2.5 flex items-baseline gap-1.5">
        <span className={`${HERO} tabular`}>{votes}</span>
        <span className={UNIT}>of {armed.length} armed</span>
        <span className={`${META} ml-auto`}>next version in {scheduledIn}</span>
      </div>
      <div aria-hidden className="mt-2 flex gap-1">
        {armed.map((vote, i) => (
          <span key={i} className={`h-2 min-w-0 flex-1 rounded-full ${vote ? "bg-ios-indigo" : "bg-fill-secondary"}`} />
        ))}
      </div>
      <dl className="mt-auto flex min-w-0 flex-col">
        {history.map((upgrade) => (
          <FactRow key={upgrade.label} label={upgrade.label}>
            {upgrade.ago}
          </FactRow>
        ))}
      </dl>
    </Widget>
  );
}
