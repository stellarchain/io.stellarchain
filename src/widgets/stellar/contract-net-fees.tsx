"use client";

import { Money20Filled } from "@fluentui/react-icons";
import { motion } from "motion/react";
import { AnimatedNumber } from "@/motion/animated-number";
import { Widget, WidgetHeader } from "@/motion/widget";
import { entranceDelay, HERO, META, Placeholder, UNIT } from "./_parts";
import { TIGHT_HIDE } from "./_contracts-parts";

/** Stellar · small. Resource fees charged to calls of one contract in the range, net of refunds, over a bar that splits what was kept from what was refunded. Unknown refunds stay unknown. */
export function ContractNetFeesWidget({
  index,
  net,
  refunded,
  loading,
  period,
  format,
}: {
  index?: number;
  /** Exact decimal strings in XLM, or null when the source did not report them. */
  net: string | null;
  refunded: string | null;
  loading: boolean;
  period: string;
  /** How the page writes the refunded XLM amount. */
  format: (value: number) => string;
}) {
  const kept = net === null ? null : Number(net),
    back = refunded === null ? null : Number(refunded);
  const gross = kept !== null && back !== null ? kept + back : null;
  return (
    <Widget size="small" index={index} label="Net resource fees">
      <WidgetHeader icon={<Money20Filled />} tint="var(--ios-purple)" title="Net fees" subtitle={period} />
      <div className="mt-2.5 flex min-w-0 items-baseline gap-1" title={net ?? undefined}>
        {loading ? (
          <Placeholder className="h-7 w-20" />
        ) : kept === null ? (
          <span className={HERO}>—</span>
        ) : (
          <AnimatedNumber
            value={kept}
            // Totals from a thousand up go compact so the figure and its unit fit the cell; the exact amount is the title.
            format={kept >= 1000 ? { notation: "compact", maximumFractionDigits: 2 } : kept > 0 && kept < 0.01 ? { maximumSignificantDigits: 3 } : { minimumFractionDigits: 2, maximumFractionDigits: 2 }}
            className={`${HERO} @max-[340px]:text-[22px]`}
          />
        )}
        <span className={UNIT}>XLM</span>
      </div>
      <p className={`${META} ${TIGHT_HIDE}`}>{kept === null && !loading ? "Net charged unavailable" : "Charged after refunds"}</p>
      <div className="mt-auto flex flex-col gap-1.5">
        <div className="flex h-2 gap-0.5 overflow-hidden rounded-full bg-fill-secondary" aria-hidden>
          {gross !== null && gross > 0 && (
            <>
              <motion.span className="h-full origin-left rounded-full bg-ios-purple" style={{ width: `${(kept! / gross) * 100}%` }} initial={{ scaleX: 0 }} animate={{ scaleX: 1 }} transition={{ delay: entranceDelay(index), type: "spring", stiffness: 120, damping: 22 }} />
              {back! > 0 && (
                <motion.span
                  className="h-full min-w-[3px] origin-left rounded-full bg-ios-mint"
                  style={{ width: `${(back! / gross) * 100}%` }}
                  initial={{ scaleX: 0 }}
                  animate={{ scaleX: 1 }}
                  transition={{ delay: entranceDelay(index) + 0.1, type: "spring", stiffness: 120, damping: 22 }}
                />
              )}
            </>
          )}
        </div>
        <p className="truncate text-[10px] leading-none text-tertiary tabular" title={refunded ?? undefined}>
          {back === null ? "Refunds unavailable" : `${format(back)} XLM refunded`}
        </p>
      </div>
    </Widget>
  );
}
