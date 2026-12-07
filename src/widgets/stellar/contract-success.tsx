"use client";

import { CheckmarkCircle20Filled } from "@fluentui/react-icons";
import type { ReactNode } from "react";
import { AnimatedNumber } from "@/motion/animated-number";
import { Widget, WidgetHeader } from "@/motion/widget";
import { TIGHT_HIDE } from "./_contracts-parts";
import { HalfGauge, META, Placeholder, successTint } from "./_parts";

/** Stellar · small. The share of contract calls that succeeded, on a half gauge that fills with a spring and warms as the rate falls. An unknown rate stays unknown. */
export function ContractSuccessWidget({
  index,
  rate,
  loading,
  subtitle,
  note,
  extra,
}: {
  index?: number;
  /** 0 to 100, or null when outcomes are not fully covered. */
  rate: number | null;
  loading?: boolean;
  subtitle: string;
  /** Says what stands behind the figure, or why it is missing. */
  note: string;
  extra?: ReactNode;
}) {
  return (
    <Widget size="small" index={index} label="Execution success">
      <WidgetHeader icon={<CheckmarkCircle20Filled />} tint="var(--ios-green)" title="Success" subtitle={subtitle} extra={extra} />
      {loading ? (
        <Placeholder className="mx-auto mt-auto h-[62px] w-[112px] rounded-xl" />
      ) : (
        <HalfGauge share={rate === null ? null : rate / 100} tint={successTint(rate)} index={index} className="mt-auto h-[62px] w-[112px]">
          {/* Two decimals need the wider gauge and a figure one size down to fit its mouth. */}
          <span className="text-[20px]">{rate === null ? "—" : <AnimatedNumber value={rate / 100} format={{ style: "percent", minimumFractionDigits: rate >= 99.995 ? 0 : 2, maximumFractionDigits: 2 }} />}</span>
        </HalfGauge>
      )}
      <p className={`${META} ${TIGHT_HIDE} mt-auto text-center`}>{note}</p>
    </Widget>
  );
}
