"use client";

import { Tag20Filled } from "@fluentui/react-icons";
import { AnimatedNumber } from "@/motion/animated-number";
import { Widget, WidgetHeader } from "@/motion/widget";
import { META } from "./_parts";
import { Ring } from "./_analytics-parts";

/** Stellar · small. How many watched records carry a personal label: a ring that fills to the labelled share around the count. */
export function WatchlistLabelsWidget({ index, labelled, total }: { index?: number; labelled: number; total: number }) {
  return (
    <Widget size="small" index={index} label="Personal labels">
      <WidgetHeader icon={<Tag20Filled />} tint="var(--ios-indigo)" title="Labelled" subtitle="Your own names" />
      <div className="mt-auto flex justify-center">
        <Ring fraction={total ? labelled / total : null} tint="var(--ios-indigo)" index={index} size={80}>
          <AnimatedNumber value={labelled} className="text-[22px] leading-none font-semibold tracking-tight text-heading" />
        </Ring>
      </div>
      <p className={`${META} mt-auto text-center`}>{total ? `of ${total} watched ${total === 1 ? "record" : "records"}` : "Labels are yours, not verified"}</p>
    </Widget>
  );
}
