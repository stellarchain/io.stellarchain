"use client";

import { PeopleTeam20Filled } from "@fluentui/react-icons";
import { Widget, WidgetHeader } from "@/motion/widget";
import { BarStrip, Figure, Magnitude } from "./_markets-parts";
import { HERO, META, Placeholder } from "./_parts";

/**
 * Stellar · small. Pool-share trustlines with rolling digits: for one pool,
 * over pips of its order of magnitude; for a directory, over a strip of the
 * pools ranked by trustlines. Trustlines are not unique people.
 */
export function PoolTrustlinesWidget({
  index,
  value,
  note,
  series,
  loading,
}: {
  index?: number;
  value: number | null;
  note: string;
  /** Trustlines per pool, largest first, for a directory. */
  series?: number[];
  loading: boolean;
}) {
  return (
    <Widget size="small" index={index} label="Pool-share trustlines">
      <WidgetHeader icon={<PeopleTeam20Filled />} tint="var(--ios-purple)" title="Share trustlines" subtitle={series ? "Pools ranked" : "To this pool's share"} />
      <div className="mt-2.5 min-w-0" title="Trustlines to pool shares. The same account can hold several; this is not a count of unique people.">
        {loading ? (
          <Placeholder className="h-7 w-20" />
        ) : value === null ? (
          <span className={HERO}>—</span>
        ) : (
          <Figure value={value} format={value >= 10_000_000 ? { notation: "compact", maximumFractionDigits: 2 } : undefined} className={HERO} />
        )}
      </div>
      <p className={META}>{note}</p>
      {series ? <BarStrip values={series.slice(0, 28)} tint="var(--ios-purple)" index={index} accent={0} className="mt-auto" /> : <Magnitude value={value} tint="var(--ios-purple)" index={index} steps={7} className="mt-auto" />}
    </Widget>
  );
}
