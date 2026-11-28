"use client";

import { Server20Filled } from "@fluentui/react-icons";
import { PREVIEW_SOFTWARE } from "@/lib/preview/network";
import { Widget, WidgetHeader } from "@/motion/widget";
import { HERO, PreviewPill, UNIT } from "./_parts";

// One hue, lighter with each older release.
const SHADE = ["bg-ios-teal", "bg-ios-teal/60", "bg-ios-teal/30"];

/**
 * Stellar · medium, PREVIEW (R-NET-2). Which stellar-core release each
 * validator runs: the count on the current release, the split as one bar, and
 * each release with its validators. Sample data until validator telemetry is
 * served.
 */
export function ValidatorsSoftwarePreviewWidget({ index }: { index?: number }) {
  const total = PREVIEW_SOFTWARE.reduce((sum, item) => sum + item.validators, 0);
  return (
    <Widget size="medium" index={index} label="Validator software (preview, sample data)">
      <WidgetHeader icon={<Server20Filled />} tint="var(--ios-teal)" title="Node software" subtitle="The release each validator runs" extra={<PreviewPill requirement="R-NET-2" />} />
      <div className="mt-2.5 flex min-h-0 flex-1 items-start justify-between gap-4">
        <div className="flex min-w-0 flex-col">
          <div className="flex items-baseline gap-1">
            <span className={`${HERO} tabular`}>{PREVIEW_SOFTWARE[0].validators}</span>
            <span className={`${UNIT} whitespace-nowrap`}>of {total}</span>
          </div>
          <p className="mt-1 text-[11px] leading-4 text-tertiary">on the current release</p>
        </div>
        <ul className="flex min-w-0 flex-col gap-1 text-[12px] leading-4" aria-label="Sample releases and the validators on each">
          {PREVIEW_SOFTWARE.map((item, at) => (
            <li key={item.release} className="flex items-center justify-end gap-2">
              <span className="min-w-0 truncate text-secondary">{item.release}</span>
              <span className="w-5 shrink-0 text-right font-semibold text-heading tabular">{item.validators}</span>
              <span aria-hidden className={`size-2 shrink-0 rounded-[3px] ${SHADE[at] ?? "bg-fill-secondary"}`} />
            </li>
          ))}
        </ul>
      </div>
      <div aria-hidden className="flex h-1.5 gap-[3px]">
        {PREVIEW_SOFTWARE.map((item, at) => (
          <span key={item.release} className={`min-w-1 rounded-full ${SHADE[at] ?? "bg-fill-secondary"}`} style={{ flexGrow: item.validators }} />
        ))}
      </div>
      <p className="mt-1 truncate text-[10px] leading-[14px] text-tertiary">a validator behind the current release is slower to arm an upgrade</p>
    </Widget>
  );
}
