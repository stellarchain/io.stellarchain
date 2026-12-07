"use client";

import { Key20Filled } from "@fluentui/react-icons";
import { number } from "@/lib/stellar-model";
import { AnimatedNumber } from "@/motion/animated-number";
import { Widget, WidgetHeader } from "@/motion/widget";
import { Tooltip } from "@/widgets/stellar/_controls";
import { HERO, StatusPill, Track, UNIT } from "./_parts";

/** Stellar · small. One signing threshold: the weight an action needs against the signers' combined weight, as a track, and whether a key can meet it alone. */
export function AccountThresholdWidget({
  index,
  level,
  controls,
  need,
  total,
  solo,
  tint,
}: {
  index?: number;
  level: string;
  /** The operations this threshold gates. */
  controls: string;
  /** Null when the response did not carry this threshold: an absent threshold is not zero. */
  need: number | null;
  total: number;
  /** How many keys meet the threshold by themselves. */
  solo: number;
  tint: string;
}) {
  const reachable = need !== null && total >= need && total > 0;
  // Red says "unreachable"; a threshold that was not reported is not known to be.
  const shownTint = need === null || reachable ? tint : "var(--ios-red)";
  return (
    <Widget size="small" index={index} label={`${level} threshold`}>
      <Tooltip title={controls}>
        <div className="flex min-h-0 flex-1 flex-col">
          <WidgetHeader icon={<Key20Filled />} tint={shownTint} title={`${level} threshold`} subtitle={controls} />
          <div className="mt-2.5 flex items-baseline gap-1">
            {need === null ? <span className={HERO}>—</span> : <AnimatedNumber value={need} className={HERO} />}
            <span className={UNIT}>of {number(total)} weight</span>
          </div>
          <div className="mt-1.5">
            <StatusPill tone={need === null ? "neutral" : !reachable ? "red" : solo ? "neutral" : "green"}>
              {need === null ? "Not reported" : !reachable ? "Unreachable" : need === 0 ? "Any signer" : solo ? `${solo} key${solo === 1 ? "" : "s"} can sign alone` : "Needs several signers"}
            </StatusPill>
          </div>
          <div className="mt-auto">
            <Track
              share={need === null ? null : total ? need / total : 1}
              tint={shownTint}
              index={index}
              label={need === null ? `${level} threshold not reported; ${total} total weight` : `${level} threshold ${need} of ${total} total weight`}
            />
          </div>
        </div>
      </Tooltip>
    </Widget>
  );
}
