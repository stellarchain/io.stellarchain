"use client";

import { Receipt20Filled } from "@fluentui/react-icons";
import { PREVIEW_CONTRACT_RENT } from "@/lib/preview/contracts";
import { Widget, WidgetHeader } from "@/motion/widget";
import { cn } from "@/registry/antuikit/lib/utils";
import { PreviewPill } from "./_parts";
import { TIGHT_HIDE } from "./_contracts-parts";

/**
 * Stellar · medium · PREVIEW (R-CON-7). What extending the contract's
 * instance, code and storage entries would cost for 30, 90 and 180 days.
 * Sample fees: rent depends on entry sizes and the network's rent rate, which
 * the explorer cannot read yet.
 */
export function ContractRentPreviewWidget({ index }: { index?: number }) {
  const { entries, bytes, extensions } = PREVIEW_CONTRACT_RENT;
  return (
    <Widget size="medium" index={index} label="Rent to extend the contract (preview, sample data)">
      <WidgetHeader icon={<Receipt20Filled />} tint="var(--ios-orange)" title="Rent to extend" subtitle="Cost of keeping it live · sample data" extra={<PreviewPill requirement="R-CON-7" />} />
      <dl className="mt-2.5 grid min-h-0 flex-1 grid-cols-3 gap-2">
        {extensions.map((option, at) => (
          <div key={option.days} className={cn("flex min-w-0 flex-col justify-center rounded-[10px] bg-fill-quaternary px-2.5 py-1.5", at === 2 && "@max-[340px]:hidden")}>
            <dt className="truncate text-[11px] text-tertiary">{option.days} days</dt>
            <dd className="mt-0.5 flex min-w-0 items-baseline gap-1">
              <span className="truncate text-[17px] leading-none font-semibold tracking-tight text-heading tabular">{option.fee.slice(0, 6)}</span>
              <span className="text-[10px] font-medium text-tertiary">XLM</span>
            </dd>
          </div>
        ))}
      </dl>
      <p className={cn("mt-2 truncate text-[11px] leading-4 text-tertiary", TIGHT_HIDE)}>
        Sample: {entries} entries, {bytes.toLocaleString("en-US")} bytes, at a sample rent rate.
      </p>
    </Widget>
  );
}
