"use client";

import { ArrowSwap20Filled } from "@fluentui/react-icons";
import { number } from "@/lib/stellar-model";
import { AnimatedNumber } from "@/motion/animated-number";
import { Widget, WidgetHeader } from "@/motion/widget";
import { OpenLink } from "./_parts";
import { Dot, Ring } from "./_records-parts";

/** Stellar · small. Transactions as a ring of successful against failed, with the total inside and both counts beside it. */
export function LedgerTransactionsWidget({
  index,
  successful,
  failed,
  subtitle,
  href,
  hrefLabel,
}: {
  index?: number;
  /** Null when the source did not report a count. */
  successful: number | null;
  failed: number | null;
  subtitle: string;
  href?: string;
  hrefLabel?: string;
}) {
  const known = successful !== null && failed !== null;
  const total = known ? successful + failed : null;
  return (
    <Widget size="small" index={index} label="Transactions by outcome">
      <WidgetHeader icon={<ArrowSwap20Filled />} tint="var(--ios-blue)" title="Transactions" subtitle={subtitle} extra={href ? <OpenLink href={href} label={hrefLabel ?? "Open transactions"} /> : undefined} />
      <div className="@container mt-auto">
      <div className="flex items-center gap-2.5 @max-[14.5rem]:justify-between">
        <Ring
          index={index}
          size={72}
          segments={[
            { value: successful ?? 0, tint: "var(--ios-green)" },
            { value: failed ?? 0, tint: "var(--ios-red)" },
          ]}
        >
          <span className="text-[17px] font-semibold tracking-tight text-heading tabular">{total === null ? "—" : <AnimatedNumber value={total} format={{ notation: "compact", maximumFractionDigits: 1 }} />}</span>
        </Ring>
        <dl className="flex min-w-0 flex-1 flex-col gap-1.5 text-[11px] leading-none @max-[14.5rem]:flex-none">
          <div className="flex items-center gap-1.5">
            <Dot tint="var(--ios-green)" />
            <dt className="min-w-0 flex-1 truncate text-tertiary @max-[14.5rem]:sr-only">Success</dt>
            <dd className="font-semibold text-heading tabular">{successful === null ? "—" : number(successful)}</dd>
          </div>
          <div className="flex items-center gap-1.5">
            <Dot tint="var(--ios-red)" />
            <dt className="min-w-0 flex-1 truncate text-tertiary @max-[14.5rem]:sr-only">Failed</dt>
            <dd className="font-semibold text-heading tabular">{failed === null ? "—" : number(failed)}</dd>
          </div>
        </dl>
      </div>
      </div>
      <p className="mt-auto truncate text-[11px] leading-[18px] text-tertiary tabular">{total === null ? "Counts not reported" : total ? `${(((successful ?? 0) / total) * 100).toFixed(1)}% successful` : "No transactions"}</p>
    </Widget>
  );
}
